"""Cities and distances, with no maps service. City data: GeoNames (CC BY 4.0)."""
from __future__ import annotations

import json
import math
import unicodedata
from pathlib import Path


HOME = "Philippines"
# What people here actually type, and the city it is in.
LOCAL = {"bgc": "taguig", "bonifacio global city": "taguig", "fort bonifacio": "taguig", "mckinley": "taguig", "qc": "quezon city",
         "cubao": "quezon city", "katipunan": "quezon city", "diliman": "quezon city", "alabang": "muntinlupa", "ortigas": "pasig",
         "kapitolyo": "pasig", "rockwell": "makati", "poblacion": "makati", "salcedo": "makati", "legazpi village": "makati",
         "greenhills": "san juan", "malate": "manila", "ermita": "manila", "binondo": "manila", "cdo": "cagayan de oro", "gensan": "general santos"}


def _plain(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))


_CITIES = [(name, country, lat, lng, _plain(name)) for name, country, lat, lng, _ in
           json.loads((Path(__file__).parent / "cities.json").read_text(encoding="utf-8"))]   # biggest first


def _out(c) -> dict:
    return {"name": f"{c[0]}, {c[1]}", "lat": c[2], "lng": c[3]}


def search(q: str, most: int = 8) -> list[dict]:
    q = _plain(q.split(",")[0]).strip()
    if len(q) < 2:
        return []
    q = LOCAL.get(q, q)
    starts = [c for c in _CITIES if c[4].startswith(q)]
    inside = [c for c in _CITIES if f" {q}" in c[4] and not c[4].startswith(q)] if len(starts) < most else []
    # Home first: someone typing "San" means San Fernando before San Diego. Stable, so still biggest first.
    return [_out(c) for c in sorted(starts + inside, key=lambda c: c[1] != HOME)[:most]]


def km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def nearest(lat: float, lng: float) -> dict:
    """The city a phone's location is in or next to, with the point blurred to about 1 km."""
    near = [c for c in _CITIES if abs(c[2] - lat) < 1.5] or _CITIES
    c = min(near, key=lambda c: km(lat, lng, c[2], c[3]))
    return {"name": f"{c[0]}, {c[1]}", "lat": round(lat, 2), "lng": round(lng, 2)}


_BY_NAME: dict[str, list] = {}
for _c in _CITIES:
    _BY_NAME.setdefault(f"{_c[0]}, {_c[1]}", []).append(_c)


def tidy_place(name: str, lat: float, lng: float) -> dict:
    """Keep the city someone chose if it really is there. Otherwise name it from the point."""
    if any(km(lat, lng, c[2], c[3]) < 40 for c in _BY_NAME.get(name, [])):
        return {"name": name, "lat": round(lat, 2), "lng": round(lng, 2)}
    return nearest(lat, lng)


def box(lat: float, lng: float, radius: float) -> dict:
    """A quick database filter around a point. Exact distance is checked afterwards."""
    dlat = radius / 111
    dlng = min(180.0, radius / (111 * max(0.05, math.cos(math.radians(lat)))))
    where: dict = {"place.lat": {"$gte": lat - dlat, "$lte": lat + dlat}}
    if lng - dlng >= -180 and lng + dlng <= 180:
        where["place.lng"] = {"$gte": lng - dlng, "$lte": lng + dlng}
    return where
