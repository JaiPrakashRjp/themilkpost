import re
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, MilkmanUser
from app.core.constants import OrderStatus, WalletKind
from app.core.timeutil import IST, cutoff_label, ordering_open, tomorrow
from app.models import (
    CartItem, Category, Customer, Milkman, MilkmanProduct, Order, OrderItem, PaymentRequest, PriceHistory, Product,
    Subscription, SubscriptionItem, User, WalletEntry,
)
from app.services import notify, payments, shop, wallet
from app.services.media import image_url

router = APIRouter(prefix="/milkman", tags=["milkman"])


def milkman_of(db: DB, user: MilkmanUser) -> Milkman:
    """The tenant. Every query below is filtered by this id, so a milkman only ever sees his own data."""
    milkman = db.scalar(select(Milkman).where(Milkman.user_id == user.id))
    if not milkman or not milkman.is_active:
        raise HTTPException(403, "This milkman account is not active.")
    return milkman


# ---- settings --------------------------------------------------------------------------------------------------

class ProfileOut(BaseModel):
    name: str
    phone: str
    shop_name: str
    address: str | None
    cutoff: str  # "23:30"
    cutoff_label: str
    upi_id: str | None


class ProfileIn(BaseModel):
    shop_name: str | None = Field(default=None, min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    cutoff: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    # name@bank. Send an empty string to clear it.
    upi_id: str | None = Field(default=None, max_length=100)


def _profile(user: MilkmanUser, m: Milkman) -> ProfileOut:
    return ProfileOut(name=user.name, phone=user.phone, shop_name=m.shop_name, address=m.address,
                      cutoff=m.order_cutoff.strftime("%H:%M"), cutoff_label=cutoff_label(m.order_cutoff), upi_id=m.upi_id)


@router.get("/profile", response_model=ProfileOut)
def get_profile(user: MilkmanUser, db: DB) -> ProfileOut:
    return _profile(user, milkman_of(db, user))


@router.patch("/profile", response_model=ProfileOut)
def update_profile(data: ProfileIn, user: MilkmanUser, db: DB) -> ProfileOut:
    m = milkman_of(db, user)
    old_cutoff, old_upi = m.order_cutoff, m.upi_id
    if data.shop_name is not None:
        m.shop_name = data.shop_name.strip()
    if data.address is not None:
        m.address = data.address.strip() or None
    if data.upi_id is not None:
        upi = data.upi_id.strip()
        if upi and not re.fullmatch(r"[A-Za-z0-9._\-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}", upi):
            raise HTTPException(422, "A UPI ID looks like name@bank, for example ravi@okhdfcbank.")
        m.upi_id = upi or None
    if data.cutoff is not None:
        hour, minute = map(int, data.cutoff.split(":"))
        chosen = time(hour, minute)
        # Just after midnight would keep ordering closed for almost the whole day, which is never what is meant.
        if time(0, 0) < chosen < time(6, 0):
            raise HTTPException(422, "A time just after midnight would keep ordering closed most of the day. "
                                     "Choose 12:00 AM (midnight, open all day) or a time from 6:00 AM on.")
        m.order_cutoff = chosen
    for c in db.scalars(select(Customer).where(Customer.milkman_id == m.id, Customer.is_active)):
        if m.order_cutoff != old_cutoff:
            notify.send(db, c.user_id, f"{m.shop_name} now takes orders until {cutoff_label(m.order_cutoff)}", "/")
        if m.upi_id != old_upi:
            notify.send(db, c.user_id, f"{m.shop_name} changed their UPI ID. Use the new one when you pay.", "/wallet")
    db.commit()
    return _profile(user, m)


# ---- catalogue and prices --------------------------------------------------------------------------------------

class CatalogItem(BaseModel):
    product_id: int
    brand: str
    name: str
    size: str
    category: str
    image_url: str | None
    listed: bool  # he has set a price for it at some point
    price: float | None
    cost_price: float | None  # what it costs him; only used for his profit figures
    is_available: bool  # switched on for his customers


class CatalogIn(BaseModel):
    price: Decimal = Field(ge=0, le=100000, max_digits=10, decimal_places=2)
    is_available: bool = True
    # Leave it out to keep the cost as it is; send null to clear it.
    cost_price: Decimal | None = Field(default=None, ge=0, le=100000, max_digits=10, decimal_places=2)


@router.get("/catalog", response_model=list[CatalogItem])
def catalog(user: MilkmanUser, db: DB) -> list[CatalogItem]:
    m = milkman_of(db, user)
    rows = db.execute(
        select(Product, Category, MilkmanProduct)
        .join(Category, Category.id == Product.category_id)
        .outerjoin(MilkmanProduct, (MilkmanProduct.product_id == Product.id) & (MilkmanProduct.milkman_id == m.id))
        .where(Product.is_active).order_by(Category.sort_order, Product.id)).all()
    return [CatalogItem(product_id=p.id, brand=p.brand, name=p.name, size=p.size_label, category=c.name,
                        image_url=image_url(p.image_path), listed=mp is not None,
                        price=float(mp.price) if mp else None,
                        cost_price=float(mp.cost_price) if mp and mp.cost_price is not None else None,
                        is_available=bool(mp and mp.is_available))
            for p, c, mp in rows]


def _users_wanting(db, milkman_id: int, product_id: int) -> set[int]:
    """The customers of this milkman who have the packet in their cart or in their daily supply."""
    in_cart = select(Customer.user_id).join(CartItem, CartItem.customer_id == Customer.id).where(
        Customer.milkman_id == milkman_id, CartItem.product_id == product_id)
    in_daily = (select(Customer.user_id).join(Subscription, Subscription.customer_id == Customer.id)
                .join(SubscriptionItem, SubscriptionItem.subscription_id == Subscription.id)
                .where(Customer.milkman_id == milkman_id, SubscriptionItem.product_id == product_id))
    return set(db.scalars(in_cart)) | set(db.scalars(in_daily))


@router.put("/catalog/{product_id}", response_model=CatalogItem)
def set_catalog_item(product_id: int, data: CatalogIn, user: MilkmanUser, db: DB) -> CatalogItem:
    """Adds a packet to his shop, changes its price, or switches it off. Price changes are kept as history."""
    m = milkman_of(db, user)
    product = db.get(Product, product_id)
    if not product or not product.is_active:
        raise HTTPException(404, "Packet not found.")
    mp = db.scalar(select(MilkmanProduct).where(MilkmanProduct.milkman_id == m.id,
                                                MilkmanProduct.product_id == product_id))
    if not mp:
        mp = MilkmanProduct(milkman_id=m.id, product_id=product_id, price=data.price,
                            is_available=data.is_available, cost_price=data.cost_price)
        db.add(mp)
        db.flush()
        db.add(PriceHistory(milkman_product_id=mp.id, price=data.price, changed_by=user.id))
    else:
        old_price, was_on = mp.price, mp.is_available
        if mp.price != data.price:
            db.add(PriceHistory(milkman_product_id=mp.id, price=data.price, changed_by=user.id))
        mp.price = data.price
        mp.is_available = data.is_available
        label = f"{product.name} {product.size_label}"
        if was_on and not mp.is_available:
            for uid in _users_wanting(db, m.id, product_id):
                notify.send(db, uid, f"{label} is no longer available at {m.shop_name}", "/")
        elif mp.is_available and old_price != data.price:
            for uid in _users_wanting(db, m.id, product_id):
                notify.send(db, uid, f"{label} now costs {notify.money(data.price)} (was {notify.money(old_price)}) at {m.shop_name}", "/")
        if "cost_price" in data.model_fields_set:
            mp.cost_price = data.cost_price
    db.commit()
    category = db.get(Category, product.category_id)
    return CatalogItem(product_id=product.id, brand=product.brand, name=product.name, size=product.size_label,
                       category=category.name, image_url=image_url(product.image_path), listed=True,
                       price=float(mp.price),
                       cost_price=float(mp.cost_price) if mp.cost_price is not None else None,
                       is_available=mp.is_available)


# ---- customers -------------------------------------------------------------------------------------------------

class CustomerOut(BaseModel):
    id: int
    name: str
    phone: str
    address: str | None
    route: str | None
    is_active: bool
    orders: int
    last_order_date: str | None
    balance: float  # tokens they hold with him
    daily: str | None  # their daily supply, e.g. "2 × Toned Milk"
    daily_status: str | None  # active | paused
    daily_pause_reason: str | None


class CustomerEdit(BaseModel):
    address: str | None = Field(default=None, max_length=300)
    route: str | None = Field(default=None, max_length=80)


@router.get("/customers", response_model=list[CustomerOut])
def customers(user: MilkmanUser, db: DB) -> list[CustomerOut]:
    m = milkman_of(db, user)
    stats = {cid: (n, last) for cid, n, last in db.execute(
        select(Order.customer_id, func.count(Order.id), func.max(Order.delivery_date))
        .where(Order.milkman_id == m.id, Order.status != OrderStatus.CANCELLED.value)
        .group_by(Order.customer_id)).all()}
    held = dict(db.execute(select(WalletEntry.customer_id, func.sum(WalletEntry.tokens))
                           .where(WalletEntry.milkman_id == m.id).group_by(WalletEntry.customer_id)).all())
    rows = db.scalars(select(Customer).options(selectinload(Customer.user))
                      .where(Customer.milkman_id == m.id).order_by(Customer.id)).all()
    subs = {s.customer_id: s for s in db.scalars(
        select(Subscription).options(selectinload(Subscription.items).selectinload(SubscriptionItem.product))
        .where(Subscription.customer_id.in_([c.id for c in rows])))}

    def daily_of(c: Customer) -> str | None:
        s = subs.get(c.id)
        return ", ".join(f"{i.quantity} × {i.product.name} {i.product.size_label}" for i in s.items) if s else None

    return [CustomerOut(balance=float(held.get(c.id, 0)), daily=daily_of(c),
                        daily_status=subs[c.id].status if c.id in subs else None,
                        daily_pause_reason=subs[c.id].pause_reason if c.id in subs else None, id=c.id, name=c.user.name, phone=c.user.phone, address=c.address, route=c.route,
                        is_active=c.is_active, orders=stats.get(c.id, (0, None))[0],
                        last_order_date=stats[c.id][1].isoformat() if c.id in stats else None)
            for c in rows]


@router.patch("/customers/{customer_id}", response_model=CustomerOut)
def edit_customer(customer_id: int, data: CustomerEdit, user: MilkmanUser, db: DB) -> CustomerOut:
    m = milkman_of(db, user)
    c = db.scalar(select(Customer).options(selectinload(Customer.user))
                  .where(Customer.id == customer_id, Customer.milkman_id == m.id))
    if not c:
        raise HTTPException(404, "Customer not found.")
    if data.address is not None:
        c.address = data.address.strip() or None
    if data.route is not None:
        c.route = data.route.strip() or None
    db.commit()
    return next(x for x in customers(user, db) if x.id == c.id)


class CustomerHistory(BaseModel):
    customer: CustomerOut
    tokens_used: float  # what his orders have used so far, after tokens returned for missed and cancelled ones
    orders: list[shop.OrderOut]  # newest first, every status


@router.get("/customers/{customer_id}/history", response_model=CustomerHistory)
def customer_history(customer_id: int, user: MilkmanUser, db: DB) -> CustomerHistory:
    """One customer: all their orders with him, and the total tokens they have used."""
    m = milkman_of(db, user)
    c = db.scalar(select(Customer).options(selectinload(Customer.user))
                  .where(Customer.id == customer_id, Customer.milkman_id == m.id))
    if not c:
        raise HTTPException(404, "Customer not found.")
    used = -db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(
        WalletEntry.customer_id == c.id, WalletEntry.milkman_id == m.id,
        WalletEntry.kind.in_([WalletKind.ORDER.value, WalletKind.REFUND.value])))
    return CustomerHistory(customer=next(x for x in customers(user, db) if x.id == c.id), tokens_used=float(used),
                           orders=shop.list_orders(db, c, limit=300))


