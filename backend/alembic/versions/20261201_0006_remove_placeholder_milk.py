"""remove the five placeholder milk packets that the real Nandini packets replace

A placeholder that no order refers to is deleted outright, along with the prices and carts that pointed at it.
One an order already contains is kept but switched off, so the order keeps showing what was bought.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (brand, name, size) of the packets created by migration 0002 that real Nandini packets replace.
PLACEHOLDERS = [
    ("Nandini", "Toned Milk", "500 ml"),
    ("Nandini", "Toned Milk", "1 L"),
    ("Nandini", "Homogenised Milk", "500 ml"),
    ("Nandini", "Cow Milk", "500 ml"),
    ("Heritage", "Full Cream Milk", "500 ml"),
]

# ids of those packets that no order contains
UNUSED = (
    "SELECT p.id FROM products p WHERE p.brand = :brand AND p.name = :name AND p.size_label = :size "
    "AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)"
)


def upgrade() -> None:
    for brand, name, size in PLACEHOLDERS:
        params = dict(brand=brand, name=name, size=size)
        for sql in (
            f"DELETE FROM price_history WHERE milkman_product_id IN "
            f"(SELECT id FROM milkman_products WHERE product_id IN ({UNUSED}))",
            f"DELETE FROM cart_items WHERE product_id IN ({UNUSED})",
            f"DELETE FROM milkman_products WHERE product_id IN ({UNUSED})",
            f"DELETE FROM products WHERE id IN ({UNUSED})",
            # whatever an order still contains stays, but no shop sells it any more
            "UPDATE products SET is_active = false "
            "WHERE brand = :brand AND name = :name AND size_label = :size",
        ):
            op.execute(sa.text(sql).bindparams(**params))


def downgrade() -> None:
    # Puts the placeholder packets back (switched on). Prices and carts that were deleted with them do not return.
    for brand, name, size in PLACEHOLDERS:
        params = dict(brand=brand, name=name, size=size)
        op.execute(sa.text(
            "INSERT INTO products (category_id, brand, name, size_label) "
            "SELECT c.id, :brand, :name, :size FROM categories c WHERE c.name = 'Milk' AND NOT EXISTS ("
            "  SELECT 1 FROM products p WHERE p.brand = :brand AND p.name = :name AND p.size_label = :size)"
        ).bindparams(**params))
        op.execute(sa.text(
            "UPDATE products SET is_active = true "
            "WHERE brand = :brand AND name = :name AND size_label = :size"
        ).bindparams(**params))
