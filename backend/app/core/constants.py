from decimal import Decimal
from enum import StrEnum

# Charged to the customer's wallet on every order, so a second order on the same day pays it again.
PLATFORM_FEE = Decimal("0.50")
MAX_QTY_PER_ITEM = 50


class Role(StrEnum):
    ADMIN = "admin"
    MILKMAN = "milkman"
    CUSTOMER = "customer"


class OrderStatus(StrEnum):
    PLACED = "placed"
    DELIVERED = "delivered"
    MISSED = "missed"
    CANCELLED = "cancelled"


def sql_in(values: type[StrEnum]) -> str:
    """'a', 'b', 'c' - for CHECK constraints that mirror an enum."""
    return ", ".join(f"'{v.value}'" for v in values)
