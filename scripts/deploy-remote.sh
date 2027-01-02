set -e

: "${DEPLOY_STAGING:="${HOME}/deploy_staging_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"}"
export DEPLOY_STAGING

export NODE_ENV=production
export PUPPETEER_SKIP_DOWNLOAD=1
export PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
NODE_BIN="$(dirname "$(command -v node)")"
export PATH="$NODE_BIN:$PATH"

# 🛡️ Automated Rollback & Fault Tolerance
ROLLBACK_FRONTEND_BACKUP=""
ROLLBACK_BACKEND_DIR=""

on_deploy_error() {
  local exit_code="$?"
  echo "🚨 [DEPLOY ERROR] Deployment script failed with exit code $exit_code at line $1"

  if [ -n "$ROLLBACK_FRONTEND_BACKUP" ] && [ -f "$ROLLBACK_FRONTEND_BACKUP" ]; then
    echo "⏪ [ROLLBACK] Restoring previous frontend index.html..."
    sudo cp -f "$ROLLBACK_FRONTEND_BACKUP" /var/www/frontend2/dist/index.html || true
    echo "✅ Frontend index.html restored to previous working version"
  fi

  if [ -n "$ROLLBACK_BACKEND_DIR" ] && [ -d "$ROLLBACK_BACKEND_DIR" ] && [ "$(ls -A "$ROLLBACK_BACKEND_DIR" 2>/dev/null)" ]; then
    echo "⏪ [ROLLBACK] Restoring previous backend files from snapshot: $ROLLBACK_BACKEND_DIR..."
    sudo rsync -a --delete \
      --exclude node_modules \
      --exclude uploads \
      --exclude logs \
      --exclude prisma/generated \
      "$ROLLBACK_BACKEND_DIR/" /var/www/backend2/ || true
    echo "✅ Previous working backend files restored to /var/www/backend2/"
    if [ -n "$PM2_BIN" ]; then
      echo "🔄 [ROLLBACK] Reloading PM2 with restored previous backend..."
      cd /var/www/backend2
      NODE_ENV=production "$PM2_BIN" reload ecosystem.config.js --env production --update-env 2>/dev/null || \
      NODE_ENV=production "$PM2_BIN" startOrReload ecosystem.config.js --env production --update-env 2>/dev/null || true
      "$PM2_BIN" save 2>/dev/null || true
    fi
  elif [ -n "$PM2_BIN" ]; then
    echo "🩺 [ROLLBACK] Verifying backend process state..."
    if ! "$PM2_BIN" list 2>/dev/null | grep -q "online.*maxp-backend"; then
      echo "⏪ [ROLLBACK] maxp-backend process is offline — attempting zero-downtime reload..."
      cd /var/www/backend2 2>/dev/null || true
      NODE_ENV=production "$PM2_BIN" reload ecosystem.config.js --env production --update-env 2>/dev/null || true
    fi
  fi

  # Send Telegram notification if configured
  if [ -f "/var/www/backend2/.env" ]; then
    TELEGRAM_BOT_TOKEN="$(grep '^TELEGRAM_BOT_TOKEN=' /var/www/backend2/.env 2>/dev/null | cut -d= -f2- | tr -d '\"'\')"
    TELEGRAM_CHAT_ID="$(grep '^TELEGRAM_ADMIN_CHAT_ID=' /var/www/backend2/.env 2>/dev/null | cut -d= -f2- | tr -d '\"'\')"
    if [ -n "$TELEGRAM_BOT_TOKEN" ] && [ -n "$TELEGRAM_CHAT_ID" ]; then
      ALERT_MSG="🚨 [MAXP-DEPLOY] Production deployment failed (exit code $exit_code at line $1). Automatic rollback executed to previous working revision."
      curl -s -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
        -d "chat_id=${TELEGRAM_CHAT_ID}" \
        -d "text=${ALERT_MSG}" >/dev/null 2>&1 || true
    fi
  fi

  echo "❌ [DEPLOY FAILED] Safety rollback routines finished. Exiting."
  exit "$exit_code"
}

trap 'on_deploy_error $LINENO' ERR

read_env_port() {
  local env_file="$1"
  local port_line=""
  local port_value=""
  if [ ! -f "$env_file" ]; then
    return 1
  fi

  port_line="$(grep -E '^PORT=' "$env_file" | tail -n 1 || true)"
  if [ -z "$port_line" ]; then
    return 1
  fi

  port_value="${port_line#PORT=}"
  port_value="${port_value%\"}"
  port_value="${port_value#\"}"
  port_value="${port_value%\'}"
  port_value="${port_value#\'}"
  printf '%s\n' "$port_value"
}

PM2_BIN="$(dirname "$(command -v node)")/pm2"
if [ ! -x "$PM2_BIN" ]; then
  PM2_BIN="$(command -v pm2 || true)"
fi

echo "🧹 Running automatic cleanup to free space..."
# Age-guarded: deleting ALL other deploy_staging_* dirs here races with any
# concurrent run whose build job is still SCP-ing tarballs into its own staging
# dir — the tarball vanishes mid-transfer and that deploy silently skips the
# frontend/backend sync. Only remove staging dirs older than 6 hours; the build
# job's staging-setup step already does the daily cleanup.
find "$HOME" -maxdepth 1 -name "deploy_staging_*" -not -name "$(basename "$DEPLOY_STAGING")" -mmin +360 -exec rm -rf {} + 2>/dev/null || true
sudo rm -rf /tmp/deploy_staging_* /tmp/*.tar.gz /tmp/*.bak /tmp/maxp_deploy_expected_entry 2>/dev/null || true
rm -f /tmp/maxp_deploy_expected_entry
if [ -n "$PM2_BIN" ]; then
  "$PM2_BIN" flush || echo "⚠️ PM2 flush failed"
fi
sudo journalctl --vacuum-time=1d || echo "⚠️ Journalctl cleanup failed"
sudo npm cache clean --force || echo "⚠️ NPM cache cleanup failed"

echo "🚀 Starting deployment on server..."

# Diagnostic listing
echo "📋 Staging directory content:"
ls -R "$DEPLOY_STAGING" | head -n 50

# Create directories with sudo if needed
sudo mkdir -p /var/www/frontend2
sudo mkdir -p /var/www/backend2
sudo mkdir -p /var/www/shared

sync_frontend_dist() {
  local source_dir="$1"

  if [ ! -f "$source_dir/index.html" ]; then
    echo "❌ Frontend source is missing index.html: $source_dir"
    exit 1
  fi

  sudo mkdir -p /var/www/frontend2/dist

  sudo mkdir -p /var/www/frontend2/dist

  # Publish immutable hashed assets FIRST (never index.html yet).
  # Entrypoint precompressed variants (.br/.gz) are excluded at the source:
  # rsyncing them re-creates stale-shadow races with concurrent deploys —
  # the explicit rm below is the legacy-file hygiene pass only.
  sudo rsync -a \
    --exclude '/index.html' \
    --exclude 'index.html.br' \
    --exclude 'index.html.gz' \
    --exclude 'sw.js.br' \
    --exclude 'sw.js.gz' \
    --exclude 'sw-v4.js.br' \
    --exclude 'sw-v4.js.gz' \
    "$source_dir/" /var/www/frontend2/dist/
  sudo rm -rf /var/www/frontend2/dist/products

  # ── CLONES SNAPSHOT GUARD (CLONES-404-1) ──────────────────────────────
  # Reference clone snapshots are plain NESTED index.html files
  # (clones/<slug>/index.html and assets/clones/<slug>/index.html). The rsync
  # exclude above MUST stay anchored to the transfer root ('/index.html'): an
  # unanchored 'index.html' matches that file name at EVERY depth and silently
  # drops all clone snapshots, so /clones/<slug>/ 404s in production.
  # Fail the deploy if they did not land — and fail BEFORE the HTML entrypoint
  # is published, so a broken transfer never goes live.
  CLONES_TOTAL=0
  CLONES_MISSING=0
  while IFS= read -r clone_rel; do
    [ -n "$clone_rel" ] || continue
    CLONES_TOTAL=$((CLONES_TOTAL + 1))
    if [ ! -f "/var/www/frontend2/dist/$clone_rel" ]; then
      CLONES_MISSING=$((CLONES_MISSING + 1))
      echo "   ❌ missing clone snapshot: $clone_rel"
    fi
  done < <(cd "$source_dir" && find clones assets/clones -mindepth 2 -maxdepth 2 -type f -name 'index.html' 2>/dev/null || true)
  if [ "$CLONES_TOTAL" -eq 0 ] || [ "$CLONES_MISSING" -gt 0 ]; then
    echo "❌ FRONTEND DEPLOY ABORTED: clone snapshots missing after rsync (found $((CLONES_TOTAL - CLONES_MISSING))/$CLONES_TOTAL)."
    echo "   Check that the rsync exclude stays anchored as --exclude '/index.html' (CLONES-404-1)."
    exit 1
  fi
  echo "✅ clones snapshots present: $((CLONES_TOTAL - CLONES_MISSING))/$CLONES_TOTAL"

  # Prune prerendered SEO shells the current build no longer produces.
  # rsync -a (no --delete) leaves e.g. dist/pricing.seo.html behind after a
  # route is removed from public-routes.json, and nginx's
  # `try_files $uri $uri.seo.html` keeps serving that stale shell (which
  # references an OLD hashed bundle) for a route the SPA no longer has.
  while IFS= read -r stale_shell; do
    [ -n "$stale_shell" ] || continue
    rel_path="${stale_shell#/var/www/frontend2/dist/}"
    if [ ! -f "$source_dir/$rel_path" ]; then
      sudo rm -f "$stale_shell"
      echo "🧹 Pruned stale SEO shell: $rel_path"
    fi
  done < <(sudo find /var/www/frontend2/dist -type f -name '*.seo.html' 2>/dev/null || true)

  # Ensure persistent dedicated downloads directory exists outside frontend dist
  sudo mkdir -p /var/www/maxp-downloads
  # Remove any legacy download/downloads dirs from inside frontend dist so dist never shadows /var/www/maxp-downloads
  sudo rm -rf /var/www/frontend2/dist/download /var/www/frontend2/dist/downloads
  sudo chown -R $USER:$USER /var/www/frontend2/dist /var/www/maxp-downloads
  sudo chmod -R a+rX /var/www/frontend2/dist /var/www/maxp-downloads

  # ── INTEGRITY GATE (BEFORE publishing index.html) ──────────────────────
  # Verify every hashed asset referenced by index.html actually arrived on
  # disk. If the tarball/transfer was incomplete, we MUST NOT publish the new
  # index.html (it would point at missing chunks → permanent 404s). Abort
  # loudly so the deploy fails instead of shipping a broken build.
  echo "🔎 Verifying frontend asset integrity before publishing index.html..."
  MISSING_COUNT=0
  MISSING_LIST=""
  while IFS= read -r asset_path; do
    [ -z "$asset_path" ] && continue
    if [ ! -f "/var/www/frontend2/dist/$asset_path" ]; then
      MISSING_COUNT=$((MISSING_COUNT + 1))
      MISSING_LIST="$MISSING_LIST\n  - $asset_path"
    fi
  done < <(grep -oE '(src|href)="[^"]+"' "$source_dir/index.html" 2>/dev/null \
            | sed -E 's/.*="([^"]+)".*/\1/' \
            | grep -E '^(/?(assets|js|placeholders)/)' \
            | sed -E 's#^/##')

  if [ "$MISSING_COUNT" -gt 0 ]; then
    echo "❌ FRONTEND DEPLOY ABORTED: $MISSING_COUNT referenced asset(s) missing on disk:$MISSING_LIST"
    echo "   The transfer was incomplete (interrupted SCP/rsync). Do NOT publish"
    echo "   the new index.html — it would point at chunks that never arrived."
    echo "   Re-run the deploy to transfer a complete, fresh build."
    exit 1
  fi
  echo "✅ Frontend asset integrity OK ($(grep -oE '(src|href)="[^"]+"' "$source_dir/index.html" 2>/dev/null | grep -cE '(src|href)="/?(assets|js|placeholders)/') referenced assets present)"

  # All assets verified — now publish the HTML entrypoint LAST.
  # ⚠️ Remove precompressed index.html variants FIRST: nginx has
  # `brotli_static on`/gzip_static semantics, so a stale index.html.br/.gz
  # (e.g. left by a manual SFTP upload of a locally-compressed build) is
  # served INSTEAD of the fresh index.html we publish below, and every
  # browser sees an old build referencing missing chunks (404s) forever.
  sudo rm -f /var/www/frontend2/dist/index.html.br /var/www/frontend2/dist/index.html.gz \
    /var/www/frontend2/dist/sw.js.br /var/www/frontend2/dist/sw.js.gz \
    /var/www/frontend2/dist/sw-v4.js.br /var/www/frontend2/dist/sw-v4.js.gz \
    /var/www/frontend2/dist/manifest.json /var/www/frontend2/dist/manifest.webmanifest \
    /var/www/frontend2/dist/manifest.json.br /var/www/frontend2/dist/manifest.json.gz
  if [ -f "/var/www/frontend2/dist/index.html" ] && [ -z "$ROLLBACK_FRONTEND_BACKUP" ]; then
    ROLLBACK_FRONTEND_BACKUP="/tmp/maxp_frontend_index_prev_${GITHUB_RUN_ID:-$$}.html"
    sudo cp "/var/www/frontend2/dist/index.html" "$ROLLBACK_FRONTEND_BACKUP" || true
    echo "💾 Stored rollback snapshot of working index.html"
  fi
  sudo cp "$source_dir/index.html" /var/www/frontend2/dist/index.html
  # Record the entry chunk THIS deploy published so the post-nginx guard
  # compares against it (not against a disk file a concurrent manual upload
  # might have replaced in the meantime).
  grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$source_dir/index.html" | head -1 > /tmp/maxp_deploy_expected_entry || true
  # Force mtime to now so backend's cachedIndexHtml (mtimeMs check) always
  # invalidates after deploy even if rsync preserved old mtime from build
  sudo touch /var/www/frontend2/dist/index.html
  # Final rsync pass ensures the chown covers any leftover new files.
  sudo rsync -a --exclude '/index.html' \
    "$source_dir/" /var/www/frontend2/dist/
  sudo chown -R $USER:$USER /var/www/frontend2/dist
  sudo chmod -R a+rX /var/www/frontend2/dist
  echo "✅ Frontend dist synced — index.html mtime: $(stat -c %y /var/www/frontend2/dist/index.html 2>/dev/null || stat -f %Sm /var/www/frontend2/dist/index.html 2>/dev/null || echo unknown)"
  # Purge storefront Settings Redis cache so new theme/designTokens appear immediately
  # (publicStorefrontController caches 60s, frontend Infinity)
  if command -v redis-cli >/dev/null 2>&1; then
    redis-cli --scan --pattern 'storefront_settings:*' 2>/dev/null | xargs -r redis-cli del 2>/dev/null || true
    echo "✅ Purged storefront_settings Redis cache"
  fi
}