class TokensIn(BaseModel):
    # Plus when he has received money, minus to take back a mistake.
    amount: Decimal = Field(ge=-50000, le=50000, max_digits=8, decimal_places=2)
    note: str | None = Field(default=None, max_length=200)


@router.post("/customers/{customer_id}/tokens", response_model=CustomerOut, status_code=201)
def add_tokens(customer_id: int, data: TokensIn, user: MilkmanUser, db: DB) -> CustomerOut:
    """He has been paid (UPI or cash) and adds that much as tokens to the customer's book."""
    m = milkman_of(db, user)
    c = db.scalar(select(Customer).options(selectinload(Customer.user))
                  .where(Customer.id == customer_id, Customer.milkman_id == m.id))
    if not c:
        raise HTTPException(404, "Customer not found.")
    # Locking the customer row keeps two quick taps from racing the balance check on a correction.
    db.scalar(select(Customer.id).where(Customer.id == c.id).with_for_update())
    wallet.add_tokens(db, c, data.amount, data.note)
    note = f" ({data.note.strip()})" if data.note and data.note.strip() else ""
    if data.amount > 0:
        notify.send(db, c.user_id, f"{m.shop_name} added {notify.money(data.amount)} to your tokens{note}", "/wallet")
    else:
        notify.send(db, c.user_id, f"{m.shop_name} took back {notify.money(-data.amount)} from your tokens{note}", "/wallet")
    db.commit()
    return next(x for x in customers(user, db) if x.id == c.id)


