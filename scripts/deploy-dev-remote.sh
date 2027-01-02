#!/bin/bash
# Installs the `dev` branch as https://dev.maxp.online. Runs on the server.
#
# The copy shares the production database and uploads, so this script never
# changes the database (no prisma db push, no seeds, no migrations) and never
# touches /var/www/backend2, /var/www/frontend2 or the live PM2 processes.
# MAXP_DEV_COPY=true turns off everything that reaches customers on its own:
# see apps/backend/utils/processOwnership.js.
set -euo pipefail

: "${DEPLOY_DIR:?}" "${GIT_SHA:?}" "${BUILD_TIME:?}"
ROOT=/var/www/maxp-dev
BACKEND="$ROOT/backend2"
PORT=3107
APP=maxp-dev-backend
NGINX_TARGET=/etc/nginx/sites-available/dev.maxp.online.conf
NGINX_ENABLED=/etc/nginx/sites-enabled/dev.maxp.online.conf

export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
PM2_BIN="$(dirname "$(command -v node)")/pm2"
[ -x "$PM2_BIN" ] || PM2_BIN="$(command -v pm2)"
trap 'rm -rf "$DEPLOY_DIR"' EXIT

(cd "$DEPLOY_DIR" && sha256sum -c SHA256SUMS)
# A live deploy goes first: wait for it, then let go of its lock right away.
flock -w 1500 /tmp/maxp-production-deploy.lock true
mkdir -p "$BACKEND" "$ROOT/frontend2/dist" "$ROOT/frontend2/src/storefront/themes" "$ROOT/shared" "$DEPLOY_DIR/x"

echo "Unpacking..."
for part in backend frontend themes shared; do
  mkdir -p "$DEPLOY_DIR/x/$part"
  tar -xzf "$DEPLOY_DIR/$part.tar.gz" -C "$DEPLOY_DIR/x/$part"
done
rsync -a --delete "$DEPLOY_DIR/x/shared/" "$ROOT/shared/"
rsync -a --delete "$DEPLOY_DIR/x/themes/" "$ROOT/frontend2/src/storefront/themes/"
rsync -a --delete --delay-updates "$DEPLOY_DIR/x/frontend/" "$ROOT/frontend2/dist/"
rsync -a --delete \
  --exclude /uploads --exclude /logs --exclude /node_modules --exclude /prisma/generated \
  --exclude /.env --exclude /.env.local --exclude /.last_lock_hash \
  "$DEPLOY_DIR/x/backend/backend/" "$BACKEND/"

# The archives carry the build machine's user ids; -h leaves the uploads link's target alone.
chown -hR "$(id -un):$(id -gn)" "$ROOT"

cd "$BACKEND"
mkdir -p logs
ln -sfn /var/www/backend2/uploads uploads
# One place for the secrets: the live .env. .env.local overrides it at startup.
ln -sfn /var/www/backend2/.env .env
cat > .env.local <<ENV
MAXP_DEV_COPY=true
PORT=$PORT
REDIS_URL=
REDIS_HOST=
START_INLINE_WEBHOOK_WORKER=false
DISABLE_DUNNING_SCHEDULER=true
DATABASE_CONNECTION_LIMIT=10
GIT_SHA=$GIT_SHA
BUILD_TIME=$BUILD_TIME
ENV

LOCK_HASH="$(sha256sum package-lock.json | cut -d' ' -f1)"
if [ ! -d node_modules/.bin ] || [ "$(cat .last_lock_hash 2>/dev/null || true)" != "$LOCK_HASH" ]; then
  echo "Installing backend packages..."
  export ONNXRUNTIME_NODE_INSTALL=skip PUPPETEER_SKIP_DOWNLOAD=1 PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1
  nice -n 15 npm ci --omit=dev --no-audit --no-fund
  nice -n 15 npm install --os=linux --cpu=x64 sharp --no-save --no-audit --no-fund
  echo "$LOCK_HASH" > .last_lock_hash
fi

echo "Generating the Prisma client (the database is not changed)..."
nice -n 15 ./node_modules/.bin/prisma generate --schema=prisma/schema >/dev/null
mkdir -p node_modules/.prisma
rsync -a --delete prisma/generated/postgresql_v2/ node_modules/.prisma/client/

echo "Starting $APP..."
"$PM2_BIN" delete "$APP" >/dev/null 2>&1 || true
: > logs/out.log
# PORT and MAXP_DEV_COPY are set here as well as in .env.local: without them this
# process would try to act as the live server.
NODE_ENV=production PORT=$PORT MAXP_DEV_COPY=true "$PM2_BIN" start server.js \
  --name "$APP" --cwd "$BACKEND" --merge-logs \
  --max-memory-restart 1200M --restart-delay 5000 --max-restarts 10 --kill-timeout 15000 \
  --output "$BACKEND/logs/out.log" --error "$BACKEND/logs/err.log" >/dev/null

LIVE=""
for _ in $(seq 1 45); do
  LIVE="$(curl -fsS --max-time 5 "http://127.0.0.1:$PORT/api/v1/health" 2>/dev/null | grep -oE '"gitSha":"[0-9a-f]+"' | cut -d'"' -f4 || true)"
  [ -n "$LIVE" ] && break
  sleep 2
done
if [ -z "$LIVE" ] || [ "${GIT_SHA#"$LIVE"}" = "$GIT_SHA" ]; then
  echo "The development backend did not come up with $GIT_SHA (reported '${LIVE:-nothing}')."
  "$PM2_BIN" stop "$APP" >/dev/null 2>&1 || true
  exit 1
fi
# Fail closed: without this line the copy could be running customer-facing work.
sleep 2
if ! grep -q "Singleton work (WhatsApp / Telegram / Sync Queue) skipped" logs/out.log; then
  echo "The development backend did not confirm that background work is off. Stopping it."
  "$PM2_BIN" stop "$APP" >/dev/null 2>&1 || true
  exit 1
fi
"$PM2_BIN" save >/dev/null

echo "Updating nginx..."
sudo cp "$DEPLOY_DIR/dev.maxp.online.conf" "$NGINX_TARGET"
sudo ln -sfn "$NGINX_TARGET" "$NGINX_ENABLED"
if ! sudo nginx -t; then
  sudo rm -f "$NGINX_ENABLED"
  echo "nginx rejected the development site; it was removed and the live site is unchanged."
  exit 1
fi
sudo systemctl reload nginx
echo "dev.maxp.online is running $LIVE"
