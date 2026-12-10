from datetime import date, time

from fastapi import APIRouter, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.api.deps import DB, AdminUser
from app.core.constants import OrderStatus, Role
from app.core.security import hash_password
from app.core.timeutil import cutoff_label, now_ist, tomorrow
from app.models import (
    Category, Customer, Milkman, MilkmanProduct, Order, OrderItem, PriceHistory, Product, User, WalletEntry,
)
from app.services import notify
from app.services.media import image_url, save_product_image

router = APIRouter(prefix="/admin", tags=["admin"])


# ---- overview --------------------------------------------------------------------------------------------------

class Overview(BaseModel):
    milkmen: int
    customers: int
    orders_today: int
    orders_tomorrow: int
    orders_total: int
    delivered_orders: int
    topups: int
    tokens_topped_up: float  # money customers have paid their milkmen, as tokens
    tokens_held: float  # topped up and not yet used, so still owed as milk


@router.get("/overview", response_model=Overview)
def overview(_: AdminUser, db: DB) -> Overview:
    live = Order.status != OrderStatus.CANCELLED.value
    topup = WalletEntry.kind.in_(("topup", "adjustment"))

    return Overview(
        milkmen=db.scalar(select(func.count(Milkman.id))),
        customers=db.scalar(select(func.count(Customer.id))),
        orders_today=db.scalar(select(func.count(Order.id)).where(Order.delivery_date == now_ist().date(), live)),
        orders_tomorrow=db.scalar(select(func.count(Order.id)).where(Order.delivery_date == tomorrow(), live)),
        orders_total=db.scalar(select(func.count(Order.id)).where(live)),
        delivered_orders=db.scalar(select(func.count(Order.id)).where(Order.status == OrderStatus.DELIVERED.value)),
        topups=db.scalar(select(func.count(WalletEntry.id)).where(WalletEntry.kind == "topup")),
        tokens_topped_up=float(db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(topup))),
        tokens_held=float(db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)))),
    )


# ---- milkmen ---------------------------------------------------------------------------------------------------

class MilkmanRow(BaseModel):
    id: int
    shop_name: str
    name: str
    phone: str
    is_active: bool
    cutoff_label: str
    customers: int
    orders: int
    delivered_orders: int
    items_total: float
    tokens_received: float


@router.get("/milkmen", response_model=list[MilkmanRow])
def milkmen(_: AdminUser, db: DB) -> list[MilkmanRow]:
    customers = dict(db.execute(select(Customer.milkman_id, func.count(Customer.id)).group_by(Customer.milkman_id)).all())
    stats = {mid: (n, d, t) for mid, n, d, t in db.execute(
        select(Order.milkman_id, func.count(Order.id),
               func.count(Order.id).filter(Order.status == OrderStatus.DELIVERED.value),
               func.coalesce(func.sum(Order.items_total), 0))
        .where(Order.status != OrderStatus.CANCELLED.value).group_by(Order.milkman_id)).all()}
    received = dict(db.execute(
        select(WalletEntry.milkman_id, func.sum(WalletEntry.tokens))
        .where(WalletEntry.kind.in_(("topup", "adjustment"))).group_by(WalletEntry.milkman_id)).all())
    rows = db.execute(select(Milkman, User).join(User, User.id == Milkman.user_id).order_by(Milkman.id)).all()
    return [MilkmanRow(
        id=m.id, shop_name=m.shop_name, name=u.name, phone=u.phone, is_active=m.is_active and u.is_active,
        cutoff_label=cutoff_label(m.order_cutoff), customers=customers.get(m.id, 0),
        orders=stats.get(m.id, (0, 0, 0))[0], delivered_orders=stats.get(m.id, (0, 0, 0))[1],
        items_total=float(stats.get(m.id, (0, 0, 0))[2]),
        tokens_received=float(received.get(m.id, 0)))
        for m, u in rows]


class MilkmanCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(pattern=r"^[6-9]\d{9}$")
    password: str = Field(min_length=8, max_length=128)
    shop_name: str = Field(min_length=2, max_length=120)
    address: str | None = Field(default=None, max_length=300)


