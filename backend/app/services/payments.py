"""Payment screenshots: the customer uploads one after paying their milkman, and the milkman approves it."""

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.constants import PaymentStatus
from app.models import Customer, Milkman, PaymentRequest
from app.services import notify, wallet
from app.services.media import MAX_PROOF_BYTES, image_kind

MAX_PENDING = 3  # so one customer cannot bury the milkman's list


def create(db: Session, customer: Customer, amount: Decimal, data: bytes) -> PaymentRequest:
    if not data:
        raise HTTPException(422, "Choose the screenshot of your payment.")
    if len(data) > MAX_PROOF_BYTES:
        raise HTTPException(413, "The screenshot is too large. Use one under 5 MB.")
    kind = image_kind(data)
    if not kind:
        raise HTTPException(422, "Upload a JPG, PNG or WebP screenshot.")
    # Locking the customer row keeps two quick taps from slipping past the limit below.
    db.scalar(select(Customer.id).where(Customer.id == customer.id).with_for_update())
    waiting = db.scalar(select(func.count(PaymentRequest.id)).where(
        PaymentRequest.customer_id == customer.id, PaymentRequest.status == PaymentStatus.PENDING.value))
    if waiting >= MAX_PENDING:
        raise HTTPException(409, "You already have payments waiting for your milkman. Please wait for him to check them.")
    request = PaymentRequest(customer_id=customer.id, milkman_id=customer.milkman_id, amount=amount,
                             image=data, image_type=kind[1])
    db.add(request)
    notify.to_milkman(db, customer.milkman_id,
                      f"{customer.user.name} sent a payment of {notify.money(amount)} to check", "/milkman/customers")
    return request


def _locked_pending(db: Session, milkman_id: int, request_id: int) -> PaymentRequest:
    """The request, locked so two quick taps cannot approve it twice (which would add the tokens twice)."""
    request = db.scalar(select(PaymentRequest).where(
        PaymentRequest.id == request_id, PaymentRequest.milkman_id == milkman_id).with_for_update())
    if not request:
        raise HTTPException(404, "Payment not found.")
    if request.status != PaymentStatus.PENDING.value:
        raise HTTPException(409, "This payment was already checked.")
    return request


def approve(db: Session, milkman_id: int, request_id: int, amount: Decimal | None) -> PaymentRequest:
    """He has seen the money arrive. The amount can be corrected when the screenshot and the claim differ."""
    request = _locked_pending(db, milkman_id, request_id)
    customer = db.get(Customer, request.customer_id)
    credited = amount if amount is not None else request.amount
    entry = wallet.add_tokens(db, customer, credited, f"Payment #{request.id} approved", milkman_id=request.milkman_id)
    db.flush()
    request.status = PaymentStatus.APPROVED.value
    request.wallet_entry_id = entry.id
    request.decided_at = datetime.now(timezone.utc)
    if credited != request.amount:
        request.reject_reason = f"Customer said ₹{request.amount:.2f}; approved ₹{credited:.2f}"
    shop = db.get(Milkman, milkman_id).shop_name
    notify.to_customer(db, request.customer_id, f"{shop} approved your payment: {notify.money(credited)} added to your tokens", "/wallet")
    return request


def reject(db: Session, milkman_id: int, request_id: int, reason: str) -> PaymentRequest:
    request = _locked_pending(db, milkman_id, request_id)
    request.status = PaymentStatus.REJECTED.value
    request.reject_reason = reason.strip()
    request.decided_at = datetime.now(timezone.utc)
    notify.to_customer(db, request.customer_id,
                       f"Your payment of {notify.money(request.amount)} was not approved: {request.reject_reason}", "/wallet")
    return request
