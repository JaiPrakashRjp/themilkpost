from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.constants import Role
from app.core.security import burn_password_check, create_access_token, hash_password, verify_password
from app.models import Customer, Milkman, User
from app.services import notify

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    # The mobile number is the login ID. The account decides the role, so there is no role field.
    phone: str = Field(pattern=r"^[6-9]\d{9}$")
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: int
    name: str
    phone: str
    role: str


class SessionOut(BaseModel):
    access_token: str
    user: UserOut


@router.post("/login", response_model=SessionOut)
def login(data: LoginIn, db: DB) -> SessionOut:
    # TODO: replace with mobile + OTP. Only this function and its schema change; the token and roles stay.
    user = db.scalar(select(User).where(User.phone == data.phone))
    if not user or not user.is_active or not user.password_hash:
        burn_password_check(data.password)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong mobile number or password.")
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong mobile number or password.")
    return SessionOut(
        access_token=create_access_token(user.id, user.role),
        user=UserOut(id=user.id, name=user.name, phone=user.phone, role=user.role),
    )


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(pattern=r"^[6-9]\d{9}$")
    password: str = Field(min_length=8, max_length=128)
    milkman_id: int


@router.post("/register", response_model=SessionOut, status_code=201)
def register(data: RegisterIn, db: DB) -> SessionOut:
    """Customer sign-up: pick your milkman from the list, and you are tied to him."""
    milkman = db.get(Milkman, data.milkman_id)
    if not milkman or not milkman.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That milkman is not available.")
    if db.scalar(select(User.id).where(User.phone == data.phone)):
        raise HTTPException(status.HTTP_409_CONFLICT, "This mobile number is already registered. Please sign in.")
    user = User(role=Role.CUSTOMER.value, name=data.name.strip(), phone=data.phone,
                password_hash=hash_password(data.password))
    db.add(user)
    db.flush()
    db.add(Customer(user_id=user.id, milkman_id=milkman.id))
    notify.to_milkman(db, milkman.id, f"New customer: {user.name} ({user.phone}) signed up with you", "/milkman/customers")
    db.commit()
    return SessionOut(
        access_token=create_access_token(user.id, user.role),
        user=UserOut(id=user.id, name=user.name, phone=user.phone, role=user.role),
    )


@router.post("/refresh", response_model=SessionOut)
def refresh(user: CurrentUser) -> SessionOut:
    """A fresh token for a still-valid one. The app calls it each time it opens, so people who use it stay signed in
    until they log out."""
    return SessionOut(
        access_token=create_access_token(user.id, user.role),
        user=UserOut(id=user.id, name=user.name, phone=user.phone, role=user.role),
    )


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return UserOut(id=user.id, name=user.name, phone=user.phone, role=user.role)