@router.post("/milkmen", response_model=MilkmanRow, status_code=201)
def create_milkman(data: MilkmanCreate, _: AdminUser, db: DB) -> MilkmanRow:
    if db.scalar(select(User.id).where(User.phone == data.phone)):
        raise HTTPException(409, "This mobile number is already registered.")
    user = User(role=Role.MILKMAN.value, name=data.name.strip(), phone=data.phone,
                password_hash=hash_password(data.password))
    db.add(user)
    db.flush()
    milkman = Milkman(user_id=user.id, shop_name=data.shop_name.strip(), address=data.address,
                      order_cutoff=time(21, 0))
    db.add(milkman)
    db.commit()
    return next(r for r in milkmen(_, db) if r.id == milkman.id)


class ActiveIn(BaseModel):
    is_active: bool


@router.patch("/milkmen/{milkman_id}")
def set_milkman_active(milkman_id: int, data: ActiveIn, _: AdminUser, db: DB) -> dict:
    m = db.get(Milkman, milkman_id)
    if not m:
        raise HTTPException(404, "Milkman not found.")
    if m.is_active != data.is_active:
        m.is_active = data.is_active
        notify.send(db, m.user_id, "Your shop was switched on again by the admin." if m.is_active
                    else "Your shop was switched off by the admin. Customers cannot order until it is on again.", "/milkman")
    db.commit()
    return {"ok": True}


class CustomerRow(BaseModel):
    id: int
    name: str
    phone: str
    address: str | None
    orders: int
    items_total: float


class OrderRow(BaseModel):
    id: int
    customer: str
    delivery_date: str
    status: str
    items_total: float
    summary: str  # "2 × Toned Milk 500 ml, 1 × Curd 500 g"


class PriceRow(BaseModel):
    brand: str
    name: str
    size: str
    price: float
    changed_at: str


class MilkmanDetail(BaseModel):
    milkman: MilkmanRow
    address: str | None
    customers: list[CustomerRow]
    orders: list[OrderRow]
    price_history: list[PriceRow]


@router.get("/milkmen/{milkman_id}", response_model=MilkmanDetail)
def milkman_detail(milkman_id: int, admin: AdminUser, db: DB) -> MilkmanDetail:
    m = db.get(Milkman, milkman_id)
    if not m:
        raise HTTPException(404, "Milkman not found.")
    row = next(r for r in milkmen(admin, db) if r.id == m.id)

    spend = {cid: (n, t) for cid, n, t in db.execute(
        select(Order.customer_id, func.count(Order.id), func.coalesce(func.sum(Order.items_total), 0))
        .where(Order.milkman_id == m.id, Order.status != OrderStatus.CANCELLED.value)
        .group_by(Order.customer_id)).all()}
    people = db.scalars(select(Customer).options(selectinload(Customer.user))
                        .where(Customer.milkman_id == m.id).order_by(Customer.id)).all()
    by_id = {c.id: c for c in people}

    orders = db.scalars(select(Order).options(selectinload(Order.items).selectinload(OrderItem.product))
                        .where(Order.milkman_id == m.id).order_by(Order.id.desc()).limit(100)).all()
    history = db.execute(
        select(PriceHistory, Product).join(MilkmanProduct, MilkmanProduct.id == PriceHistory.milkman_product_id)
        .join(Product, Product.id == MilkmanProduct.product_id).where(MilkmanProduct.milkman_id == m.id)
        .order_by(PriceHistory.changed_at.desc(), PriceHistory.id.desc()).limit(200)).all()

    return MilkmanDetail(
        milkman=row, address=m.address,
        customers=[CustomerRow(id=c.id, name=c.user.name, phone=c.user.phone, address=c.address,
                               orders=spend.get(c.id, (0, 0))[0], items_total=float(spend.get(c.id, (0, 0))[1]))
                   for c in people],
        orders=[OrderRow(id=o.id, customer=by_id[o.customer_id].user.name if o.customer_id in by_id else "?",
                         delivery_date=o.delivery_date.isoformat(), status=o.status,
                         items_total=float(o.items_total),
                         summary=", ".join(f"{i.quantity} × {i.product.name} {i.product.size_label}" for i in o.items))
                for o in orders],
        price_history=[PriceRow(brand=p.brand, name=p.name, size=p.size_label, price=float(h.price),
                                changed_at=h.changed_at.isoformat()) for h, p in history])