# 🔒 Cryptographic Integrity Check (verify tarballs against SHA256SUMS before extraction)
if [ -f "$DEPLOY_STAGING/SHA256SUMS" ]; then
  echo "🔒 Verifying tarball SHA256 checksums..."
  (cd "$DEPLOY_STAGING" && sha256sum -c SHA256SUMS) || {
    echo "❌ CRITICAL: Tarball checksum verification failed! Archive was corrupted during transfer."
    exit 1
  }
  echo "✅ All tarball checksums verified successfully."
fi

# Move frontend files from staging
if [ -f "$DEPLOY_STAGING/frontend.tar.gz" ]; then
  echo "📦 Extracting frontend files from staging..."
  rm -rf "$DEPLOY_STAGING/frontend_extract"
  mkdir -p "$DEPLOY_STAGING/frontend_extract"
  tar -xzf "$DEPLOY_STAGING/frontend.tar.gz" -C "$DEPLOY_STAGING/frontend_extract"
  sync_frontend_dist "$DEPLOY_STAGING/frontend_extract"
  echo "✅ Frontend extracted successfully"
elif [ -d "$DEPLOY_STAGING/frontend/dist" ]; then
  echo "📦 Moving frontend files from old staging format..."
  sync_frontend_dist "$DEPLOY_STAGING/frontend/dist"
  echo "✅ Frontend moved successfully"
else
  echo "ℹ️ No frontend changes in this deployment, keeping active /var/www/frontend2/dist intact"
fi

# Clean up legacy frontend directory unconditionally
if [ -d "/var/www/frontend" ]; then
  echo "🧹 Cleaning up legacy /var/www/frontend directory..."
  sudo rm -rf /var/www/frontend
fi

if [ -f "$DEPLOY_STAGING/theme-presets.tar.gz" ]; then
  echo "📦 Syncing storefront theme preset manifests..."
  sudo mkdir -p /var/www/frontend2/src/storefront/themes
  rm -rf "$DEPLOY_STAGING/theme_presets_extract"
  mkdir -p "$DEPLOY_STAGING/theme_presets_extract"
  tar -xzf "$DEPLOY_STAGING/theme-presets.tar.gz" -C "$DEPLOY_STAGING/theme_presets_extract"
  sudo rsync -a --delete \
    "$DEPLOY_STAGING/theme_presets_extract/" /var/www/frontend2/src/storefront/themes/
  sudo chown -R $USER:$USER /var/www/frontend2/src
  echo "✅ Storefront theme presets synced successfully"
else
  echo "⚠️ Theme preset archive not found, skipping..."
fi

# Move shared files from staging
if [ -f "$DEPLOY_STAGING/shared.tar.gz" ]; then
  echo "📦 Extracting shared files from tarball..."
  sudo mkdir -p /var/www/shared
  sudo tar -xzf "$DEPLOY_STAGING/shared.tar.gz" -C /var/www/shared
  sudo chown -R $USER:$USER /var/www/shared
  echo "✅ Shared files extracted successfully"
else
  echo "⚠️ Shared files not found, skipping..."
fi

# >>> AI restart (run by apps/ai-service/tests/test_deploy_restart.py)
# While the AI service restarts nobody answers the customers: restart it only when it
# would read something new, and let it finish the replies it is writing.
AI_DIR=/var/www/ai-service

# Everything the AI processes read when they start: their source, their .env and the
# agent contracts on disk (this deploy's contracts land after the restart).
ai_start_hash() {
  {
    echo "$AI_HASH"
    cat "$AI_DIR/.env" 2>/dev/null || true
    (cd /var/www/backend2/agents 2>/dev/null && find . -type f -exec sha256sum {} + | sort)
  } | sha256sum | awk '{print $1}'
}

# AI_CHANGED=true is also how a forced deploy asks for everything again. A missing
# .last_ai_service_hash means that a step of the last deploy failed and must be repeated.
ai_runs_this_already() {
  [ "${AI_CHANGED:-true}" != "true" ] && [ -d "$AI_DIR/.venv" ] &&
    [ "$(cat "$AI_DIR/.last_ai_service_hash" 2>/dev/null)" = "$AI_HASH" ] &&
    [ "$(cat "$AI_DIR/.last_ai_start_hash" 2>/dev/null)" = "$AI_START_HASH" ] &&
    "$PM2_BIN" describe maxp-ai-service 2>/dev/null | grep -qF -- "$AI_CMD" &&
    "$PM2_BIN" list | grep "maxp-ai-worker" | grep -q "online" &&
    curl -sf -o /dev/null --max-time 5 http://127.0.0.1:8000/health
}

# PM2 cancels the replies being written. They may have booked an order already, so nothing
# sends them again. SIGTERM makes uvicorn finish them and refuse new ones, which wait.
finish_open_replies() {
  local pid
  pid="$(pgrep -f "$AI_DIR/.venv/bin/uvicorn src.main:app" | head -n 1)"
  if [ -z "$pid" ] || ! kill -TERM "$pid" 2>/dev/null; then
    echo "⚠️ maxp-ai-service process not found — nothing to finish"
    return 0
  fi
  for _ in $(seq 1 20); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 1
  done
  echo "⚠️ maxp-ai-service still had open replies after 20s — stopping it anyway"
}
# <<< AI restart

# Move Python AI service files from staging
AI_UNCHANGED=false
if [ -f "$DEPLOY_STAGING/ai-service.tar.gz" ]; then
  echo "🐍 Extracting Python AI service files from tarball..."
  rm -rf "$DEPLOY_STAGING/ai_service_extract"
  mkdir -p "$DEPLOY_STAGING/ai_service_extract"
  tar -xzf "$DEPLOY_STAGING/ai-service.tar.gz" -C "$DEPLOY_STAGING/ai_service_extract"

  UV_BIN=""
  for candidate in /root/.local/bin/uv /usr/local/bin/uv; do
    if [ -x "$candidate" ]; then
      UV_BIN="$candidate"
      break
    fi
  done

  if [ -z "$UV_BIN" ]; then
    echo "📦 Installing uv package manager..."
    curl -LsSf https://astral.sh/uv/install.sh | sh
    UV_BIN="/root/.local/bin/uv"
  fi

  AI_CMD="$UV_BIN run uvicorn src.main:app --host 127.0.0.1 --port 8000"
  AI_HASH=$(cd "$DEPLOY_STAGING/ai_service_extract/ai-service" && find . -type f -exec sha256sum {} + | sort | sha256sum | awk '{print $1}')
  AI_START_HASH=$(ai_start_hash)
  if ai_runs_this_already; then AI_UNCHANGED=true; fi
fi

if [ "$AI_UNCHANGED" = "true" ]; then
  echo "⚡ AI service unchanged since it started — left running"
elif [ -f "$DEPLOY_STAGING/ai-service.tar.gz" ]; then
  rm -f "$AI_DIR/.last_ai_start_hash" # written again once the new one answers

  if [ -f "/var/www/ai-service/.env" ]; then
    sudo cp /var/www/ai-service/.env /tmp/ai_service_env_backup.env
  fi

  sudo mkdir -p /var/www/ai-service
  sudo rsync -a --delete \
    --exclude .env \
    --exclude .venv \
    --exclude ".last_*" \
    "$DEPLOY_STAGING/ai_service_extract/ai-service/" /var/www/ai-service/

  if [ -f "/tmp/ai_service_env_backup.env" ]; then
    sudo cp /tmp/ai_service_env_backup.env /var/www/ai-service/.env
  fi

  sudo chown -R $USER:$USER /var/www/ai-service
  test -f /var/www/ai-service/pyproject.toml
  test -f /var/www/ai-service/src/main.py
  echo "✅ Python AI service source is present at /var/www/ai-service"

  cd /var/www/ai-service
  # AI_CHANGED only covers the files of the last push: a superseded or failed push
  # would lose these steps. The hash is that of the last source that completed them.
  if [ "${AI_CHANGED:-true}" = "true" ] || [ ! -d ".venv" ] || [ "$(cat .last_ai_service_hash 2>/dev/null)" != "$AI_HASH" ]; then
    AI_STEPS_OK=true
    echo "🐍 Installing/updating Python dependencies..."
    "$UV_BIN" sync --frozen 2>&1 | tail -5
    [ "${PIPESTATUS[0]}" -eq 0 ] || { echo "⚠️ uv sync failed (non-fatal)"; AI_STEPS_OK=false; }

    echo "🗄️ Running ai-service database migrations..."
    "$UV_BIN" run alembic upgrade head 2>&1 || {
      echo "❌ [FATAL] ai-service database migration failed — aborting deployment"
      rm -f .last_ai_service_hash # retry on the next deploy
      false # not `exit 1`, which would skip the rollback trap
    }

    # NOTE: agent-template seeding intentionally runs AFTER the backend tarball is
    # synced (search "🌱 Seeding agent templates"). Seeding here reads
    # /var/www/backend2/agents BEFORE the new files land, so every newly added
    # agent contract was seeded one deploy late.

    echo "📋 Migrating custom_instructions to PERSONA.md..."
    "$UV_BIN" run python -m scripts.migrate_custom_instructions_to_persona 2>&1 || { echo "⚠️ Migration skipped (non-fatal)"; AI_STEPS_OK=false; }

    if [ "$AI_STEPS_OK" = "true" ]; then
      echo "$AI_HASH" > .last_ai_service_hash
    else
      rm -f .last_ai_service_hash # retry on the next deploy
    fi
  else
    echo "⚡ AI service dependencies unchanged — skipping uv sync & migrations"
  fi

  echo "🔄 Starting/restarting maxp-ai-service in PM2..."
  if [ -n "$PM2_BIN" ]; then
    finish_open_replies
    # `restart` keeps the command a process was created with: recreate it when that changed.
    if "$PM2_BIN" describe maxp-ai-service 2>/dev/null | grep -qF -- "$AI_CMD"; then
      "$PM2_BIN" restart maxp-ai-service --update-env
    else
      "$PM2_BIN" delete maxp-ai-service 2>/dev/null || true
      "$PM2_BIN" start "$AI_CMD" \
        --name maxp-ai-service --interpreter none \
        --cwd /var/www/ai-service \
        || "$PM2_BIN" resurrect # the saved process list still has the previous one
    fi
    sleep 2
    if "$PM2_BIN" list | grep "maxp-ai-service" | grep -q "online"; then
      echo "✅ maxp-ai-service process is online in PM2"
    else
      echo "⚠️ maxp-ai-service may not be running — check logs"
      "$PM2_BIN" logs maxp-ai-service --lines 20 --nostream || true
    fi

    echo "🔄 Starting/restarting maxp-ai-worker in PM2..."
    if "$PM2_BIN" list | grep -q "maxp-ai-worker" && "$PM2_BIN" describe maxp-ai-worker 2>/dev/null | grep -q "src.workers.main"; then
      "$PM2_BIN" restart maxp-ai-worker --update-env
    else
      "$PM2_BIN" delete maxp-ai-worker 2>/dev/null || true
      "$PM2_BIN" start "$UV_BIN run python -m src.workers.main" \
        --name maxp-ai-worker --interpreter none \
        --cwd /var/www/ai-service
    fi
    sleep 1
    if "$PM2_BIN" list | grep "maxp-ai-worker" | grep -q "online"; then
      echo "✅ maxp-ai-worker process is online in PM2"
    else
      echo "⚠️ maxp-ai-worker may not be running — check logs"
    fi

    echo "⏳ Waiting for maxp-ai-service health endpoint on http://127.0.0.1:8000/health..."
    AI_HEALTHY=false
    for i in $(seq 1 30); do
      if curl -s -o /dev/null -w "%{http_code}" --max-time 2 http://127.0.0.1:8000/health | grep -q "200"; then
        AI_HEALTHY=true
        echo "$AI_START_HASH" > "$AI_DIR/.last_ai_start_hash"
        echo "✅ maxp-ai-service is healthy on port 8000 (attempt $i)"
        break
      fi
      sleep 1
    done
    if [ "$AI_HEALTHY" != "true" ]; then
      echo "⚠️ maxp-ai-service did not return 200 within 30s — proceeding with non-fatal fallback (backend will retry)"
    fi
    "$PM2_BIN" save || true
  fi
else
  echo "⚠️ AI service archive not found, skipping Python AI service deploy"
fi

