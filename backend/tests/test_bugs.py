"""Each test here is a bug that was found and fixed. They stay so it can't come back."""
from datetime import timedelta

import pytest

import auth
import config
import safety
import server
from conftest import TAGUIG, jpeg
from test_app import ask, set_row, texts


def row(town, coll, _id):
    out = {}

    async def go():
        out["r"] = await getattr(server.db, coll).find_one({"_id": _id})
    town.client.portal.call(go)
    return out["r"]


def test_can_ask_again_after_plans_fell_through(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)["id"]
    ana.post(f"/requests/{r}/accept", expect=200)
    ana.call("PUT", f"/requests/{r}/pickup", 200, json={"at": (server.now() + timedelta(days=1)).isoformat(), "where": "Mall"})
    ana.post(f"/requests/{r}/release", expect=200)
    assert ask(ben, item)["id"] == r
    assert ben.get(f"/requests/{r}")["pickup"] is None                          # the old pickup doesn't come back with it
    ana.post(f"/requests/{r}/decline", expect=200)
    ask(ben, item, 409)                                                         # but no means no


def test_urgent_report_hides_a_reserved_item_and_the_handover_still_works(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    r = ask(ben, item)["id"]
    ana.post(f"/requests/{r}/accept", expect=200)
    cai.post("/reports", {"kind": "listing", "target_id": item["id"], "reason": "Threats or danger"}, 201)
    assert cai.get("/listings")["items"] == []
    town.boss.post(f"/admin/posts/listing/{item['id']}/approve", expect=200)
    assert ana.get(f"/listings/{item['id']}")["status"] == "reserved"           # still promised to ben
    set_row(town, "listings", item["id"], status="in_review")
    ben.post(f"/requests/{r}/collected", expect=200)
    assert ana.get(f"/listings/{item['id']}")["status"] == "collected"
    cai.get(f"/listings/{item['id']}", 404)                                     # and it doesn't reappear as "gone"


def test_released_while_hidden_does_not_go_back_up(town):
    ana, ben, cai = (town.person(n) for n in ("ana", "ben", "cai"))
    item = ana.give()
    r = ask(ben, item)["id"]
    ana.post(f"/requests/{r}/accept", expect=200)
    cai.post("/reports", {"kind": "listing", "target_id": item["id"], "reason": "Child safety"}, 201)
    ana.post(f"/requests/{r}/release", expect=200)
    assert cai.get("/listings")["items"] == []
    town.boss.post(f"/admin/posts/listing/{item['id']}/approve", expect=200)
    assert ana.get(f"/listings/{item['id']}")["status"] == "available"


@pytest.mark.parametrize("how", ["delete", "ban"])
def test_giver_is_told_when_the_person_they_picked_leaves(town, how):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)["id"]
    ana.post(f"/requests/{r}/accept", expect=200)
    texts(ana)
    ben.call("DELETE", "/me", 200) if how == "delete" else town.boss.post(f"/admin/users/{ben.id}/ban", expect=200)
    assert "back up" in texts(ana)[0] and ana.get(f"/listings/{item['id']}")["status"] == "available"


def test_someone_can_be_reported_again_after_the_first_report_is_closed(town):
    ana, ben = town.person("ana"), town.person("ben")
    r = ask(ben, ana.give())["id"]
    body = {"kind": "conversation", "target_id": r, "reason": "Harassment"}
    ana.post("/reports", body, 201)
    ana.post("/reports", body, 409)
    first = town.boss.get("/admin/queue")["reports"][0]["id"]
    town.boss.post(f"/admin/reports/{first}/close", expect=200)
    ana.post("/reports", body, 201)
    second = town.boss.get("/admin/queue")["reports"][0]["id"]
    town.boss.post(f"/admin/reports/{second}/close", expect=200)
    ana.post("/reports", body, 201)


def test_requests_on_items_that_lapsed_stop_using_up_the_limit(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)["id"]
    set_row(town, "listings", item["id"], expires_at=server.now() - timedelta(days=8))
    town.client.portal.call(server.run_nudges)
    assert ben.get(f"/requests/{r}")["status"] == "closed"
    ana.post(f"/listings/{item['id']}/renew", expect=200)
    ask(ben, item)


def test_email_verified_later_is_picked_up(town, monkeypatch):
    ana = town.person("ana", ready=False)
    ana.call("PATCH", "/me", 200, json={"place": {"name": "abc", "lat": TAGUIG[0], "lng": TAGUIG[1]}})
    set_row(town, "users", ana.id, email_verified=False)

    async def fresh(_):
        return {"email": "new@example.com", "email_verified": True, "name": "Ana"}
    monkeypatch.setattr(auth, "fetch_profile", fresh)
    ana.post("/welcome", {"allowed": True, "rules": True}, 200)
    assert ana.get("/me")["email"] == "new@example.com"