# ---- master catalogue ------------------------------------------------------------------------------------------

class CategoryOut(BaseModel):
    id: int
    name: str


class ProductRow(BaseModel):
    id: int
    category_id: int
    category: str
    brand: str
    name: str
    size: str
    image_url: str | None
    is_active: bool
    sold_by: int  # milkmen currently selling it


class ProductIn(BaseModel):
    category_id: int
    brand: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=120)
    size_label: str = Field(min_length=1, max_length=30)


class ProductEdit(BaseModel):
    is_active: bool | None = None
    brand: str | None = Field(default=None, min_length=1, max_length=60)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    size_label: str | None = Field(default=None, min_length=1, max_length=30)


def _product_row(db: DB, p: Product) -> ProductRow:
    sold = db.scalar(select(func.count(MilkmanProduct.id))
                     .where(MilkmanProduct.product_id == p.id, MilkmanProduct.is_available))
    return ProductRow(id=p.id, category_id=p.category_id, category=db.get(Category, p.category_id).name,
                      brand=p.brand, name=p.name, size=p.size_label, image_url=image_url(p.image_path),
                      is_active=p.is_active, sold_by=sold or 0)


@router.get("/categories", response_model=list[CategoryOut])
def categories(_: AdminUser, db: DB) -> list[CategoryOut]:
    return [CategoryOut(id=c.id, name=c.name) for c in db.scalars(select(Category).order_by(Category.sort_order))]


@router.get("/products", response_model=list[ProductRow])
def products(_: AdminUser, db: DB) -> list[ProductRow]:
    return [_product_row(db, p) for p in db.scalars(
        select(Product).order_by(Product.category_id, Product.id))]


@router.post("/products", response_model=ProductRow, status_code=201)
def create_product(data: ProductIn, _: AdminUser, db: DB) -> ProductRow:
    if not db.get(Category, data.category_id):
        raise HTTPException(404, "Category not found.")
    p = Product(category_id=data.category_id, brand=data.brand.strip(), name=data.name.strip(),
                size_label=data.size_label.strip())
    db.add(p)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This packet already exists.")
    return _product_row(db, p)


@router.patch("/products/{product_id}", response_model=ProductRow)
def edit_product(product_id: int, data: ProductEdit, _: AdminUser, db: DB) -> ProductRow:
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Packet not found.")
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(p, field, value.strip() if isinstance(value, str) else value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This packet already exists.")
    return _product_row(db, p)


@router.post("/products/{product_id}/image", response_model=ProductRow)
async def upload_image(product_id: int, file: UploadFile, _: AdminUser, db: DB) -> ProductRow:
    p = db.get(Product, product_id)
    if not p:
        raise HTTPException(404, "Packet not found.")
    data = await file.read(2 * 1024 * 1024 + 1)  # one byte over the limit is enough to refuse it
    p.image_path = save_product_image(p.id, data)
    db.commit()
    return _product_row(db, p)


class ProductPriceRow(BaseModel):
    milkman: str
    price: float
    changed_at: str


@router.get("/products/{product_id}/price-history", response_model=list[ProductPriceRow])
def product_price_history(product_id: int, _: AdminUser, db: DB) -> list[ProductPriceRow]:
    """How one packet's price moved, milkman by milkman."""
    rows = db.execute(
        select(PriceHistory, Milkman).join(MilkmanProduct, MilkmanProduct.id == PriceHistory.milkman_product_id)
        .join(Milkman, Milkman.id == MilkmanProduct.milkman_id).where(MilkmanProduct.product_id == product_id)
        .order_by(PriceHistory.changed_at.desc(), PriceHistory.id.desc()).limit(300)).all()
    return [ProductPriceRow(milkman=m.shop_name, price=float(h.price), changed_at=h.changed_at.isoformat())
            for h, m in rows]
