"""Places today's and tomorrow's daily-supply orders whose ordering has closed, once, and prints what it did:

    python -m app.scripts.run_daily_supply

The running app does this by itself every minute. This is for trying it by hand or for a server that runs the app
with DAILY_SUPPLY_ENABLED=false. It is safe to run any number of times.
"""

from app.services import daily


def main() -> None:
    counts = daily.run_once()
    print("Another copy of the app is placing them right now." if counts is None else f"Daily supply: {counts}")


if __name__ == "__main__":
    main()
