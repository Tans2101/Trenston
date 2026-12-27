"""An open marketplace where everything is free."""
from __future__ import annotations

import asyncio
import csv
import html
import io
import logging
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

import auth
import config
import helper
import photos
import places
import safety
import services

log = logging.getLogger("giveaway")
logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)      # it logs full links, and photo links are private

db = AsyncIOMotorClient(config.MONGO_URL, tz_aware=True)[config.MARKET_DB_NAME]
# Versioned, because phones keep old copies of an app for years after the server has moved on.
api = APIRouter(prefix="/api/v1")
_tasks: set[asyncio.Task] = set()

ContactFor = Literal["picked", "members"]
OPEN = ("available", "reserved")          # item is still with the giver
LIVE = ("pending", "accepted")            # request is still going


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


# Control characters break searches and spreadsheets, and direction marks can make text read as something else.
_INVISIBLE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]")


def tidy(value: str) -> str:
    """Collapse stray whitespace but keep line breaks people meant."""
    value = _INVISIBLE.sub("", (value or "").replace("\r", ""))
    value = re.sub(r"[^\S\n]+", " ", value).strip()
    return re.sub(r"\n{3,}", "\n\n", value)


async def ensure_indexes() -> None:
    await db.users.create_index("email")
    await db.listings.create_index([("status", ASCENDING), ("created_at", DESCENDING)])
    await db.listings.create_index([("status", ASCENDING), ("place.lat", ASCENDING), ("place.lng", ASCENDING)])
    await db.listings.create_index([("giver_id", ASCENDING), ("created_at", DESCENDING)])
    await db.wanted.create_index([("status", ASCENDING), ("created_at", DESCENDING)])
    await db.wanted.create_index("user_id")
    await db.alerts.create_index("user_id")
    await db.alerts.create_index([("place.lat", ASCENDING), ("place.lng", ASCENDING)])
    await db.requests.create_index([("listing_id", ASCENDING), ("requester_id", ASCENDING)], unique=True)
    await db.requests.create_index([("requester_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.requests.create_index([("giver_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.requests.create_index([("status", ASCENDING), ("pickup_at", ASCENDING)])
    await db.messages.create_index([("request_id", ASCENDING), ("created_at", ASCENDING)])
    # One open report per person per thing. The first version of this also blocked new reports after the old one was closed.
    if "target_id_1_reporter_id_1" in await db.reports.index_information():
        await db.reports.drop_index("target_id_1_reporter_id_1")
    await db.reports.create_index([("target_id", ASCENDING), ("reporter_id", ASCENDING)], unique=True, name="one_open_report",
                                  partialFilterExpression={"status": "open"})
    await db.reports.create_index([("status", ASCENDING), ("created_at", DESCENDING)])
    await db.blocks.create_index([("blocker_id", ASCENDING), ("blocked_id", ASCENDING)], unique=True)
    await db.blocks.create_index("blocked_id")
    await db.saves.create_index([("user_id", ASCENDING), ("listing_id", ASCENDING)], unique=True)
    await db.saves.create_index("listing_id")
    await db.missed.create_index("about_id")
    await db.updates.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    await db.updates.create_index("created_at", expireAfterSeconds=60 * 86400)
    await db.limits.create_index("expires_at", expireAfterSeconds=0)


# ---------------------------------------------------------------- helpers

async def limit(user_id: str, action: str, most: int, hours: int = 24) -> None:
    """Allow `most` of an action per window, counted atomically."""
    slot = int(now().timestamp() // (hours * 3600))
    key = f"{action}:{user_id}:{slot}"
    row = await db.limits.find_one_and_update(
        {"_id": key}, {"$inc": {"n": 1}, "$setOnInsert": {"expires_at": now() + timedelta(hours=hours + 1)}},
        upsert=True, return_document=ReturnDocument.AFTER)
    if row["n"] > most:
        raise HTTPException(429, "That's a lot in a short time. Please try again later.")


async def _send_email(to: str, subject: str, line: str, path: str, optional: bool = False) -> None:
    link = config.APP_URL + path
    body = (f"<p>{html.escape(line)}</p><p><a href=\"{html.escape(link)}\">Open it on Trenston</a></p>"
            + (f"<p style=\"color:#555\">Don't want these? <a href=\"{html.escape(config.APP_URL)}/account?show=settings\">Turn them off in your settings</a>.</p>" if optional or config.ACTIVITY_EMAILS else ""))
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post("https://api.resend.com/emails", json={
                "from": config.SENDER_EMAIL, "to": [to], "subject": subject, "html": body},
                headers={"Authorization": f"Bearer {config.RESEND_API_KEY}"})
        if r.status_code >= 400:
            log.warning("email refused by Resend: %s", r.status_code)
    except httpx.HTTPError as exc:
        log.warning("email failed: %s", type(exc).__name__)


async def notify(user_id: str, line: str, path: str, email: bool = True, important: bool = False) -> None:
    """Always leaves an update in the inbox. Email is only for what is important, unless activity emails are on."""
    await db.updates.insert_one({"_id": new_id(), "user_id": user_id, "text": line, "path": path, "read": False, "created_at": now()})
    if not ((important or (email and config.ACTIVITY_EMAILS)) and config.RESEND_API_KEY and config.SENDER_EMAIL):
        return
    user = await db.users.find_one({"_id": user_id})
    if user and user.get("email") and (important or user.get("email_updates", True)):
        task = asyncio.create_task(_send_email(user["email"], line, line, path))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)


def has_agreed(user: dict) -> bool:
    return bool(user.get("agreed_at")) and user.get("terms", 1) >= config.TERMS_VERSION


def is_admin(user: dict) -> bool:
    return bool(user.get("email_verified")) and user.get("email") in config.ADMIN_EMAILS


async def signed_in(authorization: Optional[str] = Header(None)) -> dict:
    token = (authorization or "").removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "Please sign in.")
    dev = config.DEV_AUTH and token.startswith("dev:")
    user_id = f"dev_{token[4:]}" if dev else await auth.verify_token(token)
    user = await db.users.find_one({"_id": user_id})
    if user is None:
        profile = ({"email": f"{token[4:]}@example.com", "email_verified": True, "name": token[4:].title()}
                   if dev else await auth.fetch_profile(user_id))
        await db.users.update_one({"_id": user_id}, {"$setOnInsert": {
            **profile, "place": None, "agreed_at": None, "banned": False, "email_updates": True, "created_at": now()}}, upsert=True)
        user = await db.users.find_one({"_id": user_id})
    if user.get("banned"):
        raise HTTPException(403, "This account has been removed for breaking the rules.")
    return user


async def member(user: dict = Depends(signed_in)) -> dict:
    if not has_agreed(user):
        raise HTTPException(409, "Finish setting up your account first.")
    return user


async def visitor(authorization: Optional[str] = Header(None)) -> dict:
    """Anyone can look. Signed-out visitors get an empty person."""
    return await signed_in(authorization) if authorization else {"_id": ""}


async def admin(user: dict = Depends(signed_in)) -> dict:
    if not is_admin(user):
        raise HTTPException(404, "Not found")
    return user


async def hidden_from(user_id: str) -> list[str]:
    """People this person blocked, and people who blocked them."""
    rows = await db.blocks.find({"$or": [{"blocker_id": user_id}, {"blocked_id": user_id}]}).to_list(1000)
    return list({r["blocked_id"] if r["blocker_id"] == user_id else r["blocker_id"] for r in rows})


def short_name(user: Optional[dict]) -> str:
    """First name and last initial. Full names are never shown to other members."""
    parts = ((user or {}).get("name") or "").split()
    if not parts:
        return "Member"
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0]}."


async def people(ids) -> dict[str, dict]:
    ids = list(set(ids))
    known = {u["_id"]: u for u in await db.users.find({"_id": {"$in": ids}}).to_list(len(ids) or 1)}

    async def tally(coll, field: str, extra: dict) -> dict[str, int]:
        rows = await coll.aggregate([{"$match": {field: {"$in": ids}, **extra}},
                                     {"$group": {"_id": f"${field}", "n": {"$sum": 1}}}]).to_list(None)
        return {r["_id"]: r["n"] for r in rows}

    # Only handovers to a member count, so nobody can build a record by marking their own items gone.
    given = await tally(db.requests, "giver_id", {"status": "collected"})
    received = await tally(db.requests, "requester_id", {"status": "collected"})
    missed = await tally(db.missed, "about_id", {})
    return {i: {"id": i, "name": short_name(known.get(i)), "given": given.get(i, 0), "received": received.get(i, 0),
                "missed": missed.get(i, 0), "since": (known.get(i) or {}).get("created_at")} for i in ids}


def public(person: Optional[dict]) -> Optional[dict]:
    """What anyone may see. Received and missed counts are only for a giver deciding who to pick."""
    return person and {k: person[k] for k in ("id", "name", "given", "since")}


def listing_out(row: dict, who: dict[str, dict], spot: Optional[dict] = None) -> dict:
    out = {
        "id": row["_id"], "title": row["title"], "description": row["description"], "category": row["category"],
        "condition": row["condition"], "area": row["place"]["name"], "status": row["status"],
        "photos": [photos.url(k) for k in row["photos"]], "thumb": photos.url(photos.small(row["photos"][0])) if row["photos"] else None,
        "created_at": row["created_at"],
        "expires_at": row["expires_at"], "giver": public(who.get(row["giver_id"])),
        # Whether there is a contact, never the contact itself. That has its own route.
        "contact_for": row.get("contact_for") if row.get("contact") else None,
    }
    if spot:
        out["km"] = max(1, round(places.km(spot["lat"], spot["lng"], row["place"]["lat"], row["place"]["lng"])))
    return out


