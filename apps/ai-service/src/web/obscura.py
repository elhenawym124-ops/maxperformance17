"""Lightweight async CDP client for Obscura (self-hosted local JS renderer).

Design goals (strictly zero new Python dependencies — uses installed httpx + websockets):
- Opt-in via ``OBSCURA_CDP_URL`` (e.g. ``http://127.0.0.1:9222`` or ``ws://maxp-obscura:9222``).
  When unset, ``is_obscura_enabled()`` returns False with zero overhead.
- Ephemeral per-request ``BrowserContext`` (``Target.createBrowserContext`` /
  ``Target.disposeBrowserContext``) + guaranteed ``Target.closeTarget`` in ``finally``
  so cookies/localStorage never leak across tenants and no zombie tabs accumulate.
- Concurrency cap (``OBSCURA_MAX_CONCURRENCY``, default 3), strict per-page timeout
  (``OBSCURA_TIMEOUT_SECONDS``, default 12s), and a 3-failure / 5-minute circuit breaker.
- Fast skip list for CAPTCHA/login-walled domains where local headless rendering wastes
  resources (Amazon, Noon, Jumia, Facebook, Instagram, TikTok, Talabat, Vezeeta).
- Post-render SSRF validation: if client-side JS redirects to a private/metadata IP,
  ``FetchBlockedError`` is raised immediately and the HTML is discarded.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import time
from typing import Any
from urllib.parse import urlparse

import httpx
import structlog
import websockets

from src.web.safety import FetchBlockedError, check_url

logger = structlog.get_logger(__name__)

# Cap rendered HTML size to match static fetch memory protection.
MAX_OBSCURA_HTML_BYTES = 2 * 1024 * 1024

# Domains gated by login walls or aggressive anti-bot CAPTCHAs where local JS
# rendering adds latency without yielding useful content.
SKIP_RENDER_DOMAINS: tuple[str, ...] = (
    "amazon.eg",
    "amazon.com",
    "amazon.ae",
    "amazon.sa",
    "noon.com",
    "jumia.com.eg",
    "jumia.com",
    "facebook.com",
    "fb.com",
    "m.facebook.com",
    "instagram.com",
    "tiktok.com",
    "talabat.com",
    "vezeeta.com",
    "linkedin.com",
)

# Circuit breaker parameters
_FAILURE_THRESHOLD = 3
_COOLDOWN_SECONDS = 300.0  # 5 minutes

_consecutive_failures = 0
_circuit_open_until = 0.0
_semaphore: asyncio.Semaphore | None = None
_semaphore_limit: int = 0

# JS snippet evaluated after page load to capture DOM + final URL safely.
_EXTRACT_DOM_JS = """(() => {
  try {
    const html = document.documentElement ? document.documentElement.outerHTML : "";
    return JSON.stringify({
      html: html.slice(0, 2097152),
      title: document.title || "",
      url: window.location ? window.location.href : ""
    });
  } catch (e) {
    return JSON.stringify({ html: "", title: "", url: "" });
  }
})()"""


def _get_setting(attr: str, default: Any) -> Any:
    """Read optional Obscura setting from Pydantic Settings (.env) without failing in unit tests."""
    try:
        from src.config import get_settings

        val = getattr(get_settings(), attr, None)
        return default if val is None else val
    except Exception:
        return default


def _get_cdp_url() -> str:
    raw = os.environ.get("OBSCURA_CDP_URL")
    if raw is None:
        raw = _get_setting("obscura_cdp_url", "")
    return str(raw or "").strip().rstrip("/")


def is_obscura_enabled() -> bool:
    """Return True when OBSCURA_CDP_URL is configured (process env or .env settings)."""
    return bool(_get_cdp_url())


def _get_max_concurrency() -> int:
    raw = os.environ.get("OBSCURA_MAX_CONCURRENCY")
    if raw is None:
        raw = _get_setting("obscura_max_concurrency", 3)
    try:
        val = int(raw)
        return max(1, min(val, 16))
    except (TypeError, ValueError):
        return 3


def _get_default_timeout() -> float:
    raw = os.environ.get("OBSCURA_TIMEOUT_SECONDS")
    if raw is None:
        raw = _get_setting("obscura_timeout_seconds", 12.0)
    try:
        val = float(raw)
        return max(3.0, min(val, 45.0))
    except (TypeError, ValueError):
        return 12.0


def _get_settle_seconds() -> float:
    raw = os.environ.get("OBSCURA_SETTLE_SECONDS")
    if raw is None:
        raw = _get_setting("obscura_settle_seconds", 0.6)
    try:
        val = float(raw)
        return max(0.0, min(val, 5.0))
    except (TypeError, ValueError):
        return 0.6


def _get_default_proxy_url() -> str | None:
    raw = os.environ.get("OBSCURA_PROXY_URL")
    if raw is None:
        raw = _get_setting("obscura_proxy_url", None)
    val = str(raw or "").strip()
    return val or None


def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore, _semaphore_limit
    limit = _get_max_concurrency()
    if _semaphore is None or _semaphore_limit != limit:
        _semaphore = asyncio.Semaphore(limit)
        _semaphore_limit = limit
    return _semaphore


def should_skip_obscura(url: str) -> bool:
    """Return True if URL belongs to a login/CAPTCHA-walled platform."""
    host = (urlparse(url).hostname or "").lower().rstrip(".")
    if not host:
        return True
    return any(host == d or host.endswith("." + d) for d in SKIP_RENDER_DOMAINS)


def is_circuit_open() -> bool:
    """Return True while the Obscura circuit breaker is cooling down."""
    return time.monotonic() < _circuit_open_until


def _record_success() -> None:
    global _consecutive_failures, _circuit_open_until
    _consecutive_failures = 0
    _circuit_open_until = 0.0


def _record_failure(reason: str) -> None:
    global _consecutive_failures, _circuit_open_until
    _consecutive_failures += 1
    if _consecutive_failures >= _FAILURE_THRESHOLD:
        _circuit_open_until = time.monotonic() + _COOLDOWN_SECONDS
        logger.warning(
            "web.obscura_circuit_opened",
            failures=_consecutive_failures,
            cooldown_seconds=int(_COOLDOWN_SECONDS),
            reason=reason[:160],
        )


def reset_obscura_state() -> None:
    """Test hook: reset circuit breaker and concurrency semaphore."""
    global _consecutive_failures, _circuit_open_until, _semaphore, _semaphore_limit
    _consecutive_failures = 0
    _circuit_open_until = 0.0
    _semaphore = None
    _semaphore_limit = 0


def _rewrite_ws_host(ws_url: str, base_http_url: str) -> str:
    """If CDP server advertises 0.0.0.0/localhost inside Docker, keep caller's host:port."""
    ws_parsed = urlparse(ws_url)
    base_parsed = urlparse(base_http_url)
    if ws_parsed.hostname in {"0.0.0.0", "127.0.0.1", "localhost"} and base_parsed.netloc:
        scheme = "wss" if base_parsed.scheme == "https" else "ws"
        path = ws_parsed.path or ""
        query = f"?{ws_parsed.query}" if ws_parsed.query else ""
        return f"{scheme}://{base_parsed.netloc}{path}{query}"
    return ws_url


