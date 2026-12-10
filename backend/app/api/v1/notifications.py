from datetime import datetime, timedelta, timezone

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import delete, func, select, update

from app.api.deps import DB, CurrentUser
from app.models import Notification

router = APIRouter(prefix="/notifications", tags=["notifications"])

KEEP_DAYS = 60  # read messages older than this are cleaned up


class NotificationOut(BaseModel):
    id: int
    message: str
    link: str | None
    created_at: str
    read: bool


class NotificationsOut(BaseModel):
    unread: int
    items: list[NotificationOut]  # newest first


@router.get("", response_model=NotificationsOut)
def list_notifications(user: CurrentUser, db: DB) -> NotificationsOut:
    """The latest 40 messages for the signed-in person, and how many they have not seen yet.
    The app asks every few seconds, so this is kept small and indexed."""
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id)
                      .order_by(Notification.id.desc()).limit(40)).all()
    unread = db.scalar(select(func.count(Notification.id)).where(
        Notification.user_id == user.id, Notification.read_at.is_(None)))
    return NotificationsOut(unread=unread, items=[
        NotificationOut(id=n.id, message=n.message, link=n.link, created_at=n.created_at.isoformat(),
                        read=n.read_at is not None) for n in rows])


@router.post("/read")
def mark_all_read(user: CurrentUser, db: DB) -> dict:
    now = datetime.now(timezone.utc)
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
               .values(read_at=now))
    db.execute(delete(Notification).where(Notification.user_id == user.id, Notification.read_at.is_not(None),
                                          Notification.created_at < now - timedelta(days=KEEP_DAYS)))
    db.commit()
    return {"ok": True}
