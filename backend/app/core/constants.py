from decimal import Decimal
from enum import StrEnum

MAX_QTY_PER_ITEM = 50
LOW_TOKENS = Decimal("200")  # at or below this the customer is reminded to add money


class Role(StrEnum):
    ADMIN = "admin"
    MILKMAN = "milkman"
    CUSTOMER = "customer"


class WalletKind(StrEnum):
    TOPUP = "topup"    # the milkman received money from the customer and added tokens (+)
    ORDER = "order"    # tokens used by an order (-)
    REFUND = "refund"  # tokens given back when a delivery is marked missed (+)
    ADJUSTMENT = "adjustment"  # the milkman took tokens back, to correct a mistake (-)


class PaymentStatus(StrEnum):
    PENDING = "pending"    # screenshot uploaded, waiting for the milkman
    APPROVED = "approved"  # tokens added
    REJECTED = "rejected"


class SubscriptionStatus(StrEnum):
    ACTIVE = "active"
    PAUSED = "paused"


class OrderStatus(StrEnum):
    PLACED = "placed"
    DELIVERED = "delivered"
    MISSED = "missed"
    CANCELLED = "cancelled"


def sql_in(values: type[StrEnum]) -> str:
    """'a', 'b', 'c' - for CHECK constraints that mirror an enum."""
    return ", ".join(f"'{v.value}'" for v in values)
