"""Give things away for free, inside one trusted community at a time."""
from __future__ import annotations

import asyncio
import html
import logging
import re
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.errors import DuplicateKeyError

import auth
import config
import photos
import safety

log = logging.getLogger("giveaway")
logging.basicConfig(level=logging.INFO)

db = AsyncIOMotorClient(config.MONGO_URL, tz_aware=True)[config.MARKET_DB_NAME]
api = APIRouter(prefix="/api")
_tasks: set[asyncio.Task] = set()

OPEN = ("available", "reserved")          # item is still with the giver
LIVE = ("pending", "accepted")            # request is still going


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


def tidy(value: str) -> str:
    """Collapse stray whitespace but keep line breaks people meant."""
    value = re.sub(r"[^\S\n]+", " ", (value or "").replace("\r", "")).strip()
    return re.sub(r"\n{3,}", "\n\n", value)


async def ensure_indexes() -> None:
    await db.users.create_index("email")
    await db.communities.create_index("code", unique=True)
    await db.listings.create_index([("community_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)])
    await db.listings.create_index([("giver_id", ASCENDING), ("created_at", DESCENDING)])
    await db.requests.create_index([("listing_id", ASCENDING), ("requester_id", ASCENDING)], unique=True)
    await db.requests.create_index([("requester_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.requests.create_index([("giver_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.messages.create_index([("request_id", ASCENDING), ("created_at", ASCENDING)])
    await db.reports.create_index([("target_id", ASCENDING), ("reporter_id", ASCENDING)], unique=True)
    await db.reports.create_index([("status", ASCENDING), ("created_at", DESCENDING)])
    await db.blocks.create_index([("blocker_id", ASCENDING), ("blocked_id", ASCENDING)], unique=True)
    await db.blocks.create_index("blocked_id")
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


async def _send_email(to: str, subject: str, line: str, path: str) -> None:
    link = config.APP_URL + path
    body = (f"<p>{html.escape(line)}</p><p><a href=\"{html.escape(link)}\">Open it on Trenston</a></p>"
            "<p style=\"color:#555\">Meet at a public pickup spot in your community, and never pay for an item here.</p>")
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post("https://api.resend.com/emails", json={
                "from": config.SENDER_EMAIL, "to": [to], "subject": subject, "html": body},
                headers={"Authorization": f"Bearer {config.RESEND_API_KEY}"})
        if r.status_code >= 400:
            log.warning("email refused by Resend: %s", r.status_code)
    except httpx.HTTPError as exc:
        log.warning("email failed: %s", type(exc).__name__)


async def notify(user_id: str, subject: str, line: str, path: str) -> None:
    """Email in the background. A slow or broken email service never blocks the person."""
    if not (config.RESEND_API_KEY and config.SENDER_EMAIL):
        return
    user = await db.users.find_one({"_id": user_id})
    if user and user.get("email") and user.get("email_updates", True):
        task = asyncio.create_task(_send_email(user["email"], subject, line, path))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)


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
            **profile, "community_id": None, "banned": False, "email_updates": True, "created_at": now()}}, upsert=True)
        user = await db.users.find_one({"_id": user_id})
    if user.get("banned"):
        raise HTTPException(403, "This account has been removed for breaking the rules.")
    return user


async def member(user: dict = Depends(signed_in)) -> dict:
    if not user.get("community_id"):
        raise HTTPException(409, "Join a community first.")
    return user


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
    rows = await db.users.find({"_id": {"$in": ids}}).to_list(len(ids) or 1)
    given = await db.listings.aggregate([
        {"$match": {"giver_id": {"$in": ids}, "status": "collected"}},
        {"$group": {"_id": "$giver_id", "n": {"$sum": 1}}}]).to_list(None)
    counts = {g["_id"]: g["n"] for g in given}
    known = {u["_id"]: u for u in rows}
    return {i: {"id": i, "name": short_name(known.get(i)), "given": counts.get(i, 0)} for i in ids}


def listing_out(row: dict, who: dict[str, dict]) -> dict:
    return {
        "id": row["_id"], "title": row["title"], "description": row["description"], "category": row["category"],
        "condition": row["condition"], "pickup_spot": row["pickup_spot"], "status": row["status"],
        "photos": [photos.url(k) for k in row["photos"]], "created_at": row["created_at"],
        "expires_at": row["expires_at"], "giver": who.get(row["giver_id"]),
    }


async def visible_listing(listing_id: str, user: dict) -> dict:
    row = await db.listings.find_one({"_id": listing_id})
    if not row or row["status"] == "removed":
        raise HTTPException(404, "This item is no longer here.")
    if row["giver_id"] == user["_id"] or is_admin(user):
        return row
    mine = await db.requests.find_one({"listing_id": listing_id, "requester_id": user["_id"],
                                       "status": {"$in": ["accepted", "collected"]}})
    if mine:
        return row
    if (row["community_id"] != user.get("community_id") or row["status"] not in OPEN
            or row["expires_at"] < now() or row["giver_id"] in await hidden_from(user["_id"])):
        raise HTTPException(404, "This item is no longer here.")
    return row


async def my_listing(listing_id: str, user: dict) -> dict:
    row = await db.listings.find_one({"_id": listing_id, "giver_id": user["_id"], "status": {"$ne": "removed"}})
    if not row:
        raise HTTPException(404, "This item is no longer here.")
    return row


async def my_request(request_id: str, user: dict, side: str = "either") -> dict:
    row = await db.requests.find_one({"_id": request_id})
    sides = {"giver": ["giver_id"], "requester": ["requester_id"], "either": ["giver_id", "requester_id"]}[side]
    if not row or user["_id"] not in [row[s] for s in sides]:
        raise HTTPException(404, "Conversation not found.")
    return row


async def close_other_requests(listing_id: str, keep: Optional[str] = None) -> None:
    await db.requests.update_many(
        {"listing_id": listing_id, "status": {"$in": list(LIVE)}, "_id": {"$ne": keep}},
        {"$set": {"status": "closed", "updated_at": now()}})


async def remove_listing(row: dict) -> None:
    await db.listings.update_one({"_id": row["_id"]}, {"$set": {"status": "removed", "updated_at": now(), "photos": []}})
    await close_other_requests(row["_id"])
    for key in row["photos"]:
        try:
            await asyncio.to_thread(photos.delete, key)
        except Exception:
            log.exception("photo delete failed")


# ---------------------------------------------------------------- account and community

@api.get("/health")
async def health():
    try:
        await db.command("ping")
        ok = True
    except Exception:
        ok = False
    return Response(status_code=200 if ok else 503, media_type="application/json",
                    content='{"status":"ok"}' if ok else '{"status":"database unavailable"}')


@api.get("/options")
async def options():
    return {"categories": config.CATEGORIES, "conditions": config.CONDITIONS, "report_reasons": config.REPORT_REASONS,
            "max_photos": config.MAX_PHOTOS}


async def community_out(community_id: Optional[str]) -> Optional[dict]:
    c = await db.communities.find_one({"_id": community_id}) if community_id else None
    return c and {"id": c["_id"], "name": c["name"], "pickup_spots": c["pickup_spots"]}


@api.get("/me")
async def me(user: dict = Depends(signed_in)):
    uid = user["_id"]
    unread = await db.requests.find({"$or": [{"giver_id": uid}, {"requester_id": uid}]}, {"unread": 1}).to_list(500)
    return {
        "id": uid, "name": user.get("name") or "", "shown_as": short_name(user), "email": user.get("email"),
        "email_updates": user.get("email_updates", True), "is_admin": is_admin(user),
        "community": await community_out(user.get("community_id")),
        "unread": sum(1 for r in unread if uid in (r.get("unread") or [])),
        "given": await db.listings.count_documents({"giver_id": uid, "status": "collected"}),
        "received": await db.requests.count_documents({"requester_id": uid, "status": "collected"}),
    }


class MeIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    email_updates: Optional[bool] = None


@api.patch("/me")
async def update_me(body: MeIn, user: dict = Depends(signed_in)):
    changes = body.model_dump(exclude_none=True)
    if "name" in changes:
        changes["name"] = tidy(changes["name"]).replace("\n", " ")
        if not changes["name"]:
            raise HTTPException(422, "Add your name.")
        if safety.listing_problem(changes["name"]):
            raise HTTPException(422, "Use a name, not contact details.")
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
    async for r in db.requests.find({"requester_id": uid, "status": "accepted"}):
        await db.listings.update_one({"_id": r["listing_id"], "status": "reserved"}, {"$set": {"status": "available"}})
    await db.requests.update_many({"requester_id": uid, "status": {"$in": list(LIVE)}},
                                  {"$set": {"status": "closed", "updated_at": now()}})
    await db.messages.update_many({"sender_id": uid}, {"$set": {"body": "Message deleted"}})
    await db.blocks.delete_many({"$or": [{"blocker_id": uid}, {"blocked_id": uid}]})
    await db.users.delete_one({"_id": uid})
    return {"ok": True}


class JoinIn(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    allowed: bool = False   # 18 or older, or a parent or guardian agreed
    rules: bool = False


@api.post("/join")
async def join(body: JoinIn, user: dict = Depends(signed_in)):
    await limit(user["_id"], "join", 10, hours=1)
    if not (body.allowed and body.rules):
        raise HTTPException(422, "Please confirm both boxes to join.")
    c = await db.communities.find_one({"code": body.code.strip().upper(), "active": True})
    if not c:
        raise HTTPException(404, "That invite code didn't work. Check it with whoever sent it to you.")
    domains = c.get("email_domains") or []
    if domains and not (user.get("email_verified") and user["email"].rsplit("@", 1)[-1] in domains):
        raise HTTPException(403, f"{c['name']} only accepts sign-ins from: {', '.join(domains)}.")
    if user.get("community_id") not in (None, c["_id"]):
        raise HTTPException(409, "You're already in a community. Leave it first from your account page.")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"community_id": c["_id"], "agreed_at": now()}})
    return await community_out(c["_id"])