async def visible_listing(listing_id: str, user: dict) -> dict:
    row = await db.listings.find_one({"_id": listing_id})
    if not row or row["status"] == "removed":
        raise HTTPException(404, "This one has gone.")
    uid = user["_id"]
    if uid and (row["giver_id"] == uid or is_admin(user) or await db.requests.find_one(
            {"listing_id": listing_id, "requester_id": uid, "status": {"$in": ["accepted", "collected"]}})):
        return row
    # Links get shared in group chats. For a while, say it has gone instead of showing an error.
    if (row["status"] == "collected" and not row.get("hidden") and row.get("collected_at", row["updated_at"]) > now() - timedelta(days=config.GONE_DAYS)
            and not (uid and row["giver_id"] in await hidden_from(uid))):
        return row
    if row["status"] not in OPEN or row["expires_at"] < now() or (uid and row["giver_id"] in await hidden_from(uid)):
        raise HTTPException(404, "This one has gone.")
    return row


async def my_listing(listing_id: str, user: dict) -> dict:
    row = await db.listings.find_one({"_id": listing_id, "giver_id": user["_id"], "status": {"$ne": "removed"}})
    if not row:
        raise HTTPException(404, "This one has gone.")
    return row


async def my_request(request_id: str, user: dict, side: str = "either") -> dict:
    row = await db.requests.find_one({"_id": request_id})
    sides = {"giver": ["giver_id"], "requester": ["requester_id"], "either": ["giver_id", "requester_id"]}[side]
    if not row or user["_id"] not in [row[s] for s in sides]:
        raise HTTPException(404, "Conversation not found.")
    return row


async def close_other_requests(listing: dict, keep: Optional[str] = None) -> None:
    """Close what's left and tell those people, so nobody is left waiting for an answer."""
    async for r in db.requests.find({"listing_id": listing["_id"], "status": {"$in": list(LIVE)}, "_id": {"$ne": keep}}):
        done = await db.requests.update_one({"_id": r["_id"], "status": r["status"]}, {"$set": {"status": "closed", "updated_at": now()},
                                                                                       "$addToSet": {"unread": r["requester_id"]}})
        if done.modified_count:     # email only the person who was expecting to collect it
            await notify(r["requester_id"], f"This one has gone: {listing['title']}", f"/messages/{r['_id']}", email=r["status"] == "accepted")


async def leave_requests(user_id: str) -> None:
    """Someone has left. Close what they asked for, put anything promised to them back up, and tell those givers."""
    async for r in db.requests.find({"requester_id": user_id, "status": {"$in": list(LIVE)}}):
        await db.requests.update_one({"_id": r["_id"]}, {"$set": {"status": "closed", "updated_at": now()}})
        if r["status"] == "accepted":
            await db.listings.update_one({"_id": r["listing_id"], "status": "reserved"}, {"$set": {
                "status": "available", "expires_at": now() + timedelta(days=config.LISTING_DAYS)}, "$unset": {"expiry_warned": "", "waiting_nudged": ""}})
            if item := await db.listings.find_one({"_id": r["listing_id"]}):
                await notify(r["giver_id"], f"The person you picked has left, so this is back up: {item['title']}", f"/item/{item['_id']}")


async def hand_over(row: dict, req: Optional[dict] = None) -> None:
    """The item has gone, to a member or to somebody else. Contact details go with it."""
    # One being checked can still be handed over to someone already picked, but it stays out of sight.
    done = await db.listings.update_one({"_id": row["_id"], "status": {"$in": [*OPEN, "in_review"]}}, {
        "$set": {"status": "collected", "collected_at": now(), "updated_at": now(), "hidden": row["status"] == "in_review"}, "$unset": {"contact": "", "contact_for": ""}})
    if not done.modified_count:
        raise HTTPException(409, "This has already changed. Refresh to see the latest.")
    if req:
        await db.requests.update_one({"_id": req["_id"]}, {"$set": {"status": "collected", "updated_at": now()}})
    await close_other_requests(row, keep=req and req["_id"])


async def remove_listing(row: dict) -> None:
    await db.listings.update_one({"_id": row["_id"]}, {"$set": {"status": "removed", "updated_at": now(), "photos": []}, "$unset": {"contact": "", "contact_for": ""}})
    await db.saves.delete_many({"listing_id": row["_id"]})
    await close_other_requests(row)
    await drop_photos(row["_id"], row["photos"])


async def drop_photos(listing_id: str, keys: list[str]) -> None:
    """Delete photos, except any kept as evidence for a report."""
    evidence = {k async for r in db.reports.find({"target_id": listing_id}) for k in (r.get("snapshot") or {}).get("photos", [])}
    for key in keys:
        if key in evidence:
            continue
        try:
            await asyncio.to_thread(photos.delete, key)
        except Exception:
            log.exception("photo delete failed")


# ---------------------------------------------------------------- account and community

async def health():
    if not config.IS_DEV and not services.ready:
        failing = [n for n in services.REQUIRED if services.last.get(n, "waiting") != "ok"]
        return JSONResponse({"status": "starting", "waiting_for": failing}, status_code=503)
    try:
        await db.command("ping")
    except Exception:
        return JSONResponse({"status": "database unavailable"}, status_code=503)
    return {"status": "ok"}


@api.get("/options")
async def options():
    return {"categories": config.CATEGORIES, "conditions": config.CONDITIONS, "report_reasons": config.REPORT_REASONS,
            "max_photos": config.MAX_PHOTOS, "radii": config.RADII, "photo_help": bool(helper.KEY), "api": 1}


class PlaceIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)

    def clean(self) -> dict:
        return places.tidy_place(self.name, self.lat, self.lng)


@api.get("/places")
async def find_places(q: str = Query("", max_length=60)):
    return places.search(q)


@api.get("/places/near")
async def near_place(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180)):
    return places.nearest(lat, lng)


@api.get("/me")
async def me(user: dict = Depends(signed_in)):
    uid = user["_id"]
    unread = await db.requests.find({"$or": [{"giver_id": uid}, {"requester_id": uid}]}, {"unread": 1}).to_list(500)
    return {
        "id": uid, "name": user.get("name") or "", "shown_as": short_name(user), "email": user.get("email"),
        "email_updates": user.get("email_updates", True), "activity_emails": config.ACTIVITY_EMAILS, "is_admin": is_admin(user),
        "since": user.get("created_at"), "ready": has_agreed(user), "returning": bool(user.get("agreed_at")), "place": user.get("place"),
        # News about a conversation already shows as an unread conversation.
        "updates": await db.updates.count_documents({"user_id": uid, "read": False, "path": {"$not": re.compile("^/messages/")}}),
        "unread": sum(1 for r in unread if uid in (r.get("unread") or [])),
        "given": await db.requests.count_documents({"giver_id": uid, "status": "collected"}),
        "received": await db.requests.count_documents({"requester_id": uid, "status": "collected"}),
    }


class MeIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    email_updates: Optional[bool] = None
    place: Optional[PlaceIn] = None


@api.patch("/me")
async def update_me(body: MeIn, user: dict = Depends(signed_in)):
    changes = body.model_dump(exclude_none=True, exclude={"place"})
    if body.place:
        changes["place"] = body.place.clean()
    if "name" in changes:
        changes["name"] = tidy(changes["name"]).replace("\n", " ")
        if not changes["name"]:
            raise HTTPException(422, "Add your name.")
        if safety.listing_problem(changes["name"]):
            raise HTTPException(422, "Use a name, not contact details.")
        if safety.looks_like_staff(changes["name"]) and not is_admin(user):
            raise HTTPException(422, "Use your own name. That one could be mistaken for our team.")
    if changes:
        await db.users.update_one({"_id": user["_id"]}, {"$set": changes})
    return await me({**user, **changes})


@api.delete("/me")
async def delete_me(user: dict = Depends(signed_in)):
    """Remove items and photos, blank the messages, then delete the sign-in itself."""
    uid = user["_id"]
    if not (config.DEV_AUTH and uid.startswith("dev_")) and not await auth.delete_account(uid):
        raise HTTPException(503, "Could not delete your account right now. Nothing was changed. Try again in a minute.")
    async for row in db.listings.find({"giver_id": uid, "status": {"$ne": "removed"}}):
        await remove_listing(row)
    await leave_requests(uid)
    await db.listings.update_many({"giver_id": uid}, {"$set": {"title": "Removed item", "description": ""}})
    await db.messages.update_many({"sender_id": uid}, {"$set": {"body": "Message deleted"}})
    await db.blocks.delete_many({"$or": [{"blocker_id": uid}, {"blocked_id": uid}]})
    await db.requests.update_many({"requester_id": uid}, {"$set": {"message": "Message deleted"}, "$unset": {"thanks": ""}})
    for coll in (db.wanted, db.alerts, db.updates, db.saves):
        await coll.delete_many({"user_id": uid})
    await db.users.delete_one({"_id": uid})
    return {"ok": True}


class WelcomeIn(BaseModel):
    allowed: bool = False   # 18 or older
    rules: bool = False


