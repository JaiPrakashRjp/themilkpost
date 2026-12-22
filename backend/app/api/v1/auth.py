import re
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, HTTPException, status
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.constants import Role
from app.core.security import burn_password_check, create_access_token, hash_password, verify_password
from app.models import Customer, Milkman, User
from app.services import mailer, notify, otp

router = APIRouter(prefix="/auth", tags=["auth"])

PHONE = r"^[6-9]\d{9}$"


def _clean_email(value: str) -> str:
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}", value) or len(value) > 254:
        raise ValueError("Enter a valid email address.")
    return value


Email = Annotated[str, AfterValidator(_clean_email)]


class LoginIn(BaseModel):
    # The mobile number is the login ID. The account decides the role, so there is no role field.
    phone: str = Field(pattern=PHONE)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: int
    name: str
    phone: str
    role: str
    email: str | None


class SessionOut(BaseModel):
    access_token: str
    user: UserOut


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, name=user.name, phone=user.phone, role=user.role, email=user.email)


def _session(user: User) -> SessionOut:
    return SessionOut(access_token=create_access_token(user.id, user.role), user=_user_out(user))


@router.post("/login", response_model=SessionOut)
def login(data: LoginIn, db: DB) -> SessionOut:
    user = db.scalar(select(User).where(User.phone == data.phone))
    if not user or not user.is_active or not user.password_hash:
        burn_password_check(data.password)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong mobile number or password.")
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong mobile number or password.")
    return _session(user)


# ---- codes by email --------------------------------------------------------------------------------------------

class CodeSentOut(BaseModel):
    email: str  # masked, for "we sent a code to r***@gmail.com"
    expires_minutes: int
    resend_after_seconds: int


def _send_code(db: DB, purpose: str, email: str, why: str, user_id: int | None = None,
               payload: dict | None = None) -> CodeSentOut:
    """Makes a code, emails it, and keeps it only if the email went out."""
    code = otp.issue(db, purpose, email, user_id, payload)
    db.commit()
    try:
        mailer.code_email(email, code, why, otp.TTL_MINUTES)
    except mailer.MailNotConfigured:
        otp.withdraw(db, purpose, email)
        raise HTTPException(503, "Email is not set up on this server yet. Please tell the shop.")
    except mailer.MailFailed:
        otp.withdraw(db, purpose, email)
        raise HTTPException(502, "We could not send the email. Please try again in a moment.")
    return CodeSentOut(email=otp.mask(email), expires_minutes=otp.TTL_MINUTES, resend_after_seconds=otp.RESEND_AFTER_SECONDS)


def _email_taken(db: DB, email: str, except_user_id: int | None = None) -> bool:
    found = db.scalar(select(User.id).where(User.email == email))
    return found is not None and found != except_user_id


# ---- sign up (a customer), with the email proven by a code ------------------------------------------------------

class RegisterStartIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(pattern=PHONE)
    email: Email
    password: str = Field(min_length=8, max_length=128)
    milkman_id: int