@api.post("/leave")
async def leave(user: dict = Depends(member)):
    uid = user["_id"]
    if (await db.listings.count_documents({"giver_id": uid, "status": {"$in": [*OPEN, "in_review"]}})
            or await db.requests.count_documents({"requester_id": uid, "status": "accepted"})):
        raise HTTPException(409, "Finish or remove your open items and pickups first.")
    await db.requests.update_many({"requester_id": uid, "status": "pending"},
                                  {"$set": {"status": "withdrawn", "updated_at": now()}})
    await db.users.update_one({"_id": uid}, {"$set": {"community_id": None}})
    return {"ok": True}


# ---------------------------------------------------------------- items

@api.get("/listings")
async def browse(q: str = Query("", max_length=80), category: str = "", before: Optional[datetime] = None,
                 user: dict = Depends(member)):
    where: dict = {"community_id": user["community_id"], "status": {"$in": list(OPEN)}, "expires_at": {"$gt": now()},
                   "giver_id": {"$nin": await hidden_from(user["_id"])}}
    if category:
        where["category"] = category
    for word in q.split()[:6]:
        pattern = {"$regex": re.escape(word), "$options": "i"}
        where.setdefault("$and", []).append({"$or": [{"title": pattern}, {"description": pattern}]})
    if before:
        where["created_at"] = {"$lt": before if before.tzinfo else before.replace(tzinfo=timezone.utc)}
    rows = await db.listings.find(where).sort("created_at", -1).to_list(25)
    who = await people([r["giver_id"] for r in rows[:24]])
    return {"items": [listing_out(r, who) for r in rows[:24]], "more": len(rows) > 24}


