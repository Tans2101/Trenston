"""Item photos. Always re-encoded, which strips the GPS location phones hide inside them."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from functools import lru_cache
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

import config

LOCAL_DIR = Path(__file__).parent / ".local-photos"
_LOCAL_SECRET = secrets.token_bytes(32)
Image.MAX_IMAGE_PIXELS = 60_000_000


class BadPhoto(ValueError):
    pass


def configured() -> bool:
    return bool(config.R2_BUCKET and config.R2_KEY_ID and config.R2_SECRET and config.R2_ENDPOINT)


@lru_cache(maxsize=1)
def _client():
    import boto3
    from botocore.client import Config
    return boto3.client("s3", endpoint_url=config.R2_ENDPOINT, aws_access_key_id=config.R2_KEY_ID,
                        aws_secret_access_key=config.R2_SECRET, config=Config(signature_version="s3v4"),
                        region_name="auto")


def clean(data: bytes) -> bytes:
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as raw:
            img = ImageOps.exif_transpose(raw)
            img.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            if img.mode != "RGB":
                rgba = img.convert("RGBA")
                img = Image.new("RGB", rgba.size, (255, 255, 255))
                img.paste(rgba, mask=rgba.getchannel("A"))
            out = BytesIO()
            img.info.clear()
            img.save(out, "JPEG", quality=82, optimize=True, progressive=True)
            return out.getvalue()
    except Exception as exc:
        raise BadPhoto("That file could not be read as a photo. Use a JPG or PNG.") from exc


def small(key: str) -> str:
    return key.removesuffix(".jpg") + ".s.jpg"


def save(data: bytes) -> str:
    """Store the photo and a small copy, so browsing is light on mobile data."""
    key = f"giveaway/{secrets.token_urlsafe(24)}.jpg"
    with Image.open(BytesIO(data)) as img:
        img.thumbnail((520, 520), Image.Resampling.LANCZOS)
        out = BytesIO()
        img.convert("RGB").save(out, "JPEG", quality=78, optimize=True, progressive=True)
    _put(small(key), out.getvalue())
    _put(key, data)
    return key


def _put(key: str, data: bytes) -> None:
    if configured():
        _client().put_object(Bucket=config.R2_BUCKET, Key=key, Body=data, ContentType="image/jpeg",
                             CacheControl="private, max-age=3600")
    elif config.IS_DEV:
        LOCAL_DIR.mkdir(exist_ok=True)
        (LOCAL_DIR / key.split("/")[1]).write_bytes(data)
    else:
        raise RuntimeError("Photo storage (R2) is not configured")


def delete(key: str) -> None:
    for k in (key, small(key)):
        if configured():
            _client().delete_object(Bucket=config.R2_BUCKET, Key=k)
        elif config.IS_DEV:
            (LOCAL_DIR / k.split("/")[1]).unlink(missing_ok=True)


def _sign(name: str, exp: int) -> str:
    return hmac.new(_LOCAL_SECRET, f"{name}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def url(key: str) -> str:
    """A link that expires, but stays the same for hours so browsers don't download a photo twice."""
    return _url(key, int(time.time() // (3 * 3600)))


@lru_cache(maxsize=20000)
def _url(key: str, period: int) -> str:
    if configured():
        return _client().generate_presigned_url(
            "get_object", Params={"Bucket": config.R2_BUCKET, "Key": key}, ExpiresIn=6 * 3600)
    name, exp = key.split("/")[1], (period + 2) * 3 * 3600
    return f"/api/v1/dev-photos/{name}?exp={exp}&sig={_sign(name, exp)}"


def read_local(name: str, exp: int, sig: str) -> bytes | None:
    if not config.IS_DEV or exp < time.time() or not hmac.compare_digest(sig, _sign(name, exp)):
        return None
    path = LOCAL_DIR / name
    return path.read_bytes() if path.is_file() else None
