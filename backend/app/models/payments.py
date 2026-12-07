from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, LargeBinary, Numeric, String, UniqueConstraint, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.constants import PaymentStatus, SubscriptionStatus, sql_in
from app.models.base import Base, CreatedAtMixin
from app.models.catalog import Product


class PaymentRequest(Base, CreatedAtMixin):
    """A customer says they paid their milkman and uploads the screenshot. The tokens are added only when the
    milkman approves, so the screenshot is kept in the database (private to those two people) as the record."""

    __tablename__ = "payment_requests"
    __table_args__ = (
        CheckConstraint(f"status IN ({sql_in(PaymentStatus)})", name="status_valid"),
        CheckConstraint("amount > 0", name="amount_positive"),
        Index("ix_payment_requests_milkman", "milkman_id", "status", "created_at"),
        Index("ix_payment_requests_customer", "customer_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    milkman_id: Mapped[int] = mapped_column(ForeignKey("milkmen.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))  # what the customer says they paid
    status: Mapped[str] = mapped_column(String(20), server_default=PaymentStatus.PENDING.value)
    image: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)  # loaded only when someone opens the picture
    image_type: Mapped[str] = mapped_column(String(30))
    reject_reason: Mapped[str | None] = mapped_column(String(200))
    wallet_entry_id: Mapped[int | None] = mapped_column(ForeignKey("wallet_entries.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Subscription(Base, CreatedAtMixin):
    """A customer's daily supply: the same packets every morning, ordered for them each day until they pause it.

    The order for a day is placed when that day's ordering closes (see services/daily.py). Anything the customer
    adds to the cart for the same day is a separate order and arrives with it on the same stop."""

    __tablename__ = "subscriptions"
    __table_args__ = (CheckConstraint(f"status IN ({sql_in(SubscriptionStatus)})", name="status_valid"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), unique=True)
    status: Mapped[str] = mapped_column(String(20), server_default=SubscriptionStatus.ACTIVE.value)
    pause_reason: Mapped[str | None] = mapped_column(String(200))
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The first delivery day it covers: never a day whose ordering had already closed when it was set up.
    start_date: Mapped[date] = mapped_column(Date)
    # Set when a day was skipped (not enough tokens, or nothing left to sell); cleared when a day goes through.
    last_skipped_on: Mapped[date | None] = mapped_column(Date)
    last_skip_note: Mapped[str | None] = mapped_column(String(200))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    items: Mapped[list["SubscriptionItem"]] = relationship(cascade="all, delete-orphan", order_by="SubscriptionItem.id")


class SubscriptionItem(Base):
    __tablename__ = "subscription_items"
    __table_args__ = (
        UniqueConstraint("subscription_id", "product_id", name="uq_subscription_items_pair"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    subscription_id: Mapped[int] = mapped_column(ForeignKey("subscriptions.id", ondelete="CASCADE"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)

    product: Mapped[Product] = relationship()