@api.get("/listings/mine")
async def my_listings(user: dict = Depends(member)):
    rows = await db.listings.find({"giver_id": user["_id"], "status": {"$ne": "removed"}}).sort("created_at", -1).to_list(100)
    waiting = await db.requests.aggregate([
        {"$match": {"giver_id": user["_id"], "status": "pending"}},
        {"$group": {"_id": "$listing_id", "n": {"$sum": 1}}}]).to_list(None)
    counts = {w["_id"]: w["n"] for w in waiting}
    who = await people([user["_id"]])
    return [{**listing_out(r, who), "waiting": counts.get(r["_id"], 0)} for r in rows]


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


async def check_item(title: str, description: str, category: str, condition: str, spot: str, community_id: str) -> tuple:
    title, description = tidy(title).replace("\n", " "), tidy(description)
    if not 3 <= len(title) <= 80:
        raise HTTPException(422, "Give the item a title between 3 and 80 characters.")
    if len(description) > 1000:
        raise HTTPException(422, "Keep the description under 1,000 characters.")
    if category not in config.CATEGORIES or condition not in config.CONDITIONS:
        raise HTTPException(422, "Choose a category and condition from the list.")
    c = await db.communities.find_one({"_id": community_id})
    if not c or spot not in c["pickup_spots"]:
        raise HTTPException(422, "Choose one of your community's pickup spots.")
    if problem := safety.listing_problem(title, description):
        raise HTTPException(422, problem)
    return title, description


