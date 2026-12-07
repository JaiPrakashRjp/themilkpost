from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.constants import WalletKind, sql_in
from app.models.base import Base


class WalletEntry(Base):
    """One line in a customer's token book with one milkman. The balance is the sum of the lines.

    The customer pays the milkman directly (UPI or cash) and the milkman adds the tokens here. Each order then
    spends tokens, so nothing is paid again at the door."""

    __tablename__ = "wallet_entries"
    __table_args__ = (
        CheckConstraint(f"kind IN ({sql_in(WalletKind)})", name="kind_valid"),
        Index("ix_wallet_entries_book", "customer_id", "milkman_id"),
        Index("ix_wallet_entries_milkman_id", "milkman_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    milkman_id: Mapped[int] = mapped_column(ForeignKey("milkmen.id"))
    kind: Mapped[str] = mapped_column(String(20))
    tokens: Mapped[Decimal] = mapped_column(Numeric(10, 2))  # + added, - spent
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"))
    note: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