# Move backend files from staging
if [ -f "$DEPLOY_STAGING/backend.tar.gz" ]; then
  echo "📦 Extracting backend files from tarball..."
  # Keep the current backend running during file sync/preparation.
  # We only switch/reload at the very end to minimize production downtime.
  
  # Ensure uploads directory exists (protected from rsync via --exclude uploads)
  sudo mkdir -p /var/www/backend2/uploads
  sudo chown -R $USER:$USER /var/www/backend2/uploads 2>/dev/null || true

  # Save .env if it exists in backend2
  if [ -f "/var/www/backend2/.env" ]; then
    sudo cp /var/www/backend2/.env /tmp/backend_env_backup.env
  fi

  # 💾 Create rollback snapshot of current working backend code before applying new files
  ROLLBACK_BACKEND_DIR="/tmp/maxp_backend_rollback_${GITHUB_RUN_ID:-$$}"
  sudo rm -rf "$ROLLBACK_BACKEND_DIR"
  sudo mkdir -p "$ROLLBACK_BACKEND_DIR"
  if [ -d "/var/www/backend2" ] && [ -f "/var/www/backend2/server.js" ]; then
    echo "💾 Creating rollback snapshot of working backend in $ROLLBACK_BACKEND_DIR..."
    sudo rsync -a \
      --exclude node_modules \
      --exclude uploads \
      --exclude logs \
      --exclude prisma/generated \
      /var/www/backend2/ "$ROLLBACK_BACKEND_DIR/" || true
    echo "✅ Rollback snapshot created."
  fi

  sudo mkdir -p /var/www/backend2
  rm -rf "$DEPLOY_STAGING/backend_extract"
  mkdir -p "$DEPLOY_STAGING/backend_extract"
  tar -xzf "$DEPLOY_STAGING/backend.tar.gz" -C "$DEPLOY_STAGING/backend_extract"
  sudo rsync -a --delete \
    --exclude uploads \
    --exclude logs \
    --exclude .env \
    --exclude node_modules \
    --exclude prisma/generated \
    --exclude data/facebook-oauth-config.json \
    --exclude config/firebase-service-account.json \
    --exclude ".last_*" \
    "$DEPLOY_STAGING/backend_extract/backend/" /var/www/backend2/
  sudo mkdir -p /var/www/backend2/logs
  sudo chown -R $USER:$USER /var/www/backend2 || true

  # 🌱 Seed agent templates — MUST run after backend/agents is in place, otherwise
  # the seed reads the previous deploy's contracts (new agents lag one deploy).
  if [ -d /var/www/ai-service/.venv ]; then
    echo "🌱 Seeding agent templates..."
    ( cd /var/www/ai-service && "$UV_BIN" run python -m scripts.seed_agent_templates 2>&1 ) || {
      echo "❌ [FATAL] AI agent template seeding failed — aborting deployment (seed fail-closed)"
      exit 1
    }
  else
    echo "⚠️ ai-service .venv missing — skipping agent template seeding"
  fi
  
  # Restore .env strategy: backup first (preserves real secrets), then fallback to template
  if [ -f "/tmp/backend_env_backup.env" ]; then
    sudo cp /tmp/backend_env_backup.env /var/www/backend2/.env
  elif [ -f "/var/www/backend2/.env.production" ]; then
    sudo cp /var/www/backend2/.env.production /var/www/backend2/.env
  fi

  # 🏷️ OBS-1: Ensure GIT_SHA and BUILD_TIME are set in backend .env
  if [ -z "$GIT_SHA" ] && [ -f "$DEPLOY_STAGING/backend_extract/backend/build-info.json" ]; then
    GIT_SHA=$(node -e 'try { console.log(require(process.argv[1]).gitSha || ""); } catch(_) {}' "$DEPLOY_STAGING/backend_extract/backend/build-info.json")
  fi
  if [ -z "$BUILD_TIME" ] && [ -f "$DEPLOY_STAGING/backend_extract/backend/build-info.json" ]; then
    BUILD_TIME=$(node -e 'try { console.log(require(process.argv[1]).buildTime || ""); } catch(_) {}' "$DEPLOY_STAGING/backend_extract/backend/build-info.json")
  fi

  if [ -n "$GIT_SHA" ]; then
    echo "🏷️ Setting GIT_SHA=${GIT_SHA} in backend .env..."
    if grep -q '^GIT_SHA=' /var/www/backend2/.env; then
      sudo sed -i "s|^GIT_SHA=.*|GIT_SHA=${GIT_SHA}|" /var/www/backend2/.env
    else
      echo "GIT_SHA=${GIT_SHA}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
    if [ -f "/tmp/backend_env_backup.env" ]; then
      if grep -q '^GIT_SHA=' /tmp/backend_env_backup.env; then
        sudo sed -i "s|^GIT_SHA=.*|GIT_SHA=${GIT_SHA}|" /tmp/backend_env_backup.env
      else
        echo "GIT_SHA=${GIT_SHA}" | sudo tee -a /tmp/backend_env_backup.env >/dev/null
      fi
    fi
  fi

  if [ -n "$BUILD_TIME" ]; then
    echo "🏷️ Setting BUILD_TIME=${BUILD_TIME} in backend .env..."
    if grep -q '^BUILD_TIME=' /var/www/backend2/.env; then
      sudo sed -i "s|^BUILD_TIME=.*|BUILD_TIME=${BUILD_TIME}|" /var/www/backend2/.env
    else
      echo "BUILD_TIME=${BUILD_TIME}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
    if [ -f "/tmp/backend_env_backup.env" ]; then
      if grep -q '^BUILD_TIME=' /tmp/backend_env_backup.env; then
        sudo sed -i "s|^BUILD_TIME=.*|BUILD_TIME=${BUILD_TIME}|" /tmp/backend_env_backup.env
      else
        echo "BUILD_TIME=${BUILD_TIME}" | sudo tee -a /tmp/backend_env_backup.env >/dev/null
      fi
    fi
  fi

  # 🔒 P0-Security: Ensure ALLOW_ACADEMY_TEST_OTP is disabled in production
  if [ -f "/var/www/backend2/.env" ]; then
    if grep -q '^ALLOW_ACADEMY_TEST_OTP=' /var/www/backend2/.env; then
      sudo sed -i 's/^ALLOW_ACADEMY_TEST_OTP=.*/ALLOW_ACADEMY_TEST_OTP=false/' /var/www/backend2/.env
    fi
    if grep -q '^ACADEMY_TEST_ACCOUNTS=' /var/www/backend2/.env; then
      sudo sed -i 's/^ACADEMY_TEST_ACCOUNTS=.*/ACADEMY_TEST_ACCOUNTS=false/' /var/www/backend2/.env
    fi
  fi

  # 🔑 Restore Firebase Service Account Key from persistent /var/www/shared
  if [ -f "/var/www/shared/firebase-service-account.json" ]; then
    sudo mkdir -p /var/www/backend2/config
    sudo cp /var/www/shared/firebase-service-account.json /var/www/backend2/config/firebase-service-account.json
    sudo chmod 600 /var/www/backend2/config/firebase-service-account.json
    echo "✅ Restored Firebase Service Account key"
  fi

  # 🔑 Restore/Persist Facebook OAuth config from persistent /var/www/shared
  if [ -f "/var/www/backend2/data/facebook-oauth-config.json" ]; then
    sudo cp /var/www/backend2/data/facebook-oauth-config.json /var/www/shared/facebook-oauth-config.json || true
  elif [ -f "/var/www/shared/facebook-oauth-config.json" ]; then
    sudo mkdir -p /var/www/backend2/data
    sudo cp /var/www/shared/facebook-oauth-config.json /var/www/backend2/data/facebook-oauth-config.json
    sudo chown $USER:$USER /var/www/backend2/data/facebook-oauth-config.json
    echo "✅ Restored Facebook OAuth config from persistent storage"
  fi

  # 🔑 Sync MAXP_SERVICE_TOKEN from ai-service .env (real token) to backend .env
  # This ensures BackendClient tools (offers_list_active, etc.) can authenticate
  AI_SVC_TOKEN=""
  for ENV_PATH in /var/www/ai-service/.env /opt/maxp-ai-service/.env /opt/maxp-ai-service/.env.production; do
    if [ -f "$ENV_PATH" ]; then
      AI_SVC_TOKEN="$(grep -m1 '^MAXP_SERVICE_TOKEN=' "$ENV_PATH" | cut -d= -f2-)"
      [ -z "$AI_SVC_TOKEN" ] && AI_SVC_TOKEN="$(grep -m1 '^SERVICE_AUTH_TOKEN=' "$ENV_PATH" | cut -d= -f2-)"
      [ -n "$AI_SVC_TOKEN" ] && echo "📋 Found token in $ENV_PATH" && break
    fi
  done
  if [ -n "$AI_SVC_TOKEN" ]; then
    if grep -q '^AI_SERVICE_TOKEN=' /var/www/backend2/.env; then
      sudo sed -i "s|^AI_SERVICE_TOKEN=.*|AI_SERVICE_TOKEN=${AI_SVC_TOKEN}|" /var/www/backend2/.env
    elif grep -q '^MAXP_SERVICE_TOKEN=' /var/www/backend2/.env; then
      sudo sed -i "s|^MAXP_SERVICE_TOKEN=.*|MAXP_SERVICE_TOKEN=${AI_SVC_TOKEN}|" /var/www/backend2/.env
    else
      echo "MAXP_SERVICE_TOKEN=${AI_SVC_TOKEN}" | sudo tee -a /var/www/backend2/.env
    fi
    echo "✅ Synced token from ai-service to backend"
  else
    echo "⚠️ Could not find token in any ai-service .env — tools may fail to auth"
  fi

  echo "✅ Backend extracted and restored successfully (uploads preserved in-place)"
elif [ -d "$DEPLOY_STAGING/backend" ]; then
  echo "📦 Syncing backend files from staging directory..."
  
  # Ensure uploads directory exists (protected from rsync via --exclude uploads)
  sudo mkdir -p /var/www/backend2/uploads
  sudo chown -R $USER:$USER /var/www/backend2/uploads 2>/dev/null || true

  # Save .env if it exists in backend2
  if [ -f "/var/www/backend2/.env" ]; then
    sudo cp /var/www/backend2/.env /tmp/backend_env_backup.env
  fi

  # Save facebook-oauth-config.json if it exists (managed via Super Admin, not in git)
  if [ -f "/var/www/backend2/data/facebook-oauth-config.json" ]; then
    sudo cp /var/www/backend2/data/facebook-oauth-config.json /tmp/facebook_oauth_config_backup.json
  fi

  sudo mkdir -p /var/www/backend2
  sudo rsync -a --delete \
    --exclude uploads \
    --exclude logs \
    --exclude .env \
    --exclude node_modules \
    --exclude prisma/generated \
    --exclude data/facebook-oauth-config.json \
    --exclude config/firebase-service-account.json \
    --exclude ".last_*" \
    "$DEPLOY_STAGING/backend/" /var/www/backend2/
  sudo mkdir -p /var/www/backend2/logs
  sudo chown -R $USER:$USER /var/www/backend2

  # Restore facebook-oauth-config.json
  if [ -f "/tmp/facebook_oauth_config_backup.json" ]; then
    sudo mkdir -p /var/www/backend2/data
    sudo cp /tmp/facebook_oauth_config_backup.json /var/www/backend2/data/facebook-oauth-config.json
    sudo chown $USER:$USER /var/www/backend2/data/facebook-oauth-config.json
    sudo rm -f /tmp/facebook_oauth_config_backup.json
  fi
  
  # Restore .env strategy: backup first (preserves real secrets), then fallback to template
  if [ -f "/tmp/backend_env_backup.env" ]; then
    sudo cp /tmp/backend_env_backup.env /var/www/backend2/.env
  elif [ -f "/var/www/backend2/.env.production" ]; then
    sudo cp /var/www/backend2/.env.production /var/www/backend2/.env
  fi

  # 🏷️ OBS-1: Ensure GIT_SHA and BUILD_TIME are set in backend .env
  if [ -z "$GIT_SHA" ] && [ -f "$DEPLOY_STAGING/backend_extract/backend/build-info.json" ]; then
    GIT_SHA=$(node -e 'try { console.log(require(process.argv[1]).gitSha || ""); } catch(_) {}' "$DEPLOY_STAGING/backend_extract/backend/build-info.json")
  fi
  if [ -z "$BUILD_TIME" ] && [ -f "$DEPLOY_STAGING/backend_extract/backend/build-info.json" ]; then
    BUILD_TIME=$(node -e 'try { console.log(require(process.argv[1]).buildTime || ""); } catch(_) {}' "$DEPLOY_STAGING/backend_extract/backend/build-info.json")
  fi

  if [ -n "$GIT_SHA" ]; then
    echo "🏷️ Setting GIT_SHA=${GIT_SHA} in backend .env..."
    if grep -q '^GIT_SHA=' /var/www/backend2/.env; then
      sudo sed -i "s|^GIT_SHA=.*|GIT_SHA=${GIT_SHA}|" /var/www/backend2/.env
    else
      echo "GIT_SHA=${GIT_SHA}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
    if [ -f "/tmp/backend_env_backup.env" ]; then
      if grep -q '^GIT_SHA=' /tmp/backend_env_backup.env; then
        sudo sed -i "s|^GIT_SHA=.*|GIT_SHA=${GIT_SHA}|" /tmp/backend_env_backup.env
      else
        echo "GIT_SHA=${GIT_SHA}" | sudo tee -a /tmp/backend_env_backup.env >/dev/null
      fi
    fi
  fi

  if [ -n "$BUILD_TIME" ]; then
    echo "🏷️ Setting BUILD_TIME=${BUILD_TIME} in backend .env..."
    if grep -q '^BUILD_TIME=' /var/www/backend2/.env; then
      sudo sed -i "s|^BUILD_TIME=.*|BUILD_TIME=${BUILD_TIME}|" /var/www/backend2/.env
    else
      echo "BUILD_TIME=${BUILD_TIME}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
    if [ -f "/tmp/backend_env_backup.env" ]; then
      if grep -q '^BUILD_TIME=' /tmp/backend_env_backup.env; then
        sudo sed -i "s|^BUILD_TIME=.*|BUILD_TIME=${BUILD_TIME}|" /tmp/backend_env_backup.env
      else
        echo "BUILD_TIME=${BUILD_TIME}" | sudo tee -a /tmp/backend_env_backup.env >/dev/null
      fi
    fi
  fi

  # 🔑 Restore Firebase Service Account Key from persistent /var/www/shared
  if [ -f "/var/www/shared/firebase-service-account.json" ]; then
    sudo mkdir -p /var/www/backend2/config
    sudo cp /var/www/shared/firebase-service-account.json /var/www/backend2/config/firebase-service-account.json
    sudo chmod 600 /var/www/backend2/config/firebase-service-account.json
    echo "✅ Restored Firebase Service Account key"
  fi

  # 🔑 Sync MAXP_SERVICE_TOKEN from ai-service .env (real token) to backend .env
  AI_SVC_TOKEN=""
  for ENV_PATH in /var/www/ai-service/.env /opt/maxp-ai-service/.env /opt/maxp-ai-service/.env.production; do
    if [ -f "$ENV_PATH" ]; then
      AI_SVC_TOKEN="$(grep -m1 '^MAXP_SERVICE_TOKEN=' "$ENV_PATH" | cut -d= -f2-)"
      [ -z "$AI_SVC_TOKEN" ] && AI_SVC_TOKEN="$(grep -m1 '^SERVICE_AUTH_TOKEN=' "$ENV_PATH" | cut -d= -f2-)"
      [ -n "$AI_SVC_TOKEN" ] && echo "📋 Found token in $ENV_PATH" && break
    fi
  done
  if [ -n "$AI_SVC_TOKEN" ]; then
    if grep -q '^AI_SERVICE_TOKEN=' /var/www/backend2/.env; then
      sudo sed -i "s|^AI_SERVICE_TOKEN=.*|AI_SERVICE_TOKEN=${AI_SVC_TOKEN}|" /var/www/backend2/.env
    elif grep -q '^MAXP_SERVICE_TOKEN=' /var/www/backend2/.env; then
      sudo sed -i "s|^MAXP_SERVICE_TOKEN=.*|MAXP_SERVICE_TOKEN=${AI_SVC_TOKEN}|" /var/www/backend2/.env
    else
      echo "MAXP_SERVICE_TOKEN=${AI_SVC_TOKEN}" | sudo tee -a /var/www/backend2/.env
    fi
    echo "✅ Synced token from ai-service to backend"
  else
    echo "⚠️ Could not find token in any ai-service .env — tools may fail to auth"
  fi

  echo "✅ Backend synced successfully from staging (uploads preserved in-place)"