@api.post("/listings", status_code=201)
async def create_listing(title: str = Form(...), description: str = Form(""), category: str = Form(...),
                         condition: str = Form(...), pickup_spot: str = Form(...),
                         files: list[UploadFile] = File(...), user: dict = Depends(member)):
    title, description = await check_item(title, description, category, condition, pickup_spot, user["community_id"])
    if not 1 <= len(files) <= config.MAX_PHOTOS:
        raise HTTPException(422, f"Add between 1 and {config.MAX_PHOTOS} photos.")
    await limit(user["_id"], "post", 20)
    cleaned = await read_photos(files)
    try:
        keys = [await asyncio.to_thread(photos.save, data) for data in cleaned]
    except Exception:
        log.exception("photo upload failed")
        raise HTTPException(503, "Photos can't be saved right now. Try again in a minute.")
    held = safety.needs_review(title, description)
    row = {"_id": new_id(), "community_id": user["community_id"], "giver_id": user["_id"], "title": title,
           "description": description, "category": category, "condition": condition, "pickup_spot": pickup_spot,
           "photos": keys, "status": "in_review" if held else "available", "cleared": False,
           "created_at": now(), "updated_at": now(), "expires_at": now() + timedelta(days=config.LISTING_DAYS)}
    await db.listings.insert_one(row)
    return listing_out(row, await people([user["_id"]]))


@api.get("/listings/{listing_id}")
async def get_listing(listing_id: str, user: dict = Depends(member)):
    row = await visible_listing(listing_id, user)
    out = listing_out(row, await people([row["giver_id"]]))
    out["mine"] = row["giver_id"] == user["_id"]
    if out["mine"]:
        reqs = await db.requests.find({"listing_id": listing_id}).sort("created_at", 1).to_list(200)
        who = await people([r["requester_id"] for r in reqs])
        out["requests"] = [{"id": r["_id"], "status": r["status"], "message": r["message"], "created_at": r["created_at"],
                            "person": who[r["requester_id"]]} for r in reqs]
    else:
        r = await db.requests.find_one({"listing_id": listing_id, "requester_id": user["_id"]})
        out["my_request"] = r and {"id": r["_id"], "status": r["status"]}
    return out


class ListingIn(BaseModel):
    title: str
    description: str = ""
    category: str
    condition: str
    pickup_spot: str


