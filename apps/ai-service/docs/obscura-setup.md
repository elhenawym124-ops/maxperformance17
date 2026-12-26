# Obscura Local JS Renderer — MaxP Setup Guide

MaxP's single web fetch pipeline (`src/web/core.py:fetch_page`) supports a 3-tier strategy:

1. **Tier 1 — Fast Static HTTP:** Direct HTML/JSON/Markdown fetch (zero browser overhead).
2. **Tier 2 — Obscura Local CDP (`OBSCURA_CDP_URL`, opt-in):** Lightweight Rust/V8 headless engine (~30 MB RAM) used automatically when:
   - A page returns thin SPA HTML (`< 400` readable chars) under `render="auto"` (e.g. React/Next.js/Vue stores),
   - A caller explicitly sets `render="always"`, or
   - Static HTTP receives `403` (`ACCESS_DENIED`, e.g. WooCommerce bot-UA filters like `ellenstores.com`) under `raw=False` and `render != "never"`.
3. **Tier 3 — Jina Reader Fallback:** Automatic fallback whenever Obscura is disabled, skipped, circuit-open, or produces thinner content.

When `OBSCURA_CDP_URL` is unset (the default), Obscura is completely disabled with zero overhead.

---

## Built-in Safety & Reliability Guards (`src/web/obscura.py`)

- **Ephemeral per-request context:** Creates and disposes a fresh `BrowserContext` + closes the `Target` in `finally` on every request (no cross-tenant cookie/storage leaks, no zombie tabs).
- **Pre-flight + Post-render SSRF validation:** Blocks private/loopback/metadata IPs both before navigation AND after client-side JS redirects (`window.location = "http://169.254.169.254/..."`).
- **Concurrency & Timeout Caps:** Bounded by `asyncio.Semaphore` (default `3`) and strict per-page timeout (default `12s`).
- **Circuit Breaker:** Opens for 5 minutes after 3 consecutive Obscura failures so requests fall back immediately to Jina without waiting.
- **Fast Skip List:** Skips CAPTCHA/login-walled domains (`amazon.*`, `noon.com`, `jumia.*`, `facebook.com`, `instagram.com`, `tiktok.com`, `talabat.com`, `vezeeta.com`, `linkedin.com`).

---

## Activation on Hostinger VPS

### Option A — Native Hardened `systemd` Service (Recommended when Docker is not installed)

Obscura ships as a self-contained Rust binary (`obscura-x86_64-linux-no-render-stealth.tar.gz`, ~47 MB, ~13 MB idle RAM) with built-in SSRF blocking, `file://` blocking, and automatic worker RSS recycling (`--worker-max-rss 256`).

```bash
# Installed in /opt/obscura, running as unprivileged user `obscura` on 127.0.0.1:9222
systemctl status obscura.service
curl -s http://127.0.0.1:9222/json/version
```

Enable in `/var/www/ai-service/.env` (loaded via Pydantic `Settings` and preserved across deploys by `scripts/deploy-remote.sh`):

```env
OBSCURA_CDP_URL=http://127.0.0.1:9222
```

Then restart `maxp-ai-service` and `maxp-ai-worker`:

```bash
pm2 restart maxp-ai-service maxp-ai-worker --update-env
```

### Option B — Isolated Docker Container (2 Steps)

#### Step 1 — Start the Isolated Obscura Container

```bash
cd /path/to/maxp-platform
docker compose -f apps/ai-service/docker-compose.obscura.yml up -d
```

Verify it is listening on loopback only:

```bash
curl -s http://127.0.0.1:9222/json/version
```

### Step 2 — Enable in `apps/ai-service/.env` and Restart `ai-service`

- **If `ai-service` runs directly on the host (PM2 / systemd / host network):**
  ```env
  OBSCURA_CDP_URL=http://127.0.0.1:9222
  ```

- **If `maxp-ai-service` runs inside Docker (`docker-compose.prod.yml`):**
  Attach `maxp-ai-service` to the isolated bridge network (keeps `maxp-obscura` isolated from Postgres/Redis):
  ```bash
  docker network connect maxp-obscura-isolated maxp-ai-service
  ```
  And set in `apps/ai-service/.env`:
  ```env
  OBSCURA_CDP_URL=http://maxp-obscura:9222
  ```

Then restart `ai-service`.

---

## Optional Tuning Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `OBSCURA_CDP_URL` | *(empty = disabled)* | CDP HTTP or WS endpoint (`http://127.0.0.1:9222` or `ws://maxp-obscura:9222`) |
| `OBSCURA_MAX_CONCURRENCY` | `3` | Max simultaneous pages rendered (`1..16`) |
| `OBSCURA_TIMEOUT_SECONDS` | `12` | Hard timeout per page in seconds (`3..45`) |
| `OBSCURA_SETTLE_SECONDS` | `0.6` | Post-`loadEventFired` wait for SPA hydration (`0..5`) |

---

## Instant Rollback

Remove or unset `OBSCURA_CDP_URL` in `apps/ai-service/.env` and restart `ai-service` (and optionally `docker compose -f apps/ai-service/docker-compose.obscura.yml down`). MaxP immediately reverts to Static HTTP + Jina Reader with zero code changes.
