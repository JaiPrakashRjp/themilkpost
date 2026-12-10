"""Read-only smoke test: signs in as each role and loads the main screens.

    python tests/smoke_check.py

It needs a migrated database with the demo accounts (python -m app.scripts.seed_demo), so it is meant for CI and
for a development database. It only reads, so it is safe to run on any database that has the demo accounts.
"""

import os
import pathlib
import sys

BACKEND = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)  # the app reads backend/.env from the folder it runs in

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

API = "/api/v1"
client = TestClient(app)
failures: list[str] = []


def check(label: str, ok: bool, detail: object = "") -> None:
    print(("PASS " if ok else "FAIL ") + label + ("" if ok else f"   [{detail}]"))
    if not ok:
        failures.append(label)


def sign_in(phone: str) -> dict[str, str]:
    r = client.post(f"{API}/auth/login", json={"phone": phone, "password": "demo1234"})
    check(f"sign in {phone}", r.status_code == 200, r.text[:120])
    return {"Authorization": "Bearer " + r.json().get("access_token", "")}


check("health", client.get("/health").json() == {"status": "ok"})

admin, milkman, customer = sign_in("9000000001"), sign_in("9000000002"), sign_in("9000000003")

home = client.get(f"{API}/customer/home", headers=customer)
check("customer home loads", home.status_code == 200, home.text[:120])
packets = home.json().get("products", []) if home.status_code == 200 else []
check("the shop has packets", len(packets) > 0, len(packets))
with_picture = [p for p in packets if p.get("image_url")]
check("packets have pictures", len(with_picture) > 0, len(with_picture))
if with_picture:
    pic = client.get(with_picture[0]["image_url"])
    check("a packet picture is served as an image", pic.status_code == 200 and pic.headers["content-type"].startswith("image/"),
          (pic.status_code, pic.headers.get("content-type")))

check("customer cart loads", client.get(f"{API}/customer/cart", headers=customer).status_code == 200)
check("customer orders load", client.get(f"{API}/customer/orders", headers=customer).status_code == 200)
check("customer wallet loads", client.get(f"{API}/customer/wallet", headers=customer).status_code == 200)
check("customer calendar loads", client.get(f"{API}/customer/calendar", headers=customer).status_code == 200)
check("customer daily supply loads", client.get(f"{API}/customer/daily", headers=customer).status_code == 200)
check("milkman payments to check load", client.get(f"{API}/milkman/payments", headers=milkman).status_code == 200)
check("milkman calendar loads", client.get(f"{API}/milkman/calendar", headers=milkman).status_code == 200)
check("milkman deliveries load", client.get(f"{API}/milkman/deliveries", headers=milkman).status_code == 200)
check("milkman live activity loads", client.get(f"{API}/milkman/activity", headers=milkman).status_code == 200)
check("customer live activity loads", client.get(f"{API}/customer/activity", headers=customer).status_code == 200)
people = client.get(f"{API}/milkman/customers", headers=milkman).json()
if people:
    history = client.get(f"{API}/milkman/customers/{people[0]['id']}/history", headers=milkman)
    check("a customer's history loads", history.status_code == 200 and "tokens_used" in history.json(), history.text[:120])
    check("a customer cannot read that history", client.get(f"{API}/milkman/customers/{people[0]['id']}/history", headers=customer).status_code == 403)
check("milkman catalogue loads", client.get(f"{API}/milkman/catalog", headers=milkman).status_code == 200)
check("admin overview loads", client.get(f"{API}/admin/overview", headers=admin).status_code == 200)
check("admin catalogue loads", client.get(f"{API}/admin/products", headers=admin).status_code == 200)
check("milkman list for sign-up loads", client.get(f"{API}/public/milkmen").status_code == 200)

# who may do what
check("wrong password is refused", client.post(f"{API}/auth/login", json={"phone": "9000000003", "password": "nope"}).status_code == 401)
check("no token is refused", client.get(f"{API}/customer/cart").status_code == 401)
check("customer cannot open the admin area", client.get(f"{API}/admin/overview", headers=customer).status_code == 403)
check("milkman cannot open the admin area", client.get(f"{API}/admin/products", headers=milkman).status_code == 403)
check("admin cannot use a customer's cart", client.get(f"{API}/customer/cart", headers=admin).status_code == 403)

print("\nFAILED: " + ", ".join(failures) if failures else "\nALL PASSED")
sys.exit(1 if failures else 0)
