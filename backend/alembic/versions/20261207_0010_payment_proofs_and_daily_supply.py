"""payment screenshots and the daily supply

A customer can upload a screenshot of a UPI payment for their milkman to approve (tokens are added on approval),
and can set up a daily supply: the same packets ordered for them every day until they pause it.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010"
down_revision: Union[str, None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "subscriptions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("customer_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="active", nullable=False),
        sa.Column("pause_reason", sa.String(length=200), nullable=True),
        sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("last_skipped_on", sa.Date(), nullable=True),
        sa.Column("last_skip_note", sa.String(length=200), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('active', 'paused')", name=op.f("ck_subscriptions_status_valid")),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], name=op.f("fk_subscriptions_customer_id_customers")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subscriptions")),
        sa.UniqueConstraint("customer_id", name=op.f("uq_subscriptions_customer_id")),
    )
    op.create_table(
        "subscription_items",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("subscription_id", sa.Integer(), nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_subscription_items_quantity_positive")),
        sa.ForeignKeyConstraint(["subscription_id"], ["subscriptions.id"], ondelete="CASCADE",
                                name=op.f("fk_subscription_items_subscription_id_subscriptions")),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], name=op.f("fk_subscription_items_product_id_products")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subscription_items")),
        sa.UniqueConstraint("subscription_id", "product_id", name="uq_subscription_items_pair"),
    )
    op.add_column("orders", sa.Column("subscription_id", sa.Integer(), nullable=True))
    op.create_foreign_key(op.f("fk_orders_subscription_id_subscriptions"), "orders", "subscriptions",
                          ["subscription_id"], ["id"])
    op.create_unique_constraint("uq_orders_subscription_id", "orders", ["subscription_id", "delivery_date"])

    op.create_table(
        "payment_requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("customer_id", sa.Integer(), nullable=False),
        sa.Column("milkman_id", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
        sa.Column("image", sa.LargeBinary(), nullable=False),
        sa.Column("image_type", sa.String(length=30), nullable=False),
        sa.Column("reject_reason", sa.String(length=200), nullable=True),
        sa.Column("wallet_entry_id", sa.Integer(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('pending', 'approved', 'rejected')", name=op.f("ck_payment_requests_status_valid")),
        sa.CheckConstraint("amount > 0", name=op.f("ck_payment_requests_amount_positive")),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], name=op.f("fk_payment_requests_customer_id_customers")),
        sa.ForeignKeyConstraint(["milkman_id"], ["milkmen.id"], name=op.f("fk_payment_requests_milkman_id_milkmen")),
        sa.ForeignKeyConstraint(["wallet_entry_id"], ["wallet_entries.id"],
                                name=op.f("fk_payment_requests_wallet_entry_id_wallet_entries")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_payment_requests")),
    )
    op.create_index("ix_payment_requests_milkman", "payment_requests", ["milkman_id", "status", "created_at"])
    op.create_index("ix_payment_requests_customer", "payment_requests", ["customer_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_payment_requests_customer", table_name="payment_requests")
    op.drop_index("ix_payment_requests_milkman", table_name="payment_requests")
    op.drop_table("payment_requests")
    op.drop_constraint("uq_orders_subscription_id", "orders", type_="unique")
    op.drop_constraint(op.f("fk_orders_subscription_id_subscriptions"), "orders", type_="foreignkey")
    op.drop_column("orders", "subscription_id")
    op.drop_table("subscription_items")
    op.drop_table("subscriptions")