@api.put("/listings/{listing_id}")
async def edit_listing(listing_id: str, body: ListingIn, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] not in ("available", "in_review"):
        raise HTTPException(409, "You can't edit an item once someone has been picked.")
    title, description = await check_item(body.title, body.description, body.category, body.condition,
                                          body.pickup_spot, row["community_id"])
    changed = (title, description) != (row["title"], row["description"])
    # An edit can't be used to slip past review, or to escape a review already under way.
    status = "in_review" if row["status"] == "in_review" or (changed and safety.needs_review(title, description)) else row["status"]
    done = await db.listings.find_one_and_update(
        {"_id": listing_id, "status": row["status"]},
        {"$set": {"title": title, "description": description, "category": body.category, "condition": body.condition,
                  "pickup_spot": body.pickup_spot, "status": status, "updated_at": now()}},
        return_document=ReturnDocument.AFTER)
    if not done:
        raise HTTPException(409, "This item just changed. Refresh and try again.")
    return listing_out(done, await people([user["_id"]]))


@api.post("/listings/{listing_id}/renew")
async def renew_listing(listing_id: str, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] != "available":
        raise HTTPException(409, "Only available items can be renewed.")
    await db.listings.update_one({"_id": listing_id}, {"$set": {"expires_at": now() + timedelta(days=config.LISTING_DAYS)}})
    return {"ok": True}


@api.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user: dict = Depends(member)):
    row = await my_listing(listing_id, user)
    if row["status"] == "collected":
        raise HTTPException(409, "This item was already collected.")
    await remove_listing(row)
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
    if row["community_id"] != user["community_id"] or row["status"] != "available":
        raise HTTPException(409, "Someone has already been picked for this item.")
    await limit(uid, "ask", 15)
    old = await db.requests.find_one({"listing_id": listing_id, "requester_id": uid})
    if old and old["status"] != "withdrawn":
        raise HTTPException(409, "You've already asked for this item.")
    fresh = {"message": body.message, "status": "pending", "unread": [row["giver_id"]], "updated_at": now(), "created_at": now()}
    if old:
        await db.requests.update_one({"_id": old["_id"]}, {"$set": fresh})
        req = {**old, **fresh}
    else:
        req = {"_id": new_id(), "listing_id": listing_id, "giver_id": row["giver_id"], "requester_id": uid, **fresh}
        try:
            await db.requests.insert_one(req)
        except DuplicateKeyError:
            raise HTTPException(409, "You've already asked for this item.")
    await add_message(req, uid, body.message)
    await notify(row["giver_id"], f"Someone would like your {row['title']}",
                 f"{short_name(user)} asked for your {row['title']}.", f"/item/{listing_id}")
    return {"id": req["_id"], "status": "pending"}


async def request_out(req: dict, uid: str, listing: Optional[dict], who: dict) -> dict:
    other = req["requester_id"] if uid == req["giver_id"] else req["giver_id"]
    return {"id": req["_id"], "status": req["status"], "i_am": "giver" if uid == req["giver_id"] else "requester",
            "person": who.get(other), "unread": uid in (req.get("unread") or []), "updated_at": req["updated_at"],
            "listing": listing and {"id": listing["_id"], "title": listing["title"], "status": listing["status"],
                                    "pickup_spot": listing["pickup_spot"],
                                    "photo": photos.url(listing["photos"][0]) if listing["photos"] else None}}


@api.get("/requests")
async def conversations(user: dict = Depends(member)):
    uid = user["_id"]
    rows = await db.requests.find({"$or": [{"giver_id": uid}, {"requester_id": uid}]}).sort("updated_at", -1).to_list(100)
    items = {x["_id"]: x for x in await db.listings.find({"_id": {"$in": [r["listing_id"] for r in rows]}}).to_list(100)}
    who = await people([i for r in rows for i in (r["giver_id"], r["requester_id"])])
    return [await request_out(r, uid, items.get(r["listing_id"]), who) for r in rows]


