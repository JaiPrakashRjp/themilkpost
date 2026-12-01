"""real Nandini milk packets, each with its picture, in the Milk category

The pictures live in app/seed_data/images (served at /media/catalog) and are recorded here as image_path,
so they are part of the catalogue for good: admin uploads go to a different folder and never touch them.
Pack sizes come from the pack photos on kmfnandini.coop; "Standard" means the site shows no size. The admin
can correct any size or retire any packet from the Packets screen.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

BRAND = "Nandini"

# (name, size, picture)
MILK = [
    ("Pasteurised Toned Milk", "500 ml", "pasteurised-toned-milk"),
    ("Double Toned Milk", "500 ml", "double-toned-milk"),
    ("Homogenised Cow's Pure Milk", "500 ml", "homogenised-cows-pure-milk"),
    ("Homogenised Toned Milk", "500 ml", "homogenised-toned-milk"),
    ("Samrudhi Pasteurized Full Cream Milk", "1 L", "samrudhi-full-cream-milk"),
    ("Special Toned Milk", "250 ml", "special-toned-milk"),
    ("Shubham Gold Milk", "1 L", "shubham-gold-milk"),
    ("Shubham Pasteurised Homogenised Standardised Milk", "500 ml", "shubham-standardised-milk"),
    ("Desi Cow Milk", "500 ml", "desi-cow-milk"),
    ("Buffalo Milk", "Standard", "buffalo-milk"),
    ("Santhrupthi Milk", "Standard", "santhrupthi-milk"),
    ("N-PRO Milk", "Standard", "n-pro-milk"),
    ("Delhi Cow Milk", "1 L", "delhi-cow-milk"),
    ("Delhi Sampoorna", "1 L", "delhi-sampoorna"),
    ("Delhi Samruddi", "500 ml", "delhi-samruddi"),
    ("Delhi Shubam", "500 ml", "delhi-shubam"),
    ("Delhi T-Coffee Milk", "Standard", "delhi-t-coffee-milk"),
    ("Delhi Family Choice Milk", "Standard", "delhi-family-choice-milk"),
    ("Delhi Gold Choice Milk", "Standard", "delhi-gold-choice-milk"),
]


# Packets that already existed before this migration (from the starter catalogue). They keep their row, so
# prices and orders stay attached; they only gain the picture.
PRE_EXISTING = {("Double Toned Milk", "500 ml")}


def upgrade() -> None:
    for name, size, picture in MILK:
        params = dict(brand=BRAND, name=name, size=size, path=f"catalog/{picture}.webp")
        # Inserted only when that packet does not exist yet; runs the same offline (--sql) and online.
        op.execute(sa.text(
            "INSERT INTO products (category_id, brand, name, size_label, image_path) "
            "SELECT c.id, :brand, :name, :size, :path FROM categories c "
            "WHERE c.name = 'Milk' AND NOT EXISTS ("
            "  SELECT 1 FROM products p WHERE p.brand = :brand AND p.name = :name AND p.size_label = :size)"
        ).bindparams(**params))
        # A packet that was already there gets the picture, unless an admin has set one.
        op.execute(sa.text(
            "UPDATE products SET image_path = :path "
            "WHERE brand = :brand AND name = :name AND size_label = :size AND image_path IS NULL"
        ).bindparams(**params))


def downgrade() -> None:
    # Removes the packets this migration added and anything that points at them. It stops with an error,
    # instead of silently deleting history, if an order already contains one of them.
    for name, size, picture in MILK:
        params = dict(brand=BRAND, name=name, size=size)
        if (name, size) in PRE_EXISTING:
            op.execute(sa.text(
                "UPDATE products SET image_path = NULL "
                "WHERE brand = :brand AND name = :name AND size_label = :size AND image_path = :path"
            ).bindparams(path=f"catalog/{picture}.webp", **params))
            continue
        match = "SELECT id FROM products WHERE brand = :brand AND name = :name AND size_label = :size"
        for sql in (
            f"DELETE FROM price_history WHERE milkman_product_id IN "
            f"(SELECT id FROM milkman_products WHERE product_id IN ({match}))",
            f"DELETE FROM cart_items WHERE product_id IN ({match})",
            f"DELETE FROM milkman_products WHERE product_id IN ({match})",
            f"DELETE FROM products WHERE id IN ({match})",
        ):
            op.execute(sa.text(sql).bindparams(**params))
