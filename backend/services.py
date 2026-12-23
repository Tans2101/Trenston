"""Prove the real services work, by using them. Run at startup, and shown on the admin page.

Until the required ones pass, /api/health answers 503, so the host keeps the previous version live
instead of replacing it with one that can't sign people in or save photos."""
from __future__ import annotations

import asyncio
import logging
import uuid
from io import BytesIO

import httpx
from PIL import Image

import auth
import config
import helper
import photos

log = logging.getLogger("giveaway")
REQUIRED = ("database", "photos", "sign_in")
ready = False
last: dict[str, str] = {}      # service -> "ok" or what is wrong


async def _database(db) -> None:
    _id = uuid.uuid4().hex
    await db.selfcheck.insert_one({"_id": _id})
    found = await db.selfcheck.find_one({"_id": _id})
    await db.selfcheck.delete_one({"_id": _id})
    if not found:
        raise RuntimeError("wrote a record but could not read it back")


async def _photos(client: httpx.AsyncClient) -> None:
    if not photos.configured():
        raise RuntimeError("the R2 settings are missing")
    buf = BytesIO()
    Image.new("RGB", (8, 8)).save(buf, "JPEG")
    key = await asyncio.to_thread(photos.save, buf.getvalue())
    try:
        r = await client.get(photos.url(key))
        if r.status_code != 200 or r.content != buf.getvalue():
            raise RuntimeError(f"saved a photo but could not open its link ({r.status_code})")
    finally:
        await asyncio.to_thread(photos.delete, key)


async def _sign_in(client: httpx.AsyncClient) -> None:
    if not config.CLERK_SECRET_KEY:
        raise RuntimeError("CLERK_SECRET_KEY is missing")
    public = set(await auth.signing_keys())
    r = await client.get(f"{auth.CLERK_API}/jwks", headers={"Authorization": f"Bearer {config.CLERK_SECRET_KEY}"})
    if r.status_code != 200:
        raise RuntimeError(f"Clerk refused the secret key ({r.status_code})")
    if not public & {k["kid"] for k in r.json().get("keys", [])}:
        raise RuntimeError("the secret key belongs to a different Clerk project than CLERK_JWKS_URL")


async def _email(client: httpx.AsyncClient) -> None:
    if not (config.RESEND_API_KEY and config.SENDER_EMAIL):
        raise RuntimeError("RESEND_API_KEY or SENDER_EMAIL is missing")
    r = await client.get("https://api.resend.com/domains", headers={"Authorization": f"Bearer {config.RESEND_API_KEY}"})
    if r.status_code in (401, 403) and "restricted" in r.text:
        return      # a send-only key can't list domains, which is fine
    if r.status_code != 200:
        raise RuntimeError(f"Resend refused the key ({r.status_code})")
    domain = config.SENDER_EMAIL.rsplit("@", 1)[-1].strip(" >").lower()
    states = {d["name"].lower(): d.get("status") for d in r.json().get("data", [])}
    if not any(domain == n or domain.endswith("." + n) for n, s in states.items() if s == "verified"):
        raise RuntimeError(f"{domain} is not verified in Resend")


async def _photo_help(client: httpx.AsyncClient) -> None:
    if not helper.KEY:
        raise RuntimeError("ANTHROPIC_API_KEY is missing")
    r = await client.get(f"https://api.anthropic.com/v1/models/{helper.MODEL}",
                         headers={"x-api-key": helper.KEY, "anthropic-version": "2023-06-01"})
    if r.status_code != 200:
        raise RuntimeError(f"the AI service refused the key or model ({r.status_code})")


async def check(db) -> dict[str, str]:
    global ready, last
    async with httpx.AsyncClient(timeout=20) as client:
        jobs = {"database": _database(db), "photos": _photos(client), "sign_in": _sign_in(client),
                "email": _email(client), "photo_help": _photo_help(client)}
        done = await asyncio.gather(*jobs.values(), return_exceptions=True)
    # Our own messages are safe to show. Anything unexpected is named by type only, so no secret can leak.
    last = {name: "ok" if r is None else str(r) if type(r) is RuntimeError else f"failed ({type(r).__name__})"
            for name, r in zip(jobs, done)}
    if all(last[n] == "ok" for n in REQUIRED):
        ready = True
    for name, state in last.items():
        if state != "ok":
            log.warning("service check: %s %s", name, state)
    return last


async def until_ready(db) -> None:
    while not ready:
        try:
            await check(db)
        except Exception:
            log.exception("service check crashed")
        if not ready:
            await asyncio.sleep(15)
