"""The daily supply: a customer's standing order, placed for them each day when that day's ordering closes.

Placing it at the cutoff (and not the moment it is set up) is what lets the customer change or pause it any time
before the cutoff and have that count for the next day. Extras they add to the cart are separate orders for the same
day; the milkman's delivery list already puts every order of a household on one stop."""

import logging
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.constants import MAX_QTY_PER_ITEM, OrderStatus, SubscriptionStatus
from app.core.database import SessionLocal, engine
from app.core.timeutil import first_open_date, now_ist, ordering_closed_for
from app.models import Customer, Milkman, MilkmanProduct, Order, OrderItem, Product, Subscription, SubscriptionItem
from app.services import notify, wallet
from app.services.media import image_url

log = logging.getLogger("app.daily")
LOCK_KEY = 727001  # only one running copy of the app places the day's orders


# ---- what the customer sees ------------------------------------------------------------------------------------

class DailyLine(BaseModel):
    product_id: int
    brand: str
    name: str
    size: str
    quantity: int
    price: float
    line_total: float
    image_url: str | None
    available: bool  # false once the milkman stops selling it; it is left out of the order


class DailyOut(BaseModel):
    exists: bool
    status: str | None  # active | paused
    items: list[DailyLine]
    per_day: float  # tokens one day uses
    pause_reason: str | None
    next_date: str | None  # the next day an edit or a pause still changes
    skipped_on: str | None
    skip_note: str | None


EMPTY = DailyOut(exists=False, status=None, items=[], per_day=0, pause_reason=None, next_date=None,
                 skipped_on=None, skip_note=None)


def get(db: Session, customer: Customer) -> Subscription | None:
    return db.scalar(select(Subscription).options(selectinload(Subscription.items).selectinload(SubscriptionItem.product))
                     .where(Subscription.customer_id == customer.id))


def _prices(db: Session, milkman_id: int, product_ids: list[int]) -> dict[int, MilkmanProduct]:
    return {mp.product_id: mp for mp in db.scalars(select(MilkmanProduct).where(
        MilkmanProduct.milkman_id == milkman_id, MilkmanProduct.product_id.in_(product_ids)))}


def _sellable(mp: MilkmanProduct | None, product: Product) -> bool:
    return mp is not None and mp.is_available and product.is_active


def next_date(db: Session, sub: Subscription, milkman: Milkman) -> date | None:
    """The next delivery day this supply will be placed for: where a change made now takes effect."""
    if sub.status != SubscriptionStatus.ACTIVE.value:
        return None
    day = max(first_open_date(milkman.order_cutoff), sub.start_date)
    while db.scalar(select(Order.id).where(Order.subscription_id == sub.id, Order.delivery_date == day)):
        day += timedelta(days=1)
    return day


def out(db: Session, customer: Customer) -> DailyOut:
    sub = get(db, customer)
    if not sub:
        return EMPTY
    milkman = db.get(Milkman, customer.milkman_id)
    prices = _prices(db, milkman.id, [i.product_id for i in sub.items])
    lines, per_day = [], Decimal(0)
    for i in sub.items:
        mp = prices.get(i.product_id)
        ok = _sellable(mp, i.product)
        total = mp.price * i.quantity if ok else Decimal(0)
        per_day += total
        lines.append(DailyLine(
            product_id=i.product_id, brand=i.product.brand, name=i.product.name, size=i.product.size_label,
            quantity=i.quantity, price=float(mp.price) if ok else 0, line_total=float(total),
            image_url=image_url(i.product.image_path), available=ok))
    nxt = next_date(db, sub, milkman)
    return DailyOut(
        exists=True, status=sub.status, items=lines, per_day=float(per_day), pause_reason=sub.pause_reason,
        next_date=nxt.isoformat() if nxt else None,
        skipped_on=sub.last_skipped_on.isoformat() if sub.last_skipped_on else None, skip_note=sub.last_skip_note)


# ---- changing it -----------------------------------------------------------------------------------------------