@api.post("/welcome")
async def welcome(body: WelcomeIn, user: dict = Depends(signed_in)):
    if not (body.allowed and body.rules):
        raise HTTPException(422, "Please confirm both boxes to continue.")
    if not user.get("email_verified"):      # they may have confirmed it since they first signed in
        fresh = await auth.fetch_profile(user["_id"])
        user = {**user, "email": fresh["email"], "email_verified": fresh["email_verified"]}
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"email": user["email"], "email_verified": user["email_verified"]}})
    if not user.get("email_verified"):
        raise HTTPException(403, "Verify your email address first, then try again.")
    if not (user.get("name") and user.get("place")):
        raise HTTPException(422, "Add your name and where you are first.")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"agreed_at": now(), "terms": config.TERMS_VERSION}})
    return {"ok": True}


@api.get("/me/data")
async def my_data(user: dict = Depends(signed_in)):
    """Everything kept about this person, for them to download."""
    uid = user["_id"]

    async def rows(coll, where: dict, *drop: str) -> list[dict]:
        return [{k: v for k, v in r.items() if k not in ("_id", *drop)} async for r in coll.find(where)]
    return {
        "account": {k: user.get(k) for k in ("name", "email", "place", "email_updates", "created_at", "agreed_at")},
        "items": await rows(db.listings, {"giver_id": uid}, "giver_id", "photos"),
        "requests": await rows(db.requests, {"requester_id": uid}, "requester_id", "giver_id", "unread"),
        "messages": await rows(db.messages, {"sender_id": uid}, "sender_id"),
        "wanted": await rows(db.wanted, {"user_id": uid}, "user_id"),
        "alerts": await rows(db.alerts, {"user_id": uid}, "user_id"),
        "saved": await rows(db.saves, {"user_id": uid}, "user_id"),
    }


@api.get("/updates")
async def updates(user: dict = Depends(member)):
    rows = await db.updates.find({"user_id": user["_id"]}).sort("created_at", -1).to_list(60)
    await db.updates.update_many({"user_id": user["_id"], "read": False}, {"$set": {"read": True}})
    return [{"id": r["_id"], "text": r["text"], "path": r["path"], "new": not r["read"], "created_at": r["created_at"]} for r in rows]


# ---------------------------------------------------------------- items

def word_search(q: str, *fields: str) -> list[dict]:
    out = []
    for word in tidy(q).split()[:6]:
        pattern = {"$regex": re.escape(word), "$options": "i"}
        out.append({"$or": [{f: pattern} for f in fields]})
    return out


async def page_near(coll, where: dict, spot: Optional[dict], radius: Optional[int], before: Optional[datetime], size: int = 24):
    """Newest first, kept to a circle around the person when they've chosen a place."""
    if before:
        try:
            where["created_at"] = {"$lt": before.astimezone(timezone.utc) if before.tzinfo else before.replace(tzinfo=timezone.utc)}
        except OverflowError:
            raise HTTPException(422, "That date is out of range.")
    if spot and radius:
        where.update(places.box(spot["lat"], spot["lng"], radius))
    rows: list[dict] = []
    async for r in coll.find(where).sort("created_at", -1).limit(2000):
        # Points are blurred, so allow that much slack at the edge.
        if spot and radius and places.km(spot["lat"], spot["lng"], r["place"]["lat"], r["place"]["lng"]) > radius + 1:
            continue
        rows.append(r)
        if len(rows) > size:
            break
    return rows[:size], len(rows) > size


def spot_of(lat: Optional[float], lng: Optional[float]) -> Optional[dict]:
    return {"lat": lat, "lng": lng} if lat is not None and lng is not None else None


@api.get("/listings")
async def browse(q: str = Query("", max_length=80), category: str = "", before: Optional[datetime] = None,
                 lat: Optional[float] = Query(None, ge=-90, le=90), lng: Optional[float] = Query(None, ge=-180, le=180),
                 radius: Optional[int] = Query(None, ge=1, le=500), user: dict = Depends(visitor)):
    where: dict = {"status": {"$in": list(OPEN)}, "expires_at": {"$gt": now()}}
    if hidden := await hidden_from(user["_id"]) if user["_id"] else []:
        where["giver_id"] = {"$nin": hidden}
    if category:
        where["category"] = category
    if words := word_search(q, "title", "description"):
        where["$and"] = words
    spot = spot_of(lat, lng)
    rows, more = await page_near(db.listings, where, spot, radius, before)
    who = await people([r["giver_id"] for r in rows])
    return {"items": [listing_out(r, who, spot) for r in rows], "more": more}


@api.get("/items.xml")
async def item_sitemap():
    """Items that are up now, for search engines."""
    rows = await db.listings.find({"status": "available", "expires_at": {"$gt": now()}}, {"updated_at": 1}).sort("created_at", -1).to_list(5000)
    urls = "".join(f"<url><loc>https://www.trenston.com/item/{r['_id']}</loc><lastmod>{r['updated_at']:%Y-%m-%d}</lastmod></url>" for r in rows)
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>', media_type="application/xml")


@api.get("/totals")
async def totals():
    """Real numbers only. The site leaves this out until there is something to show."""
    done = {"status": "collected"}
    by = await db.listings.aggregate([{"$match": done}, {"$group": {"_id": "$category", "n": {"$sum": 1}}}]).to_list(None)
    return {"collected": await db.listings.count_documents(done), "givers": len(await db.listings.distinct("giver_id", done)),
            "places": len(await db.listings.distinct("place.name", done)),
            "categories": sorted(({"name": b["_id"], "n": b["n"]} for b in by), key=lambda b: -b["n"])}


@api.get("/listings/mine")
async def my_listings(user: dict = Depends(member)):
    rows = await db.listings.find({"giver_id": user["_id"], "status": {"$ne": "removed"}}).sort("created_at", -1).to_list(100)
    waiting = await db.requests.aggregate([
        {"$match": {"giver_id": user["_id"], "status": "pending"}},
        {"$group": {"_id": "$listing_id", "n": {"$sum": 1}}}]).to_list(None)
    counts = {w["_id"]: w["n"] for w in waiting}
    who = await people([user["_id"]])
    picked = {r["listing_id"]: r for r in await db.requests.find({"giver_id": user["_id"], "status": "accepted"}).to_list(200)}
    names = await people([r["requester_id"] for r in picked.values()])

    def chosen(listing_id: str) -> Optional[dict]:
        r = picked.get(listing_id)
        return r and {"request_id": r["_id"], "name": names[r["requester_id"]]["name"], "pickup_at": r.get("pickup_at")}
    return [{**listing_out(r, who), "waiting": counts.get(r["_id"], 0), "picked": chosen(r["_id"]), "gone_at": r.get("collected_at")} for r in rows]


@api.get("/saves")
async def saved_items(user: dict = Depends(member)):
    """Items someone kept for later, newest first. Ones that have gone say so for a while, then drop off."""
    uid = user["_id"]
    order = [s["listing_id"] for s in await db.saves.find({"user_id": uid}).sort("created_at", -1).to_list(config.MAX_SAVED)]
    recent = now() - timedelta(days=config.GONE_DAYS)
    rows = {r["_id"]: r for r in await db.listings.find({"_id": {"$in": order}, "giver_id": {"$nin": await hidden_from(uid)}, "$or": [
        {"status": {"$in": list(OPEN)}, "expires_at": {"$gt": now()}},
        {"status": "collected", "hidden": {"$ne": True}, "collected_at": {"$gt": recent}}]}).to_list(config.MAX_SAVED)}
    who = await people([r["giver_id"] for r in rows.values()])
    return [listing_out(rows[i], who) for i in order if i in rows]


@api.put("/saves/{listing_id}")
async def save_item(listing_id: str, user: dict = Depends(member)):
    row = await visible_listing(listing_id, user)
    if row["giver_id"] == user["_id"]:
        raise HTTPException(409, "This is your own item.")
    if await db.saves.count_documents({"user_id": user["_id"]}) >= config.MAX_SAVED:
        raise HTTPException(409, f"You can save up to {config.MAX_SAVED} items. Remove some first.")
    await db.saves.update_one({"user_id": user["_id"], "listing_id": listing_id}, {"$setOnInsert": {"_id": new_id(), "created_at": now()}}, upsert=True)
    return {"saved": True}


@api.delete("/saves/{listing_id}")
async def unsave_item(listing_id: str, user: dict = Depends(member)):
    await db.saves.delete_one({"user_id": user["_id"], "listing_id": listing_id})
    return {"saved": False}


@api.get("/people/{person_id}")
async def profile(person_id: str, user: dict = Depends(visitor)):
    """A member's public page: who they are here, and what they're giving away now."""
    row = await db.users.find_one({"_id": person_id})
    uid = user["_id"]
    if not row or not row.get("agreed_at") or row.get("banned") or (uid and person_id in await hidden_from(uid)):
        raise HTTPException(404, "This person isn't here any more.")
    who = await people([person_id])
    items = await db.listings.find({"giver_id": person_id, "status": {"$in": list(OPEN)}, "expires_at": {"$gt": now()}}).sort("created_at", -1).to_list(60)
    return {**public(who[person_id]), "area": (row.get("place") or {}).get("name", ""), "me": person_id == uid,
            "items": [listing_out(i, who) for i in items]}


