"""The token book: top-ups, spending, refunds and balances. Money is Decimal throughout."""

from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.constants import OrderStatus, WalletKind
from app.models import Customer, Order, WalletEntry


def balance(db: Session, customer_id: int, milkman_id: int) -> Decimal:
    """Tokens a customer holds with one milkman. Tokens never move between milkmen."""
    return db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(
        WalletEntry.customer_id == customer_id, WalletEntry.milkman_id == milkman_id))


def add_tokens(db: Session, customer: Customer, amount: Decimal, note: str | None = None,
               milkman_id: int | None = None) -> WalletEntry:
    """The milkman received `amount` from the customer, or is taking some back to fix a mistake (negative).

    A correction can never push the customer below zero, because their orders have already used those tokens."""
    if amount == 0:
        raise HTTPException(422, "The amount cannot be zero.")
    milkman_id = milkman_id or customer.milkman_id
    if amount < 0 and balance(db, customer.id, milkman_id) + amount < 0:
        raise HTTPException(409, "That is more than the customer has left.")
    kind = WalletKind.TOPUP if amount > 0 else WalletKind.ADJUSTMENT
    entry = WalletEntry(customer_id=customer.id, milkman_id=milkman_id, kind=kind.value, tokens=amount,
                        note=(note or "").strip() or None)
    db.add(entry)
    return entry


def spend_on_order(db: Session, customer: Customer, order: Order) -> None:
    """Takes the order's total from the customer's tokens, or refuses when there are not enough."""
    have = balance(db, customer.id, customer.milkman_id)
    if have < order.items_total:
        raise HTTPException(402, f"Not enough tokens. This order needs ₹{order.items_total:.2f} and you have "
                                 f"₹{have:.2f}. Pay your milkman and ask him to add tokens first.")
    db.add(WalletEntry(customer_id=customer.id, milkman_id=order.milkman_id, kind=WalletKind.ORDER.value,
                       tokens=-order.items_total, order_id=order.id, note=f"Order #{order.id}"))


def refund_cancelled(db: Session, order: Order) -> None:
    """The customer cancelled before the cutoff: whatever the order took comes back, once.

    Orders from before the wallet existed never spent tokens, so there is nothing to return."""
    spent = -db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(WalletEntry.order_id == order.id))
    if spent > 0:
        db.add(WalletEntry(customer_id=order.customer_id, milkman_id=order.milkman_id, kind=WalletKind.REFUND.value,
                           tokens=spent, order_id=order.id, note=f"Order #{order.id} was cancelled"))


def follow_status(db: Session, order: Order, new_status: str) -> None:
    """A missed delivery gives the tokens back; marking it delivered again takes them again.

    Orders from before the wallet existed never spent tokens, so they have nothing to give back."""
    spent = -db.scalar(select(func.coalesce(func.sum(WalletEntry.tokens), 0)).where(WalletEntry.order_id == order.id))
    had_entries = db.scalar(select(func.count(WalletEntry.id)).where(WalletEntry.order_id == order.id)) > 0
    if not had_entries:
        return
    if new_status == OrderStatus.MISSED.value and spent > 0:
        db.add(WalletEntry(customer_id=order.customer_id, milkman_id=order.milkman_id, kind=WalletKind.REFUND.value,
                           tokens=spent, order_id=order.id, note=f"Order #{order.id} was not delivered"))
    elif new_status != OrderStatus.MISSED.value and spent == 0:
        db.add(WalletEntry(customer_id=order.customer_id, milkman_id=order.milkman_id, kind=WalletKind.ORDER.value,
                           tokens=-order.items_total, order_id=order.id, note=f"Order #{order.id} delivered after all"))


# ---- what the customer sees ------------------------------------------------------------------------------------

def label(entry: WalletEntry) -> str:
    return {"topup": "Tokens added", "order": "Used for an order", "refund": "Tokens returned",
            "adjustment": "Correction"}[entry.kind]
