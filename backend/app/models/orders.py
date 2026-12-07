from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.constants import OrderStatus, sql_in
from app.models.base import Base, CreatedAtMixin
from app.models.catalog import Product


class CartItem(Base):
    """A customer's saved cart. Lives in the database so it follows them to any device, and is emptied when
    they place the order or delete the items."""

    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("customer_id", "product_id", name="uq_cart_items_pair"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id", ondelete="CASCADE"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Order(Base, CreatedAtMixin):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint(f"status IN ({sql_in(OrderStatus)})", name="status_valid"),
        # The milkman's daily delivery list reads by (milkman, day).
        Index("ix_orders_milkman_delivery", "milkman_id", "delivery_date"),
        Index("ix_orders_customer_id", "customer_id", "delivery_date"),
        # A daily supply gets at most one order per day, so running the daily job twice can never double it.
        UniqueConstraint("subscription_id", "delivery_date", name="uq_orders_subscription_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # milkman_id is repeated here (it is also on the customer) so every tenant query is a single filter.
    milkman_id: Mapped[int] = mapped_column(ForeignKey("milkmen.id"))
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    delivery_date: Mapped[date] = mapped_column(Date)
    # Set when the order was placed automatically by the customer's daily supply.
    subscription_id: Mapped[int | None] = mapped_column(ForeignKey("subscriptions.id"))
    status: Mapped[str] = mapped_column(String(20), server_default=text(f"'{OrderStatus.PLACED.value}'"))
    items_total: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    # Only the first version of the app charged a fee per order. Orders now cost just their packets;
    # MILKpost's fee is added to each top-up (see WalletEntry).
    platform_fee: Mapped[Decimal] = mapped_column(Numeric(6, 2), server_default=text("0"))

    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        Index("ix_order_items_order_id", "order_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    # The milkman's price at the time of ordering, so later price changes never rewrite history.
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    # His cost at the time, when he had entered one. Copied for the same reason as the price.
    cost_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))

    product: Mapped[Product] = relationship()