async def read_photos(files: list[UploadFile]) -> list[bytes]:
    out = []
    for f in files:
        data = await f.read(config.MAX_PHOTO_BYTES + 1)
        if len(data) > config.MAX_PHOTO_BYTES:
            raise HTTPException(413, "One of the photos is too large. Keep each under 12 MB.")
        try:
            out.append(await asyncio.to_thread(photos.clean, data))
        except photos.BadPhoto as exc:
            raise HTTPException(422, str(exc))
    return out


def check_item(title: str, description: str, category: str, condition: str) -> tuple[str, str]:
    title, description = tidy(title).replace("\n", " "), tidy(description)
    if not 3 <= len(title) <= 80:
        raise HTTPException(422, "Give the item a title between 3 and 80 characters.")
    if len(description) > 1000:
        raise HTTPException(422, "Keep the description under 1,000 characters.")
    if category not in config.CATEGORIES or condition not in config.CONDITIONS:
        raise HTTPException(422, "Choose a category and condition from the list.")
    if problem := safety.listing_problem(title, description):
        raise HTTPException(422, problem)
    return title, description


def check_contact(contact: str) -> str:
    contact = tidy(contact).replace("\n", " ")
    if contact and not 3 <= len(contact) <= 80:
        raise HTTPException(422, "Keep contact details between 3 and 80 characters.")
    if safety.asks_for_money(contact):
        raise HTTPException(422, "Everything here is free. Take out any price or payment details.")
    return contact


async def save_photos(cleaned: list[bytes]) -> list[str]:
    try:
        return [await asyncio.to_thread(photos.save, data) for data in cleaned]
    except Exception:
        log.exception("photo upload failed")
        raise HTTPException(503, "Photos can't be saved right now. Try again in a minute.")


async def announce(row: dict) -> None:
    """Tell people whose alert matches an item that has just gone live."""
    await db.listings.update_one({"_id": row["_id"]}, {"$set": {"announced": True}})
    skip = {row["giver_id"], *await hidden_from(row["giver_id"])}
    text = f"{row['title']} {row['description']}".lower()
    spot = row["place"]
    async for a in db.alerts.find(places.box(spot["lat"], spot["lng"], max(config.RADII) + 1)):
        if (a["user_id"] in skip or (a["category"] and a["category"] != row["category"])
                or not all(w in text for w in a["words"].lower().split())
                or places.km(spot["lat"], spot["lng"], a["place"]["lat"], a["place"]["lng"]) > a["radius"] + 1):
            continue
        skip.add(a["user_id"])      # one update per person, however many alerts match
        await notify(a["user_id"], f"Just listed near you: {row['title']}", f"/item/{row['_id']}")


@api.post("/listings/draft")
async def draft_from_photo(file: UploadFile = File(...), user: dict = Depends(member)):
    """Fill in the form from the first photo. The person always checks it before posting."""
    await limit(user["_id"], "draft", 25)
    seen = await helper.look(await read_photos([file]))
    if not seen or not seen["allowed"]:
        return {"draft": None, "allowed": seen is None or seen["allowed"]}
    return {"draft": {k: seen[k] for k in ("title", "description", "category", "condition")}, "allowed": True}


@api.post("/listings", status_code=201)
async def create_listing(title: str = Form(...), description: str = Form(""), category: str = Form(...),
                         condition: str = Form(...), lat: float = Form(..., ge=-90, le=90), lng: float = Form(..., ge=-180, le=180),
                         area: str = Form("", max_length=120), wanted_id: str = Form(""), contact: str = Form(""),
                         contact_for: ContactFor = Form("picked"), donate: bool = Form(False), files: list[UploadFile] = File(...), user: dict = Depends(member)):
    title, description = check_item(title, description, category, condition)
    contact = check_contact(contact)
    if not 1 <= len(files) <= config.MAX_PHOTOS:
        raise HTTPException(422, f"Add between 1 and {config.MAX_PHOTOS} photos.")
    await limit(user["_id"], "post", 20)
    cleaned = await read_photos(files)
    seen = await helper.look(cleaned, f"{title}\n{description}")
    held = safety.needs_review(title, description) or bool(seen and not seen["allowed"])
    keys = await save_photos(cleaned)
    row = {"_id": new_id(), "giver_id": user["_id"], "title": title, "description": description, "category": category,
           "condition": condition, "place": places.tidy_place(area, lat, lng), "photos": keys,
           "status": "in_review" if held else "available", "cleared": False, "created_at": now(), "updated_at": now(),
           "expires_at": now() + timedelta(days=config.LISTING_DAYS), "donate": donate, **({"contact": contact, "contact_for": contact_for} if contact else {})}
    await db.listings.insert_one(row)
    if not held:
        await announce(row)
        want = wanted_id and await db.wanted.find_one({"_id": wanted_id, "status": "open"})
        if want and want["user_id"] != user["_id"] and want["user_id"] not in await hidden_from(user["_id"]):
            await notify(want["user_id"], f"{short_name(user)} has offered something you asked for: {title}", f"/item/{row['_id']}")
    return listing_out(row, await people([user["_id"]]))


@api.get("/listings/{listing_id}")
async def get_listing(listing_id: str, lat: Optional[float] = Query(None, ge=-90, le=90),
                      lng: Optional[float] = Query(None, ge=-180, le=180), user: dict = Depends(visitor)):
    row = await visible_listing(listing_id, user)
    out = listing_out(row, await people([row["giver_id"]]), spot_of(lat, lng))
    out["mine"] = row["giver_id"] == user["_id"]
    if out["mine"]:
        out["place"], out["contact"], out["donate"] = row["place"], row.get("contact", ""), bool(row.get("donate"))
        reqs = await db.requests.find({"listing_id": listing_id}).sort("created_at", 1).to_list(200)
        who = await people([r["requester_id"] for r in reqs])
        out["requests"] = [{"id": r["_id"], "status": r["status"], "message": r["message"], "created_at": r["created_at"],
                            "person": who[r["requester_id"]]} for r in reqs]
    elif user["_id"]:
        r = await db.requests.find_one({"listing_id": listing_id, "requester_id": user["_id"]})
        out["my_request"] = r and {"id": r["_id"], "status": r["status"]}
        out["saved"] = bool(await db.saves.find_one({"user_id": user["_id"], "listing_id": listing_id}))
    return out


class ListingIn(BaseModel):
    title: str
    description: str = ""
    category: str
    condition: str
    contact: Optional[str] = None       # left out means unchanged
    contact_for: ContactFor = "picked"
    donate: Optional[bool] = None       # left out means unchanged


@api.put("/listings/{listing_id}")
async def edit_listing(listing_id: str, body: ListingIn, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] not in ("available", "in_review"):
        raise HTTPException(409, "You can't edit an item once someone has been picked.")
    title, description = check_item(body.title, body.description, body.category, body.condition)
    changed = (title, description) != (row["title"], row["description"])
    # An edit can't be used to slip past review, or to escape a review already under way.
    status = "in_review" if row["status"] == "in_review" or (changed and safety.needs_review(title, description)) else row["status"]
    changes: dict = {"$set": {"title": title, "description": description, "category": body.category, "condition": body.condition,
                              "status": status, "updated_at": now()}}
    if body.donate is not None:
        changes["$set"]["donate"] = body.donate
    if body.contact is not None:
        if contact := check_contact(body.contact):
            changes["$set"].update(contact=contact, contact_for=body.contact_for)
        else:
            changes["$unset"] = {"contact": "", "contact_for": ""}
    done = await db.listings.find_one_and_update(
        {"_id": listing_id, "status": row["status"]}, changes,
        return_document=ReturnDocument.AFTER)
    if not done:
        raise HTTPException(409, "This item just changed. Refresh and try again.")
    return listing_out(done, await people([user["_id"]]))


@api.get("/listings/{listing_id}/contact")
async def listing_contact(listing_id: str, user: dict = Depends(member)):
    """Contact details, only for the people the giver chose. Limited, so nobody can collect them in bulk."""
    row = await visible_listing(listing_id, user)
    uid = user["_id"]
    chosen = await db.requests.find_one({"listing_id": listing_id, "requester_id": uid, "status": "accepted"})
    if not row.get("contact") or not (chosen or row["giver_id"] == uid or (row["contact_for"] == "members" and row["status"] == "available")):
        raise HTTPException(404, "There are no contact details to show.")
    await limit(uid, "contact", 20)
    return {"contact": row["contact"]}


class GoneIn(BaseModel):
    request_id: Optional[str] = None    # who has it, if they asked here


@api.post("/listings/{listing_id}/gone")
async def mark_gone(listing_id: str, body: GoneIn, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] not in OPEN:
        raise HTTPException(409, "This item isn't up at the moment.")
    req = None
    if body.request_id:
        req = await db.requests.find_one({"_id": body.request_id, "listing_id": listing_id, "status": {"$in": list(LIVE)}})
        if not req:
            raise HTTPException(409, "That person is no longer asking for this item.")
    await hand_over(row, req)
    if req:
        await db.requests.update_one({"_id": req["_id"]}, {"$addToSet": {"unread": req["requester_id"]}})
        await notify(req["requester_id"], f"{short_name(user)} says you have it now: {row['title']}", f"/messages/{req['_id']}")
    return {"ok": True}


