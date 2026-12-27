"""Settings, all from environment variables."""
from __future__ import annotations

import os

# Values pasted into a dashboard often carry a stray space or line break, which breaks addresses and keys.
_env = {k: v.strip() for k, v in os.environ.items()}

ENVIRONMENT = _env.get("ENVIRONMENT", "production").strip().lower()
IS_DEV = ENVIRONMENT == "development"
# Fake sign-in for local work and tests. Needs both switches, so it can never be on in production.
DEV_AUTH = IS_DEV and _env.get("DEV_AUTH") == "1"

MONGO_URL = _env.get("MONGO_URL", "mongodb://localhost:27017")
# Render sets IS_PULL_REQUEST on temporary test copies. Those get their own database and address,
# so nothing done while testing can reach the real site.
IS_BETA = _env.get("IS_PULL_REQUEST", "").lower() == "true"
BETA_URL = "https://beta.trenston.com"
# Deliberately not DB_NAME: that variable still points at the old Trenston data on Render.
# The free host puts a server to sleep after 15 quiet minutes. Calling our own public address counts as a visit.
STAY_AWAKE_URL = "" if IS_BETA else _env.get("RENDER_EXTERNAL_URL", "").rstrip("/")
MARKET_DB_NAME = "giveaway_beta" if IS_BETA else _env.get("MARKET_DB_NAME", "giveaway")

APP_URL = BETA_URL if IS_BETA else _env.get("APP_URL", "https://www.trenston.com").strip().rstrip("/")
ORIGINS = sorted({
    o.strip().rstrip("/")
    for o in (_env.get("CORS_ORIGINS", "") + "," + APP_URL + ("" if IS_BETA else ",https://www.trenston.com")).split(",")
    if o.strip()
} | ({"http://localhost:3000"} if IS_DEV else set()))

# Turn on when there is a phone app, whose sign-in tokens carry no website address.
NATIVE_APPS = _env.get("NATIVE_APPS") == "1"

ADMIN_EMAILS = {
    e.strip().lower()
    for e in (_env.get("ADMIN_EMAILS") or _env.get("ANALYTICS_ADMIN_EMAIL") or "").split(",")
    if e.strip()
}

CLERK_SECRET_KEY = _env.get("CLERK_SECRET_KEY", "")
CLERK_JWKS_URL = _env.get("CLERK_JWKS_URL") or "https://clerk.trenston.com/.well-known/jwks.json"
CLERK_ISSUER = (_env.get("CLERK_JWT_ISSUER") or CLERK_JWKS_URL.split("/.well-known")[0]).rstrip("/")

RESEND_API_KEY = _env.get("RESEND_API_KEY", "")
SENDER_EMAIL = _env.get("SENDER_EMAIL", "")
# Off: the only emails are sign-in codes (sent by Clerk), unread messages, and reports to admins. Everything else is in the inbox.
ACTIVITY_EMAILS = _env.get("ACTIVITY_EMAILS") == "1"
UNREAD_EMAIL_AFTER = 10  # minutes a message waits unread before we email about it. Once, until they open the chat.

R2_BUCKET = _env.get("R2_BUCKET_NAME", "")
R2_KEY_ID = _env.get("R2_ACCESS_KEY_ID", "")
R2_SECRET = _env.get("R2_SECRET_ACCESS_KEY", "")
R2_ENDPOINT = (_env.get("R2_ENDPOINT") or (
    f"https://{_env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com" if _env.get("R2_ACCOUNT_ID") else ""
)).rstrip("/")

CATEGORIES = [
    "Books and school", "Clothes and shoes", "Electronics", "Furniture", "Home and kitchen",
    "Sports", "Toys and games", "Baby and kids", "Other",
]
CONDITIONS = ["Like new", "Good", "Worn but works", "Needs repair"]
URGENT_REASONS = ["Child safety", "Threats or danger"]      # hidden at once, and first in the admin queue
REPORT_REASONS = ["Not free or asking for money", "Banned or unsafe item", "Harassment", "Scam or fake", "No-show", *URGENT_REASONS, "Someone under 18", "Other"]
TERMS_VERSION = 2        # raise this when the terms change in a way people must agree to again. 2: members must be 18 or older
KEEP_REPORTS_DAYS = 365  # how long a closed report and its evidence are kept

LISTING_DAYS = 30
WANTED_DAYS = 30
MAX_PHOTOS = 4
MAX_PHOTO_BYTES = 12 * 1024 * 1024
REPORTS_TO_HIDE = 3
MAX_OPEN_ASKS = 10       # so nobody asks for everything on the board
LAPSED_DAYS = 7          # after an item expires, how long before people still waiting are let go
MAX_UNANSWERED = 3       # messages someone can send before the giver replies
GONE_DAYS = 14           # how long a shared link still shows an item after it has gone
MAX_SAVED = 200
MAX_ALERTS = 10
RADII = [2, 5, 10, 25, 50, 100]