# ---- deliveries ------------------------------------------------------------------------------------------------

class LineOut(BaseModel):
    brand: str
    name: str
    size: str
    quantity: int
    image_url: str | None


class StopOrder(BaseModel):
    id: int
    status: str
    daily: bool  # from the customer's daily supply
    items_total: float
    lines: list[LineOut]


class Stop(BaseModel):
    customer_id: int
    name: str
    phone: str
    address: str | None
    route: str | None
    orders: list[StopOrder]  # one door, however many orders the household placed


class PacketTotal(BaseModel):
    product_id: int
    brand: str
    name: str
    size: str
    quantity: int
    image_url: str | None


class DeliveriesOut(BaseModel):
    date: str
    ordering_open: bool
    stops: list[Stop]
    packets: list[PacketTotal]
    total_orders: int
    total_packets: int
    items_total: float


@router.get("/deliveries", response_model=DeliveriesOut)
def deliveries(user: MilkmanUser, db: DB, day: date | None = None) -> DeliveriesOut:
    """The delivery list for a day (tomorrow by default): one stop per household with all its orders below."""
    m = milkman_of(db, user)
    day = day or tomorrow()
    orders = db.scalars(
        select(Order).options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.milkman_id == m.id, Order.delivery_date == day,
               Order.status != OrderStatus.CANCELLED.value).order_by(Order.id)).all()
    people = {c.id: c for c in db.scalars(
        select(Customer).options(selectinload(Customer.user))
        .where(Customer.id.in_({o.customer_id for o in orders}))).all()}

    stops: dict[int, Stop] = {}
    packets: dict[int, PacketTotal] = {}
    total_packets, items_total = 0, Decimal(0)
    for o in orders:
        c = people[o.customer_id]
        stop = stops.setdefault(c.id, Stop(customer_id=c.id, name=c.user.name, phone=c.user.phone,
                                           address=c.address, route=c.route, orders=[]))
        stop.orders.append(StopOrder(
            id=o.id, status=o.status, daily=o.subscription_id is not None, items_total=float(o.items_total),
            lines=[LineOut(brand=i.product.brand, name=i.product.name, size=i.product.size_label,
                           quantity=i.quantity, image_url=image_url(i.product.image_path)) for i in o.items]))
        items_total += o.items_total
        for i in o.items:
            total_packets += i.quantity
            p = packets.setdefault(i.product_id, PacketTotal(
                product_id=i.product_id, brand=i.product.brand, name=i.product.name,
                size=i.product.size_label, quantity=0, image_url=image_url(i.product.image_path)))
            p.quantity += i.quantity
    return DeliveriesOut(
        date=day.isoformat(), ordering_open=ordering_open(m.order_cutoff),
        stops=sorted(stops.values(), key=lambda s: (s.route or "~", s.name.lower())),
        packets=sorted(packets.values(), key=lambda p: (p.brand, p.name, p.size)),
        total_orders=len(orders), total_packets=total_packets, items_total=float(items_total))