@api.post("/listings/{listing_id}/photos")
async def add_photos(listing_id: str, files: list[UploadFile] = File(...), user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] not in ("available", "in_review"):
        raise HTTPException(409, "You can't edit an item once someone has been picked.")
    if len(row["photos"]) + len(files) > config.MAX_PHOTOS:
        raise HTTPException(422, f"You can add up to {config.MAX_PHOTOS} photos.")
    await limit(user["_id"], "photos", 40)
    cleaned = await read_photos(files)
    seen = await helper.look(cleaned, row["title"])
    changes: dict = {"$push": {"photos": {"$each": await save_photos(cleaned)}}, "$set": {"updated_at": now()}}
    if seen and not seen["allowed"]:
        changes["$set"]["status"] = "in_review"
    done = await db.listings.find_one_and_update({"_id": listing_id, "status": row["status"]}, changes, return_document=ReturnDocument.AFTER)
    if not done:
        raise HTTPException(409, "This item just changed. Refresh and try again.")
    return {"photos": [photos.url(k) for k in done["photos"]]}


@api.delete("/listings/{listing_id}/photos/{index}")
async def remove_photo(listing_id: str, index: int, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] not in ("available", "in_review"):
        raise HTTPException(409, "You can't edit an item once someone has been picked.")
    if not 0 <= index < len(row["photos"]):
        raise HTTPException(404, "Photo not found.")
    if len(row["photos"]) == 1:
        raise HTTPException(409, "Keep at least one photo. Add another first.")
    key = row["photos"][index]
    await db.listings.update_one({"_id": listing_id}, {"$pull": {"photos": key}, "$set": {"updated_at": now()}})
    await drop_photos(listing_id, [key])
    return {"photos": [photos.url(k) for k in row["photos"] if k != key]}


@api.post("/listings/{listing_id}/renew")
async def renew_listing(listing_id: str, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] != "available":
        raise HTTPException(409, "Only available items can be renewed.")
    await db.listings.update_one({"_id": listing_id}, {"$set": {"expires_at": now() + timedelta(days=config.LISTING_DAYS)},
                                                          "$unset": {"expiry_warned": "", "lapsed": "", "waiting_nudged": ""}})
    return {"ok": True}


@api.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] == "collected":
        raise HTTPException(409, "This item was already collected.")
    await remove_listing(row)
    return {"ok": True}


# ---------------------------------------------------------------- wanted posts and alerts

class WantedIn(BaseModel):
    title: str = Field(min_length=3, max_length=80)
    note: str = Field("", max_length=400)
    category: str
    area: str = Field("", max_length=120)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


def wanted_out(r: dict, who: dict, uid: str, spot: Optional[dict] = None) -> dict:
    out = {"id": r["_id"], "title": r["title"], "note": r["note"], "category": r["category"], "area": r["place"]["name"],
           "status": r["status"], "created_at": r["created_at"], "person": public(who.get(r["user_id"])), "mine": r["user_id"] == uid}
    if spot:
        out["km"] = max(1, round(places.km(spot["lat"], spot["lng"], r["place"]["lat"], r["place"]["lng"])))
    return out


@api.get("/wanted")
async def wanted_posts(q: str = Query("", max_length=80), before: Optional[datetime] = None,
                       lat: Optional[float] = Query(None, ge=-90, le=90), lng: Optional[float] = Query(None, ge=-180, le=180),
                       radius: Optional[int] = Query(None, ge=1, le=500), user: dict = Depends(visitor)):
    uid = user["_id"]
    where: dict = {"status": "open", "expires_at": {"$gt": now()}, "user_id": {"$nin": await hidden_from(uid) if uid else []}}
    if words := word_search(q, "title", "note"):
        where["$and"] = words
    spot = spot_of(lat, lng)
    rows, more = await page_near(db.wanted, where, spot, radius, before)
    who = await people([r["user_id"] for r in rows])
    return {"items": [wanted_out(r, who, uid, spot) for r in rows], "more": more}


@api.get("/wanted/mine")
async def my_wanted(user: dict = Depends(member)):
    rows = await db.wanted.find({"user_id": user["_id"], "status": {"$in": ["open", "in_review"]}}).sort("created_at", -1).to_list(50)
    return [wanted_out(r, {}, user["_id"]) for r in rows]


@api.get("/wanted/{wanted_id}")
async def one_wanted(wanted_id: str, user: dict = Depends(member)):
    r = await db.wanted.find_one({"_id": wanted_id, "status": "open"})
    if not r or r["user_id"] in await hidden_from(user["_id"]):
        raise HTTPException(404, "This post is no longer here.")
    return wanted_out(r, await people([r["user_id"]]), user["_id"])


@api.post("/wanted", status_code=201)
async def post_wanted(body: WantedIn, user: dict = Depends(member)):
    title, note = tidy(body.title).replace("\n", " "), tidy(body.note)
    if len(title) < 3:
        raise HTTPException(422, "Say what you're looking for.")
    if body.category not in config.CATEGORIES:
        raise HTTPException(422, "Choose a category from the list.")
    if problem := safety.listing_problem(title, note):
        raise HTTPException(422, problem)
    await limit(user["_id"], "wanted", 5)
    row = {"_id": new_id(), "user_id": user["_id"], "title": title, "note": note, "category": body.category,
           "place": places.tidy_place(body.area, body.lat, body.lng), "cleared": False, "created_at": now(),
           "status": "in_review" if safety.needs_review(title, note) else "open",
           "expires_at": now() + timedelta(days=config.WANTED_DAYS)}
    await db.wanted.insert_one(row)
    return wanted_out(row, {}, user["_id"])


@api.delete("/wanted/{wanted_id}")
async def close_wanted(wanted_id: str, user: dict = Depends(member)):
    done = await db.wanted.update_one({"_id": wanted_id, "user_id": user["_id"], "status": {"$ne": "removed"}}, {"$set": {"status": "closed"}})
    if not done.matched_count:
        raise HTTPException(404, "This post is no longer here.")
    return {"ok": True}


class AlertIn(BaseModel):
    words: str = Field("", max_length=60)
    category: str = ""
    radius: int
    place: PlaceIn


@api.get("/alerts")
async def alerts(user: dict = Depends(member)):
    return [{"id": a["_id"], "words": a["words"], "category": a["category"], "radius": a["radius"], "area": a["place"]["name"]}
            async for a in db.alerts.find({"user_id": user["_id"]}).sort("created_at", -1)]


@api.post("/alerts", status_code=201)
async def add_alert(body: AlertIn, user: dict = Depends(member)):
    words = " ".join(body.words.split())
    if not words and not body.category:
        raise HTTPException(422, "Search for something or choose a category first.")
    if body.category and body.category not in config.CATEGORIES or body.radius not in config.RADII:
        raise HTTPException(422, "Choose a category and distance from the list.")
    row = {"user_id": user["_id"], "words": words, "category": body.category, "radius": body.radius, "place": body.place.clean()}
    if await db.alerts.find_one({"user_id": user["_id"], "words": words, "category": body.category}):
        raise HTTPException(409, "You already have this alert.")
    if await db.alerts.count_documents({"user_id": user["_id"]}) >= config.MAX_ALERTS:
        raise HTTPException(409, f"You can have up to {config.MAX_ALERTS} alerts. Remove one first.")
    await db.alerts.insert_one({"_id": new_id(), **row, "created_at": now()})
    return {"ok": True}


@api.delete("/alerts/{alert_id}")
async def remove_alert(alert_id: str, user: dict = Depends(member)):
    await db.alerts.delete_one({"_id": alert_id, "user_id": user["_id"]})
    return {"ok": True}


# ---------------------------------------------------------------- requests and chat