async def _resolve_ws_url(cdp_url: str, timeout: float = 3.0) -> str:
    """Resolve an http(s):// CDP endpoint to its WebSocket debugger URL."""
    if cdp_url.startswith(("ws://", "wss://")):
        return cdp_url

    version_url = f"{cdp_url}/json/version"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.get(version_url)
            if resp.status_code == 200:
                data = resp.json()
                ws = (data.get("webSocketDebuggerUrl") or "").strip()
                if ws:
                    return _rewrite_ws_host(ws, cdp_url)
    except Exception as exc:
        logger.debug("web.obscura_version_probe_failed", url=version_url, error=str(exc)[:120])

    # Fallback: direct ws(s):// connection to the configured host/port
    if cdp_url.startswith("https://"):
        return "wss://" + cdp_url[len("https://") :]
    if cdp_url.startswith("http://"):
        return "ws://" + cdp_url[len("http://") :]
    return cdp_url


class _CDPSession:
    """Minimal JSON-RPC over WebSocket client for one CDP connection."""

    def __init__(self, ws: Any) -> None:
        self._ws = ws
        self._msg_id = 0
        self._events: list[dict[str, Any]] = []

    async def send(
        self,
        method: str,
        params: dict[str, Any] | None = None,
        *,
        session_id: str | None = None,
        timeout: float = 8.0,
    ) -> dict[str, Any]:
        self._msg_id += 1
        req_id = self._msg_id
        payload: dict[str, Any] = {"id": req_id, "method": method}
        if params:
            payload["params"] = params
        if session_id:
            payload["sessionId"] = session_id

        await self._ws.send(json.dumps(payload))
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(f"CDP timeout waiting for {method}")
            raw = await asyncio.wait_for(self._ws.recv(), timeout=remaining)
            msg = json.loads(raw)
            if msg.get("id") == req_id:
                if "error" in msg:
                    err = msg["error"]
                    code = err.get("code") if isinstance(err, dict) else None
                    message = err.get("message") if isinstance(err, dict) else str(err)
                    raise _CDPError(method, code, str(message))
                return msg.get("result") or {}
            # Buffer events (e.g. Page.loadEventFired) for wait_for_event
            if "method" in msg:
                self._events.append(msg)

    async def wait_for_event(
        self,
        event_names: set[str],
        *,
        session_id: str | None = None,
        timeout: float = 8.0,
    ) -> dict[str, Any] | None:
        # Check already-buffered events first
        for idx, ev in enumerate(self._events):
            if ev.get("method") in event_names and (
                session_id is None or ev.get("sessionId") in {None, session_id}
            ):
                return self._events.pop(idx)

        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return None
            try:
                raw = await asyncio.wait_for(self._ws.recv(), timeout=remaining)
            except TimeoutError:
                return None
            msg = json.loads(raw)
            if msg.get("method") in event_names and (
                session_id is None or msg.get("sessionId") in {None, session_id}
            ):
                return msg
            if "method" in msg:
                self._events.append(msg)