@api.get("/requests/{request_id}")
async def conversation(request_id: str, user: dict = Depends(member)):
    uid = user["_id"]
    req = await my_request(request_id, user)
    await db.requests.update_one({"_id": request_id}, {"$pull": {"unread": uid}})
    listing = await db.listings.find_one({"_id": req["listing_id"]})
    who = await people([req["giver_id"], req["requester_id"]])
    out = await request_out(req, uid, listing, who)
    other = out["person"]["id"]
    msgs = await db.messages.find({"request_id": request_id}).sort("created_at", 1).to_list(500)
    out["messages"] = [{"id": m["_id"], "mine": m["sender_id"] == uid, "body": m["body"], "created_at": m["created_at"]} for m in msgs]
    out["blocked"] = other in await hidden_from(uid)
    out["can_chat"] = req["status"] == "accepted" and not out["blocked"]
    return out


@api.post("/requests/{request_id}/messages", status_code=201)
async def send_message(request_id: str, body: Words, user: dict = Depends(member)):
    req = await my_request(request_id, user)
    if req["status"] != "accepted":
        raise HTTPException(409, "Chat opens once the giver picks someone, and closes after pickup.")
    other = req["giver_id"] if user["_id"] == req["requester_id"] else req["requester_id"]
    if other in await hidden_from(user["_id"]):
        raise HTTPException(403, "You can't message this person.")
    await limit(user["_id"], "message", 120, hours=1)
    already_waiting = other in (req.get("unread") or [])
    msg = await add_message(req, user["_id"], body.message)
    if not already_waiting:   # one email per unread stretch, not one per message
        await notify(other, f"New message from {short_name(user)}", "You have a new message about a pickup.", f"/messages/{request_id}")
    return {"id": msg["_id"], "mine": True, "body": msg["body"], "created_at": msg["created_at"]}


@api.post("/requests/{request_id}/{action}")
async def act_on_request(request_id: str, action: Literal["accept", "decline", "withdraw", "release", "collected"],
                         user: dict = Depends(member)):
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
        await notify(asker, f"You've been picked for {item['title']}",
                     f"{short_name(user)} picked you for {item['title']}. Pickup spot: {item['pickup_spot']}. Chat to agree a time.",
                     f"/messages/{request_id}")
    elif action == "decline":
        await move("pending", "declined")
    elif action == "withdraw":
        await move("pending", "withdrawn")
    elif action == "release":           # plans fell through: the item goes back up
        await move("accepted", "released")
        await db.listings.update_one({"_id": listing_id, "status": "reserved"}, {"$set": {
            "status": "available", "expires_at": now() + timedelta(days=config.LISTING_DAYS), **stamp}})
    else:                               # collected
        await move("accepted", "collected")
        await db.listings.update_one({"_id": listing_id}, {"$set": {"status": "collected", "collected_at": now(), **stamp}})
        await close_other_requests(listing_id, keep=request_id)
    return {"ok": True}


# ---------------------------------------------------------------- safety

class ReportIn(BaseModel):
    kind: Literal["listing", "conversation"]
    target_id: str
    reason: str
    details: str = Field("", max_length=1000)


@api.post("/reports", status_code=201)
async def report(body: ReportIn, user: dict = Depends(member)):
    if body.reason not in config.REPORT_REASONS:
        raise HTTPException(422, "Choose a reason.")
    uid = user["_id"]
    if body.kind == "listing":
        row = await visible_listing(body.target_id, user)
        about = row["giver_id"]
    else:
        row = await my_request(body.target_id, user)
        about = row["giver_id"] if row["requester_id"] == uid else row["requester_id"]
    if about == uid:
        raise HTTPException(409, "You can't report yourself.")
    await limit(uid, "report", 10)
    try:
        await db.reports.insert_one({"_id": new_id(), "kind": body.kind, "target_id": body.target_id, "about_id": about,
                                     "reporter_id": uid, "reason": body.reason, "details": tidy(body.details),
                                     "status": "open", "created_at": now()})
    except DuplicateKeyError:
        raise HTTPException(409, "You've already reported this. We'll look at it.")
    if body.kind == "listing" and not row.get("cleared"):
        if await db.reports.count_documents({"target_id": body.target_id, "status": "open"}) >= config.REPORTS_TO_HIDE:
            await db.listings.update_one({"_id": body.target_id, "status": "available"}, {"$set": {"status": "in_review"}})
    for email in config.ADMIN_EMAILS:
        boss = await db.users.find_one({"email": email})
        if boss:
            await notify(boss["_id"], f"New report: {body.reason}", "A member reported something on Trenston.", "/admin")
    return {"ok": True}


