"""Checks on what people write before anyone else sees it."""
from __future__ import annotations

import re

# These hold a listing for a person to look at. They never delete anything on their own,
# because "toy gun" and "wine glasses" are fine.
_REVIEW = re.compile(
    r"\b(guns?|firearms?|ammo|ammunition|bullets?|kni(?:fe|ves)|airsoft|tasers?|pepper spray|explosives?|fireworks?|firecrackers?|"
    r"alcohol|beers?|wines?|whisk(?:e)?y|vodka|gin|liquor|cigarettes?|tobacco|vapes?|e-?liquid|juul|"
    r"weed|marijuana|cannabis|cbd|drugs?|pills?|medicines?|medications?|prescriptions?|antibiotics?|"
    r"adult toys?|porn|lingerie|underwear|passports?|ids? cards?|sim cards?|prescribed|"
    r"pupp(?:y|ies)|kittens?|dogs?|cats?|pets?|live animals?|car seats?|helmets?|gas tanks?|lpg)\b", re.I)

# Only a price attached to a number or an explicit sale, so "price tag still on" passes.
_MONEY = re.compile(
    r"(?:[₱$€£]\s?\d)|\b(?:php|peso|pesos|usd)\s?\d{2}|\b\d[\d,.]*\s?(?:php|pesos?|usd)\b|\bfor sale\b|\bgcash\b|\bpaymaya\b", re.I)

_PHONE = re.compile(r"(?<!\d)(?:\+?63|0)[\s().-]*9(?:[\s().-]*\d){9}(?!\d)")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]{2,}")


_STAFF = re.compile(r"trenston|\b(?:admin|administrator|moderator|support|staff)\b", re.I)


def looks_like_staff(name: str) -> bool:
    return bool(_STAFF.search(name or ""))


def needs_review(*texts: str) -> bool:
    return any(_REVIEW.search(t or "") for t in texts)


def asks_for_money(text: str) -> bool:
    return bool(_MONEY.search(text or ""))


def listing_problem(*texts: str) -> str | None:
    joined = " ".join(t or "" for t in texts)
    if _MONEY.search(joined):
        return "Everything here is free. Take out any price or payment details."
    if _PHONE.search(joined) or _EMAIL.search(joined):
        return "Leave out phone numbers and email addresses. There's a separate box for contact details."
    return None
