"""Creates an admin account. Use this on a real server, where the demo accounts must not exist:

    python -m app.scripts.create_admin --name "Your Name" --phone 9876543210

The password is asked for without showing it. For a script, pass it on standard input instead:

    printf '%s' "$PASSWORD" | python -m app.scripts.create_admin --name "Your Name" --phone 9876543210 --password-stdin
"""

import argparse
import getpass
import re
import sys

from sqlalchemy import select

from app.core.constants import Role
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import User

MIN_PASSWORD = 12

def clean_email(value: str | None) -> str | None:
    """An optional --email: lower case, and a rough shape check. It counts as verified, since the person running this
    command is the one vouching for it."""
    if value is None:
        return None
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}", value) or len(value) > 254:
        raise SystemExit("That email does not look right.")
    return value



def main() -> int:
    parser = argparse.ArgumentParser(description="Create an admin account")
    parser.add_argument("--name", required=True)
    parser.add_argument("--phone", required=True, help="10-digit mobile number; it is the login ID")
    parser.add_argument("--email", help="optional: the email a forgotten-password code is sent to")
    parser.add_argument("--password-stdin", action="store_true", help="read the password from standard input")
    args = parser.parse_args()

    if not re.fullmatch(r"[6-9]\d{9}", args.phone):
        print("The phone number must be 10 digits and start with 6, 7, 8 or 9.", file=sys.stderr)
        return 1
    if len(args.name.strip()) < 2:
        print("Give the admin's name.", file=sys.stderr)
        return 1

    if args.password_stdin:
        password = sys.stdin.read().rstrip("\r\n")
    else:
        password = getpass.getpass("Password: ")
        if password != getpass.getpass("Same password again: "):
            print("The two passwords are different.", file=sys.stderr)
            return 1
    if len(password) < MIN_PASSWORD:
        print(f"Use a password of at least {MIN_PASSWORD} characters.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        if db.scalar(select(User.id).where(User.phone == args.phone)):
            print("This mobile number already has an account.", file=sys.stderr)
            return 1
        email = clean_email(args.email)
        if email and db.scalar(select(User.id).where(User.email == email)):
            print("This email already belongs to another account.", file=sys.stderr)
            return 1
        db.add(User(role=Role.ADMIN.value, name=args.name.strip(), phone=args.phone, email=email,
                    password_hash=hash_password(password)))
        db.commit()
    print(f"Admin created. Sign in with {args.phone} and the password you chose.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