@api.post("/blocks/{other_id}")
async def block(other_id: str, user: dict = Depends(member)):
    uid = user["_id"]
    # Only someone you've dealt with, or whose item you can see, can be blocked. This also hides who exists.
    if other_id == uid or not await db.users.find_one({"_id": other_id, "community_id": user["community_id"]}):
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
    return list((await people([r["blocked_id"] for r in rows])).values())


# ---------------------------------------------------------------- admin

class CommunityIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    pickup_spots: list[str] = Field(min_length=1, max_length=12)
    email_domains: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("pickup_spots")
    @classmethod
    def spots(cls, v):
        v = [tidy(s)[:80] for s in v if tidy(s)]
        if not v:
            raise ValueError("Add at least one pickup spot.")
        return v

    @field_validator("email_domains")
    @classmethod
    def domains(cls, v):
        return [d.strip().lower().lstrip("@") for d in v if d.strip()]


@api.get("/admin/overview")
async def overview(_: dict = Depends(admin)):
    out = []
    async for c in db.communities.find().sort("created_at", 1):
        where = {"community_id": c["_id"]}
        by = {r["_id"]: r["n"] for r in await db.listings.aggregate(
            [{"$match": where}, {"$group": {"_id": "$status", "n": {"$sum": 1}}}]).to_list(None)}
        posted = sum(by.values())
        repeat = await db.listings.aggregate([{"$match": where}, {"$group": {"_id": "$giver_id", "n": {"$sum": 1}}},
                                              {"$match": {"n": {"$gt": 1}}}, {"$count": "n"}]).to_list(1)
        out.append({"id": c["_id"], "name": c["name"], "code": c["code"], "active": c["active"],
                    "pickup_spots": c["pickup_spots"], "email_domains": c["email_domains"],
                    "members": await db.users.count_documents(where), "posted": posted, "collected": by.get("collected", 0),
                    "available": by.get("available", 0), "repeat_givers": repeat[0]["n"] if repeat else 0})
    return {"communities": out}


async def fresh_code() -> str:
    letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"   # no 0/O, 1/I/L
    while True:
        code = "".join(secrets.choice(letters) for _ in range(8))
        if not await db.communities.find_one({"code": code}):
            return code


@api.post("/admin/communities", status_code=201)
async def add_community(body: CommunityIn, _: dict = Depends(admin)):
    row = {"_id": new_id(), **body.model_dump(), "code": await fresh_code(), "active": True, "created_at": now()}
    await db.communities.insert_one(row)
    return {"id": row["_id"], "code": row["code"]}


@api.put("/admin/communities/{cid}")
async def edit_community(cid: str, body: CommunityIn, _: dict = Depends(admin)):
    if not (await db.communities.update_one({"_id": cid}, {"$set": body.model_dump()})).matched_count:
        raise HTTPException(404, "Community not found.")
    return {"ok": True}


@api.post("/admin/communities/{cid}/new-code")
async def new_code(cid: str, _: dict = Depends(admin)):
    code = await fresh_code()
    if not (await db.communities.update_one({"_id": cid}, {"$set": {"code": code}})).matched_count:
        raise HTTPException(404, "Community not found.")
    return {"code": code}


