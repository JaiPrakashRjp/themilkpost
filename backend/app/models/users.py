from datetime import datetime, time

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Time, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.constants import Role, sql_in
from app.models.base import Base, CreatedAtMixin


class User(Base, CreatedAtMixin):
    """Everyone who can sign in: admin, milkman or customer."""

    __tablename__ = "users"
    __table_args__ = (CheckConstraint(f"role IN ({sql_in(Role)})", name="role_valid"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    # The mobile number is the login ID and belongs to exactly one account, so it decides the role.
    role: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(10), unique=True)
    # Empty for accounts that will sign in with an OTP instead of a password.
    password_hash: Mapped[str | None] = mapped_column(String(100))
    # Only ever a verified address (a code was sent to it and typed back), always in lower case. Codes for
    # "forgot password" are sent here.
    email: Mapped[str | None] = mapped_column(String(254), unique=True)
    # Sign-ins from before this moment stop working, so a reset logs out anyone who had the old password.
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Milkman(Base, CreatedAtMixin):
    """A milkman is a tenant: his customers, prices and orders belong to him alone."""

    __tablename__ = "milkmen"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    shop_name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str | None] = mapped_column(String(300))
    # Customers can order for tomorrow only until this time. Each milkman sets his own.
    order_cutoff: Mapped[time] = mapped_column(Time, server_default=text("'21:00'"))
    # Where customers pay him. Shown in their wallet; the app never touches the money.
    upi_id: Mapped[str | None] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))

    user: Mapped[User] = relationship()


class Customer(Base, CreatedAtMixin):
    """A household tied to exactly one milkman."""

    __tablename__ = "customers"
    __table_args__ = (Index("ix_customers_milkman_id", "milkman_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    milkman_id: Mapped[int] = mapped_column(ForeignKey("milkmen.id"))
    address: Mapped[str | None] = mapped_column(String(300))
    route: Mapped[str | None] = mapped_column(String(80))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))

    user: Mapped[User] = relationship()
    milkman: Mapped[Milkman] = relationship()
