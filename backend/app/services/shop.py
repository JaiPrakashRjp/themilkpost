"""Everything a customer does: browse their milkman's packets, keep a cart, place and repeat orders."""

from decimal import Decimal

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, delete, select
from sqlalchemy.orm import Session, selectinload

from app.core.constants import MAX_QTY_PER_ITEM, OrderStatus
from app.core.timeutil import cutoff_label, ordering_open, tomorrow
from app.models import (
    CartItem, Category, Customer, Milkman, MilkmanProduct, Order, OrderItem, Product, User,
)
from app.services import notify, wallet
from app.services.media import image_url


# ---- response shapes -------------------------------------------------------------------------------------------

class MilkmanInfo(BaseModel):
    id: int
    shop_name: str
    name: str
    phone: str
    cutoff: str  # "23:30"
    cutoff_label: str  # "11:30 PM"
    open: bool


class ProductOut(BaseModel):
    id: int
    brand: str
    name: str
    size: str
    category: str
    price: float
    image_url: str | None


class CartLineOut(BaseModel):
    product_id: int
    brand: str
    name: str
    size: str
    price: float
    quantity: int
    line_total: float
    image_url: str | None
    available: bool  # false when the milkman has since stopped selling it


class CartOut(BaseModel):
    lines: list[CartLineOut]
    item_count: int
    total: float
    balance: float  # tokens held with this milkman


class OrderLineOut(BaseModel):
    product_id: int
    brand: str
    name: str
    size: str
    quantity: int
    unit_price: float  # the price paid
    current_price: float | None  # today's price from the milkman, None if he no longer sells it
    image_url: str | None


class OrderOut(BaseModel):
    id: int
    delivery_date: str
    status: str
    total: float  # tokens the order used
    daily: bool  # placed automatically by the daily supply
    created_at: str
    current_total: float | None  # what the packets still sold would cost today; None if none are
    unavailable: int  # packets in this order that the milkman no longer sells
    can_cancel: bool  # still placed and the milkman's cutoff has not passed
    lines: list[OrderLineOut]


# ---- helpers ---------------------------------------------------------------------------------------------------

def customer_of(db: Session, user: User) -> Customer:
    customer = db.scalar(select(Customer).where(Customer.user_id == user.id))
    if not customer or not customer.is_active:
        raise HTTPException(403, "This customer account is not active.")
    return customer


def milkman_info(db: Session, milkman: Milkman) -> MilkmanInfo:
    user = db.get(User, milkman.user_id)
    return MilkmanInfo(
        id=milkman.id, shop_name=milkman.shop_name, name=user.name, phone=user.phone,
        cutoff=milkman.order_cutoff.strftime("%H:%M"), cutoff_label=cutoff_label(milkman.order_cutoff),
        open=milkman.is_active and ordering_open(milkman.order_cutoff),
    )


def _sellable(mp: MilkmanProduct | None, product: Product) -> bool:
    return mp is not None and mp.is_available and product.is_active


def catalogue(db: Session, milkman_id: int) -> tuple[list[str], list[ProductOut]]:
    rows = db.execute(
        select(MilkmanProduct, Product, Category)
        .join(Product, Product.id == MilkmanProduct.product_id)
        .join(Category, Category.id == Product.category_id)
        .where(MilkmanProduct.milkman_id == milkman_id, MilkmanProduct.is_available, Product.is_active)
        # Packets with a real picture come first in their category.
        .order_by(Category.sort_order, Product.image_path.is_(None), Product.id)
    ).all()
    products = [
        ProductOut(id=p.id, brand=p.brand, name=p.name, size=p.size_label, category=c.name,
                   price=float(mp.price), image_url=image_url(p.image_path))
        for mp, p, c in rows
    ]
    categories = list(dict.fromkeys(p.category for p in products))
    return categories, products


# ---- cart ------------------------------------------------------------------------------------------------------

def _cart_rows(db: Session, customer: Customer):
    return db.execute(
        select(CartItem, Product, MilkmanProduct)
        .join(Product, Product.id == CartItem.product_id)
        .outerjoin(MilkmanProduct, and_(MilkmanProduct.product_id == CartItem.product_id,
                                        MilkmanProduct.milkman_id == customer.milkman_id))
        .where(CartItem.customer_id == customer.id)
        .order_by(CartItem.id)
    ).all()


def cart_out(db: Session, customer: Customer) -> CartOut:
    lines, subtotal, count = [], Decimal(0), 0
    for item, product, mp in _cart_rows(db, customer):
        ok = _sellable(mp, product)
        price = mp.price if ok else Decimal(0)
        total = price * item.quantity
        if ok:
            subtotal += total
            count += item.quantity
        lines.append(CartLineOut(
            product_id=product.id, brand=product.brand, name=product.name, size=product.size_label,
            price=float(price), quantity=item.quantity, line_total=float(total),
            image_url=image_url(product.image_path), available=ok))
    return CartOut(lines=lines, item_count=count, total=float(subtotal),
                   balance=float(wallet.balance(db, customer.id, customer.milkman_id)))


