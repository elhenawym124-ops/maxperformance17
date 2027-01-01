"""Hermes-grade HMAC-SHA256 Signed Outbound Webhooks with SSRF Guard & Secret Redaction.

Allows MaxP lifecycle events (team_run_completed, approval_decided, schedule_finished,
goal_achieved) to notify external merchant systems (n8n, Make, Zapier, custom ERPs)
safely without ever blocking agent execution or leaking credentials/tokens.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import json
import time
from typing import Any
from urllib.parse import urlparse

import httpx
import structlog

from src.memory.memory_hygiene import mask_memory_secrets

logger = structlog.get_logger(__name__)

MAX_TIMEOUT_SECONDS = 30.0
DEFAULT_TIMEOUT_SECONDS = 8.0
MAX_DELIVERY_ATTEMPTS = 2
SUPPORTED_WEBHOOK_EVENTS = frozenset(
    {
        "team_run_completed",
        "approval_decided",
        "schedule_finished",
        "goal_achieved",
        "chat_muted",
    }
)

_BLOCKED_HOSTS = frozenset({"localhost", "localhost.localdomain", "0.0.0.0", "metadata.google.internal"})


def validate_webhook_url(url: str) -> tuple[bool, str | None]:
    """Validate that *url* is a public HTTP(S) target and block loopback/private/link-local SSRF targets."""
    raw = str(url or "").strip()
    if not raw:
        return False, "رابط الـ Webhook مطلوب."
    try:
        parsed = urlparse(raw)
    except Exception:
        return False, "صيغة الرابط غير صالحة."
    if parsed.scheme not in ("https", "http"):
        return False, "يجب أن يبدأ الرابط بـ https:// أو http://."
    host = (parsed.hostname or "").strip().lower()
    if not host or host in _BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        return False, "محظور الإرسال إلى عناوين داخلية أو محلية (SSRF Protection)."
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False, "محظور الإرسال إلى عناوين شبكة خاصة أو محلية (SSRF Protection)."
    except ValueError:
        pass  # domain name, not literal IP
    return True, None


def redact_webhook_payload(value: Any) -> Any:
    """Recursively scrub secrets, bearer tokens, and passwords from outbound webhook payloads."""
    if isinstance(value, str):
        return mask_memory_secrets(value)
    if isinstance(value, list):
        return [redact_webhook_payload(v) for v in value]
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            key_low = str(k).lower()
            if any(tok in key_low for tok in ("password", "secret", "api_key", "apikey", "access_token", "totp")):
                cleaned[k] = "[REDACTED]"
            else:
                cleaned[k] = redact_webhook_payload(v)
        return cleaned
    return value


def sign_webhook_body(body_bytes: bytes, secret: str, timestamp: int | None = None) -> dict[str, str]:
    """Compute Hermes-compatible HMAC-SHA256 headers over the raw UTF-8 body."""
    ts = int(timestamp if timestamp is not None else time.time())
    key = secret.encode("utf-8")
    sig_raw = hmac.new(key, body_bytes, hashlib.sha256).hexdigest()
    sig_v2 = hmac.new(key, f"{ts}.".encode("utf-8") + body_bytes, hashlib.sha256).hexdigest()
    return {
        "X-MaxP-Signature-256": f"sha256={sig_raw}",
        "X-Webhook-Timestamp": str(ts),
        "X-Webhook-Signature-V2": f"v2={sig_v2}",
    }


def verify_webhook_signature(body_bytes: bytes, secret: str, signature_header: str) -> bool:
    """Constant-time verification of `X-MaxP-Signature-256`."""
    expected = f"sha256={hmac.new(secret.encode('utf-8'), body_bytes, hashlib.sha256).hexdigest()}"
    return hmac.compare_digest(expected, str(signature_header or "").strip())


async def deliver_outbound_webhook(
    *,
    url: str,
    event: str,
    payload: dict[str, Any],
    secret: str | None = None,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Deliver one redacted, signed webhook event with bounded timeout and retry (max 2 attempts)."""
    ok_url, err = validate_webhook_url(url)
    if not ok_url:
        return {"success": False, "error": err or "INVALID_URL"}

    safe_payload = redact_webhook_payload(
        {
            "event": event,
            "timestamp": int(time.time()),
            "data": payload,
        }
    )
    body_bytes = json.dumps(safe_payload, ensure_ascii=False, default=str).encode("utf-8")
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "MaxP-Agent-Webhooks/1.0",
        "X-MaxP-Event": str(event),
    }
    if secret and secret.strip():
        headers.update(sign_webhook_body(body_bytes, secret.strip()))

    clamped_timeout = max(1.0, min(float(timeout_seconds or DEFAULT_TIMEOUT_SECONDS), MAX_TIMEOUT_SECONDS))
    last_error = ""
    own_client = client is None
    http = client or httpx.AsyncClient(timeout=clamped_timeout, follow_redirects=False)
    try:
        for attempt in range(1, MAX_DELIVERY_ATTEMPTS + 1):
            try:
                resp = await http.post(url, content=body_bytes, headers=headers)
                if 200 <= resp.status_code < 300:
                    return {"success": True, "status": resp.status_code, "attempts": attempt}
                last_error = f"HTTP {resp.status_code}"
            except Exception as exc:
                last_error = str(exc)[:180]
            if attempt < MAX_DELIVERY_ATTEMPTS:
                await asyncio.sleep(0.5 * attempt)
    finally:
        if own_client:
            await http.aclose()

    logger.warning("outbound_webhook_delivery_failed", event=event, error=last_error)
    return {"success": False, "error": last_error or "DELIVERY_FAILED", "attempts": MAX_DELIVERY_ATTEMPTS}
