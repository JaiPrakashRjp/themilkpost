import uuid
from pathlib import Path

from fastapi import HTTPException

from app.core.config import get_settings

MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_PROOF_BYTES = 5 * 1024 * 1024  # a phone screenshot of a payment


def image_url(path: str | None) -> str | None:
    return f"/media/{path}" if path else None


def image_kind(data: bytes) -> tuple[str, str] | None:
    """(extension, content type), decided from the file's own bytes, never from the name or type the client claims."""
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    return None


def _extension(data: bytes) -> str | None:
    kind = image_kind(data)
    return kind[0] if kind else None


def save_product_image(product_id: int, data: bytes) -> str:
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "The picture is too large. Use one under 2 MB.")
    ext = _extension(data)
    if not ext:
        raise HTTPException(422, "Upload a JPG, PNG or WebP picture.")
    folder = Path(get_settings().storage_dir) / "products"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{product_id}-{uuid.uuid4().hex[:10]}{ext}"
    (folder / name).write_bytes(data)
    return f"products/{name}"