class StatusIn(BaseModel):
    status: Literal["placed", "delivered", "missed"]


@router.patch("/orders/{order_id}/status")
def set_order_status(order_id: int, data: StatusIn, user: MilkmanUser, db: DB) -> dict:
    m = milkman_of(db, user)
    order = db.scalar(select(Order).where(Order.id == order_id, Order.milkman_id == m.id))
    if not order:
        raise HTTPException(404, "Order not found.")
    if order.status == OrderStatus.CANCELLED.value:
        raise HTTPException(409, "This order was cancelled.")
    old = order.status
    wallet.follow_status(db, order, data.status)
    order.status = data.status
    if old != data.status:
        notify.to_customer(db, order.customer_id, _status_news(m.shop_name, order, old, data.status), "/orders")
    db.commit()
    return {"ok": True}


def _status_news(shop_name: str, order: Order, old: str, new: str) -> str:
    """What the customer is told when one of their orders changes status (delivered, missed, or undone)."""
    amount = notify.money(order.items_total)
    if new == "delivered":
        return (f"Order #{order.id} was delivered" if old == "placed"
                else f"Order #{order.id} was delivered after all ({amount} used again)")
    if new == "missed":
        return f"Order #{order.id} could not be delivered. {amount} was returned to your tokens."
    return (f"{shop_name} undid the status of order #{order.id}. It is back to placed"
            + (f" ({amount} used again)." if old == "missed" else "."))