@router.post("/register/start", response_model=CodeSentOut)
def register_start(data: RegisterStartIn, db: DB) -> CodeSentOut:
    """Step 1: nothing is created yet. A code goes to the email, and the details wait (password already hashed)."""
    milkman = db.get(Milkman, data.milkman_id)
    if not milkman or not milkman.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That milkman is not available.")
    if db.scalar(select(User.id).where(User.phone == data.phone)):
        raise HTTPException(status.HTTP_409_CONFLICT, "This mobile number is already registered. Please sign in.")
    if _email_taken(db, data.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already used by another account.")
    payload = {"name": data.name.strip(), "phone": data.phone, "password_hash": hash_password(data.password),
               "milkman_id": milkman.id}
    return _send_code(db, "signup", data.email, "finish creating your account", payload=payload)


class RegisterVerifyIn(BaseModel):
    email: Email
    code: str = Field(pattern=r"^\d{6}$")


@router.post("/register/verify", response_model=SessionOut, status_code=201)
def register_verify(data: RegisterVerifyIn, db: DB) -> SessionOut:
    """Step 2: the right code creates the account and signs the customer in."""
    row = otp.check(db, "signup", data.email, data.code)
    p = row.payload or {}
    milkman = db.get(Milkman, p.get("milkman_id"))
    if not milkman or not milkman.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That milkman is not available.")
    if db.scalar(select(User.id).where(User.phone == p["phone"])) or _email_taken(db, data.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "This mobile number or email is already registered. Please sign in.")
    user = User(role=Role.CUSTOMER.value, name=p["name"], phone=p["phone"], email=data.email, password_hash=p["password_hash"])
    db.add(user)
    db.flush()
    db.add(Customer(user_id=user.id, milkman_id=milkman.id))
    notify.to_milkman(db, milkman.id, f"New customer: {user.name} ({user.phone}) signed up with you", "/milkman/customers")
    db.commit()
    return _session(user)


# ---- forgot password -------------------------------------------------------------------------------------------

def _find_account(db: DB, identifier: str) -> User | None:
    """By mobile number or by email, whichever the person typed."""
    identifier = identifier.strip()
    if re.fullmatch(PHONE, identifier):
        user = db.scalar(select(User).where(User.phone == identifier))
    elif "@" in identifier:
        user = db.scalar(select(User).where(User.email == identifier.lower()))
    else:
        raise HTTPException(422, "Enter your 10-digit mobile number or your email.")
    return user if user and user.is_active else None


class ForgotIn(BaseModel):
    identifier: str = Field(min_length=5, max_length=254)


class OkOut(BaseModel):
    ok: bool = True
    message: str = ""


@router.post("/forgot", response_model=OkOut)
def forgot(data: ForgotIn, db: DB) -> OkOut:
    """Sends a reset code to the email on the account. The answer is the same whether or not the account exists, so
    nobody can use this to find out who has an account."""
    user = _find_account(db, data.identifier)
    if user and user.email:
        try:
            _send_code(db, "reset", user.email, "reset your password", user_id=user.id)
        except HTTPException as e:
            if e.status_code == 503:
                raise  # the same for everyone, so it gives nothing away
            # too many asks, or the mail service failed: the same calm answer
    return OkOut(message="If that account exists and has an email on file, we sent a code to it. It works for "
                         f"{otp.TTL_MINUTES} minutes.")


class ResetIn(BaseModel):
    identifier: str = Field(min_length=5, max_length=254)
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/reset", response_model=OkOut)
def reset(data: ResetIn, db: DB) -> OkOut:
    """The right code sets the new password. Anyone still signed in with the old one is signed out."""
    user = _find_account(db, data.identifier)
    if not user or not user.email:
        raise HTTPException(400, "This code has expired. Please ask for a new one.")
    otp.check(db, "reset", user.email, data.code)
    user.password_hash = hash_password(data.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    db.commit()
    try:  # a heads-up in case it was not them
        mailer.send_email(user.email, "Your MILKpost password was changed",
                          "Your MILKpost password was just changed. If this was not you, ask your milkman or the admin for help.")
    except (mailer.MailFailed, mailer.MailNotConfigured):
        pass
    return OkOut(message="Your password is changed. You can sign in with it now.")


# ---- adding an email to an existing account --------------------------------------------------------------------

class EmailStartIn(BaseModel):
    email: Email


@router.post("/email/start", response_model=CodeSentOut)
def email_start(data: EmailStartIn, user: CurrentUser, db: DB) -> CodeSentOut:
    if data.email == user.email:
        raise HTTPException(status.HTTP_409_CONFLICT, "This is already the email on your account.")
    if _email_taken(db, data.email, user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already used by another account.")
    return _send_code(db, "email", data.email, "add this email to your account", user_id=user.id)


@router.post("/email/verify", response_model=UserOut)
def email_verify(data: RegisterVerifyIn, user: CurrentUser, db: DB) -> UserOut:
    row = otp.check(db, "email", data.email, data.code)
    if row.user_id != user.id:
        raise HTTPException(400, "This code was not asked for by your account.")
    if _email_taken(db, data.email, user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already used by another account.")
    user.email = data.email
    db.commit()
    return _user_out(user)


# ---- the signed-in person --------------------------------------------------------------------------------------

@router.post("/refresh", response_model=SessionOut)
def refresh(user: CurrentUser) -> SessionOut:
    """A fresh token for a still-valid one. The app calls it each time it opens, so people who use it stay signed in
    until they log out."""
    return _session(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return _user_out(user)
