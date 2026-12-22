"""One-time codes sent by email: made, limited, and checked."""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AuthCode

TTL_MINUTES = 10
MAX_TRIES = 5
RESEND_AFTER_SECONDS = 60
MAX_PER_HOUR = 5


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(purpose: str, target: str, code: str) -> str:
    # Mixed with the server's secret, so a leaked table cannot be turned back into codes cheaply.
    return hashlib.sha256(f"{get_settings().jwt_secret}:{purpose}:{target}:{code}".encode()).hexdigest()


def issue(db: Session, purpose: str, target: str, user_id: int | None = None, payload: dict | None = None) -> str:
    """Makes a fresh code for this purpose and email, retiring any earlier one. The caller emails it, then commits."""
    now = _now()
    latest = db.scalar(select(func.max(AuthCode.created_at)).where(AuthCode.purpose == purpose, AuthCode.target == target))
    if latest and (now - latest).total_seconds() < RESEND_AFTER_SECONDS:
        raise HTTPException(429, "Please wait a minute before asking for another code.")
    last_hour = db.scalar(select(func.count(AuthCode.id)).where(
        AuthCode.purpose == purpose, AuthCode.target == target, AuthCode.created_at > now - timedelta(hours=1)))
    if last_hour >= MAX_PER_HOUR:
        raise HTTPException(429, "Too many codes were asked for. Please try again in an hour.")
    db.execute(update(AuthCode).where(AuthCode.purpose == purpose, AuthCode.target == target,
                                      AuthCode.used_at.is_(None)).values(used_at=now))
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(AuthCode(purpose=purpose, target=target, user_id=user_id, code_hash=_hash(purpose, target, code),
                    payload=payload, expires_at=now + timedelta(minutes=TTL_MINUTES)))
    return code


def withdraw(db: Session, purpose: str, target: str) -> None:
    """The email could not be sent, so that code is dropped and does not count against the person's limits."""
    latest = db.scalar(select(AuthCode).where(AuthCode.purpose == purpose, AuthCode.target == target)
                       .order_by(AuthCode.id.desc()).limit(1))
    if latest:
        db.delete(latest)
    db.commit()


def check(db: Session, purpose: str, target: str, code: str) -> AuthCode:
    """Returns the code's row when `code` is right, and uses it up. Otherwise refuses, counting the wrong try."""
    row = db.scalar(select(AuthCode).where(AuthCode.purpose == purpose, AuthCode.target == target,
                                           AuthCode.used_at.is_(None)).order_by(AuthCode.id.desc()).limit(1)
                    .with_for_update())
    if not row or row.expires_at < _now():
        raise HTTPException(400, "This code has expired. Please ask for a new one.")
    if row.attempts >= MAX_TRIES:
        raise HTTPException(400, "Too many wrong tries. Please ask for a new code.")
    if not hmac.compare_digest(row.code_hash, _hash(purpose, target, code.strip())):
        row.attempts += 1
        if row.attempts >= MAX_TRIES:
            row.used_at = _now()
        db.commit()  # the wrong try must be remembered even though this request fails
        left = MAX_TRIES - row.attempts
        tries = "try" if left == 1 else "tries"
        raise HTTPException(400, "That code is not right." + (f" {left} {tries} left." if left else " Please ask for a new code."))
    row.used_at = _now()
    return row


def mask(email: str) -> str:
    """ravi.kumar@gmail.com -> r***@gmail.com"""
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}"