def _sellable_product(db: Session, customer: Customer, product_id: int) -> tuple[Product, MilkmanProduct]:
    row = db.execute(
        select(Product, MilkmanProduct)
        .join(MilkmanProduct, and_(MilkmanProduct.product_id == Product.id,
                                   MilkmanProduct.milkman_id == customer.milkman_id))
        .where(Product.id == product_id)
    ).first()
    if not row or not _sellable(row[1], row[0]):
        raise HTTPException(404, "Your milkman doesn't sell this packet.")
    return row


def set_cart_quantity(db: Session, customer: Customer, product_id: int, quantity: int) -> CartOut:
    """Sets the quantity of one packet; 0 removes it. Prices are always read fresh, never sent by the client."""
    item = db.scalar(select(CartItem).where(CartItem.customer_id == customer.id,
                                            CartItem.product_id == product_id))
    if quantity == 0:
        if item:
            db.delete(item)
    else:
        _sellable_product(db, customer, product_id)
        if item:
            item.quantity = quantity
        else:
            db.add(CartItem(customer_id=customer.id, product_id=product_id, quantity=quantity))
    db.commit()
    return cart_out(db, customer)


def clear_cart(db: Session, customer: Customer) -> CartOut:
    db.execute(delete(CartItem).where(CartItem.customer_id == customer.id))
    db.commit()
    return cart_out(db, customer)


# ---- orders ----------------------------------------------------------------------------------------------------

def order_out(db: Session, customer: Customer, order: Order) -> OrderOut:
    current = {
        mp.product_id: (mp, p)
        for mp, p in db.execute(
            select(MilkmanProduct, Product).join(Product, Product.id == MilkmanProduct.product_id)
            .where(MilkmanProduct.milkman_id == customer.milkman_id,
                   MilkmanProduct.product_id.in_([i.product_id for i in order.items]))).all()
    }
    lines, current_total, unavailable = [], Decimal(0), 0
    for item in order.items:
        mp, p = current.get(item.product_id, (None, item.product))
        ok = _sellable(mp, p)
        unavailable += 0 if ok else 1
        if ok:
            current_total += mp.price * item.quantity
        lines.append(OrderLineOut(
            product_id=p.id, brand=p.brand, name=p.name, size=p.size_label, quantity=item.quantity,
            unit_price=float(item.unit_price), current_price=float(mp.price) if ok else None,
            image_url=image_url(p.image_path)))
    return OrderOut(
        id=order.id, delivery_date=order.delivery_date.isoformat(), status=order.status,
        total=float(order.items_total), daily=order.subscription_id is not None,
        created_at=order.created_at.isoformat(),
        current_total=float(current_total) if unavailable < len(lines) else None,
        unavailable=unavailable, can_cancel=_cancellable(db, order), lines=lines)


def _cancellable(db: Session, order: Order) -> bool:
    """Only an order for tomorrow, not yet delivered or missed, and only until the milkman's cutoff.
    After that he is already packing it. (Daily supply orders are placed at the cutoff, so they never qualify.)"""
    milkman = db.get(Milkman, order.milkman_id)
    return (order.status == OrderStatus.PLACED.value and order.delivery_date == tomorrow()
            and ordering_open(milkman.order_cutoff))


def cancel_order(db: Session, customer: Customer, order_id: int) -> OrderOut:
    """Cancels one of the customer's orders and gives the tokens back."""
    # Lock the order row so two quick taps can't refund it twice.
    order = db.scalar(select(Order).where(Order.id == order_id, Order.customer_id == customer.id).with_for_update())
    if not order:
        raise HTTPException(404, "Order not found.")
    if order.status == OrderStatus.CANCELLED.value:
        raise HTTPException(409, "This order is already cancelled.")
    if not _cancellable(db, order):
        raise HTTPException(409, "This order can no longer be cancelled: the cutoff has passed or it is already done. "
                                 "Ask your milkman.")
    wallet.refund_cancelled(db, order)
    order.status = OrderStatus.CANCELLED.value
    notify.to_milkman(db, order.milkman_id,
                      f"{customer.user.name} cancelled order #{order.id} ({notify.money(order.items_total)})")
    db.commit()
    return order_out(db, customer, _load_orders(db, customer, 1, order.id)[0])