class StopStatusIn(BaseModel):
    day: date
    status: Literal["placed", "delivered", "missed"]


@router.post("/customers/{customer_id}/status")
def set_stop_status(customer_id: int, data: StopStatusIn, user: MilkmanUser, db: DB) -> dict:
    """Marks every order a household has for the day in one go (he stands at one door)."""
    m = milkman_of(db, user)
    orders = db.scalars(select(Order).where(
        Order.milkman_id == m.id, Order.customer_id == customer_id, Order.delivery_date == data.day,
        Order.status != OrderStatus.CANCELLED.value)).all()
    if not orders:
        raise HTTPException(404, "No orders for this customer on that day.")
    changed = [o for o in orders if o.status != data.status]
    for o in orders:
        wallet.follow_status(db, o, data.status)
        o.status = data.status
    if changed:
        when, n = data.day.strftime("%d %b"), len(changed)
        text = {
            "delivered": f"Your milk for {when} was delivered ({n} {'order' if n == 1 else 'orders'}).",
            "missed": f"Your milk for {when} could not be delivered. The tokens were returned.",
            "placed": f"{m.shop_name} undid the delivery status for {when}. It is back to placed.",
        }[data.status]
        notify.to_customer(db, customer_id, text, "/orders")
    db.commit()
    return {"ok": True, "updated": len(orders)}


# ---- calendar, sales and profit --------------------------------------------------------------------------------

class SalesDay(BaseModel):
    date: str
    delivered: int  # orders
    missed: int
    pending: int  # placed, not yet delivered
    sales: float  # delivered orders
    pending_sales: float
    profit: float | None  # None when none of the day's delivered packets has a cost entered


class SalesMonth(BaseModel):
    month: str
    days: list[SalesDay]
    delivered: int
    missed: int
    sales: float
    pending_sales: float
    profit: float | None
    profit_covers_all: bool  # false when some delivered packets have no cost entered, so profit is partial
    tokens_received: float  # money he received from customers in the month, as tokens


@router.get("/calendar", response_model=SalesMonth)
def sales_calendar(user: MilkmanUser, db: DB, month: str | None = None) -> SalesMonth:
    """Day by day and for the month: orders, sales, and profit where he has entered what the packets cost him."""
    from app.api.v1.customer import month_bounds  # the same 'YYYY-MM' rules as the customer calendar

    m = milkman_of(db, user)
    first, last = month_bounds(month)
    orders = db.scalars(
        select(Order).options(selectinload(Order.items))
        .where(Order.milkman_id == m.id, Order.delivery_date.between(first, last),
               Order.status != OrderStatus.CANCELLED.value).order_by(Order.delivery_date, Order.id)).all()

    rows: dict[date, dict] = {}
    for o in orders:
        d = rows.setdefault(o.delivery_date, dict(delivered=0, missed=0, pending=0, sales=Decimal(0),
                                                  pending_sales=Decimal(0), costed=Decimal(0), cost=Decimal(0),
                                                  uncosted=Decimal(0)))
        if o.status == OrderStatus.DELIVERED.value:
            d["delivered"] += 1
            d["sales"] += o.items_total
            for i in o.items:
                if i.cost_price is None:
                    d["uncosted"] += i.unit_price * i.quantity
                else:
                    d["costed"] += i.unit_price * i.quantity
                    d["cost"] += i.cost_price * i.quantity
        elif o.status == OrderStatus.MISSED.value:
            d["missed"] += 1
        else:
            d["pending"] += 1
            d["pending_sales"] += o.items_total

    def profit(r: dict) -> float | None:
        return float(r["costed"] - r["cost"]) if r["costed"] > 0 else None

    days = [SalesDay(date=day.isoformat(), delivered=r["delivered"], missed=r["missed"], pending=r["pending"],
                     sales=float(r["sales"]), pending_sales=float(r["pending_sales"]), profit=profit(r))
            for day, r in rows.items()]
    total = {k: sum((r[k] for r in rows.values()), Decimal(0)) for k in ("sales", "pending_sales", "costed", "cost", "uncosted")}

    start = datetime.combine(first, time.min, tzinfo=IST)
    end = datetime.combine(last + timedelta(days=1), time.min, tzinfo=IST)
    received = db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(
        WalletEntry.milkman_id == m.id, WalletEntry.kind.in_(("topup", "adjustment")),
        WalletEntry.created_at >= start, WalletEntry.created_at < end))
    return SalesMonth(
        month=first.strftime("%Y-%m"), days=days, delivered=sum(r["delivered"] for r in rows.values()),
        missed=sum(r["missed"] for r in rows.values()), sales=float(total["sales"]),
        pending_sales=float(total["pending_sales"]),
        profit=float(total["costed"] - total["cost"]) if total["costed"] > 0 else None,
        profit_covers_all=total["uncosted"] == 0, tokens_received=float(received))


