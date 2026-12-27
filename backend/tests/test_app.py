from datetime import timedelta
from io import BytesIO

import pytest
from PIL import Image

import config
import helper
import photos
import places
import safety
import server
from conftest import CEBU, MAKATI, TAGUIG, jpeg


def ask(p, item, expect=201):
    return p.post(f"/listings/{item['id']}/requests", {"message": "Could I have this?"}, expect)


def test_full_handover(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    assert [i["id"] for i in ben.get("/listings")["items"]] == [item["id"]]
    r1, r2 = ask(ben, item), ask(cai, item)
    assert ana.get("/me")["unread"] == 2
    ana.post(f"/requests/{r1['id']}/messages", {"message": "Sure, when?"}, 201)  # either side can talk before anyone is picked
    ana.post(f"/requests/{r1['id']}/accept", expect=200)
    ana.post(f"/requests/{r2['id']}/accept", expect=409)                        # can't promise it twice
    ben.post(f"/requests/{r1['id']}/messages", {"message": "Friday at 3?"}, 201)
    chat = ana.get(f"/requests/{r1['id']}")
    assert [m["body"] for m in chat["messages"]] == ["Could I have this?", "Sure, when?", "Friday at 3?"] and chat["can_chat"]
    ben.post(f"/requests/{r1['id']}/collected", expect=200)
    assert ben.get("/listings")["items"] == []
    assert ana.get("/me")["given"] == 1 and ben.get("/me")["received"] == 1
    assert cai.get(f"/requests/{r2['id']}")["status"] == "closed"
    c = town.boss.get("/admin/overview")
    assert (c["members"], c["posted"], c["collected"]) == (3, 1, 1)
    assert town.client.get("/api/v1/totals").json()["collected"] == 1


def test_no_show_puts_item_back(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    r1, r2 = ask(ben, item), ask(cai, item)
    ana.post(f"/requests/{r1['id']}/accept", expect=200)
    ana.post(f"/requests/{r1['id']}/release", expect=200)
    ana.post(f"/requests/{r2['id']}/accept", expect=200)
    assert ana.get(f"/listings/{item['id']}")["status"] == "reserved"


def test_anyone_can_look_but_only_members_can_act(town):
    item = town.person("ana").give()
    c = town.client
    seen = c.get("/api/v1/listings").json()["items"]
    assert seen[0]["id"] == item["id"] and seen[0]["area"] == "Taguig, Philippines"
    assert c.get(f"/api/v1/listings/{item['id']}").status_code == 200
    assert "place" not in seen[0] and "place" not in c.get(f"/api/v1/listings/{item['id']}").json()   # exact point stays private
    assert c.post(f"/api/v1/listings/{item['id']}/requests", json={"message": "hi"}).status_code == 401
    new = town.person("zed", ready=False)
    new.post(f"/listings/{item['id']}/requests", {"message": "hi"}, 409)
    new.post("/welcome", {"allowed": True, "rules": True}, 422)                 # no place yet
    new.call("PATCH", "/me", 200, json={"place": {"name": "abc", "lat": 14.5, "lng": 121.0}})
    new.post("/welcome", {"allowed": False, "rules": True}, 422)
    new.post("/welcome", {"allowed": True, "rules": True}, 200)


def test_distance(town):
    ana = town.person("ana")
    ana.give("Lamp here")
    ana.give("Lamp in Makati", at=MAKATI)
    ana.give("Lamp in Cebu", at=CEBU)

    def near(radius):
        got = town.client.get(f"/api/v1/listings?lat={TAGUIG[0]}&lng={TAGUIG[1]}&radius={radius}").json()["items"]
        return [(i["title"], i["km"]) for i in got]
    assert [t for t, _ in near(2)] == ["Lamp here"]
    assert [t for t, _ in near(10)] == ["Lamp in Makati", "Lamp here"] and near(10)[0][1] in (5, 6)
    assert len(town.client.get("/api/v1/listings").json()["items"]) == 3
    assert places.search("taguig")[0]["name"] == "Taguig, Philippines"
    assert [p["name"].endswith("Philippines") for p in places.search("san")] == [True] * 8
    assert places.search("BGC")[0]["name"] == "Taguig, Philippines"
    assert all(places.search(c)[0]["name"].endswith("Philippines") for c in places.LOCAL)
    assert places.search("são paulo") == places.search("sao paulo") != []
    assert places.nearest(48.8566, 2.3522)["name"].endswith("France")
    assert places.tidy_place("Paris, France", 48.8566, 2.3522)["name"] == "Paris, France"
    assert places.tidy_place("Paris, France", 14.52, 121.08)["name"] == "Taguig, Philippines"
    assert places.nearest(14.5511, 121.0509)["lat"] == 14.55                    # blurred


def test_strangers_cannot_touch_a_conversation_or_item(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    r = ask(ben, item)
    cai.get(f"/requests/{r['id']}", 404)
    for action in ("accept", "decline", "withdraw", "release", "collected"):
        cai.post(f"/requests/{r['id']}/{action}", expect=404)
    ben.post(f"/requests/{r['id']}/accept", expect=404)                         # the asker can't pick themselves
    cai.call("DELETE", f"/listings/{item['id']}", 404)
    cai.post("/reports", {"kind": "conversation", "target_id": r["id"], "reason": "Other"}, 404)
    assert "requests" not in ben.get(f"/listings/{item['id']}")


def test_block_hides_both_ways_and_frees_the_item(town):
    ana, ben = town.person("ana"), town.person("ben")
    item, r = ana.give(), None
    r = ask(ben, item)
    ana.post(f"/requests/{r['id']}/accept", expect=200)
    ben.post(f"/blocks/{ana.id}", expect=200)
    ben.get(f"/requests/{r['id']}")
    ana.post(f"/requests/{r['id']}/messages", {"message": "hello?"}, 409)
    assert ben.get("/listings")["items"] == []
    assert ana.get(f"/listings/{item['id']}")["status"] == "available"
    ben_item = ben.give("Chair")
    ana.get(f"/listings/{ben_item['id']}", 404)
    ben.call("DELETE", f"/blocks/{ana.id}", 200)
    assert len(ben.get("/listings")["items"]) == 2


def test_risky_items_wait_for_review(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give("Kitchen knife set")
    assert item["status"] == "in_review" and ben.get("/listings")["items"] == []
    ben.get(f"/listings/{item['id']}", 404)
    # Editing the word out doesn't skip the queue.
    body = dict(title="Kitchen set", description="", category="Other", condition="Good")
    assert ana.call("PUT", f"/listings/{item['id']}", 200, json=body)["status"] == "in_review"
    town.boss.post(f"/admin/posts/listing/{item['id']}/approve", expect=200)
    assert len(ben.get("/listings")["items"]) == 1


def test_prices_and_contact_details_are_refused(town):
    ana = town.person("ana")
    for bad in ("only ₱200", "PHP 500 na lang", "for sale", "text 0917 123 4567", "+63 917-123-4567", "me@mail.com"):
        ana.give(description=bad, expect=422)
    for fine in ("Size 42, bought in 2023", "price tag still on", "About 120 x 60 cm", "Book ISBN 9780194799003"):
        assert safety.listing_problem(fine) is None, fine


def test_three_reports_hide_an_item_until_cleared(town):
    ana, *others = (town.person(n) for n in ("ana", "ben", "cai", "dee", "eli"))
    item = ana.give()
    for p in others[:3]:
        p.post("/reports", {"kind": "listing", "target_id": item["id"], "reason": "Scam or fake"}, 201)
    assert others[3].get("/listings")["items"] == []
    assert len(town.boss.get("/admin/queue")["reports"]) == 3
    town.boss.post(f"/admin/posts/listing/{item['id']}/approve", expect=200)
    assert len(others[3].get("/listings")["items"]) == 1
    assert town.boss.get("/admin/queue")["reports"] == []


def test_ban_removes_items_and_access(town):
    ana, ben = town.person("ana"), town.person("ben")
    ana.give()
    town.boss.post(f"/admin/users/{ana.id}/ban", expect=200)
    ana.get("/me", 403)
    assert ben.get("/listings")["items"] == []


def test_admin_is_hidden_from_members(town):
    ana = town.person("ana")
    ana.get("/admin/overview", 404)
    ana.get("/admin/queue", 404)
    ana.post(f"/admin/users/{town.boss.id}/ban", expect=404)


def test_photo_location_is_stripped():
    exif = Image.Exif()
    exif.get_ifd(0x8825)[2] = (14.0, 33.0, 0.0)
    exif[0x010F] = "PhoneMaker"
    raw = jpeg(exif=exif)
    assert b"PhoneMaker" in raw
    out = photos.clean(raw)
    assert b"PhoneMaker" not in out and not Image.open(BytesIO(out)).getexif()
    with pytest.raises(photos.BadPhoto):
        photos.clean(b"<svg onload=alert(1)>")


def test_bad_uploads_and_signed_links(town):
    ana = town.person("ana")
    ana.give(photo=b"not a photo", expect=422)
    link = ana.give()["photos"][0]
    assert town.client.get(link).status_code == 200
    assert town.client.get(link[:-1] + ("0" if link[-1] != "0" else "1")).status_code == 404


def test_expired_items_disappear_and_can_be_renewed(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()

    async def expire():
        await server.db.listings.update_one({"_id": item["id"]}, {"$set": {"expires_at": server.now() - timedelta(days=1)}})
    town.client.portal.call(expire)
    assert ben.get("/listings")["items"] == []
    ana.post(f"/listings/{item['id']}/renew", expect=200)
    assert len(ben.get("/listings")["items"]) == 1


def test_search_limits_and_names(town):
    ana, ben = town.person("ana"), town.person("ben")
    ana.give("IB Chemistry book")
    ana.call("PATCH", "/me", 200, json={"name": "Ana Maria Santos"})
    found = ben.get("/listings?q=chemistry ib")["items"]
    assert len(found) == 1 and found[0]["giver"]["name"] == "Ana S."
    assert ben.get("/listings?q=.*")["items"] == []                             # search text isn't a pattern
    ben.call("PATCH", "/me", 422, json={"name": "0917 123 4567"})
    items = [ana.give(f"Item {i}") for i in range(11)]
    codes = [ben.call("POST", f"/listings/{i['id']}/requests", json={"message": "hi"}) for i in items]
    assert "requests waiting" in codes[-1]["detail"] and all("id" in c for c in codes[:10])


def test_delete_account_cleans_up(town):
    ana, ben = town.person("ana"), town.person("ben")
    item, bens = ana.give(), ben.give("Bike")
    r = ask(ana, bens)
    ben.post(f"/requests/{r['id']}/accept", expect=200)
    ana.call("DELETE", "/me", 200)
    ben.get(f"/listings/{item['id']}", 404)
    assert ben.get(f"/listings/{bens['id']}")["status"] == "available"
    assert ben.get(f"/requests/{r['id']}")["messages"][0]["body"] == "Message deleted"


def test_signed_out_is_refused(client):
    assert client.get("/api/v1/me").status_code == 401
    assert client.get("/api/health").status_code == 200


def test_dev_sign_in_is_off_in_production(client, monkeypatch):
    monkeypatch.setattr(config, "DEV_AUTH", False)
    assert client.get("/api/v1/me", headers={"Authorization": "Bearer dev:boss"}).status_code == 401


def set_row(town, coll, _id, **values):
    async def go():
        await getattr(server.db, coll).update_one({"_id": _id}, {"$set": values})
    town.client.portal.call(go)


def texts(p):
    return [u["text"] for u in p.get("/updates")]


def test_wanted_posts_and_answers(town):
    ana, ben = town.person("ana"), town.person("ben")
    w = ben.post("/wanted", {"title": "Scientific calculator", "category": "Books and school", "lat": TAGUIG[0], "lng": TAGUIG[1]}, 201)
    assert ana.get("/wanted")["items"][0]["person"]["name"] == "Ben" and town.client.get("/api/v1/wanted").status_code == 200
    ana.give("Casio calculator", wanted_id=w["id"])
    assert any("offered something you asked for" in t for t in texts(ben))
    ana.call("DELETE", f"/wanted/{w['id']}", 404)
    ben.call("DELETE", f"/wanted/{w['id']}", 200)
    assert ana.get("/wanted")["items"] == []
    ben.post("/wanted", {"title": "Phone, will pay PHP 500", "category": "Electronics", "lat": 1, "lng": 1}, 422)
    held = ben.post("/wanted", {"title": "Cough medicine", "category": "Other", "lat": 14.5, "lng": 121}, 201)
    assert held["status"] == "in_review" and ana.get("/wanted")["items"] == []
    town.boss.post(f"/admin/posts/wanted/{held['id']}/remove", expect=200)


def test_alerts_match_words_category_and_distance(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    here = {"name": "abc", "lat": TAGUIG[0], "lng": TAGUIG[1]}
    ben.post("/alerts", {"words": "chair", "radius": 10, "place": here}, 201)
    ben.post("/alerts", {"words": "chair", "radius": 25, "place": here}, 409)
    cai.post("/alerts", {"words": "", "category": "Furniture", "radius": 10, "place": here}, 201)
    ana.give("Wooden chair", category="Furniture")
    ana.give("Chair in Cebu", category="Furniture", at=CEBU)
    ana.give("Desk", category="Furniture")
    assert texts(ben) == ["Just listed near you: Wooden chair"]
    assert len(texts(cai)) == 2 and texts(ana) == []
    assert ben.get("/me")["updates"] == 0                                       # opening the page marks them read


def picked(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)
    ana.post(f"/requests/{r['id']}/accept", expect=200)
    return ana, ben, item, r["id"]


def test_pickup_time_no_show_and_thanks(town):
    ana, ben, item, rid = picked(town)
    soon = (server.now() + timedelta(hours=2)).isoformat()
    ana.call("PUT", f"/requests/{rid}/pickup", 422, json={"at": "2020-01-01T00:00:00Z", "where": "Mall"})
    ana.call("PUT", f"/requests/{rid}/pickup", 200, json={"at": soon, "where": "SM Aura, main entrance"})
    assert ben.get(f"/requests/{rid}")["pickup"]["where"] == "SM Aura, main entrance"
    ana.post(f"/requests/{rid}/release", {"no_show": True}, 409)                # too early to call it
    set_row(town, "requests", rid, pickup_at=server.now() - timedelta(hours=1))
    ana.post(f"/requests/{rid}/release", {"no_show": True}, 200)
    other = ana.give("Chair")
    ask(ben, other)
    assert ana.get(f"/listings/{other['id']}")["requests"][0]["person"]["missed"] == 1
    r2 = ana.get(f"/listings/{other['id']}")["requests"][0]["id"]
    ben.post(f"/requests/{r2}/thanks", {"message": "Thanks!"}, 409)
    ana.post(f"/requests/{r2}/accept", expect=200)
    ben.post(f"/requests/{r2}/collected", expect=200)
    ana.post(f"/requests/{r2}/thanks", {"message": "Thanks!"}, 404)
    ben.post(f"/requests/{r2}/thanks", {"message": "Thanks!"}, 200)
    ben.post(f"/requests/{r2}/thanks", {"message": "Again"}, 409)
    assert ana.get(f"/requests/{r2}")["thanks"] == "Thanks!"


def test_nudges_are_sent_once(town):
    ana, ben, item, rid = picked(town)
    waiting = ana.give("Table")
    ask(ben, waiting)
    texts(ana), texts(ben)

    def run():
        before = {p: len(p.get("/updates")) for p in (ana, ben)}
        town.client.portal.call(server.run_nudges)
        return [[u["text"] for u in p.get("/updates")][:len(p.get("/updates")) - before[p]] for p in (ana, ben)]
    assert run() == [[], []]
    ana.call("PUT", f"/requests/{rid}/pickup", 200, json={"at": (server.now() + timedelta(hours=1)).isoformat(), "where": "Mall"})
    assert run() == [["Pickup coming up: Desk lamp"]] * 2 and run() == [[], []]
    set_row(town, "requests", rid, pickup_at=server.now() - timedelta(hours=5))
    assert run() == [["Was this collected?: Desk lamp"]] * 2 and run() == [[], []]
    set_row(town, "listings", waiting["id"], expires_at=server.now() + timedelta(days=2))
    assert run()[0] == ["This comes down in 3 days unless you renew it: Table"] and run() == [[], []]


def test_photo_editing(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    ana.call("DELETE", f"/listings/{item['id']}/photos/0", 409)                 # never zero photos
    more = [("files", ("b.jpg", jpeg(), "image/jpeg"))]
    ben.call("POST", f"/listings/{item['id']}/photos", 404, files=more)
    assert len(ana.call("POST", f"/listings/{item['id']}/photos", 200, files=more * 3)["photos"]) == 4
    ana.call("POST", f"/listings/{item['id']}/photos", 422, files=more)
    assert len(ana.call("DELETE", f"/listings/{item['id']}/photos/1", 200)["photos"]) == 3


def test_photo_helper(town, monkeypatch):
    ana, ben = town.person("ana"), town.person("ben")
    up = {"file": ("a.jpg", jpeg(), "image/jpeg")}
    assert ana.call("POST", "/listings/draft", 200, files=up) == {"draft": None, "allowed": True}   # no key: form still works
    answer = {"title": "Lamp", "description": "Green.", "category": "Home and kitchen", "condition": "Good", "allowed": True}

    async def look(*_):
        return answer
    monkeypatch.setattr(helper, "look", look)
    assert ana.call("POST", "/listings/draft", 200, files=up)["draft"]["title"] == "Lamp"
    answer["allowed"] = False
    assert ana.call("POST", "/listings/draft", 200, files=up) == {"draft": None, "allowed": False}
    assert ana.give("Innocent title")["status"] == "in_review"
    assert ben.get("/listings")["items"] == []


def test_admin_report_log_and_own_data(town):
    ana, ben, item, rid = picked(town)
    ana.give("=HYPERLINK(1)")
    town.boss.post(f"/admin/users/{town.boss.id}/ban", expect=409)
    town.boss.post(f"/admin/posts/listing/{item['id']}/remove", expect=200)
    assert town.boss.get("/admin/overview")["log"][0]["action"] == "Removed"
    assert any("breaking the rules" in t for t in texts(ana))
    sheet = town.client.get("/api/v1/admin/items.csv", headers=town.boss.h).text
    assert "'=HYPERLINK" in sheet and "example.com" not in sheet
    ana.get("/admin/items.csv", 404)
    mine = ben.get("/me/data")
    assert mine["account"]["email"] == "ben@example.com" and mine["requests"][0]["message"] == "Could I have this?"
    assert ana.id not in str(mine)


def test_an_asker_waits_after_three_messages(town):
    ana, ben = town.person("ana"), town.person("ben")
    r = ask(ben, ana.give())["id"]
    for _ in range(2):
        ben.post(f"/requests/{r}/messages", {"message": "hello?"}, 201)
    ben.post(f"/requests/{r}/messages", {"message": "hello??"}, 409)
    seen = ben.get(f"/requests/{r}")
    assert seen["must_wait"] and not seen["can_chat"]
    ana.post(f"/requests/{r}/messages", {"message": "Hi, yes"}, 201)
    ben.post(f"/requests/{r}/messages", {"message": "Great"}, 201)
    ana.post(f"/requests/{r}/decline", expect=200)
    ben.post(f"/requests/{r}/messages", {"message": "Why?"}, 409)


def test_marking_an_item_gone(town):
    ana, ben, cai, dee = (town.person(n) for n in ("ana", "ben", "cai", "dee"))
    lamp, chair = ana.give(), ana.give("Chair", contact="Viber 0917 123 4567", contact_for="members")
    r1, r2, r3 = ask(ben, lamp)["id"], ask(cai, lamp)["id"], ask(ben, chair)["id"]
    ana.post(f"/requests/{r2}/accept", expect=200)
    ben.post(f"/listings/{lamp['id']}/gone", {}, 404)                           # only the giver
    ana.post(f"/listings/{lamp['id']}/gone", {"request_id": r3}, 409)           # a request for something else
    ana.post(f"/listings/{lamp['id']}/gone", {"request_id": r1}, 200)           # went to ben, though cai was picked
    ana.post(f"/listings/{lamp['id']}/gone", {}, 409)
    assert [p.get(f"/requests/{r}")["status"] for p, r in ((ben, r1), (cai, r2))] == ["collected", "closed"]
    assert any("This one has gone" in t for t in texts(cai)) and any("you have it now" in t for t in texts(ben))
    ana.post(f"/listings/{chair['id']}/gone", {}, 200)                          # went to someone who isn't on here
    assert ben.get(f"/requests/{r3}")["status"] == "closed"
    assert ana.get("/me")["given"] == 1 and dee.get("/listings")["items"] == []  # only a handover to a member counts
    link = town.client.get(f"/api/v1/listings/{chair['id']}").json()            # a shared link still explains itself
    assert link["status"] == "collected" and link["contact_for"] is None
    set_row(town, "listings", chair["id"], collected_at=server.now() - timedelta(days=30))
    assert town.client.get(f"/api/v1/listings/{chair['id']}").status_code == 404


def test_contact_details_reach_only_who_the_giver_chose(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    number = "0917 123 4567"
    ana.give(contact="GCash 500", expect=422)
    shut, wide = ana.give(contact=number), ana.give("Chair", contact=number, contact_for="members")
    assert number not in str([ben.get("/listings"), ben.get(f"/listings/{shut['id']}"), ben.get(f"/listings/{wide['id']}"), town.boss.get("/admin/queue")])
    assert town.client.get(f"/api/v1/listings/{wide['id']}/contact").status_code == 401     # never public
    assert cai.get(f"/listings/{wide['id']}/contact")["contact"] == number
    cai.get(f"/listings/{shut['id']}/contact", 404)
    r = ask(ben, shut)["id"]
    ben.get(f"/listings/{shut['id']}/contact", 404)                             # asking isn't enough
    assert "contact" not in ben.get(f"/requests/{r}")
    ana.post(f"/requests/{r}/accept", expect=200)
    assert ben.get(f"/requests/{r}")["contact"] == number
    body = dict(title="Chair", description="", category="Furniture", condition="Good")
    ana.call("PUT", f"/listings/{wide['id']}", 200, json=body)
    assert ana.get(f"/listings/{wide['id']}")["contact"] == number              # an edit that doesn't mention it keeps it
    ana.call("PUT", f"/listings/{wide['id']}", 200, json={**body, "contact": ""})
    cai.get(f"/listings/{wide['id']}/contact", 404)
    cai.post(f"/blocks/{ana.id}", expect=200)
    cai.get(f"/listings/{shut['id']}/contact", 404)


def test_everyone_confirms_they_are_18(town):
    ana = town.person("ana")
    item = ana.give()
    set_row(town, "users", ana.id, terms=1)                                     # agreed to the older terms
    me = ana.get("/me")
    assert not me["ready"] and me["returning"]
    ana.give(expect=409)
    ana.post("/welcome", {"allowed": False, "rules": True}, 422)
    ana.post("/welcome", {"allowed": True, "rules": True}, 200)
    assert ana.get("/me")["ready"] and ana.get(f"/listings/{item['id']}")["mine"]


def test_urgent_reports_hide_at_once_and_keep_the_evidence(town):
    ana, ben = town.person("ana"), town.person("ben")
    ben.get("/listings")
    item, other = ana.give(), ana.give("Chair")
    rid = ask(ben, other)["id"]
    ana.post(f"/requests/{rid}/messages", {"message": "something awful"}, 201)
    ben.post("/reports", {"kind": "conversation", "target_id": rid, "reason": "Harassment"}, 201)
    ben.post("/reports", {"kind": "listing", "target_id": item["id"], "reason": "Child safety"}, 201)
    assert [i["title"] for i in ben.get("/listings")["items"]] == ["Chair"]
    ana.call("DELETE", f"/listings/{item['id']}", 200)                          # deleting it, and the account, hides nothing
    ana.call("DELETE", "/me", 200)
    first, second = town.boss.get("/admin/queue")["reports"]
    assert first["urgent"] and first["post"]["title"] == "Desk lamp"
    assert town.client.get(first["post"]["photos"][0]).status_code == 200
    assert second["messages"][-1]["body"] == "something awful"
    assert "something awful" not in str(ben.get(f"/requests/{rid}"))
    town.boss.post(f"/admin/reports/{first['id']}/close", expect=200)
    set_row(town, "reports", first["id"], closed_at=server.now() - timedelta(days=400))
    town.client.portal.call(server.run_nudges)
    assert town.client.get(first["post"]["photos"][0]).status_code == 404


def test_item_sitemap_lists_only_what_is_up(town):
    ana, ben = town.person("ana"), town.person("ben")
    up, gone = ana.give(), ana.give("Chair")
    ana.post(f"/listings/{gone['id']}/gone", {}, 200)
    xml = town.client.get("/api/v1/items.xml").text
    assert up["id"] in xml and gone["id"] not in xml and ana.id not in xml


def test_public_page_and_what_it_leaves_out(town):
    ana, ben = town.person("ana"), town.person("ben")
    item, held = ana.give(contact="0917 123 4567"), ana.give("Kitchen knife")
    page = town.client.get(f"/api/v1/people/{ana.id}").json()
    assert page["name"] == "Ana" and page["area"] == "Taguig, Philippines" and [i["id"] for i in page["items"]] == [item["id"]]
    seen = str([page, ben.get("/listings"), ben.get(f"/listings/{item['id']}"), ben.get("/wanted")])
    assert not any(x in seen for x in ("received", "missed", "example.com", "0917", held["id"]))
    r = ask(ben, item)["id"]
    assert "received" in ana.get(f"/requests/{r}")["person"] and "received" not in ben.get(f"/requests/{r}")["person"]
    ben.post(f"/blocks/{ana.id}", expect=200)
    ben.get(f"/people/{ana.id}", 404)
    town.boss.post(f"/admin/users/{ana.id}/ban", expect=200)
    assert town.client.get(f"/api/v1/people/{ana.id}").status_code == 404


def test_inbox_preview_and_your_listings(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)["id"]
    ana.post(f"/requests/{r}/messages", {"message": "Sure " + "x" * 300}, 201)
    row = ben.get("/requests")[0]
    assert row["last"]["body"].startswith("Sure") and len(row["last"]["body"]) == 120 and not row["last"]["mine"]
    assert ana.get("/listings/mine")[0]["waiting"] == 1 and ana.get("/listings/mine")[0]["picked"] is None
    ana.post(f"/requests/{r}/accept", expect=200)
    assert ana.get("/listings/mine")[0]["picked"]["name"] == "Ben"


def test_saving_items(town):
    ana, ben = town.person("ana"), town.person("ben")
    lamp, chair, sofa = ana.give(), ana.give("Chair"), ana.give("Sofa")
    for i in (lamp, chair, sofa, lamp):                                         # saving twice is harmless
        ben.call("PUT", f"/saves/{i['id']}", 200)
    assert [i["title"] for i in ben.get("/saves")] == ["Sofa", "Chair", "Desk lamp"] and ben.get(f"/listings/{lamp['id']}")["saved"]
    assert "saved" not in str(town.client.get(f"/api/v1/listings/{lamp['id']}").json()) and ana.get("/saves") == []
    ana.call("PUT", f"/saves/{lamp['id']}", 409)
    ben.call("DELETE", f"/saves/{chair['id']}", 200)
    ana.post(f"/listings/{lamp['id']}/gone", {}, 200)
    ana.call("DELETE", f"/listings/{sofa['id']}", 200)
    assert [(i["title"], i["status"]) for i in ben.get("/saves")] == [("Desk lamp", "collected")]
    set_row(town, "listings", lamp["id"], collected_at=server.now() - timedelta(days=20))
    assert ben.get("/saves") == []
    ben.post(f"/blocks/{ana.id}", expect=200)
    ben.call("PUT", f"/saves/{chair['id']}", 404)


def test_happy_for_it_to_be_donated(town):
    ana, ben = town.person("ana"), town.person("ben")
    yes, no = ana.give("School bag", donate="true"), ana.give("Desk")
    assert [i["id"] for i in town.boss.get("/admin/queue")["donate"]] == [yes["id"]]
    assert ana.get(f"/listings/{yes['id']}")["donate"] is True and ana.get(f"/listings/{no['id']}")["donate"] is False
    assert "donate" not in ben.get(f"/listings/{yes['id']}")      # between the giver and Trenston
    same = {"title": "School bag", "category": "Home and kitchen", "condition": "Good"}
    ana.call("PUT", f"/listings/{yes['id']}", 200, json=same)
    assert ana.get(f"/listings/{yes['id']}")["donate"] is True    # left out means unchanged
    ana.call("PUT", f"/listings/{yes['id']}", 200, json={**same, "donate": False})
    assert town.boss.get("/admin/queue")["donate"] == []


def test_email_about_unread_messages(town, monkeypatch):
    sent = []

    async def fake(to, subject, line, path, optional=False):
        sent.append((to, subject, path, optional))
    monkeypatch.setattr(server, "_send_email", fake)
    monkeypatch.setattr(config, "RESEND_API_KEY", "k")
    monkeypatch.setattr(config, "SENDER_EMAIL", "hi@example.com")
    go = lambda: town.client.portal.call(server.email_unread)
    ana, ben, cai = town.person("ana"), town.person("ben"), town.person("cai")
    lamp = ana.give()
    chat = ben.post(f"/listings/{lamp['id']}/requests", {"message": "Hi, I'd love this"}, 201)["id"]
    go(); assert sent == []                                   # too soon: they may be about to read it
    monkeypatch.setattr(config, "UNREAD_EMAIL_AFTER", -1)
    go(); go()
    assert sent == [("ana@example.com", "Ben sent you a message on Trenston", f"/messages/{chat}", True)]     # once, and never what it says
    ben.post(f"/requests/{chat}/messages", {"message": "Still there?"}, 201)
    go(); assert len(sent) == 1                               # no second email until the chat has been opened
    ana.get(f"/requests/{chat}")
    ana.post(f"/requests/{chat}/messages", {"message": "Sure"}, 201); ben.get(f"/requests/{chat}")
    go(); assert len(sent) == 1
    ben.post(f"/requests/{chat}/messages", {"message": "Thanks"}, 201)
    cai.post(f"/listings/{lamp['id']}/requests", {"message": "Me too please"}, 201)
    go(); assert sent[1:] == [("ana@example.com", "You have unread messages in 2 chats on Trenston", "/messages", True)]
    ana.call("PATCH", "/me", 200, json={"email_updates": False})
    ana.get(f"/requests/{chat}")
    ben.post(f"/requests/{chat}/messages", {"message": "One more"}, 201)
    go(); assert len(sent) == 2                               # turned off


def test_deleting_my_request(town):
    ana, ben = town.person("ana"), town.person("ben")
    w = ben.post("/wanted", {"title": "School bag", "category": "Books and school", "lat": TAGUIG[0], "lng": TAGUIG[1]}, 201)
    assert [x["id"] for x in ben.get("/wanted/mine")] == [w["id"]]
    ana.call("DELETE", f"/wanted/{w['id']}", 404)
    ben.call("DELETE", f"/wanted/{w['id']}", 200)
    assert ben.get("/wanted/mine") == [] and ana.get("/wanted")["items"] == []
    w = ben.post("/wanted", {"title": "School bag", "category": "Books and school", "lat": TAGUIG[0], "lng": TAGUIG[1]}, 201)
    ana.post(f"/admin/posts/wanted/{w['id']}/remove", expect=404)
    town.boss.post(f"/admin/posts/wanted/{w['id']}/remove", expect=200)
    assert ana.get("/wanted")["items"] == []