def test_ban_can_be_undone(town):
    ana, ben = town.person("ana"), town.person("ben")
    town.boss.post(f"/admin/users/{ana.id}/ban", expect=200)
    ana.get("/me", 403)
    assert [b["id"] for b in town.boss.get("/admin/overview")["banned"]] == [ana.id]
    ben.post(f"/admin/users/{ana.id}/unban", expect=404)
    town.boss.post(f"/admin/users/{ana.id}/unban", expect=200)
    ana.get("/me")


def test_words_that_only_look_like_prices_or_staff(town):
    for fine in ("PHP 8 programming book", "Learn PHP 7", "Peso Pluma poster"):
        assert safety.listing_problem(fine) is None, fine
    for bad in ("PHP 50", "php 500", "50 pesos", "₱5"):
        assert safety.listing_problem(bad), bad
    ana = town.person("ana")
    for name in ("Trenston Support", "TRENSTON", "Admin"):
        ana.call("PATCH", "/me", 422, json={"name": name})


ODD = ["", " ", "\x00", "\ud800".encode("utf-16", "surrogatepass").decode("utf-16", "replace"), "a" * 5000, "🎁" * 70, "\u202egnp.exe", "<script>alert(1)</script>",
       "$where", "../../etc/passwd", "%00", "\n\n\n", "ا" * 60, "0", "null"]


def test_odd_input_never_crashes_the_server(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    r = ask(ben, item)["id"]
    c, bad = town.client, []

    def hit(who, method, path, **kw):
        res = c.request(method, "/api/v1" + path, headers=who.h if who else {}, **kw)
        if res.status_code >= 500:
            bad.append((method, path, str(kw)[:90], res.status_code))
    for s in ODD:
        hit(None, "GET", "/listings", params={"q": s[:80], "category": s})
        hit(None, "GET", "/wanted", params={"q": s[:80]})
        hit(None, "GET", "/places", params={"q": s[:60]})
        hit(ben, "POST", f"/requests/{r}/messages", json={"message": s})
        hit(ana, "PATCH", "/me", json={"name": s[:60]})
        hit(ana, "POST", "/wanted", json={"title": s, "note": s, "category": "Other", "lat": 1, "lng": 1, "area": s[:100]})
        hit(ana, "POST", "/alerts", json={"words": s[:60], "category": s, "radius": 10, "place": {"name": "abc", "lat": 1, "lng": 1}})
        hit(ana, "PUT", f"/listings/{item['id']}", json={"title": s, "description": s, "category": "Other", "condition": "Good", "contact": s})
        hit(ben, "POST", "/reports", json={"kind": "listing", "target_id": s, "reason": "Other", "details": s})
        hit(ana, "POST", "/listings", data={"title": s, "category": "Other", "condition": "Good", "lat": 1, "lng": 1, "contact": s}, files=[("files", (s[:20] or "x", jpeg(), "image/jpeg"))])
    for n in ("nan", "inf", "-inf", "1e400", "91", "abc", ""):
        for path in ("/listings", "/places/near", f"/listings/{item['id']}"):
            hit(None, "GET", path, params={"lat": n, "lng": n, "radius": 10})
        hit(ana, "POST", "/listings", data={"title": "Lamp", "category": "Other", "condition": "Good", "lat": n, "lng": n}, files=[("files", ("x", jpeg(), "image/jpeg"))])
    ana.post(f"/requests/{r}/accept")
    for t in ("0001-01-01T00:00:00", "9999-12-31T23:59:59Z", "0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-12:00", "2026-13-01", "0", "1e20", "-99999999999"):
        hit(None, "GET", "/listings", params={"before": t})
        hit(ana, "PUT", f"/requests/{r}/pickup", json={"at": t, "where": "Mall"})
    for lat, lng in ((90, 180), (-90, -180), (89.99, 179.99), (0, 0), (0, 180)):
        for path in ("/listings", "/wanted"):
            hit(None, "GET", path, params={"lat": lat, "lng": lng, "radius": 100})
        hit(None, "GET", "/places/near", params={"lat": lat, "lng": lng})
    for raw in (b"", b"{", b"[]", b"null", b'{"message":null}', b"\xff\xfe", b'{"a":' * 3000):
        hit(ben, "POST", f"/requests/{r}/messages", content=raw)
    assert not bad, "\n".join(map(str, bad))
