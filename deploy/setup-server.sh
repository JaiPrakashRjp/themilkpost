#!/usr/bin/env bash
# One-time setup of The Milk Post on a Linux server (Ubuntu or Debian with systemd and nginx).
# The deploy workflow runs this automatically on the first deploy; after that it only updates.
#
#   sudo bash deploy/setup-server.sh prod milkpost.example.com
#   sudo bash deploy/setup-server.sh dev  dev.milkpost.example.com
#
# Safe to run again: existing .env files, database and data are kept.
# It gives the app its own folder, ports, services, database and nginx site, so other apps on the
# server are not touched.

set -euo pipefail

ENV_NAME="${1:-}"
DOMAIN="${2:-}"
REPO="${REPO:-}"   # only needed for a manual first run; the workflow clones the code before calling this

# main = the real site (production, real accounts only). dev = the testing site (normal test accounts).
case "$ENV_NAME" in
  prod) NAME=milkpost;     DIR=/opt/milkpost;     BRANCH=main; API_PORT=8300; WEB_PORT=3300; DB=milkpost;     APP_ENV=production ;;
  dev)  NAME=milkpost-dev; DIR=/opt/milkpost-dev; BRANCH=dev;  API_PORT=8310; WEB_PORT=3310; DB=milkpost_dev; APP_ENV=development ;;
  *) echo "Usage: sudo bash $0 prod|dev [domain]"; exit 1 ;;
esac
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo"; exit 1; }

DATA=/var/lib/$NAME
say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

say "Checking ports $API_PORT and $WEB_PORT are free"
for port in "$API_PORT" "$WEB_PORT"; do
  if ss -ltn "( sport = :$port )" | grep -q LISTEN && ! systemctl is-active --quiet "$NAME-api" "$NAME-web"; then
    echo "Port $port is already used by something else. Change API_PORT/WEB_PORT in this script and in the workflow."; exit 1
  fi
done

for cmd in git python3.12 node npm psql nginx curl ss; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd. Install it first (Python 3.12, Node 20+, PostgreSQL, nginx, git, curl)."; exit 1; }
done

say "Code in $DIR (branch $BRANCH)"
if [ ! -d "$DIR/.git" ]; then
  [ -n "$REPO" ] || { echo "Set REPO=https://github.com/<you>/<repo>.git for a manual first run."; exit 1; }
  git clone --branch "$BRANCH" "$REPO" "$DIR"
else
  git -C "$DIR" fetch origin "$BRANCH" && git -C "$DIR" reset --hard "origin/$BRANCH"
fi

say "Python environment"
[ -d "$DIR/venv" ] || python3.12 -m venv "$DIR/venv"
"$DIR/venv/bin/pip" install -q --upgrade pip
"$DIR/venv/bin/pip" install -q -r "$DIR/backend/requirements.txt"

say "Database $DB"
DB_PASS_FILE=/root/.$NAME-db-password
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB'" | grep -q 1; then
  "$DIR/venv/bin/python" -c "import secrets; print(secrets.token_urlsafe(24))" > "$DB_PASS_FILE"
  chmod 600 "$DB_PASS_FILE"
  sudo -u postgres psql -c "CREATE ROLE $DB LOGIN PASSWORD '$(cat "$DB_PASS_FILE")'"
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1; then
  sudo -u postgres createdb -O "$DB" "$DB"
fi

say "Backend settings (backend/.env)"
ENV_FILE="$DIR/backend/.env"
if [ ! -f "$ENV_FILE" ]; then
  [ -f "$DB_PASS_FILE" ] || { echo "Database role $DB exists but its password file $DB_PASS_FILE is missing. Write backend/.env by hand."; exit 1; }
  JWT=$("$DIR/venv/bin/python" -c "import secrets; print(secrets.token_urlsafe(48))")
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgresql+psycopg://$DB:$(cat "$DB_PASS_FILE")@localhost:5432/$DB
# "production" means the demo accounts can never be created on this server.
APP_ENV=$APP_ENV
# Signs everyone's login tokens. Keep it secret; changing it signs every user out.
JWT_SECRET=$JWT
ACCESS_TOKEN_HOURS=12
# Packet pictures the admin uploads. The pictures that ship with the catalogue are in the code.
STORAGE_DIR=$DATA
EOF
  echo "Created $ENV_FILE"
else
  echo "Keeping existing $ENV_FILE"
fi
chown root:www-data "$ENV_FILE"
chmod 640 "$ENV_FILE"

say "Storage for uploaded pictures ($DATA)"
mkdir -p "$DATA"
chown -R www-data:www-data "$DATA"

say "Database tables"
(cd "$DIR/backend" && "$DIR/venv/bin/alembic" upgrade head)

