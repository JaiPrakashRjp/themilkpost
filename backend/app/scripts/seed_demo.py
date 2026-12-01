"""Creates one demo account per role, for development only:

    python -m app.scripts.seed_demo

Safe to run again: accounts and prices that already exist are left alone. Never run this on a live server,
because the passwords are public.
"""

import sys
from datetime import time

from sqlalchemy import select

from app.core.config import get_settings
from app.core.constants import Role
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import Category, Customer, Milkman, MilkmanProduct, PriceHistory, Product, User

DEMO_PASSWORD = "demo1234"

ADMIN_PHONE, MILKMAN_PHONE, CUSTOMER_PHONE = "9000000001", "9000000002", "9000000003"

# Demo prices for the real Nandini milk packets (migration 0005). The website shows no prices, so these are
# invented for the demo shop: Rs 50 a litre, Rs 30 when the pack has no stated size. The one exception is the
# Desi Cow Milk 500 ml MRP of Rs 40, which the website's own description gives.
DEMO_PER_LITRE = 50
DEMO_NO_SIZE = 30
KNOWN_MRP = {("Desi Cow Milk", "500 ml"): 40}


def demo_price(name: str, size: str) -> int:
    if (name, size) in KNOWN_MRP:
        return KNOWN_MRP[(name, size)]
    number, _, unit = size.partition(" ")
    try:
        litres = float(number) / (1000 if unit == "ml" else 1)
    except ValueError:
        return DEMO_NO_SIZE
    return round(litres * DEMO_PER_LITRE)


def get_or_create_user(db, phone: str, role: Role, name: str) -> User:
    user = db.scalar(select(User).where(User.phone == phone))
    if not user:
        user = User(phone=phone, role=role.value, name=name, password_hash=hash_password(DEMO_PASSWORD))
        db.add(user)
        db.flush()
    return user


def main() -> None:
    if get_settings().app_env == "production":
        sys.exit("Refusing to create demo accounts: APP_ENV is production. "
                 "Their password is public. Use app.scripts.create_admin for the real admin.")
    with SessionLocal() as db:
        get_or_create_user(db, ADMIN_PHONE, Role.ADMIN, "Platform Admin")

        mm_user = get_or_create_user(db, MILKMAN_PHONE, Role.MILKMAN, "Ravi Kumar")
        milkman = db.scalar(select(Milkman).where(Milkman.user_id == mm_user.id))
        if not milkman:
            milkman = Milkman(user_id=mm_user.id, shop_name="Ravi Dairy", address="Jayanagar, Bengaluru",
                              order_cutoff=time(23, 30))
            db.add(milkman)
            db.flush()

        c_user = get_or_create_user(db, CUSTOMER_PHONE, Role.CUSTOMER, "Anita Sharma")
        if not db.scalar(select(Customer).where(Customer.user_id == c_user.id)):
            db.add(Customer(user_id=c_user.id, milkman_id=milkman.id, address="12, 4th Cross, Jayanagar"))

        # The real Nandini milk packets, with demo prices.
        have = set(db.scalars(select(MilkmanProduct.product_id).where(MilkmanProduct.milkman_id == milkman.id)))
        milk = db.scalars(select(Product).join(Category, Category.id == Product.category_id).where(
            Category.name == "Milk", Product.image_path.like("catalog/%")).order_by(Product.id)).all()
        for product in milk:
            if product.id in have:
                continue
            price = demo_price(product.name, product.size_label)
            mp = MilkmanProduct(milkman_id=milkman.id, product_id=product.id, price=price)
            db.add(mp)
            db.flush()
            db.add(PriceHistory(milkman_product_id=mp.id, price=price, changed_by=mm_user.id))
        db.commit()

    print("Demo accounts (password for all: %s)" % DEMO_PASSWORD)
    print(f"  Admin     {ADMIN_PHONE}")
    print(f"  Milkman   {MILKMAN_PHONE}  (Ravi Dairy)")
    print(f"  Customer  {CUSTOMER_PHONE}  (tied to Ravi Dairy)")


if __name__ == "__main__":
    main()
