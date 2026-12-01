from datetime import date, time
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, MilkmanUser
from app.core.constants import OrderStatus
from app.core.timeutil import cutoff_label, ordering_open, tomorrow
from app.models import (
    Category, Customer, Milkman, MilkmanProduct, Order, OrderItem, PriceHistory, Product,
)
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


class ProfileIn(BaseModel):
    shop_name: str | None = Field(default=None, min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    cutoff: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


def _profile(user: MilkmanUser, m: Milkman) -> ProfileOut:
    return ProfileOut(name=user.name, phone=user.phone, shop_name=m.shop_name, address=m.address,
                      cutoff=m.order_cutoff.strftime("%H:%M"), cutoff_label=cutoff_label(m.order_cutoff))


@router.get("/profile", response_model=ProfileOut)
def get_profile(user: MilkmanUser, db: DB) -> ProfileOut:
    return _profile(user, milkman_of(db, user))


@router.patch("/profile", response_model=ProfileOut)
def update_profile(data: ProfileIn, user: MilkmanUser, db: DB) -> ProfileOut:
    m = milkman_of(db, user)
    if data.shop_name is not None:
        m.shop_name = data.shop_name.strip()
    if data.address is not None:
        m.address = data.address.strip() or None
    if data.cutoff is not None:
        hour, minute = map(int, data.cutoff.split(":"))
        chosen = time(hour, minute)
        # Just after midnight would keep ordering closed for almost the whole day, which is never what is meant.
        if time(0, 0) < chosen < time(6, 0):
            raise HTTPException(422, "A time just after midnight would keep ordering closed most of the day. "
                                     "Choose 12:00 AM (midnight, open all day) or a time from 6:00 AM on.")
        m.order_cutoff = chosen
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
    is_available: bool  # switched on for his customers


class CatalogIn(BaseModel):
    price: Decimal = Field(ge=0, le=100000, max_digits=10, decimal_places=2)
    is_available: bool = True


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
                        price=float(mp.price) if mp else None, is_available=bool(mp and mp.is_available))
            for p, c, mp in rows]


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
                            is_available=data.is_available)
        db.add(mp)
        db.flush()
        db.add(PriceHistory(milkman_product_id=mp.id, price=data.price, changed_by=user.id))
    else:
        if mp.price != data.price:
            db.add(PriceHistory(milkman_product_id=mp.id, price=data.price, changed_by=user.id))
        mp.price = data.price
        mp.is_available = data.is_available
    db.commit()
    category = db.get(Category, product.category_id)
    return CatalogItem(product_id=product.id, brand=product.brand, name=product.name, size=product.size_label,
                       category=category.name, image_url=image_url(product.image_path), listed=True,
                       price=float(mp.price), is_available=mp.is_available)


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
    rows = db.scalars(select(Customer).options(selectinload(Customer.user))
                      .where(Customer.milkman_id == m.id).order_by(Customer.id)).all()
    return [CustomerOut(id=c.id, name=c.user.name, phone=c.user.phone, address=c.address, route=c.route,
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


# ---- deliveries ------------------------------------------------------------------------------------------------

class LineOut(BaseModel):
    brand: str
    name: str
    size: str
    quantity: int


class StopOrder(BaseModel):
    id: int
    status: str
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
            id=o.id, status=o.status, items_total=float(o.items_total),
            lines=[LineOut(brand=i.product.brand, name=i.product.name, size=i.product.size_label,
                           quantity=i.quantity) for i in o.items]))
        items_total += o.items_total
        for i in o.items:
            total_packets += i.quantity
            p = packets.setdefault(i.product_id, PacketTotal(
                product_id=i.product_id, brand=i.product.brand, name=i.product.name,
                size=i.product.size_label, quantity=0))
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
    order.status = data.status
    db.commit()
    return {"ok": True}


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
    for o in orders:
        o.status = data.status
    db.commit()
    return {"ok": True, "updated": len(orders)}
