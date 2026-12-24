"""Things happening at the same moment. CI runs these on a real database, where the timing is real."""
from concurrent.futures import ThreadPoolExecutor

from conftest import TAGUIG
from test_app import ask


def together(*calls):
    with ThreadPoolExecutor(len(calls)) as pool:
        return [f.result() for f in [pool.submit(c) for c in calls]]


def code(p, path, json=None, method="POST"):
    return lambda: p.c.request(method, "/api/v1" + path, headers=p.h, json=json).status_code


def test_one_item_is_never_promised_twice(town):
    ana, *rest = (town.person(n) for n in ("ana", "ben", "cai", "dee", "eli", "fay"))
    item = ana.give()
    ids = [ask(p, item)["id"] for p in rest]
    got = together(*[code(ana, f"/requests/{r}/accept") for r in ids])
    assert sorted(got) == [200, 409, 409, 409, 409]
    assert [r["status"] for r in ana.get(f"/listings/{item['id']}")["requests"]].count("accepted") == 1


def test_double_taps(town):
    ana, ben = town.person("ana"), town.person("ben")
    item = ana.give()
    got = together(*[code(ben, f"/listings/{item['id']}/requests", {"message": "Hi"})] * 6)
    assert sorted(got) == [201, 409, 409, 409, 409, 409]
    rid = ben.get("/requests")[0]["id"]
    assert len(ben.get(f"/requests/{rid}")["messages"]) == 1
    assert sorted(together(*[code(ben, "/reports", {"kind": "listing", "target_id": item["id"], "reason": "Other"})] * 4)) == [201, 409, 409, 409]
    ana.post(f"/requests/{rid}/accept", expect=200)
    got = together(code(ana, f"/requests/{rid}/collected"), code(ben, f"/requests/{rid}/collected"), code(ana, f"/listings/{item['id']}/gone", {"request_id": rid}))
    assert 500 not in got and ana.get(f"/listings/{item['id']}")["status"] == "collected"
    assert ben.get(f"/requests/{rid}")["status"] == "collected" and ana.get("/me")["given"] == 1


def test_changing_your_mind_at_the_same_moment(town):
    ana, ben = town.person("ana"), town.person("ben")
    for n in range(6):
        item = ana.give(f"Lamp {n}")
        rid = ask(ben, item)["id"]
        together(code(ana, f"/requests/{rid}/accept"), code(ben, f"/requests/{rid}/withdraw"))
        now = (ana.get(f"/listings/{item['id']}")["status"], ben.get(f"/requests/{rid}")["status"])
        assert now in (("reserved", "accepted"), ("available", "withdrawn")), now


def test_removing_while_picking(town):
    ana, ben = town.person("ana"), town.person("ben")
    for n in range(6):
        item = ana.give(f"Lamp {n}")
        rid = ask(ben, item)["id"]
        together(code(ana, f"/requests/{rid}/accept"), code(ana, f"/listings/{item['id']}", method="DELETE"))
        gone = ana.call("GET", f"/listings/{item['id']}").get("detail")
        assert not gone or ben.get(f"/requests/{rid}")["status"] == "closed"


def test_a_new_person_opening_several_pages_at_once(town):
    p = town.person("new", ready=False)
    assert set(together(*[code(p, path, method="GET") for path in ("/me", "/listings", "/me", "/wanted", "/me")])) == {200}
    place = {"place": {"name": "abc", "lat": TAGUIG[0], "lng": TAGUIG[1]}}
    assert set(together(*[code(p, "/me", place, "PATCH")] * 3)) == {200}
