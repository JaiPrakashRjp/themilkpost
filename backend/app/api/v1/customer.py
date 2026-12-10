from calendar import monthrange
from datetime import date
from decimal import Decimal

from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, CustomerUser
from app.core.constants import MAX_QTY_PER_ITEM, OrderStatus
from app.core.timeutil import now_ist
from app.core.constants import LOW_TOKENS
from app.models import Milkman, Order, OrderItem, PaymentRequest, WalletEntry
from app.services import daily, payments, shop, wallet
from app.services.media import MAX_PROOF_BYTES
from app.services.daily import DailyOut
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


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel_order(order_id: int, user: CustomerUser, db: DB) -> OrderOut:
    """Cancels an order before the milkman's cutoff; the tokens it took go back to the customer."""
    return shop.cancel_order(db, shop.customer_of(db, user), order_id)


@router.post("/orders/{order_id}/repeat", response_model=RepeatOut)
def repeat_order(order_id: int, user: CustomerUser, db: DB) -> RepeatOut:
    cart, skipped = shop.repeat_order(db, shop.customer_of(db, user), order_id)
    return RepeatOut(cart=cart, skipped=skipped)


# ---- tokens ----------------------------------------------------------------------------------------------------

class WalletLine(BaseModel):
    id: int
    kind: str
    title: str
    note: str | None
    tokens: float  # + added, - used
    created_at: str


class WalletOut(BaseModel):
    balance: float
    shop_name: str
    upi_id: str | None  # where to pay the milkman
    low_at: float  # at or below this many tokens the app reminds the customer to add money
    entries: list[WalletLine]
    payments: list["PaymentOut"]  # screenshots they sent, newest first


def _wallet_out(db, customer) -> WalletOut:
    rows = db.scalars(select(WalletEntry).where(
        WalletEntry.customer_id == customer.id, WalletEntry.milkman_id == customer.milkman_id)
        .order_by(WalletEntry.id.desc()).limit(100)).all()
    milkman = db.get(Milkman, customer.milkman_id)
    return WalletOut(
        balance=float(wallet.balance(db, customer.id, customer.milkman_id)),
        shop_name=milkman.shop_name, upi_id=milkman.upi_id, low_at=float(LOW_TOKENS),
        payments=[_payment_out(p) for p in _my_payments(db, customer)],
        entries=[WalletLine(id=e.id, kind=e.kind, title=wallet.label(e), note=e.note, tokens=float(e.tokens),
                            created_at=e.created_at.isoformat()) for e in rows])


class PaymentOut(BaseModel):
    id: int
    amount: float
    status: str  # pending | approved | rejected
    note: str | None  # the milkman's reason when rejected
    created_at: str


def _payment_out(p: PaymentRequest) -> PaymentOut:
    return PaymentOut(id=p.id, amount=float(p.amount), status=p.status, note=p.reject_reason,
                      created_at=p.created_at.isoformat())


def _my_payments(db, customer, limit: int = 10) -> list[PaymentRequest]:
    # The screenshot itself is deferred, so listing never loads the pictures.
    return list(db.scalars(select(PaymentRequest).where(PaymentRequest.customer_id == customer.id)
                           .order_by(PaymentRequest.id.desc()).limit(limit)))


@router.get("/wallet", response_model=WalletOut)
def get_wallet(user: CustomerUser, db: DB) -> WalletOut:
    return _wallet_out(db, shop.customer_of(db, user))


class ActivityOrder(BaseModel):
    id: int
    status: str
    total: float


class ActivityPayment(BaseModel):
    id: int
    status: str
    amount: float


class ActivityOut(BaseModel):
    orders: list[ActivityOrder]  # the latest orders
    payments: list[ActivityPayment]  # the latest payments sent


@router.get("/activity", response_model=ActivityOut)
def activity(user: CustomerUser, db: DB) -> ActivityOut:
    """What is new, for the live alerts: the app compares each answer with the last one."""
    customer = shop.customer_of(db, user)
    orders = db.scalars(select(Order).where(Order.customer_id == customer.id).order_by(Order.id.desc()).limit(30)).all()
    return ActivityOut(
        orders=[ActivityOrder(id=o.id, status=o.status, total=float(o.items_total)) for o in orders],
        payments=[ActivityPayment(id=p.id, status=p.status, amount=float(p.amount)) for p in _my_payments(db, customer, 20)])


# ---- calendar --------------------------------------------------------------------------------------------------

class DayLine(BaseModel):
    brand: str
    name: str
    size: str
    quantity: int


class CalendarDay(BaseModel):
    date: str
    status: str  # delivered | missed | placed
    orders: int
    total: float
    lines: list[DayLine]


class CalendarOut(BaseModel):
    month: str
    days: list[CalendarDay]
    delivered_days: int
    missed_days: int
    spent: float  # tokens used on delivered orders


