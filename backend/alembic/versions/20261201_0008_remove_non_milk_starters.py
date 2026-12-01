"""remove the starter curd, buttermilk, paneer, butter and ghee packets

Only the real Nandini milk packets stay. A starter packet that no order refers to is deleted outright, along
with the prices and carts that pointed at it; one an order already contains is kept but switched off, so the
order keeps showing what was bought. The categories stay, ready for the packets that are added later.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008"
down_revision: Union[str, None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (category, brand, name, size) of the packets created by migration 0002 outside the Milk category.
STARTERS = [
    ("Curd", "Nandini", "Curd", "500 g"),
    ("Curd", "Nandini", "Curd", "1 kg"),
    ("Curd", "Heritage", "Thick Curd", "400 g"),
    ("Buttermilk", "Nandini", "Spiced Buttermilk", "200 ml"),
    ("Buttermilk", "Nandini", "Sweet Lassi", "200 ml"),
    ("Paneer & Butter", "Nandini", "Paneer", "200 g"),
    ("Paneer & Butter", "Nandini", "Salted Butter", "100 g"),
    ("Ghee", "Nandini", "Pure Ghee", "500 ml"),
    ("Ghee", "Nandini", "Pure Ghee", "200 ml"),
]

# ids of those packets that no order contains
UNUSED = (
    "SELECT p.id FROM products p WHERE p.brand = :brand AND p.name = :name AND p.size_label = :size "
    "AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)"
)


def upgrade() -> None:
    for _category, brand, name, size in STARTERS:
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
    # Puts the starter packets back (switched on). Prices and carts that were deleted with them do not return.
    for category, brand, name, size in STARTERS:
        params = dict(category=category, brand=brand, name=name, size=size)
        op.execute(sa.text(
            "INSERT INTO products (category_id, brand, name, size_label) "
            "SELECT c.id, :brand, :name, :size FROM categories c WHERE c.name = :category AND NOT EXISTS ("
            "  SELECT 1 FROM products p WHERE p.brand = :brand AND p.name = :name AND p.size_label = :size)"
        ).bindparams(**params))
        op.execute(sa.text(
            "UPDATE products SET is_active = true "
            "WHERE brand = :brand AND name = :name AND size_label = :size"
        ).bindparams(brand=brand, name=name, size=size))
