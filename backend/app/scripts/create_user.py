"""Creates an account for any of the three roles. The password is asked for without showing it.

    python -m app.scripts.create_user --role admin    --name "Your Name"  --phone 9876543210
    python -m app.scripts.create_user --role milkman  --name "Ravi Kumar" --phone 9876500001 --shop "Ravi Dairy" --with-packets
    python -m app.scripts.create_user --role customer --name "Anita"     --phone 9876500002 --milkman-phone 9876500001

A customer is tied to the milkman whose mobile number you give. --with-packets puts every packet of the catalogue in
the new milkman's shop at a starter price (Rs 50 a litre, Rs 30 where the pack has no size), which he can change.
For a script, pass the password on standard input instead:
    printf '%s' "$PASSWORD" | python -m app.scripts.create_user ... --password-stdin
"""

import argparse
import getpass
import re
import sys

from sqlalchemy import select

from app.core.constants import Role
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import Customer, Milkman, MilkmanProduct, PriceHistory, Product, User
from app.scripts.seed_demo import demo_price

MIN_PASSWORD = {Role.ADMIN: 12, Role.MILKMAN: 8, Role.CUSTOMER: 8}

def clean_email(value: str | None) -> str | None:
    """An optional --email: lower case, and a rough shape check. It counts as verified, since the person running this
    command is the one vouching for it."""
    if value is None:
        return None
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}", value) or len(value) > 254:
        raise SystemExit("That email does not look right.")
    return value



def fail(message: str) -> int:
    print(message, file=sys.stderr)
    return 1


def main() -> int:
    p = argparse.ArgumentParser(description="Create an admin, milkman or customer account")
    p.add_argument("--role", required=True, choices=[r.value for r in Role])
    p.add_argument("--name", required=True)
    p.add_argument("--phone", required=True, help="10-digit mobile number; it is the login ID")
    p.add_argument("--shop", help="milkman only: the shop name")
    p.add_argument("--with-packets", action="store_true", help="milkman only: put every catalogue packet in his shop")
    p.add_argument("--milkman-phone", help="customer only: the mobile number of this customer's milkman")
    p.add_argument("--email", help="optional: the email a forgotten-password code is sent to")
    p.add_argument("--password-stdin", action="store_true", help="read the password from standard input")
    args = p.parse_args()
    role = Role(args.role)

    if not re.fullmatch(r"[6-9]\d{9}", args.phone):
        return fail("The phone number must be 10 digits and start with 6, 7, 8 or 9.")
    if len(args.name.strip()) < 2:
        return fail("Give the person's name.")
    if role is Role.MILKMAN and len((args.shop or "").strip()) < 2:
        return fail('A milkman needs a shop name: add --shop "Shop name".')
    if role is Role.CUSTOMER and not args.milkman_phone:
        return fail("A customer needs a milkman: add --milkman-phone <the milkman's mobile number>.")
    if args.with_packets and role is not Role.MILKMAN:
        return fail("--with-packets is only for a milkman.")

    if args.password_stdin:
        password = sys.stdin.read().rstrip("\r\n")
    else:
        password = getpass.getpass("Password: ")
        if password != getpass.getpass("Same password again: "):
            return fail("The two passwords are different.")
    if len(password) < MIN_PASSWORD[role]:
        return fail(f"Use a password of at least {MIN_PASSWORD[role]} characters.")

    listed = 0
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.phone == args.phone)):
            return fail("This mobile number already has an account.")

        milkman = None
        if role is Role.CUSTOMER:
            milkman = db.scalar(select(Milkman).join(User, User.id == Milkman.user_id)
                                .where(User.phone == args.milkman_phone, Milkman.is_active))
            if not milkman:
                return fail(f"No milkman has the mobile number {args.milkman_phone}. Create the milkman first.")

        email = clean_email(args.email)
        if email and db.scalar(select(User.id).where(User.email == email)):
            return fail("This email already belongs to another account.")
        user = User(role=role.value, name=args.name.strip(), phone=args.phone, email=email,
                    password_hash=hash_password(password))
        db.add(user)
        db.flush()
        if role is Role.MILKMAN:
            shop = Milkman(user_id=user.id, shop_name=args.shop.strip())
            db.add(shop)
            db.flush()
            if args.with_packets:
                for product in db.scalars(select(Product).where(Product.is_active).order_by(Product.id)):
                    price = demo_price(product.name, product.size_label)
                    mp = MilkmanProduct(milkman_id=shop.id, product_id=product.id, price=price)
                    db.add(mp)
                    db.flush()
                    db.add(PriceHistory(milkman_product_id=mp.id, price=price, changed_by=user.id))
                    listed += 1
        elif role is Role.CUSTOMER:
            db.add(Customer(user_id=user.id, milkman_id=milkman.id))
        db.commit()

    detail = {Role.MILKMAN: f" for {(args.shop or '').strip()}", Role.CUSTOMER: f" under milkman {args.milkman_phone}",
              Role.ADMIN: ""}[role]
    print(f"Created the {role.value} account{detail}. Sign in with {args.phone} and the password you chose.")
    if listed:
        print(f"{listed} packets are in the shop at starter prices. The milkman can change them under Packets.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