def month_bounds(month: str | None) -> tuple[date, date]:
    """First and last day of 'YYYY-MM' (this month by default)."""
    try:
        year, mon = (int(x) for x in month.split("-")) if month else (now_ist().year, now_ist().month)
        return date(year, mon, 1), date(year, mon, monthrange(year, mon)[1])
    except (ValueError, OverflowError):
        raise HTTPException(422, "Month must look like 2026-12.")


@router.get("/calendar", response_model=CalendarOut)
def calendar(user: CustomerUser, db: DB, month: str | None = None) -> CalendarOut:
    """Which days the milk came, for one month."""
    customer = shop.customer_of(db, user)
    first, last = month_bounds(month)
    orders = db.scalars(
        select(Order).options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.customer_id == customer.id, Order.delivery_date.between(first, last),
               Order.status != OrderStatus.CANCELLED.value).order_by(Order.delivery_date, Order.id)).all()
    by_day: dict[date, list[Order]] = {}
    for o in orders:
        by_day.setdefault(o.delivery_date, []).append(o)

    days, spent = [], Decimal(0)
    for day, group in by_day.items():
        statuses = {o.status for o in group}
        status = ("delivered" if OrderStatus.DELIVERED.value in statuses else
                  "placed" if OrderStatus.PLACED.value in statuses else "missed")
        packets: dict[int, DayLine] = {}
        for o in group:
            if o.status == OrderStatus.MISSED.value:
                continue
            for i in o.items:
                line = packets.setdefault(i.product_id, DayLine(brand=i.product.brand, name=i.product.name,
                                                                size=i.product.size_label, quantity=0))
                line.quantity += i.quantity
        total = sum((o.items_total for o in group if o.status != OrderStatus.MISSED.value), Decimal(0))
        spent += sum((o.items_total for o in group if o.status == OrderStatus.DELIVERED.value), Decimal(0))
        days.append(CalendarDay(date=day.isoformat(), status=status, orders=len(group), total=float(total),
                                lines=list(packets.values())))
    return CalendarOut(month=first.strftime("%Y-%m"), days=days,
                       delivered_days=sum(d.status == "delivered" for d in days),
                       missed_days=sum(d.status == "missed" for d in days), spent=float(spent))


# ---- payment screenshots ---------------------------------------------------------------------------------------

@router.post("/payments", response_model=PaymentOut, status_code=201)
async def send_payment(
    user: CustomerUser, db: DB, file: UploadFile,
    amount: Annotated[Decimal, Form(ge=1, le=50000, max_digits=8, decimal_places=2)],
) -> PaymentOut:
    """'I paid my milkman this much': the screenshot goes to him, and the tokens arrive when he approves."""
    customer = shop.customer_of(db, user)
    data = await file.read(MAX_PROOF_BYTES + 1)  # one byte over the limit is enough to refuse it
    request = payments.create(db, customer, amount, data)
    db.commit()
    return _payment_out(request)


@router.get("/payments/{payment_id}/image")
def payment_image(payment_id: int, user: CustomerUser, db: DB) -> Response:
    customer = shop.customer_of(db, user)
    p = db.scalar(select(PaymentRequest).where(PaymentRequest.id == payment_id,
                                               PaymentRequest.customer_id == customer.id))
    if not p:
        raise HTTPException(404, "Payment not found.")
    return Response(p.image, media_type=p.image_type,
                    headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


# ---- daily supply ----------------------------------------------------------------------------------------------

class DailyItemIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=MAX_QTY_PER_ITEM)


class DailyIn(BaseModel):
    items: list[DailyItemIn] = Field(min_length=1, max_length=40)


class PauseIn(BaseModel):
    reason: str = Field(min_length=2, max_length=200)


@router.get("/daily", response_model=DailyOut)
def get_daily(user: CustomerUser, db: DB) -> DailyOut:
    return daily.out(db, shop.customer_of(db, user))


@router.put("/daily", response_model=DailyOut)
def set_daily(data: DailyIn, user: CustomerUser, db: DB) -> DailyOut:
    """Creates the daily supply or replaces its packets. A change counts from the next day not yet ordered."""
    customer = shop.customer_of(db, user)
    wanted: dict[int, int] = {}
    for item in data.items:
        wanted[item.product_id] = wanted.get(item.product_id, 0) + item.quantity
    daily.save_items(db, customer, wanted)
    return daily.out(db, customer)


@router.post("/daily/pause", response_model=DailyOut)
def pause_daily(data: PauseIn, user: CustomerUser, db: DB) -> DailyOut:
    customer = shop.customer_of(db, user)
    daily.pause(db, customer, data.reason)
    return daily.out(db, customer)


@router.post("/daily/resume", response_model=DailyOut)
def resume_daily(user: CustomerUser, db: DB) -> DailyOut:
    customer = shop.customer_of(db, user)
    daily.resume(db, customer)
    return daily.out(db, customer)
