"""Clerk sign-in: verify the session token, then load the person's profile once."""
from __future__ import annotations

import json
import time
from typing import Any

import httpx
import jwt
from fastapi import HTTPException
from jwt.algorithms import RSAAlgorithm

import config

CLERK_API = "https://api.clerk.com/v1"
_keys: dict[str, Any] = {}
_keys_at = 0.0


async def signing_keys(force: bool = False) -> dict[str, Any]:
    global _keys, _keys_at
    if _keys and not force and time.time() - _keys_at < 3600:
        return _keys
    # A stream of made-up key ids must not turn into a stream of requests to Clerk.
    if _keys and force and time.time() - _keys_at < 30:
        return _keys
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.get(config.CLERK_JWKS_URL)
        r.raise_for_status()
    _keys = {k["kid"]: k for k in r.json().get("keys", [])}
    _keys_at = time.time()
    return _keys


async def verify_token(token: str) -> str:
    """Return the Clerk user id for a valid session token, or raise 401."""
    try:
        kid = jwt.get_unverified_header(token).get("kid")
        key = (await signing_keys()).get(kid) or (await signing_keys(force=True)).get(kid)
        if not key:
            raise jwt.InvalidTokenError("unknown key")
        payload = jwt.decode(
            token, RSAAlgorithm.from_jwk(json.dumps(key)), algorithms=["RS256"],
            issuer=config.CLERK_ISSUER, leeway=10,
            options={"require": ["exp", "sub"], "verify_aud": False},
        )
        # Browsers always name the site a token was made for. Phone apps have no site, so they send none.
        site = (payload.get("azp") or "").rstrip("/")
        if (site not in config.ORIGINS and (site or not config.NATIVE_APPS)) or not payload.get("sid"):
            raise jwt.InvalidTokenError("wrong site")
        return payload["sub"]
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Your sign-in has expired. Please sign in again.")
    except httpx.HTTPError:
        raise HTTPException(503, "Sign-in is unavailable right now. Try again in a minute.")


async def fetch_profile(user_id: str) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.get(f"{CLERK_API}/users/{user_id}",
                                 headers={"Authorization": f"Bearer {config.CLERK_SECRET_KEY}"})
            r.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "Could not load your account. Try again in a minute.")
    d = r.json()
    emails = d.get("email_addresses") or []
    main = next((e for e in emails if e.get("id") == d.get("primary_email_address_id")), None) or {}
    return {
        "email": (main.get("email_address") or "").lower(),
        "email_verified": (main.get("verification") or {}).get("status") == "verified",
        "name": " ".join(x for x in [(d.get("first_name") or "").strip(), (d.get("last_name") or "").strip()] if x),
    }


async def delete_account(user_id: str) -> bool:
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.delete(f"{CLERK_API}/users/{user_id}",
                                    headers={"Authorization": f"Bearer {config.CLERK_SECRET_KEY}"})
        return r.status_code in (200, 204, 404)
    except httpx.HTTPError:
        return False