def _load_orders(db: Session, customer: Customer, limit: int, order_id: int | None = None) -> list[Order]:
    query = (select(Order).options(selectinload(Order.items).selectinload(OrderItem.product))
             .where(Order.customer_id == customer.id))
    if order_id is not None:
        query = query.where(Order.id == order_id)
    return list(db.scalars(query.order_by(Order.id.desc()).limit(limit)))


def list_orders(db: Session, customer: Customer, limit: int = 50) -> list[OrderOut]:
    return [order_out(db, customer, o) for o in _load_orders(db, customer, limit)]


def last_order(db: Session, customer: Customer) -> OrderOut | None:
    """The last order the customer chose themselves: the daily supply's automatic orders are not what they would repeat."""
    order = db.scalar(select(Order).options(selectinload(Order.items).selectinload(OrderItem.product))
                      .where(Order.customer_id == customer.id, Order.subscription_id.is_(None),
                             Order.status != OrderStatus.CANCELLED.value).order_by(Order.id.desc()).limit(1))
    return order_out(db, customer, order) if order else None


def place_order(db: Session, customer: Customer) -> OrderOut:
    # Locking the customer row means two quick taps can't both turn the same cart into an order.
    db.scalar(select(Customer.id).where(Customer.id == customer.id).with_for_update())
    milkman = db.get(Milkman, customer.milkman_id)
    if not milkman.is_active:
        raise HTTPException(409, "Your milkman is not taking orders right now.")
    if not ordering_open(milkman.order_cutoff):
        raise HTTPException(409, f"Ordering for tomorrow closed at {cutoff_label(milkman.order_cutoff)}.")

    rows = _cart_rows(db, customer)
    if not rows:
        raise HTTPException(400, "Your cart is empty.")
    gone = [p.name for _, p, mp in rows if not _sellable(mp, p)]
    if gone:
        raise HTTPException(409, f"Remove {', '.join(gone)} from your cart: your milkman no longer sells it.")

    items_total = sum((mp.price * ci.quantity for ci, _, mp in rows), Decimal(0))
    order = Order(milkman_id=milkman.id, customer_id=customer.id, delivery_date=tomorrow(),
                  status=OrderStatus.PLACED.value, items_total=items_total)
    # The price is copied onto each line, so a later price change never rewrites this order.
    order.items = [OrderItem(product_id=ci.product_id, quantity=ci.quantity, unit_price=mp.price,
                             cost_price=mp.cost_price) for ci, _, mp in rows]
    db.add(order)
    db.flush()
    wallet.spend_on_order(db, customer, order)  # refuses, and nothing is saved, when the tokens run short
    notify.to_milkman(db, milkman.id, f"New order from {customer.user.name}: {notify.money(items_total)}")
    db.execute(delete(CartItem).where(CartItem.customer_id == customer.id))
    db.commit()
    return order_out(db, customer, _load_orders(db, customer, 1, order.id)[0])


def repeat_order(db: Session, customer: Customer, order_id: int) -> tuple[CartOut, list[str]]:
    """Puts a past order's packets back in the cart at the milkman's current prices."""
    orders = _load_orders(db, customer, 1, order_id)  # filtered by customer, so nobody can read others' orders
    if not orders:
        raise HTTPException(404, "Order not found.")
    skipped = []
    for line in orders[0].items:
        row = db.execute(
            select(Product, MilkmanProduct)
            .join(MilkmanProduct, and_(MilkmanProduct.product_id == Product.id,
                                       MilkmanProduct.milkman_id == customer.milkman_id))
            .where(Product.id == line.product_id)).first()
        if not row or not _sellable(row[1], row[0]):
            skipped.append(f"{line.product.brand} {line.product.name} {line.product.size_label}")
            continue
        item = db.scalar(select(CartItem).where(CartItem.customer_id == customer.id,
                                                CartItem.product_id == line.product_id))
        if item:
            item.quantity = min(item.quantity + line.quantity, MAX_QTY_PER_ITEM)
        else:
            db.add(CartItem(customer_id=customer.id, product_id=line.product_id,
                            quantity=min(line.quantity, MAX_QTY_PER_ITEM)))
    db.commit()
    return cart_out(db, customer), skipped


def change_milkman(db: Session, customer: Customer, milkman_id: int) -> None:
    milkman = db.get(Milkman, milkman_id)
    if not milkman or not milkman.is_active:
        raise HTTPException(404, "That milkman is not available.")
    if milkman.id != customer.milkman_id:
        notify.to_milkman(db, customer.milkman_id, f"{customer.user.name} moved to another milkman", "/milkman/customers")
        notify.to_milkman(db, milkman.id, f"{customer.user.name} chose you as their milkman", "/milkman/customers")
        customer.milkman_id = milkman.id
        # Prices and packets differ per milkman, so the old cart no longer applies.
        db.execute(delete(CartItem).where(CartItem.customer_id == customer.id))
    db.commit()