@api.get("/admin/queue")
async def queue(_: dict = Depends(admin)):
    held = await db.listings.find({"status": "in_review"}).sort("created_at", 1).to_list(100)
    reports = await db.reports.find({"status": "open"}).sort("created_at", 1).to_list(100)
    who = await people([r["giver_id"] for r in held] + [x for r in reports for x in (r["about_id"], r["reporter_id"])])
    out = []
    for r in reports:
        item = {"id": r["_id"], "kind": r["kind"], "reason": r["reason"], "details": r["details"], "created_at": r["created_at"],
                "about": who[r["about_id"]], "reporter": who[r["reporter_id"]]}
        # Chats stay private unless one of the two people in it reports it.
        if r["kind"] == "conversation":
            msgs = await db.messages.find({"request_id": r["target_id"]}).sort("created_at", 1).to_list(200)
            item["messages"] = [{"from": who[m["sender_id"]]["name"] if m["sender_id"] in who else "Member", "body": m["body"]} for m in msgs]
        else:
            row = await db.listings.find_one({"_id": r["target_id"]})
            item["listing"] = row and {"id": row["_id"], "title": row["title"], "status": row["status"]}
        out.append(item)
    return {"held": [listing_out(r, who) for r in held], "reports": out}


@api.post("/admin/listings/{listing_id}/{action}")
async def review(listing_id: str, action: Literal["approve", "remove"], _: dict = Depends(admin)):
    row = await db.listings.find_one({"_id": listing_id, "status": {"$ne": "removed"}})
    if not row:
        raise HTTPException(404, "Item not found.")
    if action == "remove":
        await remove_listing(row)
    else:
        await db.listings.update_one({"_id": listing_id, "status": "in_review"}, {"$set": {"status": "available", "cleared": True}})
    await db.reports.update_many({"target_id": listing_id, "status": "open"}, {"$set": {"status": "closed", "closed_at": now()}})
    return {"ok": True}


@api.post("/admin/reports/{report_id}/close")
async def close_report(report_id: str, _: dict = Depends(admin)):
    await db.reports.update_one({"_id": report_id}, {"$set": {"status": "closed", "closed_at": now()}})
    return {"ok": True}


@api.post("/admin/users/{user_id}/ban")
async def ban(user_id: str, boss: dict = Depends(admin)):
    if user_id == boss["_id"]:
        raise HTTPException(409, "You can't remove yourself.")
    if not (await db.users.update_one({"_id": user_id}, {"$set": {"banned": True}})).matched_count:
        raise HTTPException(404, "Person not found.")
    async for row in db.listings.find({"giver_id": user_id, "status": {"$in": [*OPEN, "in_review"]}}):
        await remove_listing(row)
    async for r in db.requests.find({"requester_id": user_id, "status": {"$in": list(LIVE)}}):
        await db.requests.update_one({"_id": r["_id"]}, {"$set": {"status": "closed", "updated_at": now()}})
        if r["status"] == "accepted":
            await db.listings.update_one({"_id": r["listing_id"], "status": "reserved"}, {"$set": {"status": "available"}})
    await db.reports.update_many({"about_id": user_id, "status": "open"}, {"$set": {"status": "closed", "closed_at": now()}})
    return {"ok": True}


@api.get("/dev-photos/{name}")
async def dev_photo(name: str, exp: int, sig: str):
    data = photos.read_local(name, exp, sig)
    if data is None:
        raise HTTPException(404, "Not found")
    return Response(data, media_type="image/jpeg")


# ---------------------------------------------------------------- app

@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
    except Exception:
        log.exception("could not create indexes")
    if not config.IS_DEV:
        for name, ok in {"CLERK_SECRET_KEY": config.CLERK_SECRET_KEY, "photo storage (R2)": photos.configured(),
                         "email (RESEND_API_KEY, SENDER_EMAIL)": config.RESEND_API_KEY and config.SENDER_EMAIL,
                         "ADMIN_EMAILS": config.ADMIN_EMAILS}.items():
            if not ok:
                log.warning("not configured: %s", name)
    yield


app = FastAPI(title="Trenston giveaway", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=config.ORIGINS, allow_methods=["*"], allow_headers=["Authorization", "Content-Type"])


@app.middleware("http")
async def no_store(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("Cache-Control", "private, no-store")
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    return resp


app.include_router(api)
