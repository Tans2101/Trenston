import os
import sys
import uuid
from io import BytesIO
from pathlib import Path

os.environ.update(ENVIRONMENT="development", DEV_AUTH="1", ADMIN_EMAILS="boss@example.com")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient
from PIL import Image

import helper
import photos
import server


TAGUIG, MAKATI, CEBU = (14.5243, 121.0792), (14.5503, 121.0327), (10.3167, 123.8907)


def jpeg(**save):
    buf = BytesIO()
    Image.new("RGB", (400, 300), (11, 42, 91)).save(buf, "JPEG", **save)
    return buf.getvalue()


class Person:
    def __init__(self, client, name):
        self.c, self.h, self.id = client, {"Authorization": f"Bearer dev:{name}"}, f"dev_{name}"

    def call(self, method, path, expect=None, **kw):
        r = self.c.request(method, "/api/v1" + path, headers=self.h, **kw)
        if expect is not None:
            assert r.status_code == expect, (r.status_code, r.text)
        return r.json() if r.content else None

    def get(self, p, expect=200): return self.call("GET", p, expect)
    def post(self, p, json=None, expect=None): return self.call("POST", p, expect, json=json)

    def give(self, title="Desk lamp", expect=201, photo=None, at=TAGUIG, **over):
        data = dict(title=title, description="Works fine", category="Home and kitchen", condition="Good", lat=at[0], lng=at[1])
        data.update(over)
        return self.call("POST", "/listings", expect, data=data, files=[("files", ("a.jpg", photo or jpeg(), "image/jpeg"))])


@pytest.fixture
def client(monkeypatch, tmp_path):
    if url := os.environ.get("TEST_MONGO_URL"):     # CI runs the same tests on a real database
        from motor.motor_asyncio import AsyncIOMotorClient
        database = AsyncIOMotorClient(url, tz_aware=True)[f"t_{uuid.uuid4().hex[:12]}"]
    else:
        database = AsyncMongoMockClient(tz_aware=True)["t"]
    monkeypatch.setattr(server, "db", database)
    monkeypatch.setattr(photos, "LOCAL_DIR", tmp_path)
    monkeypatch.setattr(helper, "KEY", "")
    with TestClient(server.app, raise_server_exceptions=False) as c:
        yield c


@pytest.fixture
def town(client):
    def person(name, ready=True, at=TAGUIG):
        p = Person(client, name)
        if ready:
            p.call("PATCH", "/me", 200, json={"place": {"name": "x" * 3, "lat": at[0], "lng": at[1]}})
            p.post("/welcome", {"allowed": True, "rules": True}, 200)
        return p
    return type("Town", (), {"boss": Person(client, "boss"), "person": staticmethod(person), "client": client})
