"""seed categories and a starter master catalogue

The admin manages the real catalogue (and pictures) afterwards; these rows just make a fresh install usable.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-30
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CATEGORIES = ["Milk", "Curd", "Buttermilk", "Paneer & Butter", "Ghee"]

# (category, brand, name, size)
PRODUCTS = [
    ("Milk", "Nandini", "Toned Milk", "500 ml"),
    ("Milk", "Nandini", "Toned Milk", "1 L"),
    ("Milk", "Nandini", "Homogenised Milk", "500 ml"),
    ("Milk", "Nandini", "Cow Milk", "500 ml"),
    ("Milk", "Heritage", "Full Cream Milk", "500 ml"),
    ("Milk", "Nandini", "Double Toned Milk", "500 ml"),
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

categories = sa.table("categories", sa.column("id", sa.Integer), sa.column("name", sa.String),
                      sa.column("sort_order", sa.Integer))
products = sa.table("products", sa.column("category_id", sa.Integer), sa.column("brand", sa.String),
                    sa.column("name", sa.String), sa.column("size_label", sa.String))


def upgrade() -> None:
    op.bulk_insert(categories, [{"name": n, "sort_order": i} for i, n in enumerate(CATEGORIES)])
    # The category id is looked up inside the INSERT, so this also works with --sql (offline) runs.
    for cat, brand, name, size in PRODUCTS:
        category_id = sa.select(categories.c.id).where(categories.c.name == cat).scalar_subquery()
        op.execute(products.insert().values(category_id=category_id, brand=brand, name=name, size_label=size))


def downgrade() -> None:
    op.execute(sa.delete(products))
    op.execute(sa.delete(categories))