if [ "$ENV_NAME" = dev ]; then
  say "Test accounts (dev only)"
  (cd "$DIR/backend" && "$DIR/venv/bin/python" -m app.scripts.seed_demo)
fi

say "Website build"
echo "BACKEND_URL=http://127.0.0.1:$API_PORT" > "$DIR/frontend/.env.production.local"
(cd "$DIR/frontend" && npm ci --no-audit --no-fund && npm run build)
chown -R www-data:www-data "$DIR/frontend/.next"

say "Services: $NAME-api, $NAME-web"
NPM=$(command -v npm)
cat > "/etc/systemd/system/$NAME-api.service" <<EOF
[Unit]
Description=The Milk Post API ($ENV_NAME)
After=network.target postgresql.service

[Service]
User=www-data
WorkingDirectory=$DIR/backend
ExecStart=$DIR/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port $API_PORT --workers 2 --proxy-headers
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/systemd/system/$NAME-web.service" <<EOF
[Unit]
Description=The Milk Post website ($ENV_NAME)
After=network.target $NAME-api.service

[Service]
User=www-data
WorkingDirectory=$DIR/frontend
Environment=NODE_ENV=production
ExecStart=$NPM run start -- -H 127.0.0.1 -p $WEB_PORT
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now "$NAME-api" "$NAME-web"
systemctl restart "$NAME-api" "$NAME-web"

SITE=/etc/nginx/sites-available/$NAME
if [ -z "$DOMAIN" ]; then
  say "No domain given: skipping the nginx site (run this script again with a domain later)"
elif [ ! -f "$SITE" ]; then
  say "nginx site for $DOMAIN"
  # Sign-in and sign-up are limited to 30 a minute per visitor (with a burst of 10), to slow down password guessing.
  # The zone is shared by the prod and dev sites; it lives in conf.d so it is declared once, in the http block.
  ZONE=/etc/nginx/conf.d/milkpost-ratelimit.conf
  # shellcheck disable=SC2016 # the single quotes are deliberate: nginx, not bash, expands $binary_remote_addr
  [ -f "$ZONE" ] || echo 'limit_req_zone $binary_remote_addr zone=milkpost_auth:10m rate=30r/m;' > "$ZONE"
  cat > "$SITE" <<EOF
server {
    listen 80;
    server_name $DOMAIN;

    # Packet pictures the admin uploads are limited to 2 MB by the app; this leaves a little room.
    client_max_body_size 5m;

    # Sign-in and sign-up: rate limited.
    location ~ ^/api/v1/auth/(login|register)\$ {
        limit_req zone=milkpost_auth burst=10 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:$WEB_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    # Everything else goes to the website, which forwards /api/v1/* and /media/* to the API.
    location / {
        proxy_pass http://127.0.0.1:$WEB_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }
}
EOF
  ln -sf "$SITE" "/etc/nginx/sites-enabled/$NAME"
  nginx -t && systemctl reload nginx
else
  echo "Keeping existing $SITE"
fi

say "Checking the API and the website"
for i in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:$API_PORT/health" >/dev/null && curl -fsS -o /dev/null "http://127.0.0.1:$WEB_PORT/login"; then
    echo "API and website are up"; break
  fi
  sleep 2
  [ "$i" -eq 20 ] && { echo "Not healthy - check: journalctl -u $NAME-api -n 100  and  journalctl -u $NAME-web -n 100"; exit 1; }
done

cat <<EOF

Done. The Milk Post ($ENV_NAME) is running: API on 127.0.0.1:$API_PORT, website on 127.0.0.1:$WEB_PORT.
Next:
  1. Point your domain's DNS (A record) at this server. If you didn't give a domain, run:
       sudo bash $DIR/deploy/setup-server.sh $ENV_NAME milkpost.your-domain.com
     Then turn on HTTPS (sign-in tokens travel over this connection, so do not skip it):
       sudo certbot --nginx -d ${DOMAIN:-milkpost.your-domain.com}
EOF

if [ "$ENV_NAME" = dev ]; then
  cat <<EOF
  2. This is the DEV site, so it has the normal test accounts (password demo1234):
       admin 9000000001, milkman 9000000002, customer 9000000003
     Their password is public, so keep the dev address private (an unguessable domain, or limit it by IP in nginx).
     Every deploy to the dev branch refreshes them.
EOF
else
  cat <<EOF
  2. Create the first real admin (it asks for the password without showing it):
       cd $DIR/backend && sudo -u www-data $DIR/venv/bin/python -m app.scripts.create_admin --name "Your Name" --phone 9876543210
  3. Sign in as the admin and add your milkmen. This is the MAIN site: it has no test accounts, and the app
     refuses to create them here (APP_ENV=production in $ENV_FILE).
EOF
fi
