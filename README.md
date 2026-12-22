# MILKpost

Customers order milk packets from their local milkman for delivery the next morning. Each milkman is a tenant:
his customers, prices and orders are his alone. Black-and-white UI.

```
frontend/   Next.js 15 + Tailwind (customer app, mock data for now)
backend/    FastAPI + SQLAlchemy + Alembic + PostgreSQL
```

## Roles

| Role | Does |
|------|------|
| Admin | Owns the master packet catalogue and pictures; sees every milkman, his customers, orders and price history |
| Milkman | Switches packets on or off from the catalogue, sets his own prices and his daily order cutoff time |
| Customer | Picks a milkman (name + mobile), adds packets to a cart, orders for tomorrow, reorders past orders |

Tokens: a customer pays their milkman directly (UPI or cash) and the milkman adds the same amount as tokens on his Customers page. Each order spends tokens, so nothing is paid at the door. The app never touches the money, and there is no platform fee for now.

## Frontend

```powershell
cd frontend
npm install
npm run dev        # http://localhost:3000
```

## Backend and database (Alembic owns every table)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env          # then put your PostgreSQL password in DATABASE_URL
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres milkman
.venv\Scripts\alembic upgrade head
.venv\Scripts\uvicorn app.main:app --reload     # http://localhost:8000/docs
```

Change the schema by editing `app/models/*`, then `alembic revision --autogenerate -m "what changed"`, review the
file, and `alembic upgrade head`. Preview SQL without a database: `alembic upgrade head --sql`.

## Brand and banner pictures

- The name is one setting: `BRAND` in `frontend/src/lib/format.ts` (and `app_name` in `backend/app/core/config.py`).
- The logo is the milk bottle with a letter and a paper plane. The source picture is
  `frontend/src/components/assets/the milk post.png`; the app uses transparent copies made from it in
  `frontend/public/brand` (the mark and the full lockup, each in black and white). The app draws the mark as a mask in
  the current text colour (`components/Logo.tsx`). The tab icon is `frontend/src/app/icon.png`. The earlier
  logos are in `public/brand/previous`.
- Home-banner pictures: put images in `frontend/public/hero` and list them in `frontend/src/lib/hero.ts`. With none
  listed, the banner fans out three of the shop's own packets.

## Sign-in and demo accounts

The mobile number is the login ID and belongs to exactly one account, so it decides the role. For now it is
mobile + password; mobile + OTP replaces `POST /auth/login` later. Create the dev accounts with
`.venv\Scripts\python -m app.scripts.seed_demo` (password `demo1234`): admin 9000000001, milkman 9000000002
(Ravi Dairy), customer 9000000003. Never run it on a live server.

Set `JWT_SECRET` in `backend/.env` first: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

## Rules built in

- Customers order for tomorrow until the milkman's own cutoff time (Indian time).
- A customer can place many orders a day. An order is refused when the customer's tokens with that milkman are too low; a missed delivery returns its tokens.
- Paying: the customer pays the milkman on UPI, uploads the screenshot with the amount, and the milkman approves it on his Customers page. Tokens are added only on approval (the screenshot is kept in the database, visible only to those two people). A customer can have 3 payments waiting at once.
- When a customer opens the app with 200 tokens or fewer, a pop-up asks them to add money, at most once every 8 hours.
- Daily supply: a customer picks packets once and they are ordered every day, using tokens, until they pause it (a reason is required). The order for a day is placed when that day's ordering closes (the milkman's cutoff), so edits and pauses made before then count for tomorrow. A day without enough tokens is skipped and the customer is told; it carries on after a top-up. Extras added to the cart are separate orders that arrive on the same stop. The running app places the orders itself every minute (`DAILY_SUPPLY_ENABLED=false` turns that off; `python -m app.scripts.run_daily_supply` runs one pass by hand).
- Customers see a calendar of delivered and missed days; the milkman's Earnings page shows sales and profit by day and month (profit needs the optional cost he enters per packet).
- The cart is saved in the database. It empties when the order is placed; "Repeat" refills it at today's prices.
- Orders keep the price they were placed at. Price changes are kept in `price_history`.
- The milkman's delivery list shows one stop per household with all its orders listed under it.
- Email codes: signing up needs the email proven by a 6-digit code (nothing is created until it is typed back), "Forgot password" takes a mobile number or an email and sends a code to the email on the account, and an account without an email can add one (Profile for customers, Settings for milkmen, the overview for the admin). A code lasts 10 minutes, works once, burns after 5 wrong tries, and is limited to one a minute and five an hour. A reset signs out everyone who was signed in. Email goes out through any SMTP service: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` and `SMTP_SECURITY` in `backend/.env` (see `.env.example`). Without `SMTP_HOST`, development writes the code in the server log and production refuses to send, so nothing fails silently. Accounts made with `create_admin` or `create_user` can take `--email`.
- Notifications: every action tells the person it affects, in both directions (order placed or cancelled, delivered, missed or undone, payment sent, approved or rejected, tokens added or taken back, daily supply started, changed, paused, resumed, placed or skipped, a price or packet changing for something in their cart, the cutoff or UPI ID changing, a sign-up, an address change, the admin switching a shop on or off). The server saves each one in the `notifications` table in the same transaction as the action (`services/notify.py`). The app shows them in the bell with an unread count, and as a banner, beep and flashing tab title when it is open. Real browser notifications need https and the person's permission.

## Deploying to the server

There is **one site on the server: the real one, deployed from the `main` branch** (`.github/workflows/deploy.yml`).
The `dev` branch is for working on changes. A push to `dev` runs the checks but never touches the server.

| | The server site (`main`) |
|---|---|
| Folder | `/opt/milkpost` |
| API / website ports (private) | 8300 / 3300 |
| Services | `milkpost-api`, `milkpost-web` |
| Database | `milkpost` |
| Pictures the admin uploads | `/var/lib/milkpost` |
| Address with no domain | `http://<server-ip>:8301` |
| Address with a domain | `http://<DOMAIN>` (then `certbot` for HTTPS) |
| Accounts | real ones only; the demo accounts can never be created there (`APP_ENV=production`) |

The test accounts (`seed_demo`) are for your own computer only.

**The check** (on every push to `main` or `dev`): installs the backend, runs every migration on a throwaway PostgreSQL,
confirms the models match the migrations, runs `backend/tests/smoke_check.py` (signs in as each role and loads the main
screens), then installs the website from the lockfile, type-checks and builds it. A failure stops the deploy.

**One-time setup**
1. Put the code on GitHub. A private repository needs a read-only **deploy key** on the server so it can clone it
   (Settings, Deploy keys), with a `github-milkpost` entry in the server's `~/.ssh/config` that points at that key.
2. In the repository, Settings, Secrets and variables, Actions: add the secrets `SERVER_HOST`, `SERVER_USER` (root, or a
   user that can run `systemctl`) and `SERVER_SSH_KEY`, and, if you have a domain, the variable `DOMAIN`.
3. The server needs Python 3.12, Node 20+, PostgreSQL, nginx, git and curl. The first push to `main` runs
   `deploy/setup-server.sh`, which creates the folder, database, `backend/.env` (with new secrets), the services and the
   nginx site, and limits sign-in and sign-up to 30 a minute per visitor.
4. The setup script only runs on that first deploy. If you add or change the address later (a domain, or the public port),
   run it again on the server: `sudo bash /opt/milkpost/deploy/setup-server.sh prod [domain]`. It is safe to repeat.
5. With a domain, point it at the server, then turn on HTTPS: `sudo certbot --nginx -d <domain>`.
6. Create the real admin: `cd /opt/milkpost/backend && sudo -u www-data ../venv/bin/python -m app.scripts.create_admin --name "Your Name" --phone 9876543210`
   (it asks for the password without showing it).
7. Add a milkman and a customer the same way, from the same folder (each asks for a password):
   `sudo -u www-data ../venv/bin/python -m app.scripts.create_user --role milkman --name "Ravi Kumar" --phone 9876500001 --shop "Ravi Dairy" --with-packets`
   `sudo -u www-data ../venv/bin/python -m app.scripts.create_user --role customer --name "Anita" --phone 9876500002 --milkman-phone 9876500001`
   `--with-packets` puts every catalogue packet in the milkman's shop at a starter price he can change. The admin can also
   add milkmen from the Milkmen screen, and customers can sign up themselves on the Create an account page.

Every push to `main` after that updates the site, runs the migrations, rebuilds the website and restarts the services,
and fails the deploy if the API or the website does not come back. Logs: `journalctl -u milkpost-api -f` (or `-web`).

## Not built yet

A platform fee, and online payment inside the app (needs a gateway that can split payments between milkmen, such as Razorpay Route or Cashfree). Until then the milkman adds tokens by hand after he is paid. Also mobile + OTP sign-in. Sign-in and sign-up are rate limited by nginx on the
server, but not in the app itself.
