"""Orders, cutoffs and delivery days all follow Indian time, whatever the server's clock says."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def now_ist() -> datetime:
    return datetime.now(IST)


def tomorrow() -> date:
    return now_ist().date() + timedelta(days=1)


def ordering_open(cutoff: time) -> bool:
    """Orders for tomorrow are accepted until the milkman's cutoff time today."""
    return now_ist().time() < cutoff


def cutoff_label(cutoff: time) -> str:
    hour = cutoff.hour % 12 or 12
    return f"{hour}:{cutoff.minute:02d} {'PM' if cutoff.hour >= 12 else 'AM'}"