def save_items(db: Session, customer: Customer, wanted: dict[int, int]) -> None:
    """Sets the packets and quantities (creating the daily supply the first time). A paused supply stays paused."""
    if not wanted:
        raise HTTPException(422, "Add at least one packet to your daily supply.")
    milkman = db.get(Milkman, customer.milkman_id)
    prices = _prices(db, milkman.id, list(wanted))
    products = {p.id: p for p in db.scalars(select(Product).where(Product.id.in_(list(wanted))))}
    for pid, qty in wanted.items():
        if not 1 <= qty <= MAX_QTY_PER_ITEM:
            raise HTTPException(422, f"Choose between 1 and {MAX_QTY_PER_ITEM} of each packet.")
        if pid not in products or not _sellable(prices.get(pid), products[pid]):
            raise HTTPException(404, "Your milkman doesn't sell one of these packets.")

    # Locking the customer row keeps two quick taps from creating two supplies.
    db.scalar(select(Customer.id).where(Customer.id == customer.id).with_for_update())
    sub = get(db, customer)
    before = {i.product_id: i.quantity for i in sub.items} if sub else None
    if not sub:
        sub = Subscription(customer_id=customer.id, start_date=first_open_date(milkman.order_cutoff))
        db.add(sub)
        db.flush()
        sub.items = []
    have = {i.product_id: i for i in sub.items}
    for pid, item in list(have.items()):
        if pid not in wanted:
            sub.items.remove(item)  # delete-orphan removes the row
    for pid, qty in wanted.items():
        if pid in have:
            have[pid].quantity = qty
        else:
            sub.items.append(SubscriptionItem(product_id=pid, quantity=qty))
    if before != wanted:
        what = ", ".join(f"{q} × {products[pid].name} {products[pid].size_label}" for pid, q in wanted.items())
        verb = "started a daily supply" if before is None else "changed their daily supply"
        notify.to_milkman(db, milkman.id, f"{customer.user.name} {verb}: {what}", "/milkman/customers")
    db.commit()


def pause(db: Session, customer: Customer, reason: str) -> None:
    sub = get(db, customer)
    if not sub:
        raise HTTPException(404, "You have no daily supply.")
    sub.status = SubscriptionStatus.PAUSED.value
    sub.pause_reason = reason.strip()
    sub.paused_at = datetime.now(now_ist().tzinfo)
    notify.to_milkman(db, customer.milkman_id, f"{customer.user.name} paused their daily supply: {sub.pause_reason}", "/milkman/customers")
    db.commit()


def resume(db: Session, customer: Customer) -> None:
    sub = get(db, customer)
    if not sub:
        raise HTTPException(404, "You have no daily supply.")
    milkman = db.get(Milkman, customer.milkman_id)
    sub.status = SubscriptionStatus.ACTIVE.value
    sub.pause_reason = sub.paused_at = sub.last_skipped_on = sub.last_skip_note = None
    sub.start_date = first_open_date(milkman.order_cutoff)  # never a day that already closed while it was paused
    notify.to_milkman(db, milkman.id, f"{customer.user.name} resumed their daily supply", "/milkman/customers")
    db.commit()


# ---- placing the day's orders ----------------------------------------------------------------------------------

def _skip(sub: Subscription, day: date, note: str) -> None:
    sub.last_skipped_on, sub.last_skip_note = day, note[:200]


