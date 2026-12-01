"""Nandini Shubham Gold Milk in the 500 ml size, with its picture

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PARAMS = dict(brand="Nandini", name="Shubham Gold Milk", size="500 ml", path="catalog/shubham-gold-milk-500ml.webp")
MATCH = "SELECT id FROM products WHERE brand = :brand AND name = :name AND size_label = :size"


def upgrade() -> None:
    op.execute(sa.text(
        "INSERT INTO products (category_id, brand, name, size_label, image_path) "
        "SELECT c.id, :brand, :name, :size, :path FROM categories c "
        "WHERE c.name = 'Milk' AND NOT EXISTS (" + MATCH.replace("SELECT id", "SELECT 1") + ")"
    ).bindparams(**PARAMS))


def downgrade() -> None:
    # Stops with an error, instead of silently deleting history, if an order already contains this packet.
    params = {k: v for k, v in PARAMS.items() if k != "path"}
    for sql in (
        f"DELETE FROM price_history WHERE milkman_product_id IN "
        f"(SELECT id FROM milkman_products WHERE product_id IN ({MATCH}))",
        f"DELETE FROM cart_items WHERE product_id IN ({MATCH})",
        f"DELETE FROM milkman_products WHERE product_id IN ({MATCH})",
        f"DELETE FROM products WHERE id IN ({MATCH})",
    ):
        op.execute(sa.text(sql).bindparams(**params))