elif [ -d "/var/www/backend" ]; then
  echo "📦 Moving backend files from legacy location..."
  sudo rm -rf /var/www/backend2 || true
  sudo mv /var/www/backend /var/www/backend2
  sudo mkdir -p /var/www/backend2/logs
  sudo chown -R $USER:$USER /var/www/backend2
  echo "✅ Backend moved successfully from legacy"
else
  echo "⚠️ Backend not found, skipping..."
fi

# Intelligent Dependency Synchronization
echo "📦 Checking backend production dependencies on server..."
cd /var/www/backend2
LOCK_HASH=""
if [ -f package-lock.json ]; then
  LOCK_HASH=$(sha256sum package-lock.json | awk '{print $1}')
fi

NEED_NPM_INSTALL=false
if [ ! -d node_modules ] || [ ! -d node_modules/@prisma ]; then
  echo "ℹ️ node_modules missing or incomplete — npm ci required"
  NEED_NPM_INSTALL=true
elif [ "${BACKEND_DEPS_CHANGED:-false}" = "true" ]; then
  echo "ℹ️ CI detected package-lock.json changes — npm ci required"
  NEED_NPM_INSTALL=true
elif [ -f .last_package_lock_hash ] && [ -n "$LOCK_HASH" ]; then
  if [ "$(cat .last_package_lock_hash 2>/dev/null)" != "$LOCK_HASH" ]; then
    echo "ℹ️ package-lock.json hash changed — npm ci required"
    NEED_NPM_INSTALL=true
  fi
elif [ ! -f .last_package_lock_hash ]; then
  NEED_NPM_INSTALL=true
fi

if [ "$NEED_NPM_INSTALL" = "true" ]; then
  echo "📦 Installing backend production dependencies on server..."
  if [ -f package-lock.json ]; then
    ONNXRUNTIME_NODE_INSTALL=skip PUPPETEER_SKIP_DOWNLOAD=1 PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1 npm ci --omit=dev
    echo "$LOCK_HASH" > .last_package_lock_hash
  else
    ONNXRUNTIME_NODE_INSTALL=skip PUPPETEER_SKIP_DOWNLOAD=1 PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=1 npm install --omit=dev
  fi
  echo "🖼️ Ensuring sharp dependency for Linux..."
  ONNXRUNTIME_NODE_INSTALL=skip npm install --os=linux --cpu=x64 sharp --no-save || echo "⚠️ Sharp fix failed, continuing..."
else
  echo "⚡ Backend dependencies unchanged — skipping npm ci (saved ~3 minutes)"
fi
 
# Clean up legacy Prisma files
sudo rm -f /var/www/backend2/prisma/schema.prisma || echo "⚠️ Could not delete schema.prisma"
sudo rm -f /var/www/backend2/schema.prisma || echo "⚠️ Could not delete root schema.prisma"

PRISMA_BIN="./node_modules/.bin/prisma"
if [ ! -x "$PRISMA_BIN" ]; then
  PRISMA_BIN="$(command -v prisma || true)"
fi

# Run generate with the specific schema folder
# Keep the existing generated clients in place until the new client
# is ready. PM2 can restart a worker during deploy, and deleting
# these folders first makes that worker crash while the app is live.
"$PRISMA_BIN" generate --schema=prisma/schema || {
    echo "❌ Prisma generation failed"
    exit 1
}
test -f prisma/generated/postgresql_v2/runtime/library.js || {
    echo "❌ Prisma runtime files are missing after generate"
    find prisma/generated/postgresql_v2 -maxdepth 2 -type f | sort | head -n 80 || true
    exit 1
}
mkdir -p node_modules/.prisma
rsync -a --delete prisma/generated/postgresql_v2/ node_modules/.prisma/client/
test -f node_modules/.prisma/client/default.js || {
    echo "❌ Prisma compatibility client is missing after sync"
    find node_modules/.prisma/client -maxdepth 2 -type f | sort | head -n 80 || true
    exit 1
}

# Step 2.5: Sync appuser password with .env
echo "🔄 Synchronizing appuser password..."
bash scripts/sync-db-pass.sh || echo "⚠️ Password sync failed, continuing..."

# Step 2.7: Fix Audit Logs Types (Casting String to Enum)
echo "🛠️ Fixing Audit Logs data types..."
bash scripts/fix-audit-logs.sh || echo "⚠️ Audit logs fix skipped or failed, continuing..."

# Step 2.8: Fix Data Duplicates
echo "🛠️ Fixing data duplicates..."
timeout 600 node scripts/fix-duplicates.js || echo "⚠️ Duplicates fix failed, continuing..."

# Step 2.9: Cleanse Monitor P0 Duplicates & Inflated Summaries
if [ -f "scripts/cleanse_monitor_p0_duplicates.js" ]; then
  echo "🛠️ Executing Monitor P0 data cleansing (logging before/after metrics)..."
  timeout 600 node scripts/cleanse_monitor_p0_duplicates.js
fi

# Step 3: Push schema to PostgreSQL database (Incremental)
CURRENT_SCHEMA_HASH=""
if [ -d prisma/schema ]; then
  CURRENT_SCHEMA_HASH=$(find prisma/schema -name "*.prisma" -type f -exec sha256sum {} + 2>/dev/null | sort | sha256sum | awk '{print $1}')
fi

NEED_DB_PUSH=false
if [ "${PRISMA_CHANGED:-false}" = "true" ]; then
  echo "ℹ️ CI detected Prisma schema changes — db push required"
  NEED_DB_PUSH=true
elif [ -f .last_prisma_schema_hash ] && [ -n "$CURRENT_SCHEMA_HASH" ]; then
  if [ "$(cat .last_prisma_schema_hash 2>/dev/null)" != "$CURRENT_SCHEMA_HASH" ]; then
    echo "ℹ️ Prisma schema files modified since last deploy — db push required"
    NEED_DB_PUSH=true
  fi
elif [ ! -f .last_prisma_schema_hash ]; then
  NEED_DB_PUSH=true
fi