def _place_one(db: Session, sub: Subscription, customer: Customer, milkman: Milkman, day: date) -> str:
    """Places one day's order for one supply. Returns 'placed', 'skipped' or 'already'."""
    db.scalar(select(Customer.id).where(Customer.id == customer.id).with_for_update())
    if db.scalar(select(Order.id).where(Order.subscription_id == sub.id, Order.delivery_date == day)):
        return "already"
    if sub.last_skipped_on == day:
        return "already"  # skipped earlier today; ordering has closed, so it is not retried

    items = db.scalars(select(SubscriptionItem).options(selectinload(SubscriptionItem.product))
                       .where(SubscriptionItem.subscription_id == sub.id)).all()
    prices = _prices(db, milkman.id, [i.product_id for i in items])
    lines = [(i, prices[i.product_id]) for i in items if _sellable(prices.get(i.product_id), i.product)]
    if not lines:
        _skip(sub, day, "Your milkman no longer sells the packets in your daily supply. Please update it.")
        notify.to_customer(db, customer.id, sub.last_skip_note, "/daily")
        notify.to_milkman(db, milkman.id, f"{customer.user.name}'s daily supply was skipped for {day:%d %b}: the packets are no longer sold", "/milkman/customers")
        db.commit()
        return "skipped"

    total = sum((mp.price * i.quantity for i, mp in lines), Decimal(0))
    have = wallet.balance(db, customer.id, milkman.id)
    if have < total:
        _skip(sub, day, f"Skipped {day.strftime('%d %b')}: it needs ₹{total:.2f} and you have ₹{have:.2f}. "
                        "Add money and your daily supply carries on.")
        notify.to_customer(db, customer.id, sub.last_skip_note, "/wallet")
        notify.to_milkman(db, milkman.id, f"{customer.user.name}'s daily supply was skipped for {day:%d %b}: not enough tokens", "/milkman/customers")
        db.commit()
        return "skipped"

    order = Order(milkman_id=milkman.id, customer_id=customer.id, delivery_date=day, subscription_id=sub.id,
                  status=OrderStatus.PLACED.value, items_total=total)
    order.items = [OrderItem(product_id=i.product_id, quantity=i.quantity, unit_price=mp.price, cost_price=mp.cost_price)
                   for i, mp in lines]
    db.add(order)
    db.flush()
    wallet.spend_on_order(db, customer, order)
    sub.last_skipped_on = sub.last_skip_note = None
    notify.to_milkman(db, milkman.id, f"Daily supply order from {customer.user.name}: {notify.money(total)}", "/milkman")
    notify.to_customer(db, customer.id, f"Your daily order for {day:%d %b} was placed: {notify.money(total)}", "/orders")
    db.commit()
    return "placed"


def generate_due(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Places every active supply's order for each delivery day whose ordering has closed. Safe to run any number
    of times: a day that already has its order (or was skipped) is left alone."""
    now = now or now_ist()
    counts = {"placed": 0, "skipped": 0, "already": 0, "failed": 0}
    rows = db.execute(
        select(Subscription.id, Customer.id, Milkman.id)
        .join(Customer, Customer.id == Subscription.customer_id)
        .join(Milkman, Milkman.id == Customer.milkman_id)
        .where(Subscription.status == SubscriptionStatus.ACTIVE.value, Customer.is_active, Milkman.is_active)).all()
    for sub_id, customer_id, milkman_id in rows:
        try:
            sub, customer, milkman = db.get(Subscription, sub_id), db.get(Customer, customer_id), db.get(Milkman, milkman_id)
            for day in (now.date(), now.date() + timedelta(days=1)):
                if day < sub.start_date or not ordering_closed_for(milkman.order_cutoff, day, now):
                    continue
                counts[_place_one(db, sub, customer, milkman, day)] += 1
        except IntegrityError:
            db.rollback()  # another copy placed it first
            counts["already"] += 1
        except Exception:
            db.rollback()
            counts["failed"] += 1
            log.exception("Daily supply %s failed", sub_id)
    return counts


def run_once() -> dict[str, int] | None:
    """One pass, from the background loop or by hand. A database lock makes sure only one copy of the app does it."""
    with engine.connect() as lock:
        if not lock.execute(text("select pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}).scalar():
            return None
        try:
            with SessionLocal() as db:
                counts = generate_due(db)
            if counts["placed"] or counts["skipped"] or counts["failed"]:
                log.info("Daily supply: %s", counts)
            return counts
        finally:
            lock.execute(text("select pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
