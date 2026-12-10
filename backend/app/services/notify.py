"""Notifications: a short message saved for one person at the moment something happens.

These only add the row. The caller commits, so a message exists exactly when the action it tells about does."""

from sqlalchemy.orm import Session

from app.models import Customer, Milkman, Notification


def send(db: Session, user_id: int, message: str, link: str | None = None) -> None:
    db.add(Notification(user_id=user_id, message=message[:300], link=link))


def to_milkman(db: Session, milkman_id: int, message: str, link: str | None = "/milkman") -> None:
    m = db.get(Milkman, milkman_id)
    if m:
        send(db, m.user_id, message, link)


def to_customer(db: Session, customer_id: int, message: str, link: str | None = "/") -> None:
    c = db.get(Customer, customer_id)
    if c:
        send(db, c.user_id, message, link)


def money(amount) -> str:
    """₹46 or ₹46.50: whole rupees stay whole."""
    n = float(amount)
    return f"₹{n:,.0f}" if n == int(n) else f"₹{n:,.2f}"
