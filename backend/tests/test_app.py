from datetime import timedelta
from io import BytesIO

import pytest
from PIL import Image

import config
import photos
import safety
import server
from conftest import Person, jpeg


def ask(p, item, expect=201):
    return p.post(f"/listings/{item['id']}/requests", {"message": "Could I have this?"}, expect)


def test_full_handover(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    assert [i["id"] for i in ben.get("/listings")["items"]] == [item["id"]]
    r1, r2 = ask(ben, item), ask(cai, item)
    assert ana.get("/me")["unread"] == 2
    ben.post(f"/requests/{r1['id']}/messages", {"message": "hi"}, 409)          # chat is closed until picked
    ana.post(f"/requests/{r1['id']}/accept", expect=200)
    ana.post(f"/requests/{r2['id']}/accept", expect=409)                        # can't promise it twice
    ben.post(f"/requests/{r1['id']}/messages", {"message": "Friday at 3?"}, 201)
    chat = ana.get(f"/requests/{r1['id']}")
    assert [m["body"] for m in chat["messages"]] == ["Could I have this?", "Friday at 3?"] and chat["can_chat"]
    ben.post(f"/requests/{r1['id']}/collected", expect=200)
    assert ben.get("/listings")["items"] == []
    assert ana.get("/me")["given"] == 1 and ben.get("/me")["received"] == 1
    assert cai.get(f"/requests/{r2['id']}")["status"] == "closed"
    c = town.boss.get("/admin/overview")["communities"][0]
    assert (c["members"], c["posted"], c["collected"]) == (3, 1, 1)


def test_no_show_puts_item_back(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    r1, r2 = ask(ben, item), ask(cai, item)
    ana.post(f"/requests/{r1['id']}/accept", expect=200)
    ana.post(f"/requests/{r1['id']}/release", expect=200)
    ana.post(f"/requests/{r2['id']}/accept", expect=200)
    assert ana.get(f"/listings/{item['id']}")["status"] == "reserved"


def test_other_communities_cannot_see_or_ask(town):
    ana = town.person("ana")
    item = ana.give()
    other = town.boss.post("/admin/communities", {"name": "Condo", "pickup_spots": ["Lobby"]}, 201)
    dan = town.person("dan", join=False)
    dan.get("/listings", 409)
    dan.post("/join", {"code": other["code"], "allowed": True, "rules": True}, 200)
    assert dan.get("/listings")["items"] == []
    dan.get(f"/listings/{item['id']}", 404)
    ask(dan, item, 404)
    dan.post(f"/blocks/{ana.id}", expect=404)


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
    body = dict(title="Kitchen set", description="", category="Other", condition="Good", pickup_spot="Library")
    assert ana.call("PUT", f"/listings/{item['id']}", 200, json=body)["status"] == "in_review"
    town.boss.post(f"/admin/listings/{item['id']}/approve", expect=200)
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
    town.boss.post(f"/admin/listings/{item['id']}/approve", expect=200)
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


def test_joining_needs_code_consent_and_domain(town):
    p = town.person("zoe", join=False)
    p.post("/join", {"code": "WRONG", "allowed": True, "rules": True}, 404)
    p.post("/join", {"code": town.code, "allowed": False, "rules": True}, 422)
    town.boss.call("PUT", f"/admin/communities/{town.id}", 200,
                   json={"name": "Test School", "pickup_spots": ["Main gate"], "email_domains": ["@school.edu"]})
    p.post("/join", {"code": town.code, "allowed": True, "rules": True}, 403)
    town.boss.post(f"/admin/communities/{town.id}/new-code", expect=200)
    p.post("/join", {"code": town.code, "allowed": True, "rules": True}, 404)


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
    items = [ana.give(f"Item {i}") for i in range(16)]
    codes = [ben.call("POST", f"/listings/{i['id']}/requests", json={"message": "hi"}) for i in items]
    assert "detail" in codes[-1] and "id" in codes[0]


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
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/health").status_code == 200


def test_dev_sign_in_is_off_in_production(client, monkeypatch):
    monkeypatch.setattr(config, "DEV_AUTH", False)
    assert client.get("/api/me", headers={"Authorization": "Bearer dev:boss"}).status_code == 401