if [ "$NEED_DB_PUSH" = "true" ]; then
  # ── SCHEMA GUARD (pre-push): review drift before touching the database ──
  # Refuses destructive drift (DROP TABLE/COLUMN/...) unless explicitly
  # allowed with ALLOW_SCHEMA_DROPS=true. Fail-open only if the diff itself
  # cannot run (tool/URL problem) — and says so loudly.
  cat prisma/schema/*.prisma > /tmp/maxp_combined_schema.prisma
  # Resolve the DB URL for the guard: DATABASE_URL env → POSTGRES_URL → DIRECT_URL
  DB_URL_FOR_GUARD="${DATABASE_URL:-}"
  if [ -z "$DB_URL_FOR_GUARD" ] && [ -f .env ]; then
    DB_URL_FOR_GUARD="$(grep -m1 -E '^POSTGRES_URL=' .env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//")"
  fi
  if [ -z "$DB_URL_FOR_GUARD" ] && [ -f .env ]; then
    DB_URL_FOR_GUARD="$(grep -m1 -E '^DIRECT_URL=' .env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'\$//")"
  fi
  export DB_URL_FOR_GUARD

  # ── Isolate archive/backup tables to archive schema so Prisma ignores them ──
  sudo -u postgres psql -d maxp -c "CREATE SCHEMA IF NOT EXISTS archive;" 2>/dev/null || true
  sudo -u postgres psql -d maxp -c "DO \$\$ DECLARE r RECORD; BEGIN FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND (tablename LIKE '_archive_%' OR tablename LIKE '_backup_%')) LOOP EXECUTE 'ALTER TABLE public.' || quote_ident(r.tablename) || ' SET SCHEMA archive;'; END LOOP; END \$\$;" 2>/dev/null || true

  SCHEMA_GUARD_DIFF="/tmp/maxp_schema_guard_diff.sql"
  if [ -n "${DB_URL_FOR_GUARD:-}" ] && timeout 120 "$PRISMA_BIN" migrate diff \
      --from-url "$DB_URL_FOR_GUARD" \
      --to-schema-datamodel /tmp/maxp_combined_schema.prisma \
      --script > "$SCHEMA_GUARD_DIFF" 2>/dev/null; then
    DROP_COUNT="$(grep -iE 'DROP (TABLE|COLUMN|SCHEMA) ' "$SCHEMA_GUARD_DIFF" | grep -vEi 'DROP TABLE.*_?(archive|backup|temp|tmp)' | grep -vE '^\s*$' | wc -l || true)"
    if [ "${DROP_COUNT:-0}" -gt 0 ]; then
      echo "🚨 SCHEMA GUARD: $DROP_COUNT destructive statement(s) in pending drift:"
      grep -iE 'DROP (TABLE|COLUMN|SCHEMA) ' "$SCHEMA_GUARD_DIFF" | grep -vEi 'DROP TABLE.*_?(archive|backup|temp|tmp)' | head -20 | sed 's/^/      /'
      if [ "${ALLOW_SCHEMA_DROPS:-false}" != "true" ]; then
        echo "❌ REFUSING db push — destructive drift requires explicit review."
        echo "   Full diff saved at: $SCHEMA_GUARD_DIFF"
        echo "   To proceed deliberately: re-run this deploy with ALLOW_SCHEMA_DROPS=true"
        exit 1
      fi
      echo "⚠️ ALLOW_SCHEMA_DROPS=true — continuing despite $DROP_COUNT destructive op(s). See $SCHEMA_GUARD_DIFF"
    else
      echo "🛡️ SCHEMA GUARD: drift reviewed — zero destructive operations (additive/alter only)."
      # Search and list indexes (idx_*) are declared in prisma/schema so db push keeps them.
      # If one is missing here, db push would build it with a plain CREATE INDEX, which
      # blocks writes for minutes on messages and orders: build it first without blocking.
      # Non-fatal: db push creates whatever is still missing.
      sudo -u postgres psql -d maxp -c "CREATE EXTENSION IF NOT EXISTS pg_trgm;" || true
      {
        echo "SET statement_timeout = 0; SET lock_timeout = '60s';"
        sed -n 's/^CREATE INDEX "idx_/CREATE INDEX CONCURRENTLY IF NOT EXISTS "idx_/p' "$SCHEMA_GUARD_DIFF"
      } | sudo -u postgres psql -d maxp || true
      rm -f "$SCHEMA_GUARD_DIFF"
    fi
  else
    echo "⚠️ SCHEMA GUARD: pre-push diff unavailable (missing DATABASE_URL or diff failed) — push proceeding UNGUARDED."
  fi
  if [ -f "prisma/migrations/20261001_remove_legacy_plans_system/migration.sql" ]; then
    echo "🛡️ Backing up platform_subscriptions and cleaning legacy plan types before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261001_remove_legacy_plans_system/migration.sql --schema=prisma/schema || echo "⚠️ Pre-push migration warning (continuing...)"
  fi
  if [ -f "prisma/migrations/20261005_monitor_p0_deduplication/migration.sql" ]; then
    echo "🛡️ Deduplicating monitor activity logs and applying P0 schema fixes before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261005_monitor_p0_deduplication/migration.sql --schema=prisma/schema
  fi
  if [ -f "prisma/migrations/20261119_add_order_request_type/migration.sql" ]; then
    echo "🛡️ Ensuring requestType column exists on orders before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261119_add_order_request_type/migration.sql --schema=prisma/schema || echo "⚠️ Pre-push migration warning (continuing...)"
  fi
  if [ -f "prisma/migrations/20261121_add_hashtag_shipping_all_companies.sql" ]; then
    echo "📦 Ensuring Hashtag shipping company exists for all companies before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261121_add_hashtag_shipping_all_companies.sql --schema=prisma/schema || echo "⚠️ Hashtag pre-push migration warning (continuing...)"
  fi
  if [ -f "prisma/migrations/20261121_add_lg_shipping_all_companies.sql" ]; then
    echo "📦 Ensuring LG Express shipping company exists for all companies before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261121_add_lg_shipping_all_companies.sql --schema=prisma/schema || echo "⚠️ LG Express pre-push migration warning (continuing...)"
  fi
  if [ -f "prisma/migrations/20261201_add_exchange_return_type/migration.sql" ]; then
    echo "🔄 Ensuring EXCHANGE value exists in return_type_code enum before db push..."
    "$PRISMA_BIN" db execute --file prisma/migrations/20261201_add_exchange_return_type/migration.sql --schema=prisma/schema || echo "⚠️ Exchange return_type_code pre-push migration warning (continuing...)"
  fi
  if [ -f "prisma/migrations/20261231_attendance_attempt_device_identity/migration.sql" ]; then
    echo "🛡️ Ensuring device identity columns exist on hr_attendance_attempts before db push..."
    sudo -u postgres psql -d maxp -f prisma/migrations/20261231_attendance_attempt_device_identity/migration.sql || echo "⚠️ Pre-push hr_attendance_attempts migration warning (continuing...)"
  fi
  echo "🚀 Pushing schema to PostgreSQL..."
  timeout 600 "$PRISMA_BIN" db push --schema=prisma/schema --skip-generate --accept-data-loss || {
      echo "❌ Database synchronization failed"
      exit 1
  }

  echo "🌱 Running automated seeding..."
  timeout 600 "$PRISMA_BIN" db seed --schema=prisma/schema || {
    echo "❌ [FATAL] Prisma db seed failed — aborting deployment (seed fail-closed)"
    exit 1
  }
  echo "🔐 Seeding permissions..."
  timeout 600 npm run seed:permissions || {
    echo "❌ [FATAL] Permissions seeding failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "👑 Creating/verifying super admin user..."
  SUPER_ADMIN_EMAIL="${SUPER_ADMIN_EMAIL:-}" SUPER_ADMIN_PASSWORD="${SUPER_ADMIN_PASSWORD:-}" timeout 600 npm run setup:superadmin || echo "⚠️ Super admin setup failed, continuing deployment..."

  if [ -n "$CURRENT_SCHEMA_HASH" ]; then
    echo "$CURRENT_SCHEMA_HASH" > .last_prisma_schema_hash
  fi
  # ── POST-PUSH REPORT: verify the database now matches the schema ────────
  if [ -f /tmp/maxp_combined_schema.prisma ] && [ -n "${DB_URL_FOR_GUARD:-}" ] && timeout 120 "$PRISMA_BIN" migrate diff \
      --from-url "$DB_URL_FOR_GUARD" \
      --to-schema-datamodel /tmp/maxp_combined_schema.prisma \
      --script > /tmp/maxp_postpush_diff.sql 2>/dev/null; then
    if grep -qiE '^(ALTER|CREATE|DROP) ' /tmp/maxp_postpush_diff.sql; then
      echo "⚠️ POST-PUSH REPORT: residual drift remains after push (unexpected):"
      head -15 /tmp/maxp_postpush_diff.sql | sed 's/^/      /'
      rm -f /tmp/maxp_postpush_diff.sql
    else
      echo "✅ POST-PUSH REPORT: database schema fully matches prisma/schema — zero residual drift."
      rm -f /tmp/maxp_postpush_diff.sql
    fi
  else
    echo "⚠️ POST-PUSH REPORT: verification diff unavailable — verify schema match manually."
  fi
  rm -f /tmp/maxp_combined_schema.prisma
  echo "✅ Database schema synchronized with PostgreSQL"

else
  echo "⚡ Prisma schema unchanged — skipping db push and seeding (saved ~2-3 minutes)"
fi

# Ensure trigram GIN indexes on every deploy — not only when the Prisma schema changes.
# The SQL is inlined because DEPLOY_STAGING contains only this deploy script, not scripts/.
# CREATE INDEX ... IF NOT EXISTS is idempotent; CONCURRENTLY avoids locking the inbox tables.
echo "🚀 Ensuring trigram GIN indexes for inbox search..."
drop_invalid_index() {
  local idx="$1" valid
  valid=$(sudo -u postgres psql -d maxp -tAc "SELECT COALESCE((SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass('public.$idx')), true);" 2>/dev/null || echo t)
  if [ "$valid" = "f" ]; then
    echo "⚠️ Dropping invalid index $idx (previous CONCURRENTLY build failed)"
    sudo -u postgres psql -d maxp -c "DROP INDEX CONCURRENTLY IF EXISTS $idx" || true
  fi
}
drop_invalid_index idx_customers_first_name_trgm
drop_invalid_index idx_customers_last_name_trgm
drop_invalid_index idx_customers_phone_trgm
drop_invalid_index idx_conversations_last_message_preview_trgm
drop_invalid_index idx_messages_content_trgm
sudo -u postgres psql -d maxp -v ON_ERROR_STOP=1 <<'SQL' || { echo "❌ Trigram index build/validation FAILED — deploy aborted (inbox message search would 422 on production)"; exit 1; }
\echo 'trgm: ensuring pg_trgm + 5 GIN indexes'
SET statement_timeout = 0;
SET lock_timeout = '60s';
\timing on
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customers_first_name_trgm ON customers USING gin ("firstName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customers_last_name_trgm ON customers USING gin ("lastName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customers_phone_trgm ON customers USING gin (phone gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_last_message_preview_trgm ON conversations USING gin ("lastMessagePreview" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_messages_content_trgm ON messages USING gin (content gin_trgm_ops);
ANALYZE messages;
DO $$
DECLARE missing text; bad text;
BEGIN
  SELECT string_agg(expected.name, ', ') INTO missing
  FROM unnest(ARRAY['idx_customers_first_name_trgm','idx_customers_last_name_trgm',
                    'idx_customers_phone_trgm','idx_conversations_last_message_preview_trgm',
                    'idx_messages_content_trgm']) AS expected(name)
  WHERE to_regclass('public.' || expected.name) IS NULL;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'trigram indexes MISSING after build: % (inbox message search will 422 until fixed)', missing;
  END IF;
  SELECT string_agg(c.relname, ', ') INTO bad
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
  WHERE c.relname IN ('idx_customers_first_name_trgm','idx_customers_last_name_trgm',
                      'idx_customers_phone_trgm','idx_conversations_last_message_preview_trgm',
                      'idx_messages_content_trgm')
    AND NOT i.indisvalid;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'trigram indexes still INVALID after build: % (inbox message search will 422 until fixed)', bad;
  END IF;
  RAISE NOTICE 'trgm: all 5 indexes present and valid';
END $$;
SQL

# Ensure trigram GIN indexes for the orders list search (/orders?search=…).
# GET /api/v1/orders-new/simple searches with `contains + mode:'insensitive'`
# (col ILIKE '%term%') across orders + guest_orders. A leading wildcard cannot
# use btree, so without these indexes every keystroke seq-scans both tables
# 4-6 times (measured: ~1.3s per scan on 120k rows).
# Also declared in prisma/schema, because `prisma db push` drops indexes it does not
# know about; re-ensured on every deploy. Non-fatal on purpose: search only gets slower,
# the deploy must not be blocked by a slow index build.
echo "🚀 Ensuring orders search trigram indexes..."
drop_invalid_index idx_orders_trgm_order_number
drop_invalid_index idx_orders_trgm_customer_name
drop_invalid_index idx_orders_trgm_customer_phone
drop_invalid_index idx_orders_trgm_customer_email
drop_invalid_index idx_orders_trgm_turbo_tracking
drop_invalid_index idx_orders_trgm_turbo_shipment
drop_invalid_index idx_guest_orders_trgm_order_number
drop_invalid_index idx_guest_orders_trgm_guest_name
drop_invalid_index idx_guest_orders_trgm_guest_phone
drop_invalid_index idx_guest_orders_trgm_guest_email
drop_invalid_index idx_guest_orders_trgm_turbo_tracking
drop_invalid_index idx_guest_orders_trgm_turbo_shipment
drop_invalid_index idx_orders_company_lower_order_number
drop_invalid_index idx_guest_orders_company_lower_order_number
sudo -u postgres psql -d maxp -v ON_ERROR_STOP=1 <<'SQL' || echo "⚠️ Orders search indexes FAILED — /orders search stays slow (deploy continues)"
SET statement_timeout = 0;
SET lock_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_order_number ON orders USING gin ("orderNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_name ON orders USING gin ("customerName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_phone ON orders USING gin ("customerPhone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_customer_email ON orders USING gin ("customerEmail" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_turbo_tracking ON orders USING gin ("turboTrackingNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_trgm_turbo_shipment ON orders USING gin ("turboShipmentId" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_order_number ON guest_orders USING gin ("orderNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_name ON guest_orders USING gin ("guestName" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_phone ON guest_orders USING gin ("guestPhone" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_guest_email ON guest_orders USING gin ("guestEmail" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_turbo_tracking ON guest_orders USING gin ("turboTrackingNumber" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_trgm_turbo_shipment ON guest_orders USING gin ("turboShipmentId" gin_trgm_ops);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_company_lower_order_number ON orders ("companyId", lower("orderNumber"));
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_orders_company_lower_order_number ON guest_orders ("companyId", lower("orderNumber"));
ANALYZE orders;
ANALYZE guest_orders;
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(expected.name, ', ') INTO missing
  FROM unnest(ARRAY['idx_orders_trgm_order_number','idx_orders_trgm_customer_name',
                    'idx_orders_trgm_customer_phone','idx_orders_trgm_customer_email',
                    'idx_orders_trgm_turbo_tracking','idx_orders_trgm_turbo_shipment',
                    'idx_guest_orders_trgm_order_number','idx_guest_orders_trgm_guest_name',
                    'idx_guest_orders_trgm_guest_phone','idx_guest_orders_trgm_guest_email',
                    'idx_guest_orders_trgm_turbo_tracking','idx_guest_orders_trgm_turbo_shipment',
                    'idx_orders_company_lower_order_number','idx_guest_orders_company_lower_order_number']) AS expected(name)
  WHERE to_regclass('public.' || expected.name) IS NULL;
  IF missing IS NOT NULL THEN
    RAISE WARNING 'orders search indexes missing: %', missing;
  ELSE
    RAISE NOTICE 'orders search: all 14 indexes present';
  END IF;
END $$;
SQL

# Ensure the btree indexes behind the orders list itself (GET /orders-new/simple
# without a search): newest carts, customers by phone, the billing-hold check,
# the total order count (answered from the index alone), and the count of carts with
# a phone number, whose predicate must stay the same as CART_WITH_PHONE_SQL in
# apps/backend/routes/orders.js or Postgres will not use the index.
# On a 95k-order tenant those steps took ~1.5s of a 2.2s request (Server-Timing).
# The first two are also declared in prisma/schema so `db push` keeps them; the others
# are partial, which Prisma cannot declare and does not drop. Same re-ensure and
# non-fatal rules as above.
echo "🚀 Ensuring orders list indexes..."
drop_invalid_index idx_guest_carts_company_created
drop_invalid_index idx_customers_company_phone
drop_invalid_index idx_orders_company_billing_hold
drop_invalid_index idx_orders_company_status_not_held
drop_invalid_index idx_guest_carts_company_with_phone
sudo -u postgres psql -d maxp -v ON_ERROR_STOP=1 <<'SQL' || echo "⚠️ Orders list indexes FAILED — /orders stays slow (deploy continues)"
SET statement_timeout = 0;
SET lock_timeout = '30s';
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_carts_company_created ON guest_carts ("companyId", "createdAt" DESC, id DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_customers_company_phone ON customers ("companyId", phone);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_company_billing_hold ON orders ("companyId") WHERE "billingHoldAt" IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_company_status_not_held ON orders ("companyId", status) WHERE "billingHoldAt" IS NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_guest_carts_company_with_phone ON guest_carts ("companyId", "cartId")
WHERE ("checkoutData" LIKE '%"guestPhone"%' OR "checkoutData" LIKE '%"customerPhone"%' OR "checkoutData" LIKE '%"phoneNumber"%' OR "checkoutData" LIKE '%"mobileNumber"%' OR "checkoutData" LIKE '%"phone"%' OR "checkoutData" LIKE '%"mobile"%')
  AND NOT ("checkoutData" LIKE '%"guestPhone":""%' OR "checkoutData" LIKE '%"customerPhone":""%' OR "checkoutData" LIKE '%"phoneNumber":""%' OR "checkoutData" LIKE '%"mobileNumber":""%' OR "checkoutData" LIKE '%"phone":""%' OR "checkoutData" LIKE '%"mobile":""%');
SELECT i.indexrelid::regclass AS orders_list_index, i.indisvalid AS valid, pg_size_pretty(pg_relation_size(i.indexrelid)) AS size
FROM pg_index i
WHERE i.indexrelid IN (to_regclass('public.idx_guest_carts_company_created'),
                       to_regclass('public.idx_customers_company_phone'),
                       to_regclass('public.idx_orders_company_billing_hold'),
                       to_regclass('public.idx_orders_company_status_not_held'),
                       to_regclass('public.idx_guest_carts_company_with_phone'));
SQL

# Ensure the index behind the employee report (GET /companies/:id/users/statistics).
# "All time" read every staff message from the 7 GB messages table (28s cold on a
# 133k-reply tenant, statement timeout is 30s); this answers it from the index alone.
# The predicate must stay the same as staffReply in companiesController.js or Postgres
# will not use the index. Same re-ensure and non-fatal rules as above; the 10min cap
# keeps a slow build from eating the deploy's SSH time limit.
echo "🚀 Ensuring employee report index..."
drop_invalid_index idx_messages_staff_replies
sudo -u postgres psql -d maxp -v ON_ERROR_STOP=1 <<'SQL' || echo "⚠️ Employee report index FAILED — /employee-stats all-time stays slow (deploy continues)"
SET statement_timeout = '10min';
SET lock_timeout = '60s';
\timing on
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_messages_staff_replies ON messages ("senderId", "createdAt", "conversationId")
WHERE "isFromCustomer" = false
  AND "senderId" IS NOT NULL
  AND COALESCE("metadata", '') NOT LIKE '%"isBroadcast":true%'
  AND COALESCE("metadata", '') NOT LIKE '%"isOrderConfirmation":true%';
SELECT i.indexrelid::regclass AS employee_report_index, i.indisvalid AS valid, pg_size_pretty(pg_relation_size(i.indexrelid)) AS size
FROM pg_index i
WHERE i.indexrelid = to_regclass('public.idx_messages_staff_replies');
SQL


# Step 7.5: Sync file-defined marketplace apps/bundles into DB before the app boots.
# This keeps production (CATALOG_SOURCE=db) from hiding newly shipped catalog entries.
# Skipped when no catalog file changed since the last deploy that completed this step (saves ~30s).
CATALOG_HASH=$(find catalog/marketplace prisma/seeds -type f -exec sha256sum {} + | sort | sha256sum | awk '{print $1}')
if [ "${CATALOG_CHANGED:-true}" = "true" ] || [ "$(cat .last_catalog_hash 2>/dev/null)" != "$CATALOG_HASH" ]; then
  echo "🧩 Syncing missing marketplace catalog entries..."
  NODE_ENV=production timeout 600 npm run catalog:sync-target -- --only-missing --fail-on-missing || {
      echo "❌ Marketplace catalog sync failed or left unresolved catalog entries"
      exit 1
  }

  echo "🧩 Syncing POS app (pos-pro) active state and route..."
  NODE_ENV=production timeout 60 node scripts/catalog/sync_pos_pro_app.js || {
    echo "❌ [FATAL] sync_pos_pro_app.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🧩 Syncing Ad Budget Planner app (ad-budget-planner) active state and route..."
  NODE_ENV=production timeout 60 node scripts/catalog/sync_ad_budget_planner_app.js || {
    echo "❌ [FATAL] sync_ad_budget_planner_app.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🧩 Syncing Marketplace Hub (marketplace-hub) brand name..."
  NODE_ENV=production timeout 60 node scripts/catalog/sync_marketplace_hub_app.js || {
    echo "❌ [FATAL] sync_marketplace_hub_app.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🧩 Syncing Financial Tools apps active state and routes..."
  NODE_ENV=production timeout 60 node scripts/catalog/sync_financial_tools_apps.js || {
    echo "❌ [FATAL] sync_financial_tools_apps.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🔍 Verifying marketplace catalog drift gate (zero changed entries required)..."
  NODE_ENV=production timeout 600 npm run catalog:diff -- --fail-on-changed || {
      echo "❌ Marketplace catalog drift detected — aborting deploy"
      exit 1
  }

  echo "🧹 Removing deprecated duplicate store-pro app..."
  NODE_ENV=production timeout 600 node scripts/catalog/remove_store_pro_app.js || {
    echo "❌ [FATAL] remove_store_pro_app.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🧹 Repairing stale required-app references in marketplace apps..."
  NODE_ENV=production timeout 600 node scripts/repair_stale_marketplace_required_apps.js || {
    echo "❌ [FATAL] repair_stale_marketplace_required_apps.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }

  echo "🧹 Deactivating deprecated marketplace apps..."
  NODE_ENV=production timeout 600 node scripts/deactivate_old_marketplace_apps.js || {
    echo "❌ [FATAL] deactivate_old_marketplace_apps.js failed — aborting deployment (seed fail-closed)"
    exit 1
  }
  echo "$CATALOG_HASH" > .last_catalog_hash
else
  echo "ℹ️ Skipping marketplace catalog sync (no catalog files changed)"
fi

echo "🧩 Ensuring POS app (pos-pro) is active and public..."
NODE_ENV=production timeout 60 node scripts/catalog/sync_pos_pro_app.js || {
  echo "❌ [FATAL] sync_pos_pro_app.js failed — aborting deployment (seed fail-closed)"
  exit 1
}

# Restart services
echo "🔄 Restarting services..."
if [ -n "$PM2_BIN" ]; then
  # Never run `pm2 update` here: it kills the PM2 daemon with every process and
  # took the whole site down (502) for ~30s on each deploy. The rolling reload
  # below is what ships the new code.
  echo "📋 Current PM2 processes:"
  "$PM2_BIN" list

  # Remove legacy backend names before standardized ecosystem startup
  "$PM2_BIN" delete backend1 || true
  "$PM2_BIN" delete chat-backend || true

  # Remove legacy, duplicate, and hanging _old_ PM2 processes
  echo "🧹 Cleaning up legacy, duplicate, and hanging _old_ PM2 processes..."
  node -e '
    const { execSync } = require("child_process");
    const pm2 = process.argv[1];
    try {
      const raw = execSync(`"${pm2}" jlist`, { encoding: "utf8" });
      const start = raw.indexOf("[");
      const end = raw.lastIndexOf("]");
      const list = JSON.parse((start !== -1 && end !== -1 && end > start) ? raw.slice(start, end + 1) : "[]");
      for (const p of list) {
        if (p.name && (p.name.includes("_old_") || p.name === "backend1" || p.name === "chat-backend")) {
          console.log(`🧹 Deleting stale process ${p.name} (pm_id: ${p.pm_id})`);
          try { execSync(`"${pm2}" delete ${p.pm_id}`); } catch (_) {}
        }
      }
    } catch (_) {}
  ' "$PM2_BIN" || true

  cd /var/www/backend2
  if [ -f "scripts/seed-swan-test-course.js" ]; then
    echo "🎓 Seeding Swan Academy Test Course & Demo Student..."
    NODE_ENV=production timeout 60 node scripts/seed-swan-test-course.js || {
      echo "❌ [FATAL] seed-swan-test-course.js failed — aborting deployment (seed fail-closed)"
      exit 1
    }
  fi
  if [ -f "scripts/update-course1-thumbnail.js" ]; then
    echo "🖼️ Updating Course 1 Thumbnail (1080x1080)..."
    NODE_ENV=production timeout 60 node scripts/update-course1-thumbnail.js || echo "⚠️ update-course1-thumbnail skipped, continuing..."
  fi
  if [ -f "scripts/backfill-academy-lesson-order.js" ]; then
    echo "🎓 Backfilling Course 1 Lesson Sort Order..."
    NODE_ENV=production timeout 60 node scripts/backfill-academy-lesson-order.js || echo "⚠️ backfill-academy-lesson-order skipped, continuing..."
  fi
  # محافظ عملاء الوكالة: قيود فواتير الشهور الناقصة (idempotent — آمنة تتكرر).
  # من غيرها أرصدة المحفظة تفضل على المعادلة القديمة وتظهر انحرافات.
  if [ -f "scripts/agency-wallet-backfill.js" ]; then
    echo "💼 Backfilling agency client wallets (invoice debits)..."
    NODE_ENV=production timeout 900 node scripts/agency-wallet-backfill.js || echo "⚠️ agency-wallet-backfill skipped, continuing..."
  fi
  if [ -f "scripts/seed_hashtag_all_companies.js" ]; then
    echo "📦 Seeding Hashtag Express shipping company for all accounts..."
    NODE_ENV=production timeout 60 node scripts/seed_hashtag_all_companies.js || {
      echo "❌ [FATAL] seed_hashtag_all_companies.js failed — aborting deployment (seed fail-closed)"
      exit 1
    }
  fi
  if [ -f "scripts/seed_lg_all_companies.js" ]; then
    echo "📦 Seeding LG Express shipping company for all accounts..."
    NODE_ENV=production timeout 60 node scripts/seed_lg_all_companies.js || {
      echo "❌ [FATAL] seed_lg_all_companies.js failed — aborting deployment (seed fail-closed)"
      exit 1
    }
  fi

  # Capture baseline restart count for maxp-backend
  INITIAL_RESTARTS=$(node -e '
    try {
      const raw = process.argv[1] || "";
      const start = raw.indexOf("[");
      const end = raw.lastIndexOf("]");
      const jsonStr = (start !== -1 && end !== -1 && end > start) ? raw.slice(start, end + 1) : "[]";
      const jlist = JSON.parse(jsonStr);
      const count = jlist
        .filter(p => p.name === "maxp-backend")
        .reduce((sum, p) => sum + (p.pm2_env?.restart_time || 0), 0);
      console.log(count);
    } catch (_) {
      console.log(0);
    }
  ' "$("$PM2_BIN" jlist 2>/dev/null || echo '[]')")
  INITIAL_RESTARTS="${INITIAL_RESTARTS:-0}"
  echo "ℹ️ Baseline maxp-backend restart count before reload: $INITIAL_RESTARTS"

  # 🔑 Preflight: Ensure DEPLOY_SECRET is present in /var/www/backend2/.env
  echo "🔑 Verifying DEPLOY_SECRET in backend environment..."
  PURGE_SECRET="$(grep '^DEPLOY_SECRET=' /var/www/backend2/.env 2>/dev/null | cut -d= -f2- | tr -d '\"'\')"
  if [ -z "$PURGE_SECRET" ]; then
    if [ -n "$DEPLOY_SECRET" ]; then
      echo "🔑 Syncing DEPLOY_SECRET from deployment environment to .env..."
      PURGE_SECRET="$DEPLOY_SECRET"
    else
      echo "🔑 Auto-generating secure random DEPLOY_SECRET for .env..."
      PURGE_SECRET="$(openssl rand -hex 32 2>/dev/null || node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
    fi
    if grep -q '^DEPLOY_SECRET=' /var/www/backend2/.env; then
      sudo sed -i "s|^DEPLOY_SECRET=.*|DEPLOY_SECRET=${PURGE_SECRET}|" /var/www/backend2/.env
    else
      echo "DEPLOY_SECRET=${PURGE_SECRET}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
    if [ -f "/tmp/backend_env_backup.env" ]; then
      if grep -q '^DEPLOY_SECRET=' /tmp/backend_env_backup.env; then
        sudo sed -i "s|^DEPLOY_SECRET=.*|DEPLOY_SECRET=${PURGE_SECRET}|" /tmp/backend_env_backup.env
      else
        echo "DEPLOY_SECRET=${PURGE_SECRET}" | sudo tee -a /tmp/backend_env_backup.env >/dev/null
      fi
    fi
  fi

  VERIFIED_SECRET="$(grep '^DEPLOY_SECRET=' /var/www/backend2/.env 2>/dev/null | cut -d= -f2- | tr -d '\"'\')"
  if [ -z "$VERIFIED_SECRET" ]; then
    echo "❌ [FATAL] DEPLOY_SECRET preflight check failed: DEPLOY_SECRET is missing or empty in .env"
    exit 1
  fi
  echo "✅ DEPLOY_SECRET verified in backend .env (length: ${#VERIFIED_SECRET})"

  # 🏷️ OBS-1: Ensure GIT_SHA and BUILD_TIME are verified before PM2 reload
  if [ -n "$GIT_SHA" ]; then
    if grep -q '^GIT_SHA=' /var/www/backend2/.env; then
      sudo sed -i "s|^GIT_SHA=.*|GIT_SHA=${GIT_SHA}|" /var/www/backend2/.env
    else
      echo "GIT_SHA=${GIT_SHA}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
  fi
  if [ -n "$BUILD_TIME" ]; then
    if grep -q '^BUILD_TIME=' /var/www/backend2/.env; then
      sudo sed -i "s|^BUILD_TIME=.*|BUILD_TIME=${BUILD_TIME}|" /var/www/backend2/.env
    else
      echo "BUILD_TIME=${BUILD_TIME}" | sudo tee -a /var/www/backend2/.env >/dev/null
    fi
  fi

  # 🧪 Pre-Flight Server Load Check before PM2 touches the new code
  echo "🧪 Verifying server.js dry-run load on production before PM2 reload..."
  if ! NODE_ENV=production timeout 30 node -e "require('./server.js'); console.log('✅ server.js pre-flight require passed'); process.exit(0);"; then
    echo "❌ [FATAL] server.js dry-run require failed! Missing module or syntax error detected. Aborting before touching PM2."
    exit 1
  fi

  echo "🚀 Reloading ecosystem with zero-downtime rolling reload (cluster instances = 2, --wait-ready)..."
  NODE_ENV=production "$PM2_BIN" reload ecosystem.config.js --env production --update-env --wait-ready || \
  NODE_ENV=production "$PM2_BIN" startOrReload ecosystem.config.js --env production --update-env --wait-ready || true
  "$PM2_BIN" save

  sleep 3

  echo "📋 PM2 status after reload:"
  "$PM2_BIN" list

  if "$PM2_BIN" list | grep -q "maxp-backend"; then
    echo "📋 Maxp-backend logs (last 20 lines):"
    "$PM2_BIN" logs maxp-backend --lines 20 --nostream || echo "⚠️ Could not get backend logs"
  fi

  if "$PM2_BIN" list | grep -q "maxp-webhook-worker"; then
    echo "📋 Webhook worker logs (last 20 lines):"
    "$PM2_BIN" logs maxp-webhook-worker --lines 20 --nostream || echo "⚠️ Could not get worker logs"
  else
    echo "⚠️ Webhook worker process not found after deploy"
    exit 1
  fi

  echo "🩺 Verifying backend health & PM2 stability after zero-downtime reload (5 consecutive 200s within 90s)..."
  HEALTH_PORT=""
  for env_file in /var/www/backend2/.env.production /var/www/backend2/.env; do
    CANDIDATE_PORT="$(read_env_port "$env_file" || true)"
    if [ -n "$CANDIDATE_PORT" ]; then
      HEALTH_PORT="$CANDIDATE_PORT"
      echo "ℹ️ Health check port resolved from $(basename "$env_file"): $HEALTH_PORT"
      break
    fi
  done

  HEALTH_PORT_CANDIDATES=""
  if [ -n "$HEALTH_PORT" ]; then
    HEALTH_PORT_CANDIDATES="$HEALTH_PORT"
  fi
  for fallback_port in 3008 3007; do
    if [[ " $HEALTH_PORT_CANDIDATES " != *" $fallback_port "* ]]; then
      HEALTH_PORT_CANDIDATES="$HEALTH_PORT_CANDIDATES $fallback_port"
    fi
  done

  ACTIVE_HEALTH_PORT=""
  HEALTH_START_TIME=$(date +%s)
  HEALTH_TIMEOUT_SECONDS=90
  CONSECUTIVE_SUCCESSES=0
  TARGET_CONSECUTIVE_SUCCESSES=5
  GATE_PASSED=false
  MAX_ALLOWED_RESTARTS=3

  while [ $(($(date +%s) - HEALTH_START_TIME)) -lt "$HEALTH_TIMEOUT_SECONDS" ]; do
    CURRENT_TIME=$(date +%s)
    ELAPSED=$((CURRENT_TIME - HEALTH_START_TIME))

    # Check for crash loop / restart surge
    CURRENT_RESTARTS=$(node -e '
      try {
        const raw = process.argv[1] || "";
        const start = raw.indexOf("[");
        const end = raw.lastIndexOf("]");
        const jsonStr = (start !== -1 && end !== -1 && end > start) ? raw.slice(start, end + 1) : "[]";
        const jlist = JSON.parse(jsonStr);
        const count = jlist
          .filter(p => p.name === "maxp-backend")
          .reduce((sum, p) => sum + (p.pm2_env?.restart_time || 0), 0);
        console.log(count);
      } catch (_) {
        console.log(0);
      }
    ' "$("$PM2_BIN" jlist 2>/dev/null || echo '[]')")
    CURRENT_RESTARTS="${CURRENT_RESTARTS:-0}"

    RESTART_DELTA=$((CURRENT_RESTARTS - INITIAL_RESTARTS))
    if [ "$RESTART_DELTA" -gt "$MAX_ALLOWED_RESTARTS" ]; then
      echo "🚨 [FATAL] maxp-backend crash-loop detected! Restarts increased by $RESTART_DELTA (max allowed: $MAX_ALLOWED_RESTARTS) within ${ELAPSED}s."
      echo "📋 PM2 error logs (last 50 lines):"
      "$PM2_BIN" logs maxp-backend --lines 50 --nostream || true
      on_deploy_error $LINENO
      exit 1
    fi

    # Probe HTTP health endpoint (probes both /health and /api/v1/health)
    HEALTH_HTTP_CODE="000"
    for port in $HEALTH_PORT_CANDIDATES; do
      for health_path in "health" "api/v1/health"; do
        CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "http://127.0.0.1:$port/$health_path" || echo "000")
        if [ "$CODE" = "200" ]; then
          HEALTH_HTTP_CODE="200"
          ACTIVE_HEALTH_PORT="$port"
          break 2
        fi
      done
    done

    if [ "$HEALTH_HTTP_CODE" = "200" ]; then
      CONSECUTIVE_SUCCESSES=$((CONSECUTIVE_SUCCESSES + 1))
      echo "✅ Health check probe $CONSECUTIVE_SUCCESSES/$TARGET_CONSECUTIVE_SUCCESSES passed (HTTP 200, elapsed: ${ELAPSED}s, restart delta: $RESTART_DELTA)"
      if [ "$CONSECUTIVE_SUCCESSES" -ge "$TARGET_CONSECUTIVE_SUCCESSES" ]; then
        GATE_PASSED=true
        echo "🎉 Health gate PASSED: 5 consecutive HTTP 200 responses verified with stable PM2 (0 crash loop)!"
        break
      fi
      sleep 2
    else
      echo "⏳ Health probe returned $HEALTH_HTTP_CODE (elapsed: ${ELAPSED}s). Resetting consecutive counter to 0."
      CONSECUTIVE_SUCCESSES=0
      sleep 2
    fi
  done

  if [ "$GATE_PASSED" != "true" ]; then
    echo "❌ [FATAL] Health gate failed! Could not achieve 5 consecutive HTTP 200 responses within $HEALTH_TIMEOUT_SECONDS seconds."
    echo "🔎 Tried ports:$HEALTH_PORT_CANDIDATES"
    ss -ltnp | grep -E '3007|3008' || true
    "$PM2_BIN" logs maxp-backend --lines 50 --nostream || true
    on_deploy_error $LINENO
    exit 1
  fi

  echo "✅ Backend health check passed on port $ACTIVE_HEALTH_PORT"
  HEALTH_PAYLOAD=$(curl -s --max-time 5 "http://127.0.0.1:${ACTIVE_HEALTH_PORT}/health" 2>/dev/null || echo "")
  echo "🏷️ [OBS-1] Health check payload: ${HEALTH_PAYLOAD}"

  # 🛡️ [DEPLOY-FALSE-GREEN-2] A deploy only succeeds if the RUNNING backend
  # reports the commit we just shipped. Copying files + reloading PM2 can exit 0
  # while the old process/build-info is still live — that must fail the deploy,
  # not print a payload and move on.
  if [ -z "${GIT_SHA:-}" ]; then
    echo "❌ [FATAL] OBS-1: GIT_SHA is empty — cannot verify the running commit"
    false
  fi
  LIVE_GIT_SHA="$(printf '%s' "$HEALTH_PAYLOAD" | node -e '
    let raw = "";
    process.stdin.on("data", (chunk) => { raw += chunk; });
    process.stdin.on("end", () => {
      try { console.log((JSON.parse(raw).build || {}).gitSha || ""); }
      catch (_) { console.log(""); }
    });
  ' 2>/dev/null || true)"
  case "$LIVE_GIT_SHA" in
    "$GIT_SHA"*)
      echo "✅ [OBS-1] Running backend reports GIT_SHA=$LIVE_GIT_SHA (expected $GIT_SHA)"
      ;;
    *)
      echo "❌ [FATAL] OBS-1: running backend reports GIT_SHA='${LIVE_GIT_SHA:-<none>}' but this deploy shipped '$GIT_SHA'."
      echo "   Refusing to report success for a deploy that is not actually live."
      false
      ;;
  esac

  echo "🧹 Purging in-memory HTML caches on the running backend..."
  PURGE_SECRET="$(grep '^DEPLOY_SECRET=' /var/www/backend2/.env 2>/dev/null | cut -d= -f2- | tr -d '\"'\')"
  if [ -z "$PURGE_SECRET" ]; then
    echo "❌ [FATAL] DEPLOY_SECRET missing when purging cache"
    false
  fi
  PURGE_BODY_FILE="/tmp/maxp_purge_cache_body.json"
  PURGE_HTTP_CODE="$(curl -sS --max-time 10 -o "$PURGE_BODY_FILE" -w '%{http_code}' -X POST -H "x-deploy-secret: $PURGE_SECRET" "http://127.0.0.1:${ACTIVE_HEALTH_PORT}/api/v1/internal/purge-cache" 2>/dev/null || true)"
  PURGE_RESP="$(cat "$PURGE_BODY_FILE" 2>/dev/null || true)"
  rm -f "$PURGE_BODY_FILE" || true
  if [ "$PURGE_HTTP_CODE" = "200" ] && printf '%s' "$PURGE_RESP" | grep -q '"ok":true\|"ok": true'; then
    echo "✅ HTML caches purged successfully (HTTP 200)"
  else
    echo "❌ [FATAL] Cache purge failed (HTTP ${PURGE_HTTP_CODE:-000}) — deploy aborted. Response: ${PURGE_RESP:-no response}"
    false
  fi

  echo "🧩 Verifying marketplace full catalog API after reload..."
  curl -fsS --max-time 20 "http://127.0.0.1:${ACTIVE_HEALTH_PORT}/api/v1/marketplace/apps?page=1&limit=200" > /tmp/marketplace_catalog.json
  node -e 'const fs=require("fs"); const payload=JSON.parse(fs.readFileSync("/tmp/marketplace_catalog.json","utf8")); const data=Array.isArray(payload.data)?payload.data:[]; const total=Number((payload.pagination&&payload.pagination.total)||data.length); const limit=Number((payload.pagination&&payload.pagination.limit)||0); if(limit!==200||data.length===0||data.length!==total){ console.error("❌ Marketplace full catalog API verification failed",{count:data.length,total,limit}); process.exit(1); } console.log("✅ Marketplace full catalog API returned "+data.length+"/"+total+" apps with limit="+limit);'
  echo "📋 Printing last 50 lines of PM2 backend and AI service error logs for debugging..."
  "$PM2_BIN" logs maxp-backend --lines 50 --nostream || true
  "$PM2_BIN" logs maxp-ai-service --lines 50 --nostream || true
else
  echo "⚠️ PM2 not found, skipping restart"
fi

# Save PM2 state so it survives server reboots
if [ -n "$PM2_BIN" ]; then
  echo "💾 Saving PM2 process list..."
  "$PM2_BIN" save || echo "⚠️ PM2 save failed"

  # Nightly recycle against slow memory leaks, one instance at a time. A running
  # deploy holds the lock and restarts the backend anyway, so that night is skipped.
  echo "🌙 Installing the nightly rolling reload..."
  sudo tee /etc/cron.d/maxp-nightly-reload >/dev/null <<CRON || echo "⚠️ Nightly reload was not installed"
# Installed by scripts/deploy-remote.sh
PATH=$(dirname "$PM2_BIN"):/usr/bin:/bin
0 4 * * * $(id -un) (date; flock -n /tmp/maxp-production-deploy.lock pm2 reload maxp-backend) >> /var/www/backend2/logs/nightly-reload.log 2>&1
CRON
  sudo chmod 644 /etc/cron.d/maxp-nightly-reload || true
fi

# Sync Nginx configs from the repo and reload after backend is healthy
if [ -f "$DEPLOY_STAGING/nginx-configs.tar.gz" ]; then
  echo "🌐 Syncing Nginx configs..."
  rm -rf "$DEPLOY_STAGING/nginx_extract"
  mkdir -p "$DEPLOY_STAGING/nginx_extract"
  tar -xzf "$DEPLOY_STAGING/nginx-configs.tar.gz" -C "$DEPLOY_STAGING/nginx_extract"

  MAXP_NGINX_TARGET="/etc/nginx/sites-available/maxp.online.conf"
  MOKHTAR_NGINX_TARGET="/etc/nginx/sites-available/mokhtarelhenawy.online.conf"
  MAXP_NGINX_ENABLED="/etc/nginx/sites-enabled/maxp.online.conf"
  MOKHTAR_NGINX_ENABLED="/etc/nginx/sites-enabled/mokhtarelhenawy.online.conf"
  MAXP_NGINX_BACKUP="/tmp/maxp.online.conf.${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}.bak"
  MOKHTAR_NGINX_BACKUP="/tmp/mokhtarelhenawy.online.conf.${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}.bak"
  CONFLICT_BACKUP_DIR="$DEPLOY_STAGING/nginx_conflict_backup"
  CONFLICT_MANIFEST="$CONFLICT_BACKUP_DIR/manifest.txt"

  if [ -f "$MAXP_NGINX_TARGET" ]; then
    sudo cp "$MAXP_NGINX_TARGET" "$MAXP_NGINX_BACKUP"
  fi
  if [ -f "$MOKHTAR_NGINX_TARGET" ]; then
    sudo cp "$MOKHTAR_NGINX_TARGET" "$MOKHTAR_NGINX_BACKUP"
  fi

  sudo cp "$DEPLOY_STAGING/nginx_extract/maxp.online.conf" "$MAXP_NGINX_TARGET"
  sudo cp "$DEPLOY_STAGING/nginx_extract/mokhtarelhenawy.online.conf" "$MOKHTAR_NGINX_TARGET"
  sudo ln -sfn "$MAXP_NGINX_TARGET" "$MAXP_NGINX_ENABLED"
  sudo ln -sfn "$MOKHTAR_NGINX_TARGET" "$MOKHTAR_NGINX_ENABLED"

  rm -rf "$CONFLICT_BACKUP_DIR"
  mkdir -p "$CONFLICT_BACKUP_DIR"
  : > "$CONFLICT_MANIFEST"

  mapfile -t CONFLICTING_NGINX_FILES < <(
    for candidate in /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf; do
      [ -e "$candidate" ] || continue
      if [ "$candidate" = "$MAXP_NGINX_ENABLED" ] || [ "$candidate" = "$MOKHTAR_NGINX_ENABLED" ]; then
        continue
      fi

      if sudo grep -qF 'server_name maxp.online www.maxp.online *.maxp.online;' "$candidate" || \
         sudo grep -qF 'server_name mokhtarelhenawy.online www.mokhtarelhenawy.online *.mokhtarelhenawy.online;' "$candidate"; then
        printf '%s\n' "$candidate"
      fi
    done
  )

  if [ "${#CONFLICTING_NGINX_FILES[@]}" -gt 0 ]; then
    echo "⚠️ Disabling conflicting legacy Nginx configs..."
    for candidate in "${CONFLICTING_NGINX_FILES[@]}"; do
      backup_path="$CONFLICT_BACKUP_DIR/$(basename "$candidate").${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}.bak"
      echo "   - $candidate"
      sudo cp -L "$candidate" "$backup_path"
      printf '%s|%s\n' "$candidate" "$backup_path" >> "$CONFLICT_MANIFEST"
      sudo rm -f "$candidate"
    done
  fi

  if ! sudo nginx -t; then
    echo "❌ Nginx configuration test failed, restoring previous configs..."
    if [ -f "$MAXP_NGINX_BACKUP" ]; then
      sudo cp "$MAXP_NGINX_BACKUP" "$MAXP_NGINX_TARGET"
    fi
    if [ -f "$MOKHTAR_NGINX_BACKUP" ]; then
      sudo cp "$MOKHTAR_NGINX_BACKUP" "$MOKHTAR_NGINX_TARGET"
    fi
    if [ -f "$CONFLICT_MANIFEST" ]; then
      while IFS='|' read -r original_path backup_path; do
        [ -n "$original_path" ] || continue
        sudo cp "$backup_path" "$original_path"
      done < "$CONFLICT_MANIFEST"
    fi
    sudo nginx -t || true
    exit 1
  fi

  sudo systemctl reload nginx
  echo "✅ Nginx configs synced and reloaded successfully"

  echo "⏳ Waiting for Nginx to stabilize..."
  sleep 3

  echo "🧪 Running storefront SEO smoke tests..."
  TEST_HOST="swan.maxp.online"
  GENERIC_TITLE="منصة إدارة التواصل والتجارة الإلكترونية"
  BACKEND_HTML_FILE="$(mktemp)"
  NGINX_HTML_FILE="$(mktemp)"

  BACKEND_STATUS="$(curl -sS --max-time 20 -o "$BACKEND_HTML_FILE" -w '%{http_code}' -H "Host: ${TEST_HOST}" -H "Accept: text/html" "http://127.0.0.1:${ACTIVE_HEALTH_PORT}/shop")"
  NGINX_STATUS="$(curl -ksS --max-time 20 --resolve "${TEST_HOST}:443:127.0.0.1" -o "$NGINX_HTML_FILE" -w '%{http_code}' -H "Accept: text/html" "https://${TEST_HOST}/shop")"

  BACKEND_HTML="$(cat "$BACKEND_HTML_FILE")"
  NGINX_HTML="$(cat "$NGINX_HTML_FILE")"

  BACKEND_TITLE="$(printf '%s' "$BACKEND_HTML" | tr '\n' ' ' | sed -n 's:.*<title>\([^<]*\)</title>.*:\1:p' | head -n 1)"
  NGINX_TITLE="$(printf '%s' "$NGINX_HTML" | tr '\n' ' ' | sed -n 's:.*<title>\([^<]*\)</title>.*:\1:p' | head -n 1)"

  echo "ℹ️ Backend storefront status: ${BACKEND_STATUS}"
  echo "ℹ️ Backend storefront title: ${BACKEND_TITLE}"
  echo "ℹ️ Nginx storefront status: ${NGINX_STATUS}"
  echo "ℹ️ Nginx storefront title: ${NGINX_TITLE}"

  if [ "$BACKEND_STATUS" != "200" ]; then
    echo "❌ Backend storefront HTML returned HTTP ${BACKEND_STATUS}"
    head -c 240 "$BACKEND_HTML_FILE" || true
    echo
    exit 1
  fi

  if [ "$NGINX_STATUS" != "200" ]; then
    echo "❌ Nginx storefront HTML returned HTTP ${NGINX_STATUS}"
    head -c 240 "$NGINX_HTML_FILE" || true
    echo
    sudo nginx -T 2>/dev/null | grep -nE 'server_name .*maxp\.online|server_name .*mokhtarelhenawy\.online|try_files .*@storefront_spa|proxy_pass http://127\.0\.0\.1:3007|proxy_pass http://localhost:3007' || true
    exit 1
  fi

  if [ -z "$BACKEND_TITLE" ] || [ "$BACKEND_TITLE" = "$GENERIC_TITLE" ]; then
    echo "❌ Backend storefront HTML is still returning generic SEO metadata"
    exit 1
  fi

  if [ -z "$NGINX_TITLE" ] || [ "$NGINX_TITLE" = "$GENERIC_TITLE" ]; then
    echo "❌ Nginx storefront HTML is still returning generic SEO metadata"
    sudo nginx -T 2>/dev/null | grep -nE 'server_name .*maxp\.online|server_name .*mokhtarelhenawy\.online|try_files .*@storefront_spa|proxy_pass http://127\.0\.0\.1:3007|proxy_pass http://localhost:3007' || true
    exit 1
  fi

  if ! printf '%s' "$NGINX_HTML" | grep -q '<link rel="canonical"'; then
    echo "❌ Nginx storefront HTML is missing the canonical link tag"
    exit 1
  fi

  # 🛡️ Admin-app entry verification: whatever nginx serves at maxp.online/
  # MUST reference the same hashed entry chunk as the index.html this deploy
  # just published. A mismatch means a stale precompressed index.html.br/.gz
  # or a concurrent manual upload is shadowing the deploy — fail loudly
  # instead of leaving users on an old build with 404-ing chunks.
  # (curl calls are || true — under set -e a transient curl failure must not
  # kill the deploy; the verdict below handles empty results instead.)
  EXPECTED_ENTRY="$(cat /tmp/maxp_deploy_expected_entry 2>/dev/null || true)"
  [ -z "$EXPECTED_ENTRY" ] && EXPECTED_ENTRY="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' /var/www/frontend2/dist/index.html | head -1 || true)"
  FETCH_ENTRY() {
    # $1 = extra curl args (e.g. brotli request)
    curl -ksS --max-time 20 "$@" --resolve "maxp.online:443:127.0.0.1" "https://maxp.online/" 2>/dev/null \
      | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1 || true
  }
  SERVED_ENTRY_BR="$(FETCH_ENTRY -H 'Accept-Encoding: br' --compressed)"
  SERVED_ENTRY_ID="$(FETCH_ENTRY)"
  echo "ℹ️ Admin entry expected: $EXPECTED_ENTRY | served(br): ${SERVED_ENTRY_BR:-<none>} | served(identity): ${SERVED_ENTRY_ID:-<none>}"
  if { [ -n "$SERVED_ENTRY_BR" ] && [ "$SERVED_ENTRY_BR" != "$EXPECTED_ENTRY" ]; } \
     || { [ -n "$SERVED_ENTRY_ID" ] && [ "$SERVED_ENTRY_ID" != "$EXPECTED_ENTRY" ]; } \
     || { [ -z "$EXPECTED_ENTRY" ]; }; then
    echo "❌ SERVED HTML DOES NOT MATCH DEPLOYED BUILD!"
    echo "   Expected entry $EXPECTED_ENTRY. Likely causes: stale index.html.br/.gz shadowing"
    echo "   (check: ls -la /var/www/frontend2/dist/index.html.*) or a concurrent manual upload"
    echo "   overwrote the dist during this deploy."
    ls -la /var/www/frontend2/dist/index.html* 2>/dev/null || true
    exit 1
  fi
  if [ -z "$SERVED_ENTRY_BR" ] && [ -z "$SERVED_ENTRY_ID" ]; then
    echo "⚠️ Could not read served HTML from local nginx (both curls empty) — skipping entry verdict"
  else
    echo "✅ Admin app serves the deployed build (br: ${SERVED_ENTRY_BR:-n/a}, identity: ${SERVED_ENTRY_ID:-n/a})"
  fi
else
  echo "⚠️ Nginx config archive not found, skipping Nginx config sync (downloads guards still run)"
fi

# ── حراس التحديث/التحميل — إجباري خارج شرط أرشيف nginx (fail-closed) ──
echo "🔎 Running downloads & auto-updater smoke tests..."
  DOWNLOADS_YML_STATUS="$(curl -ksS --max-time 15 --resolve "maxp.online:443:127.0.0.1" -o /tmp/smoke_latest.yml -w '%{http_code}' "https://maxp.online/downloads/latest.yml" 2>/dev/null || echo "000")"
  # ── APK availability probes: HEAD only ──
  # The published APK is ~713MB, so a full GET gets killed by --max-time mid-body (curl exits
  # non-zero) and the old `$(curl ... || echo "000")` appended the fallback to the already-printed
  # code -> "200000" -> false CI failure. Rules: HEAD only; the "000" fallback stays OUTSIDE the
  # command substitution; the captured value must be exactly 3 digits (anything else -> "000").
  DOWNLOAD_APK_STATUS="$(curl -ksSI --max-time 30 --resolve "maxp.online:443:127.0.0.1" -D /tmp/smoke_apk_download.hdr -o /dev/null -w '%{http_code}' "https://maxp.online/download/maxp.apk" 2>/dev/null)" || DOWNLOAD_APK_STATUS="000"
  DOWNLOADS_APK_STATUS="$(curl -ksSI --max-time 30 --resolve "maxp.online:443:127.0.0.1" -D /tmp/smoke_apk_downloads.hdr -o /dev/null -w '%{http_code}' "https://maxp.online/downloads/maxp.apk" 2>/dev/null)" || DOWNLOADS_APK_STATUS="000"
  case "$DOWNLOAD_APK_STATUS" in [0-9][0-9][0-9]) ;; *) DOWNLOAD_APK_STATUS="000" ;; esac
  case "$DOWNLOADS_APK_STATUS" in [0-9][0-9][0-9]) ;; *) DOWNLOADS_APK_STATUS="000" ;; esac
  # A 200 whose HEAD response carries no/zero Content-Length (empty or missing file) fails too.
  if [ "$DOWNLOAD_APK_STATUS" = "200" ]; then
    DOWNLOAD_APK_BYTES="$(grep -i '^content-length:' /tmp/smoke_apk_download.hdr 2>/dev/null | tail -n1 | tr -d '\r' | awk -F: '{gsub(/[[:space:]]/, "", $2); print $2}')"
    case "$DOWNLOAD_APK_BYTES" in ''|*[!0-9]*) DOWNLOAD_APK_BYTES="0" ;; esac
    [ "$DOWNLOAD_APK_BYTES" -gt 0 ] 2>/dev/null || DOWNLOAD_APK_STATUS="000"
  fi
  if [ "$DOWNLOADS_APK_STATUS" = "200" ]; then
    DOWNLOADS_APK_BYTES="$(grep -i '^content-length:' /tmp/smoke_apk_downloads.hdr 2>/dev/null | tail -n1 | tr -d '\r' | awk -F: '{gsub(/[[:space:]]/, "", $2); print $2}')"
    case "$DOWNLOADS_APK_BYTES" in ''|*[!0-9]*) DOWNLOADS_APK_BYTES="0" ;; esac
    [ "$DOWNLOADS_APK_BYTES" -gt 0 ] 2>/dev/null || DOWNLOADS_APK_STATUS="000"
  fi

  echo "   - /downloads/latest.yml status: $DOWNLOADS_YML_STATUS"
  echo "   - /download/maxp.apk status: ${DOWNLOAD_APK_STATUS:-000}"
  echo "   - /downloads/maxp.apk status: ${DOWNLOADS_APK_STATUS:-000}"

  if [ "$DOWNLOADS_YML_STATUS" != "200" ]; then
    echo "❌ Failed to fetch /downloads/latest.yml (HTTP $DOWNLOADS_YML_STATUS)"
    exit 1
  fi
  if [ "${DOWNLOAD_APK_STATUS:-000}" != "200" ] || [ "${DOWNLOADS_APK_STATUS:-000}" != "200" ]; then
    echo "❌ Failed to fetch Android APK (download: $DOWNLOAD_APK_STATUS, downloads: $DOWNLOADS_APK_STATUS)"
    exit 1
  fi
  PUBLISHED_DESKTOP_VER="$(grep -E '^version:' /tmp/smoke_latest.yml | awk '{print $2}' | tr -d '\r"')"
  echo "✅ Downloads verification OK (Published Desktop: v${PUBLISHED_DESKTOP_VER}, APK accessible)"

  # 🛡️ حارس المانيفست (fail-closed): لازم إصدار منشور صالح >= إصدار الريبو
  VERSION_RE='^[0-9]+(\.[0-9]+)*$'
  # لو الـworkflow لسه ما بيبعتش المتغير (توكن بلا workflow scope) نتخطى الحارس
  # بدل تعطيل النشر بالكامل — التفعيل ييجي مع ربط deploy.yml.
  GUARD_SKIPPED=0
  if [ -z "${EXPECTED_DESKTOP_VERSION:-}" ]; then
    GUARD_SKIPPED=1
    echo "⚠️ Desktop manifest guard SKIPPED: CI did not pass EXPECTED_DESKTOP_VERSION (workflow wiring pending). Deploy continues."
  fi
  if [ -n "${EXPECTED_DESKTOP_VERSION:-}" ] && ! printf '%s' "$EXPECTED_DESKTOP_VERSION" | grep -Eq "$VERSION_RE"; then
    echo "❌ Desktop manifest guard: EXPECTED_DESKTOP_VERSION '$EXPECTED_DESKTOP_VERSION' is not a valid numeric version"
    exit 1
  fi
  if [ -z "$PUBLISHED_DESKTOP_VER" ]; then
    echo "❌ Desktop manifest guard: could not parse a version from /downloads/latest.yml — refusing to deploy"
    exit 1
  fi
  if ! printf '%s' "$PUBLISHED_DESKTOP_VER" | grep -Eq "$VERSION_RE"; then
    echo "❌ Desktop manifest guard: published version '$PUBLISHED_DESKTOP_VER' in /downloads/latest.yml is malformed"
    exit 1
  fi
  NEWEST_VER="$(printf '%s\n%s\n' "$PUBLISHED_DESKTOP_VER" "$EXPECTED_DESKTOP_VERSION" | sort -V | tail -n1)"
  if [ "$NEWEST_VER" != "$PUBLISHED_DESKTOP_VER" ]; then
    echo "❌ Desktop manifest regression: published v$PUBLISHED_DESKTOP_VER < repo v$EXPECTED_DESKTOP_VERSION"
    echo "   /var/www/maxp-downloads/latest.yml must be republished (release-desktop workflow) before site deploys are allowed."
    exit 1
  fi
  if [ "$GUARD_SKIPPED" -eq 0 ]; then
    echo "✅ Desktop manifest guard OK: published v$PUBLISHED_DESKTOP_VER >= repo v$EXPECTED_DESKTOP_VERSION"
  else
    echo "⚠️ Desktop manifest guard NOT verified (skipped — deploy continued)."
  fi

# Clear error trap and remove rollback backup on successful deployment
trap - ERR
if [ -n "$ROLLBACK_FRONTEND_BACKUP" ] && [ -f "$ROLLBACK_FRONTEND_BACKUP" ]; then
  sudo rm -f "$ROLLBACK_FRONTEND_BACKUP" || true
fi
if [ -n "$ROLLBACK_BACKEND_DIR" ] && [ -d "$ROLLBACK_BACKEND_DIR" ]; then
  sudo rm -rf "$ROLLBACK_BACKEND_DIR" || true
fi
rm -f /tmp/maxp_deploy_expected_entry

# 🩹 self-healing (2026-12-13): قالب «تسجيل في الديمو داي» اتنشر في ميتا بزرار رابط
# ثابت {{1}} → اللينك بيرجع 404 لكل ولي أمر. لو لسه بايظ، بنعمل قالب جديد بزرار
# متغيّر (demoDayId) ونربطه لما يتعتمد. بعد الإصلاح البلوك بيتخطى نفسه (dynamic=true).
if [ -f /var/www/backend2/scripts/one-off/repair_demo_day_url_button.js ]; then
  REPAIR_DIAG="$( (cd /var/www/backend2 && node scripts/one-off/repair_demo_day_url_button.js --dry 2>/dev/null) || true )"
  echo "$REPAIR_DIAG" | grep -E '^\[REPAIR\]|^- |^  ↳' | sed 's/^/  [DIAG] /' || true
  case "$REPAIR_DIAG" in
    *'dynamic=false'*)
      echo "🩹 [REPAIR] demo-day URL button is static — repairing (non-fatal)..."
      (cd /var/www/backend2 && node scripts/one-off/repair_demo_day_url_button.js --apply --wait-bind 300) || echo "⚠️ [REPAIR] failed — deploy continues"
      ;;
    *)
      echo "✅ [REPAIR] demo-day URL buttons OK — nothing to do."
      ;;
  esac
fi

echo "✅ Deployment completed successfully with zero-downtime integrity!"
rm -rf "$DEPLOY_STAGING"