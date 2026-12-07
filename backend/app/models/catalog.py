from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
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

from app.models.base import Base, CreatedAtMixin


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(60), unique=True)
    sort_order: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class Product(Base, CreatedAtMixin):
    """The admin's master catalogue. Only the admin adds packets and pictures."""

    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("brand", "name", "size_label", name="uq_products_identity"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    brand: Mapped[str] = mapped_column(String(60))
    name: Mapped[str] = mapped_column(String(120))
    size_label: Mapped[str] = mapped_column(String(30))  # "500 ml", "1 kg"
    image_path: Mapped[str | None] = mapped_column(String(300))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))

    category: Mapped[Category] = relationship()


class MilkmanProduct(Base):
    """A packet a milkman has chosen to sell, at his own price. Removing it just switches it off."""

    __tablename__ = "milkman_products"
    __table_args__ = (
        UniqueConstraint("milkman_id", "product_id", name="uq_milkman_products_pair"),
        CheckConstraint("price >= 0", name="price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    milkman_id: Mapped[int] = mapped_column(ForeignKey("milkmen.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    is_available: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # What the packet costs the milkman. Optional: it only feeds his profit figures.
    cost_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    product: Mapped[Product] = relationship()


class PriceHistory(Base):
    """Every price a milkman has set for a packet, so the admin can see how prices moved."""

    __tablename__ = "price_history"
    __table_args__ = (Index("ix_price_history_milkman_product_id", "milkman_product_id", "changed_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    milkman_product_id: Mapped[int] = mapped_column(ForeignKey("milkman_products.id"))
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