class Words(BaseModel):
    message: str = Field(min_length=1, max_length=1000)

    @field_validator("message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not tidy(v):
            raise ValueError("Write a message first.")
        return tidy(v)


async def add_message(req: dict, sender: str, body: str) -> dict:
    other = req["giver_id"] if sender == req["requester_id"] else req["requester_id"]
    msg = {"_id": new_id(), "request_id": req["_id"], "sender_id": sender, "body": body, "created_at": now()}
    await db.messages.insert_one(msg)
    await db.requests.update_one({"_id": req["_id"]}, {"$set": {"updated_at": msg["created_at"]}, "$addToSet": {"unread": other}})
    return msg


@api.post("/listings/{listing_id}/requests", status_code=201)
async def ask_for_item(listing_id: str, body: Words, user: dict = Depends(member)):
    row = await visible_listing(listing_id, user)
    uid = user["_id"]
    if row["giver_id"] == uid:
        raise HTTPException(409, "This is your own item.")
    if row["status"] != "available":
        raise HTTPException(409, "Someone has already been picked for this item.")
    if await db.requests.count_documents({"requester_id": uid, "status": "pending"}) >= config.MAX_OPEN_ASKS:
        raise HTTPException(409, f"You have {config.MAX_OPEN_ASKS} requests waiting. Wait for an answer or withdraw one first.")
    await limit(uid, "ask", 20)
    old = await db.requests.find_one({"listing_id": listing_id, "requester_id": uid})
    if old and old["status"] not in ("withdrawn", "released", "closed"):
        raise HTTPException(409, "You've already asked for this item.")
    fresh = {"message": body.message, "status": "pending", "unread": [row["giver_id"]], "emailed": [], "updated_at": now(), "created_at": now()}
    if old:
        # Start clean: nothing about an earlier pickup carries over.
        stale = {k: "" for k in ("pickup_at", "pickup_where", "pickup_by", "reminded", "asked_done", "asked_stale", "asked_giver")}
        await db.requests.update_one({"_id": old["_id"]}, {"$set": fresh, "$unset": stale})
        req = {k: v for k, v in {**old, **fresh}.items() if k not in stale}
    else:
        req = {"_id": new_id(), "listing_id": listing_id, "giver_id": row["giver_id"], "requester_id": uid, **fresh}
        try:
            await db.requests.insert_one(req)
        except DuplicateKeyError:
            raise HTTPException(409, "You've already asked for this item.")
    await add_message(req, uid, body.message)
    await notify(row["giver_id"], f"{short_name(user)} asked about: {row['title']}", f"/messages/{req['_id']}")
    return {"id": req["_id"], "status": "pending"}


async def request_out(req: dict, uid: str, listing: Optional[dict], who: dict) -> dict:
    other = req["requester_id"] if uid == req["giver_id"] else req["giver_id"]
    return {"id": req["_id"], "status": req["status"], "i_am": "giver" if uid == req["giver_id"] else "requester",
            "person": who.get(other) if uid == req["giver_id"] else public(who.get(other)), "unread": uid in (req.get("unread") or []), "updated_at": req["updated_at"],
            "pickup": {"at": req["pickup_at"], "where": req["pickup_where"], "mine": req.get("pickup_by") == uid} if req.get("pickup_at") else None,
            "listing": listing and {"id": listing["_id"], "title": listing["title"], "status": listing["status"],
                                    "area": listing["place"]["name"],
                                    "photo": photos.url(photos.small(listing["photos"][0])) if listing["photos"] else None}}


async def must_wait(req: dict, uid: str) -> bool:
    """Someone asking can send a few messages, then waits for a reply, so givers aren't flooded."""
    if req["status"] != "pending" or uid != req["requester_id"]:
        return False
    sent = await db.messages.find({"request_id": req["_id"], "created_at": {"$gte": req["created_at"]}}, {"sender_id": 1}).to_list(50)
    return len(sent) >= config.MAX_UNANSWERED and all(m["sender_id"] == uid for m in sent)


@api.get("/requests")
async def conversations(user: dict = Depends(member)):
    uid = user["_id"]
    rows = await db.requests.find({"$or": [{"giver_id": uid}, {"requester_id": uid}]}).sort("updated_at", -1).to_list(100)
    items = {x["_id"]: x for x in await db.listings.find({"_id": {"$in": [r["listing_id"] for r in rows]}}).to_list(100)}
    who = await people([i for r in rows for i in (r["giver_id"], r["requester_id"])])
    last = {m["_id"]: m async for m in db.messages.aggregate([
        {"$match": {"request_id": {"$in": [r["_id"] for r in rows]}}}, {"$sort": {"created_at": -1}},
        {"$group": {"_id": "$request_id", "body": {"$first": "$body"}, "sender_id": {"$first": "$sender_id"}}}])}

    def preview(r: dict) -> Optional[dict]:
        m = last.get(r["_id"])
        return m and {"body": m["body"][:120], "mine": m["sender_id"] == uid}
    return [{**await request_out(r, uid, items.get(r["listing_id"]), who), "last": preview(r)} for r in rows]


@api.get("/requests/{request_id}")
async def conversation(request_id: str, user: dict = Depends(member)):
    uid = user["_id"]
    req = await my_request(request_id, user)
    await db.requests.update_one({"_id": request_id}, {"$pull": {"unread": uid, "emailed": uid}})
    await db.updates.update_many({"user_id": uid, "path": f"/messages/{request_id}", "read": False}, {"$set": {"read": True}})
    listing = await db.listings.find_one({"_id": req["listing_id"]})
    who = await people([req["giver_id"], req["requester_id"]])
    out = await request_out(req, uid, listing, who)
    other = out["person"]["id"]
    msgs = await db.messages.find({"request_id": request_id}).sort("created_at", 1).to_list(500)
    out["messages"] = [{"id": m["_id"], "mine": m["sender_id"] == uid, "body": m["body"], "created_at": m["created_at"]} for m in msgs]
    out["thanks"] = req.get("thanks")
    out["blocked"] = other in await hidden_from(uid)
    out["must_wait"] = await must_wait(req, uid)
    out["can_chat"] = req["status"] in LIVE and not out["blocked"] and not out["must_wait"]
    if listing and req["status"] == "accepted" and uid == req["requester_id"]:
        out["contact"] = listing.get("contact")
    return out


@api.post("/requests/{request_id}/messages", status_code=201)
async def send_message(request_id: str, body: Words, user: dict = Depends(member)):
    req = await my_request(request_id, user)
    if req["status"] not in LIVE:
        raise HTTPException(409, "This conversation is closed.")
    other = req["giver_id"] if user["_id"] == req["requester_id"] else req["requester_id"]
    if other in await hidden_from(user["_id"]):
        raise HTTPException(403, "You can't message this person.")
    if await must_wait(req, user["_id"]):
        raise HTTPException(409, "Give them a chance to reply first.")
    await limit(user["_id"], "message", 120, hours=1)
    already_waiting = other in (req.get("unread") or [])
    msg = await add_message(req, user["_id"], body.message)
    if not already_waiting:   # one email per unread stretch, not one per message
        await notify(other, f"New message from {short_name(user)}", f"/messages/{request_id}")
    return {"id": msg["_id"], "mine": True, "body": msg["body"], "created_at": msg["created_at"]}


class PickupIn(BaseModel):
    at: datetime
    where: str = Field(min_length=3, max_length=120)


@api.put("/requests/{request_id}/pickup")
async def set_pickup(request_id: str, body: PickupIn, user: dict = Depends(member)):
    req = await my_request(request_id, user)
    at = body.at if body.at.tzinfo else body.at.replace(tzinfo=timezone.utc)
    where = tidy(body.where).replace("\n", " ")
    if not now() < at < now() + timedelta(days=30):
        raise HTTPException(422, "Choose a time in the next 30 days.")
    if len(where) < 3:
        raise HTTPException(422, "Say where to meet.")
    await limit(user["_id"], "pickup", 30)
    done = await db.requests.update_one({"_id": request_id, "status": "accepted"}, {
        "$set": {"pickup_at": at, "pickup_where": where, "pickup_by": user["_id"], "updated_at": now()},
        "$unset": {"reminded": "", "asked_done": "", "asked_stale": ""}})
    if not done.matched_count:
        raise HTTPException(409, "You can set a pickup once someone has been picked.")
    other = req["giver_id"] if user["_id"] == req["requester_id"] else req["requester_id"]
    await db.requests.update_one({"_id": request_id}, {"$addToSet": {"unread": other}})
    await notify(other, f"{short_name(user)} set a pickup time and place", f"/messages/{request_id}")
    return {"ok": True}


class ThanksIn(BaseModel):
    message: str = Field(min_length=2, max_length=300)


@api.post("/requests/{request_id}/thanks")
async def say_thanks(request_id: str, body: ThanksIn, user: dict = Depends(member)):
    req = await my_request(request_id, user, "requester")
    if req["giver_id"] in await hidden_from(user["_id"]):
        raise HTTPException(403, "You can't message this person.")
    done = await db.requests.update_one({"_id": request_id, "status": "collected", "thanks": {"$exists": False}},
                                        {"$set": {"thanks": tidy(body.message)}})
    if not done.modified_count:
        raise HTTPException(409, "You can send one thank-you note, after you've collected the item.")
    await notify(req["giver_id"], f"{short_name(user)} sent you a thank-you note", f"/messages/{request_id}", email=False)
    return {"ok": True}


class ReleaseIn(BaseModel):
    no_show: bool = False


@api.post("/requests/{request_id}/{action}")
async def act_on_request(request_id: str, action: Literal["accept", "decline", "withdraw", "release", "collected"],
                         body: Optional[ReleaseIn] = None, user: dict = Depends(member)):
    side = {"accept": "giver", "decline": "giver", "withdraw": "requester"}.get(action, "either")
    req = await my_request(request_id, user, side)
    listing_id, stamp = req["listing_id"], {"updated_at": now()}
    giver, asker = req["giver_id"], req["requester_id"]
    other = asker if user["_id"] == giver else giver

    async def move(frm: str, to: str) -> None:
        done = await db.requests.update_one({"_id": request_id, "status": frm},
                                            {"$set": {"status": to, **stamp}, "$addToSet": {"unread": other}})
        if not done.modified_count:
            raise HTTPException(409, "This has already changed. Refresh to see the latest.")

    if action == "accept":
        if asker in await hidden_from(giver):
            raise HTTPException(403, "You can't pick this person.")
        # Claim the item first, so two quick taps can never promise it to two people.
        item = await db.listings.find_one_and_update({"_id": listing_id, "status": "available"},
                                                     {"$set": {"status": "reserved", **stamp}})
        if not item:
            raise HTTPException(409, "This item isn't available any more.")
        try:
            await move("pending", "accepted")
        except HTTPException:
            await db.listings.update_one({"_id": listing_id, "status": "reserved"}, {"$set": {"status": "available"}})
            raise
        await notify(asker, f"{short_name(user)} picked you for: {item['title']}", f"/messages/{request_id}")
    elif action == "decline":
        await move("pending", "declined")
    elif action == "withdraw":
        await move("pending", "withdrawn")
    elif action == "release":           # plans fell through: the item goes back up
        missed = bool(body and body.no_show)
        # A no-show only counts once an agreed time has passed, so it can't be used to punish someone.
        if missed and not (req.get("pickup_at") and req["pickup_at"] < now()):
            raise HTTPException(409, "You can report a no-show after the agreed pickup time.")
        await move("accepted", "released")
        if missed:
            await db.missed.insert_one({"_id": request_id, "about_id": other, "by_id": user["_id"], "created_at": now()})
        await notify(other, f"{short_name(user)} cancelled the pickup", f"/messages/{request_id}")
        await db.listings.update_one({"_id": listing_id, "status": "reserved"}, {"$set": {
            "status": "available", "expires_at": now() + timedelta(days=config.LISTING_DAYS), **stamp},
            "$unset": {"expiry_warned": "", "waiting_nudged": ""}})
    else:                               # collected
        await move("accepted", "collected")
        await hand_over(await db.listings.find_one({"_id": listing_id}), req)
    return {"ok": True}


# ---------------------------------------------------------------- safety

class ReportIn(BaseModel):
    kind: Literal["listing", "wanted", "conversation"]
    target_id: str
    reason: str
    details: str = Field("", max_length=1000)


async def snapshot(kind: str, row: dict) -> dict:
    """What was reported, as it was then, so editing or deleting it can't remove the evidence."""
    if kind == "listing":
        return {"title": row["title"], "text": row["description"], "photos": row["photos"]}
    if kind == "wanted":
        return {"title": row["title"], "text": row["note"]}
    msgs = await db.messages.find({"request_id": row["_id"]}).sort("created_at", 1).to_list(500)
    return {"messages": [{"sender_id": m["sender_id"], "body": m["body"], "created_at": m["created_at"]} for m in msgs]}


@api.post("/reports", status_code=201)
async def report(body: ReportIn, user: dict = Depends(member)):
    if body.reason not in config.REPORT_REASONS:
        raise HTTPException(422, "Choose a reason.")
    uid = user["_id"]
    if body.kind == "listing":
        row = await visible_listing(body.target_id, user)
        about = row["giver_id"]
    elif body.kind == "wanted":
        row = await db.wanted.find_one({"_id": body.target_id, "status": "open"})
        if not row:
            raise HTTPException(404, "This post is no longer here.")
        about = row["user_id"]
    else:
        row = await my_request(body.target_id, user)
        about = row["giver_id"] if row["requester_id"] == uid else row["requester_id"]
    if about == uid:
        raise HTTPException(409, "You can't report yourself.")
    await limit(uid, "report", 10)
    urgent = body.reason in config.URGENT_REASONS
    if await db.reports.find_one({"target_id": body.target_id, "reporter_id": uid, "status": "open"}):
        raise HTTPException(409, "You've already reported this. We'll look at it.")
    try:
        await db.reports.insert_one({"_id": new_id(), "kind": body.kind, "target_id": body.target_id, "about_id": about,
                                     "reporter_id": uid, "reason": body.reason, "details": tidy(body.details),
                                     "urgent": urgent, "snapshot": await snapshot(body.kind, row), "status": "open", "created_at": now()})
    except DuplicateKeyError:
        raise HTTPException(409, "You've already reported this. We'll look at it.")
    if body.kind != "conversation" and not row.get("cleared"):
        if await db.reports.count_documents({"target_id": body.target_id, "status": "open"}) >= (1 if urgent else config.REPORTS_TO_HIDE):
            coll, live = (db.listings, list(OPEN)) if body.kind == "listing" else (db.wanted, ["open"])
            await coll.update_one({"_id": body.target_id, "status": {"$in": live}}, {"$set": {"status": "in_review"}})
    for email in config.ADMIN_EMAILS:
        boss = await db.users.find_one({"email": email})
        if boss:
            await notify(boss["_id"], f"{'Urgent report' if urgent else 'New report'}: {body.reason}", "/admin", important=True)
    return {"ok": True}


@api.post("/blocks/{other_id}")
async def block(other_id: str, user: dict = Depends(member)):
    uid = user["_id"]
    if other_id == uid or not await db.users.find_one({"_id": other_id}):
        raise HTTPException(404, "Person not found.")
    await db.blocks.update_one({"blocker_id": uid, "blocked_id": other_id}, {"$setOnInsert": {"created_at": now()}}, upsert=True)
    # Undo any pickup between the two, so neither is left waiting on the other.
    async for r in db.requests.find({"$or": [{"giver_id": uid, "requester_id": other_id}, {"giver_id": other_id, "requester_id": uid}],
                                     "status": {"$in": list(LIVE)}}):
        await db.requests.update_one({"_id": r["_id"]}, {"$set": {"status": "closed", "updated_at": now()}})
        if r["status"] == "accepted":
            await db.listings.update_one({"_id": r["listing_id"], "status": "reserved"}, {"$set": {"status": "available"}})
    return {"ok": True}


@api.delete("/blocks/{other_id}")
async def unblock(other_id: str, user: dict = Depends(member)):
    await db.blocks.delete_one({"blocker_id": user["_id"], "blocked_id": other_id})
    return {"ok": True}


@api.get("/blocks")
async def my_blocks(user: dict = Depends(member)):
    rows = await db.blocks.find({"blocker_id": user["_id"]}).to_list(500)
    return [public(p) for p in (await people([r["blocked_id"] for r in rows])).values()]


# ---------------------------------------------------------------- admin

async def record(boss: dict, action: str, target: str) -> None:
    await db.log.insert_one({"_id": new_id(), "by": boss["email"], "action": action, "target": target[:120], "created_at": now()})


@api.get("/admin/overview")
async def overview(_: dict = Depends(admin)):
    week = {"created_at": {"$gt": now() - timedelta(days=7)}}
    by = {r["_id"]: r["n"] for r in await db.listings.aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}]).to_list(None)}
    repeat = await db.listings.aggregate([{"$group": {"_id": "$giver_id", "n": {"$sum": 1}}}, {"$match": {"n": {"$gt": 1}}},
                                          {"$count": "n"}]).to_list(1)
    areas = await db.listings.aggregate([{"$group": {"_id": "$place.name", "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": 8}]).to_list(None)
    return {
        "members": await db.users.count_documents({"agreed_at": {"$ne": None}}), "members_week": await db.users.count_documents(week),
        "posted": sum(by.values()), "posted_week": await db.listings.count_documents(week), "available": by.get("available", 0),
        "collected": by.get("collected", 0), "repeat_givers": repeat[0]["n"] if repeat else 0,
        "wanted": await db.wanted.count_documents({"status": "open"}),
        "areas": [{"name": a["_id"], "n": a["n"]} for a in areas],
        "banned": [{"id": u["_id"], "name": short_name(u)} for u in await db.users.find({"banned": True}).to_list(200)],
        "log": [{"by": r["by"], "action": r["action"], "target": r["target"], "created_at": r["created_at"]}
                for r in await db.log.find().sort("created_at", -1).to_list(30)],
    }


@api.get("/admin/services")
async def service_check(_: dict = Depends(admin)):
    return await services.check(db)


@api.get("/admin/items.csv")
async def items_csv(_: dict = Depends(admin)):
    """Items and dates for reports. No names, emails or messages."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["title", "category", "condition", "area", "status", "posted", "collected", "ok to donate"])
    async for r in db.listings.find().sort("created_at", 1):
        # A leading =, +, - or @ would run as a formula in a spreadsheet.
        title = "'" + r["title"] if r["title"][0] in "=+-@" else r["title"]
        done = r.get("collected_at")
        w.writerow([title, r["category"], r["condition"], r["place"]["name"], r["status"], f"{r['created_at']:%Y-%m-%d}", f"{done:%Y-%m-%d}" if done else "", "yes" if r.get("donate") else ""])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8")


@api.get("/admin/queue")
async def queue(_: dict = Depends(admin)):
    held = await db.listings.find({"status": "in_review"}).sort("created_at", 1).to_list(100)
    asks = await db.wanted.find({"status": "in_review"}).sort("created_at", 1).to_list(100)
    offered = await db.listings.find({"status": "available", "donate": True}).sort("created_at", 1).to_list(200)
    reports = await db.reports.find({"status": "open"}).sort([("urgent", -1), ("created_at", 1)]).to_list(100)
    who = await people([r["giver_id"] for r in held + offered] + [r["user_id"] for r in asks] + [x for r in reports for x in (r["about_id"], r["reporter_id"])])
    out = []
    for r in reports:
        item = {"id": r["_id"], "kind": r["kind"], "reason": r["reason"], "details": r["details"], "created_at": r["created_at"],
                "urgent": bool(r.get("urgent")), "about": who[r["about_id"]], "reporter": who[r["reporter_id"]]}
        was = r.get("snapshot") or {}
        # Chats stay private unless one of the two people in it reports it.
        if r["kind"] == "conversation":
            msgs = was.get("messages") or await db.messages.find({"request_id": r["target_id"]}).sort("created_at", 1).to_list(200)
            item["messages"] = [{"from": who[m["sender_id"]]["name"] if m["sender_id"] in who else "Member", "body": m["body"]} for m in msgs]
        else:
            row = await (db.listings if r["kind"] == "listing" else db.wanted).find_one({"_id": r["target_id"]})
            item["post"] = row and {"id": row["_id"], "title": was.get("title") or row["title"], "text": was.get("text", ""), "status": row["status"],
                                    "photos": [photos.url(k) for k in was.get("photos", [])]}
        out.append(item)
    return {"held": [listing_out(r, who) for r in held], "wanted": [wanted_out(r, who, "") for r in asks], "reports": out,
            "donate": [listing_out(r, who) for r in offered]}


@api.post("/admin/posts/{kind}/{post_id}/{action}")
async def review(kind: Literal["listing", "wanted"], post_id: str, action: Literal["approve", "remove"], boss: dict = Depends(admin)):
    coll, live = (db.listings, "available") if kind == "listing" else (db.wanted, "open")
    row = await coll.find_one({"_id": post_id, "status": {"$ne": "removed"}})
    if not row:
        raise HTTPException(404, "Post not found.")
    owner = row["giver_id"] if kind == "listing" else row["user_id"]
    if action == "remove":
        await (remove_listing(row) if kind == "listing" else coll.update_one({"_id": post_id}, {"$set": {"status": "removed"}}))
        await notify(owner, f"Removed for breaking the rules: {row['title']}", "/safety")
    else:
        promised = kind == "listing" and await db.requests.find_one({"listing_id": post_id, "status": "accepted"})
        live = "reserved" if promised else live
        done = await coll.update_one({"_id": post_id, "status": "in_review"}, {"$set": {"status": live, "cleared": True}})
        if done.modified_count:
            await notify(owner, f"Checked and now live: {row['title']}", f"/item/{post_id}" if kind == "listing" else "/wanted")
            if kind == "listing" and not promised and not row.get("announced"):
                await announce(row)
    await db.reports.update_many({"target_id": post_id, "status": "open"}, {"$set": {"status": "closed", "closed_at": now()}})
    await record(boss, "Approved" if action == "approve" else "Removed", row["title"])
    return {"ok": True}


@api.post("/admin/reports/{report_id}/close")
async def close_report(report_id: str, boss: dict = Depends(admin)):
    if old := await db.reports.find_one({"_id": report_id}):
        await record(boss, "Closed report", old["reason"])
    await db.reports.update_one({"_id": report_id}, {"$set": {"status": "closed", "closed_at": now()}})
    return {"ok": True}


@api.post("/admin/users/{user_id}/ban")
async def ban(user_id: str, boss: dict = Depends(admin)):
    target = await db.users.find_one({"_id": user_id})
    if not target:
        raise HTTPException(404, "Person not found.")
    if is_admin(target):
        raise HTTPException(409, "You can't ban an admin.")
    await db.users.update_one({"_id": user_id}, {"$set": {"banned": True}})
    await record(boss, "Banned", short_name(target))
    await db.wanted.update_many({"user_id": user_id}, {"$set": {"status": "removed"}})
    await db.alerts.delete_many({"user_id": user_id})
    async for row in db.listings.find({"giver_id": user_id, "status": {"$in": [*OPEN, "in_review"]}}):
        await remove_listing(row)
    await leave_requests(user_id)
    await db.reports.update_many({"about_id": user_id, "status": "open"}, {"$set": {"status": "closed", "closed_at": now()}})
    return {"ok": True}


@api.post("/admin/users/{user_id}/unban")
async def unban(user_id: str, boss: dict = Depends(admin)):
    target = await db.users.find_one_and_update({"_id": user_id, "banned": True}, {"$set": {"banned": False}})
    if not target:
        raise HTTPException(404, "Person not found.")
    await record(boss, "Unbanned", short_name(target))
    return {"ok": True}


@api.get("/dev-photos/{name}")
async def dev_photo(name: str, exp: int, sig: str):
    data = photos.read_local(name, exp, sig)
    if data is None:
        raise HTTPException(404, "Not found")
    return Response(data, media_type="image/jpeg")


# ---------------------------------------------------------------- nudges

async def run_nudges() -> None:
    """Keep the marketplace honest without anyone chasing: reminders, stale pickups and expiring items.

    Each nudge claims its row first, so it is sent once even if two servers run at the same time."""
    t = now()

    async def each(coll, where: dict, flag: str):
        while row := await coll.find_one_and_update({**where, flag: {"$exists": False}}, {"$set": {flag: t}}):
            yield row

    async def both(req: dict, line: str) -> None:
        item = await db.listings.find_one({"_id": req["listing_id"]})
        for uid in (req["giver_id"], req["requester_id"]):
            await notify(uid, f"{line}: {item['title'] if item else 'your pickup'}", f"/messages/{req['_id']}")

    async for r in each(db.requests, {"status": "accepted", "pickup_at": {"$gt": t, "$lt": t + timedelta(hours=3)}}, "reminded"):
        await both(r, "Pickup coming up")
    async for r in each(db.requests, {"status": "accepted", "pickup_at": {"$lt": t - timedelta(hours=3)}}, "asked_done"):
        await both(r, "Was this collected?")
    async for r in each(db.requests, {"status": "accepted", "pickup_at": {"$exists": False}, "updated_at": {"$lt": t - timedelta(days=4)}}, "asked_stale"):
        await both(r, "No pickup time yet. Still happening?")
    async for r in each(db.requests, {"status": "pending", "created_at": {"$lt": t - timedelta(days=3)}}, "asked_giver"):
        item = await db.listings.find_one_and_update({"_id": r["listing_id"], "status": "available", "waiting_nudged": {"$exists": False}},
                                                     {"$set": {"waiting_nudged": t}})
        if item:
            await notify(item["giver_id"], f"People are waiting for an answer: {item['title']}", f"/item/{item['_id']}")
    async for x in each(db.listings, {"status": "available", "expires_at": {"$gt": t, "$lt": t + timedelta(days=3)}}, "expiry_warned"):
        await notify(x["giver_id"], f"This comes down in 3 days unless you renew it: {x['title']}", f"/item/{x['_id']}")
    async for x in each(db.listings, {"status": "available", "expires_at": {"$lt": t - timedelta(days=config.LAPSED_DAYS)}}, "lapsed"):
        await close_other_requests(x)
    # Closed reports are kept for a year, then deleted with any photos held only as evidence.
    async for r in db.reports.find({"status": "closed", "closed_at": {"$lt": t - timedelta(days=config.KEEP_REPORTS_DAYS)}}):
        item = await db.listings.find_one({"_id": r["target_id"]})
        await db.reports.delete_one({"_id": r["_id"]})
        await drop_photos(r["target_id"], [k for k in (r.get("snapshot") or {}).get("photos", []) if k not in ((item or {}).get("photos") or [])])


async def email_unread() -> None:
    """One email when messages have waited a while, and no more about that chat until it's been opened."""
    if config.ACTIVITY_EMAILS or not (config.RESEND_API_KEY and config.SENDER_EMAIL):
        return
    t, waiting = now(), {}
    async for r in db.requests.find({"status": {"$in": list(LIVE)}, "unread.0": {"$exists": True}, "updated_at": {"$gt": t - timedelta(days=3)}}):
        for uid in r["unread"]:
            if uid in (r.get("emailed") or []):
                continue
            # Only real messages. A pickup change also marks a chat unread, and has its own update.
            msg = await db.messages.find_one({"request_id": r["_id"], "sender_id": {"$ne": uid}}, sort=[("created_at", -1)])
            if not msg or not t - timedelta(days=3) < msg["created_at"] < t - timedelta(minutes=config.UNREAD_EMAIL_AFTER):
                continue
            user = await db.users.find_one({"_id": uid})
            if not user or user.get("banned") or not user.get("email") or not user.get("email_verified") or not user.get("email_updates", True):
                continue
            # Claim it first, and only if it's still unread, so it's sent once.
            mine = await db.requests.update_one({"_id": r["_id"], "unread": uid, "emailed": {"$ne": uid}}, {"$addToSet": {"emailed": uid}})
            if mine.modified_count:
                waiting.setdefault(uid, (user["email"], []))[1].append((r["_id"], msg["sender_id"]))
    who = await people(list({sender for _, chats in waiting.values() for _, sender in chats}))
    for email, chats in waiting.values():
        one = len(chats) == 1
        line = (f"{who[chats[0][1]]['name']} sent you a message on Trenston" if one and chats[0][1] in who
                else "You have a new message on Trenston" if one else f"You have unread messages in {len(chats)} chats on Trenston")
        await _send_email(email, line, line + ".", f"/messages/{chats[0][0]}" if one else "/messages", optional=True)


async def nudge_forever() -> None:
    while True:
        for job in (run_nudges, email_unread):
            try:
                await job()
            except Exception:
                log.exception("%s failed", job.__name__)
        await stay_awake()
        await asyncio.sleep(300)


async def stay_awake() -> None:
    if not config.STAY_AWAKE_URL:
        return
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            await client.get(f"{config.STAY_AWAKE_URL}/api/health")
    except httpx.HTTPError as exc:
        log.warning("could not reach our own address: %s", type(exc).__name__)


# ---------------------------------------------------------------- app

@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
    except Exception:
        log.exception("could not create indexes")
    jobs = [] if config.IS_DEV else [asyncio.create_task(services.until_ready(db)), asyncio.create_task(nudge_forever())]
    yield
    for job in jobs:
        job.cancel()


app = FastAPI(title="Trenston giveaway", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=config.ORIGINS, allow_methods=["*"], allow_headers=["Authorization", "Content-Type"])


@app.exception_handler(UnicodeDecodeError)
async def unreadable(_: Request, __: Exception):
    return JSONResponse({"detail": "That couldn't be read. Please try again."}, status_code=400)


@app.middleware("http")
async def no_store(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("Cache-Control", "private, no-store")
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    return resp


app.include_router(api)
app.add_api_route("/api/health", health, methods=["GET"])