# ---- payment screenshots from customers ------------------------------------------------------------------------

class PaymentRow(BaseModel):
    id: int
    customer_id: int
    customer: str
    phone: str
    amount: float
    status: str  # pending | approved | rejected
    note: str | None
    created_at: str


class ApproveIn(BaseModel):
    # Leave it out to approve what the customer said; send it when the screenshot shows a different amount.
    amount: Decimal | None = Field(default=None, gt=0, le=50000, max_digits=8, decimal_places=2)


class RejectIn(BaseModel):
    reason: str = Field(min_length=2, max_length=200)


def _payment_rows(db, m: Milkman, payment_ids: list[int] | None = None) -> list[PaymentRow]:
    query = (select(PaymentRequest, Customer).join(Customer, Customer.id == PaymentRequest.customer_id)
             .options(selectinload(Customer.user)).where(PaymentRequest.milkman_id == m.id))
    if payment_ids is not None:
        query = query.where(PaymentRequest.id.in_(payment_ids))
    else:
        # Waiting ones first (oldest first, so the longest wait is on top), then the latest decided ones.
        query = query.order_by((PaymentRequest.status != "pending"), PaymentRequest.id.desc()).limit(60)
    rows = db.execute(query).all()
    rows.sort(key=lambda r: (r[0].status != "pending", r[0].id if r[0].status == "pending" else -r[0].id))
    return [PaymentRow(id=p.id, customer_id=c.id, customer=c.user.name, phone=c.user.phone, amount=float(p.amount),
                       status=p.status, note=p.reject_reason, created_at=p.created_at.isoformat())
            for p, c in rows]


@router.get("/payments", response_model=list[PaymentRow])
def list_payments(user: MilkmanUser, db: DB) -> list[PaymentRow]:
    return _payment_rows(db, milkman_of(db, user))


@router.get("/payments/{payment_id}/image")
def payment_image(payment_id: int, user: MilkmanUser, db: DB) -> Response:
    m = milkman_of(db, user)
    p = db.scalar(select(PaymentRequest).where(PaymentRequest.id == payment_id, PaymentRequest.milkman_id == m.id))
    if not p:
        raise HTTPException(404, "Payment not found.")
    return Response(p.image, media_type=p.image_type,
                    headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


@router.post("/payments/{payment_id}/approve", response_model=PaymentRow)
def approve_payment(payment_id: int, data: ApproveIn, user: MilkmanUser, db: DB) -> PaymentRow:
    """He has seen the money arrive: the customer's tokens are added."""
    m = milkman_of(db, user)
    payments.approve(db, m.id, payment_id, data.amount)
    db.commit()
    return _payment_rows(db, m, [payment_id])[0]


@router.post("/payments/{payment_id}/reject", response_model=PaymentRow)
def reject_payment(payment_id: int, data: RejectIn, user: MilkmanUser, db: DB) -> PaymentRow:
    m = milkman_of(db, user)
    payments.reject(db, m.id, payment_id, data.reason)
    db.commit()
    return _payment_rows(db, m, [payment_id])[0]