class _CDPError(Exception):
    def __init__(self, method: str, code: int | None, message: str) -> None:
        super().__init__(f"CDP {method} failed ({code}): {message}")
        self.method = method
        self.code = code
        self.message = message


async def _render_once(
    url: str,
    ws_url: str,
    *,
    timeout: float,
    settle_seconds: float,
    proxy_url: str | None = None,
) -> dict[str, str]:
    """Open an isolated target, navigate to url, wait for load + settle, and return DOM."""
    deadline = time.monotonic() + timeout

    def _left(cap: float = 5.0) -> float:
        return max(0.5, min(cap, deadline - time.monotonic()))

    async with websockets.connect(
        ws_url,
        open_timeout=min(4.0, timeout),
        close_timeout=2.0,
        max_size=MAX_OBSCURA_HTML_BYTES + 512 * 1024,
    ) as ws:
        cdp = _CDPSession(ws)
        browser_context_id: str | None = None
        target_id: str | None = None
        session_id: str | None = None

        try:
            ctx_params: dict[str, Any] = {"disposeOnDetach": True}
            if proxy_url:
                ctx_params["proxyServer"] = proxy_url
            try:
                ctx_res = await cdp.send("Target.createBrowserContext", ctx_params, timeout=_left(3.0))
                browser_context_id = ctx_res.get("browserContextId")
            except _CDPError as exc:
                # Lightweight CDP engines without multi-context support can still
                # run isolated targets unless a per-context proxy was explicitly required.
                if proxy_url:
                    raise
                logger.debug("web.obscura_no_browser_context", error=exc.message[:120])

            create_params: dict[str, Any] = {"url": "about:blank"}
            if browser_context_id:
                create_params["browserContextId"] = browser_context_id

            target_res = await cdp.send("Target.createTarget", create_params, timeout=_left(3.0))
            target_id = target_res.get("targetId")
            if not target_id:
                raise RuntimeError("CDP Target.createTarget returned no targetId")

            attach_res = await cdp.send(
                "Target.attachToTarget",
                {"targetId": target_id, "flatten": True},
                timeout=_left(3.0),
            )
            session_id = attach_res.get("sessionId")

            with contextlib.suppress(_CDPError):
                await cdp.send("Page.enable", session_id=session_id, timeout=_left(2.0))

            await cdp.send("Page.navigate", {"url": url}, session_id=session_id, timeout=_left(6.0))

            # Wait for load event (or fall through on timeout and grab whatever rendered)
            nav_budget = max(1.0, deadline - time.monotonic() - settle_seconds - 1.5)
            await cdp.wait_for_event(
                {"Page.loadEventFired", "Page.frameStoppedLoading"},
                session_id=session_id,
                timeout=nav_budget,
            )

            # Brief settle window for React/Next/Vue hydration after loadEventFired
            if settle_seconds > 0 and (deadline - time.monotonic()) > (settle_seconds + 1.0):
                await asyncio.sleep(settle_seconds)

            eval_res = await cdp.send(
                "Runtime.evaluate",
                {
                    "expression": _EXTRACT_DOM_JS,
                    "returnByValue": True,
                    "awaitPromise": False,
                },
                session_id=session_id,
                timeout=_left(3.0),
            )
            raw_val = (eval_res.get("result") or {}).get("value")
            parsed: dict[str, Any] = {}
            if isinstance(raw_val, str) and raw_val.strip():
                with contextlib.suppress(json.JSONDecodeError):
                    parsed = json.loads(raw_val)

            html_str = str(parsed.get("html") or "").replace("\x00", "")
            if len(html_str.encode("utf-8", errors="ignore")) > MAX_OBSCURA_HTML_BYTES:
                html_str = html_str[:MAX_OBSCURA_HTML_BYTES]
            return {
                "html": html_str,
                "title": str(parsed.get("title") or "").replace("\x00", "").strip(),
                "final_url": str(parsed.get("url") or url).strip(),
            }
        finally:
            if target_id:
                with contextlib.suppress(Exception):
                    await cdp.send("Target.closeTarget", {"targetId": target_id}, timeout=1.5)
            if browser_context_id:
                with contextlib.suppress(Exception):
                    await cdp.send(
                        "Target.disposeBrowserContext",
                        {"browserContextId": browser_context_id},
                        timeout=1.5,
                    )


