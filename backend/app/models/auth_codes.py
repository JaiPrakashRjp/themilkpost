from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class AuthCode(Base):
    """A one-time code emailed to someone: to finish signing up, to reset a forgotten password, or to add an email.

    Only a hash of the code is kept. A code works once, for ten minutes, and burns after five wrong tries. For a
    sign-up, `payload` holds the details they typed (the password already hashed) until the code proves the email."""

    __tablename__ = "auth_codes"
    __table_args__ = (Index("ix_auth_codes_purpose_target_id", "purpose", "target", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    purpose: Mapped[str] = mapped_column(String(20))  # signup | reset | email
    target: Mapped[str] = mapped_column(String(254))  # the email the code was sent to, lower case
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    code_hash: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict | None] = mapped_column(JSON)
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
