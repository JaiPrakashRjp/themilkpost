from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.deps import DB, CustomerUser
from app.core.constants import MAX_QTY_PER_ITEM
from app.models import Milkman
from app.services import shop
from app.services.shop import CartOut, MilkmanInfo, OrderOut, ProductOut

router = APIRouter(prefix="/customer", tags=["customer"])


class HomeOut(BaseModel):
    milkman: MilkmanInfo
    categories: list[str]
    products: list[ProductOut]
    last_order: OrderOut | None


class ProfileOut(BaseModel):
    name: str
    phone: str
    address: str | None
    milkman: MilkmanInfo


class QuantityIn(BaseModel):
    quantity: int = Field(ge=0, le=MAX_QTY_PER_ITEM)


class RepeatOut(BaseModel):
    cart: CartOut
    skipped: list[str]  # packets the milkman no longer sells


class MilkmanChoiceIn(BaseModel):
    milkman_id: int


class AddressIn(BaseModel):
    address: str = Field(max_length=300)


@router.get("/home", response_model=HomeOut)
def home(user: CustomerUser, db: DB) -> HomeOut:
    customer = shop.customer_of(db, user)
    milkman = db.get(Milkman, customer.milkman_id)
    categories, products = shop.catalogue(db, milkman.id)
    return HomeOut(milkman=shop.milkman_info(db, milkman), categories=categories, products=products,
                   last_order=shop.last_order(db, customer))


@router.get("/profile", response_model=ProfileOut)
def profile(user: CustomerUser, db: DB) -> ProfileOut:
    customer = shop.customer_of(db, user)
    return ProfileOut(name=user.name, phone=user.phone, address=customer.address,
                      milkman=shop.milkman_info(db, db.get(Milkman, customer.milkman_id)))


@router.patch("/profile", response_model=ProfileOut)
def update_address(data: AddressIn, user: CustomerUser, db: DB) -> ProfileOut:
    customer = shop.customer_of(db, user)
    customer.address = data.address.strip() or None
    db.commit()
    return profile(user, db)


@router.post("/milkman")
def choose_milkman(data: MilkmanChoiceIn, user: CustomerUser, db: DB) -> dict:
    shop.change_milkman(db, shop.customer_of(db, user), data.milkman_id)
    return {"ok": True}


@router.get("/cart", response_model=CartOut)
def get_cart(user: CustomerUser, db: DB) -> CartOut:
    return shop.cart_out(db, shop.customer_of(db, user))


@router.put("/cart/{product_id}", response_model=CartOut)
def set_cart_quantity(product_id: int, data: QuantityIn, user: CustomerUser, db: DB) -> CartOut:
    return shop.set_cart_quantity(db, shop.customer_of(db, user), product_id, data.quantity)


@router.delete("/cart", response_model=CartOut)
def empty_cart(user: CustomerUser, db: DB) -> CartOut:
    return shop.clear_cart(db, shop.customer_of(db, user))


@router.post("/orders", response_model=OrderOut, status_code=201)
def place_order(user: CustomerUser, db: DB) -> OrderOut:
    return shop.place_order(db, shop.customer_of(db, user))


@router.get("/orders", response_model=list[OrderOut])
def list_orders(user: CustomerUser, db: DB) -> list[OrderOut]:
    return shop.list_orders(db, shop.customer_of(db, user))


@router.post("/orders/{order_id}/repeat", response_model=RepeatOut)
def repeat_order(order_id: int, user: CustomerUser, db: DB) -> RepeatOut:
    cart, skipped = shop.repeat_order(db, shop.customer_of(db, user), order_id)
    return RepeatOut(cart=cart, skipped=skipped)