async def fetch_via_obscura(
    url: str,
    *,
    timeout: float | None = None,
    proxy_url: str | None = None,
) -> dict[str, str] | None:
    """Render ``url`` via local Obscura CDP and return ``{html, title, final_url}`` or None.

    Raises ``FetchBlockedError`` ONLY if the initial URL or post-render client-side
    redirect resolves to a private/SSRF target. All transport/CDP/timeout failures
    return None so ``fetch_page`` can cleanly fall back to Jina Reader.
    """
    cdp_url = _get_cdp_url()
    if not cdp_url:
        return None

    if should_skip_obscura(url):
        logger.debug("web.obscura_domain_skipped", url=url)
        return None

    if is_circuit_open():
        logger.debug("web.obscura_circuit_open", url=url)
        return None

    # Pre-flight SSRF check before handing the URL to the browser engine
    check_url(url)

    effective_timeout = timeout if timeout is not None else _get_default_timeout()
    effective_proxy = proxy_url if proxy_url is not None else _get_default_proxy_url()
    settle_seconds = _get_settle_seconds()
    sem = _get_semaphore()

    try:
        async with sem:
            ws_url = await _resolve_ws_url(cdp_url, timeout=min(3.0, effective_timeout))
            result = await asyncio.wait_for(
                _render_once(
                    url,
                    ws_url,
                    timeout=effective_timeout,
                    settle_seconds=settle_seconds,
                    proxy_url=effective_proxy,
                ),
                timeout=effective_timeout + 2.0,
            )
    except FetchBlockedError:
        raise
    except Exception as exc:
        _record_failure(str(exc))
        logger.warning("web.obscura_render_failed", url=url, error=str(exc)[:160])
        return None

    # Post-render SSRF validation: catch client-side JS redirects to private IPs
    final_url = (result.get("final_url") or "").strip()
    if final_url and final_url.startswith(("http://", "https://")) and final_url != url:
        check_url(final_url)

    if not (result.get("html") or "").strip():
        _record_failure("empty_html")
        return None

    _record_success()
    return result
