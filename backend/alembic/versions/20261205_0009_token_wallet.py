"""token wallet, and packet cost prices

Customers pay their milkman directly (UPI or cash) and he adds tokens to their book; each order spends tokens.
A milkman can also enter his UPI ID and what each packet costs him, so the app can show his profit.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009"
down_revision: Union[str, None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "wallet_entries",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("customer_id", sa.Integer(), nullable=False),
        sa.Column("milkman_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("tokens", sa.Numeric(10, 2), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=True),
        sa.Column("note", sa.String(length=200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('topup', 'order', 'refund', 'adjustment')", name=op.f("ck_wallet_entries_kind_valid")),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], name=op.f("fk_wallet_entries_customer_id_customers")),
        sa.ForeignKeyConstraint(["milkman_id"], ["milkmen.id"], name=op.f("fk_wallet_entries_milkman_id_milkmen")),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], name=op.f("fk_wallet_entries_order_id_orders")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wallet_entries")),
    )
    op.create_index("ix_wallet_entries_book", "wallet_entries", ["customer_id", "milkman_id"])
    op.create_index("ix_wallet_entries_milkman_id", "wallet_entries", ["milkman_id", "created_at"])
    op.add_column("milkmen", sa.Column("upi_id", sa.String(length=100), nullable=True))
    op.add_column("milkman_products", sa.Column("cost_price", sa.Numeric(10, 2), nullable=True))
    op.add_column("order_items", sa.Column("cost_price", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("order_items", "cost_price")
    op.drop_column("milkman_products", "cost_price")
    op.drop_column("milkmen", "upi_id")
    op.drop_index("ix_wallet_entries_milkman_id", table_name="wallet_entries")
    op.drop_index("ix_wallet_entries_book", table_name="wallet_entries")
    op.drop_table("wallet_entries")
