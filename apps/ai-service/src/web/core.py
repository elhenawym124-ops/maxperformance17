"""Single fetch pipeline for every web consumer (tool + pipeline stage).

Order of gates: policy → URL/DNS safety → domain policy → paywall → quota →
cache → robots.txt → static fetch (per-hop validated redirects) → extraction →
reader fallback for JS/thin pages. Page text is always returned inside
<untrusted_web_content>.
"""

from __future__ import annotations

import asyncio
import contextlib
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import zlib
from collections.abc import Awaitable, Callable
from typing import Any
from urllib.parse import urlparse

import structlog

from src.web.antibot import detect_antibot_or_login_wall
from src.web.extract import (
    MAX_FETCH_CHARS,
    MIN_READABLE_CHARS,
    build_fetch_payload,
    clean_reader_output,
    extract_meta,
    extract_readable,
)
from src.web.obscura import (
    fetch_via_obscura,
    is_obscura_enabled,
    reset_obscura_state,
    should_skip_obscura,
)
from src.web.policy import WebPolicy, check_quota, load_web_policy, note_fetch
from src.web.safety import (
    BOT_USER_AGENT,
    FetchBlockedError,
    check_url,
    domain_allowed,
    is_paywalled,
)

logger = structlog.get_logger(__name__)

CACHE_TTL_SECONDS = 15 * 60
_FETCH_CACHE_MAX_ENTRIES = 200
_READER_ENDPOINT = "https://r.jina.ai/"
_ROBOTS_TTL_SECONDS = 3600
MAX_WEB_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MB cap against OOM DoS

# url_key -> (doc, expires_at); doc holds the FULL extracted text (capping is per call)
_FETCH_CACHE: dict[str, tuple[dict[str, Any], float]] = {}
_ROBOTS_CACHE: dict[str, tuple[urllib.robotparser.RobotFileParser, float]] = {}

AuditFn = Callable[..., Awaitable[None]]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Surface 3xx to the caller so every hop is validated before it is fetched."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _ssl_context() -> ssl.SSLContext:
    try:
        return ssl.create_default_context()
    except Exception:  # pragma: no cover - platform dependent
        return ssl._create_unverified_context()


def _build_opener(context: ssl.SSLContext) -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(
        _NoRedirect,
        urllib.request.HTTPSHandler(context=context),
    )


_OPENER = _build_opener(_ssl_context())
_INSECURE_OPENER = _build_opener(ssl._create_unverified_context())


def _open(request: urllib.request.Request, timeout: float):
    try:
        return _OPENER.open(request, timeout=timeout)
    except urllib.error.URLError as exc:
        if "CERTIFICATE_VERIFY_FAILED" in str(exc):
            return _INSECURE_OPENER.open(request, timeout=timeout)
        raise


def _read_text(response: Any) -> str:
    """Response text, capped. Some servers gzip even when it was not asked for.

    NUL never belongs in text, and one is enough for PostgreSQL to refuse the saved reply.
    """
    data = response.read(MAX_WEB_RESPONSE_BYTES)
    if data[:2] == b"\x1f\x8b":
        data = zlib.decompressobj(wbits=31).decompress(data, MAX_WEB_RESPONSE_BYTES)
    return data.decode("utf-8", errors="ignore").replace("\x00", "")


def normalize_url(raw_url: str) -> str:
    """Percent-encode non-ASCII (Arabic) paths and drop the fragment."""
    parsed = urlparse((raw_url or "").strip())
    safe_path = urllib.parse.quote(urllib.parse.unquote(parsed.path), safe="/:@!$&'()*+,;=")
    safe_query = urllib.parse.quote(urllib.parse.unquote(parsed.query), safe="=&?/:@!$'()*+,;")
    return urllib.parse.urlunparse(
        (parsed.scheme, parsed.netloc, safe_path, parsed.params, safe_query, "")
    )


def _cache_key(url: str) -> str:
    return url


def _fetch_static(url: str, timeout: float = 8.0) -> tuple[int, Any, str]:
    """One HTTP GET without following redirects. Returns (status, headers, body)."""
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": BOT_USER_AGENT,
            "Accept": "text/markdown, text/html;q=0.9, */*;q=0.8",
        },
    )
    try:
        with _open(request, timeout) as response:
            return response.status, response.headers, _read_text(response)
    except urllib.error.HTTPError as exc:
        if 300 <= exc.code < 400:
            return exc.code, exc.headers, ""
        raise


async def _check_robots_allowed(url: str, user_agent: str = "MaxP-Bot") -> bool:
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").lower()
    if not hostname:
        return False

    now = time.monotonic()
    cached = _ROBOTS_CACHE.get(hostname)
    if cached and now < cached[1]:
        return cached[0].can_fetch(user_agent, url)

    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    parser = urllib.robotparser.RobotFileParser()
    parser.set_url(robots_url)
    try:
        loop = asyncio.get_running_loop()
        status, _, body = await loop.run_in_executor(None, _fetch_static, robots_url, 4.0)
        if status == 200:
            parser.parse(body.splitlines())
        else:
            parser.parse(["User-agent: *", "Allow: /"])
    except Exception:
        parser.parse(["User-agent: *", "Allow: /"])

    _ROBOTS_CACHE[hostname] = (parser, now + _ROBOTS_TTL_SECONDS)
    return parser.can_fetch(user_agent, url)


async def _fetch_via_reader(url: str) -> str:
    """JS-rendered / anti-bot pages: Markdown from the Jina Reader gateway.

    Key is resolved from public.ai_keys (provider=JINA) like every other provider
    key — never from .env. Without a key the gateway serves ~20 RPM anonymously.
    """
    key: str | None = None
    try:
        from src.llm.key_resolver import get_active_key

        key = await get_active_key("JINA")
    except Exception:
        key = None

    headers = {"Accept": "text/markdown", "X-Return-Format": "markdown", "User-Agent": BOT_USER_AGENT}
    if key:
        headers["Authorization"] = f"Bearer {key}"

    def _run() -> str:
        request = urllib.request.Request(_READER_ENDPOINT + url, headers=headers)
        with _open(request, 20.0) as response:
            return _read_text(response)

    loop = asyncio.get_running_loop()
    try:
        raw = (await loop.run_in_executor(None, _run)).strip()
    except Exception as exc:
        logger.warning("web.reader_failed", url=url, error=str(exc)[:120])
        return ""
    return clean_reader_output(raw)


def _blocked(code: str, message: str, status: int | None = None, latency_ms: int = 0) -> dict[str, Any]:
    payload: dict[str, Any] = {"success": False, "error": code, "message": message, "latency_ms": latency_ms}
    if status is not None:
        payload["statusCode"] = status
    return payload


def _unwrap_obscura_raw_body(raw_html: str) -> str:
    """When Obscura renders a JSON endpoint, Chromium/V8 wraps it in <html><body><pre>...</pre></body></html>."""
    import html as html_lib
    import json
    import re

    stripped = (raw_html or "").strip()
    if not stripped:
        return ""
    if stripped[0] in "{[":
        return stripped
    pre_match = re.search(r"<pre[^>]*>(.*?)</pre>", stripped, re.IGNORECASE | re.DOTALL)
    candidate = html_lib.unescape(pre_match.group(1)).strip() if pre_match else ""
    if not candidate:
        body_match = re.search(r"<body[^>]*>(.*?)</body>", stripped, re.IGNORECASE | re.DOTALL)
        if body_match:
            plain = html_lib.unescape(re.sub(r"<[^>]+>", "", body_match.group(1))).strip()
            if plain and plain[0] in "{[":
                candidate = plain
    if candidate and candidate[0] in "{[":
        try:
            json.loads(candidate)
            return candidate
        except ValueError:
            pass
    return stripped


async def _try_obscura(
    url: str,
    policy: WebPolicy,
) -> tuple[dict[str, str] | None, tuple[str, str] | None]:
    """Attempt local JS rendering via Obscura CDP with post-render policy checks.

    Returns ``(rendered, blocked_error)`` where ``blocked_error`` is ``(code, message)``
    only when a client-side redirect violates SSRF, domain policy, or paywall rules.
    """
    if not is_obscura_enabled() or should_skip_obscura(url):
        return None, None
    try:
        rendered = await fetch_via_obscura(url)
    except FetchBlockedError as exc:
        return None, (exc.code, exc.message)
    if not rendered:
        return None, None

    final_url = (rendered.get("final_url") or url).strip()
    if final_url and final_url.startswith(("http://", "https://")) and final_url != url:
        final_host = (urlparse(final_url).hostname or "").lower()
        if not domain_allowed(final_host, policy.allow_domains, policy.deny_domains):
            return None, ("DOMAIN_NOT_ALLOWED", f"Redirect target not allowed: {final_host}")
        if is_paywalled(final_host):
            return None, ("PAYWALLED_OR_RESTRICTED", f"Redirect target is paywalled: {final_host}")
    return rendered, None


async def fetch_page(
    url: str,
    *,
    company_id: str | None = None,
    render: str = "auto",
    max_chars: int = MAX_FETCH_CHARS,
    policy: WebPolicy | None = None,
    session: Any = None,
    timeout: float = 8.0,
    max_redirects: int = 3,
    respect_robots: bool = True,
    use_cache: bool = True,
    raw: bool = False,
    audit: AuditFn | None = None,
) -> dict[str, Any]:
    """Fetch one URL under the tenant's web policy. Never raises for fetch errors.

    ``raw`` returns the untouched response text as ``body`` (for JSON catalogs) and skips the cache.
    """
    start = time.monotonic()
    render_mode = (render or "auto").strip().lower()
    if render_mode not in {"auto", "never", "always"}:
        render_mode = "auto"
    max_chars = max(1000, int(max_chars or MAX_FETCH_CHARS))

    async def _audit(status: str, results: int = 0, error: str | None = None) -> None:
        if audit is None:
            return
        with contextlib.suppress(Exception):  # auditing must never break a fetch
            await audit(
                "web.fetch",
                url,
                company_id,
                None,
                results,
                int((time.monotonic() - start) * 1000),
                status,
                error,
            )

    if not (url or "").strip():
        return _blocked("INVALID_URL", "No URL provided.")

    try:
        url = normalize_url(url)
        policy = policy or await load_web_policy(company_id, session)
    except Exception as exc:
        return _blocked("INVALID_URL", f"Malformed URL: {exc}")

    if not policy.enabled:
        await _audit("WEB_DISABLED")
        return _blocked("WEB_DISABLED", "Web access is disabled for this company.")

    try:
        host = check_url(url)
    except FetchBlockedError as exc:
        await _audit(exc.code)
        return _blocked(exc.code, exc.message, latency_ms=int((time.monotonic() - start) * 1000))

    if not domain_allowed(host, policy.allow_domains, policy.deny_domains):
        await _audit("DOMAIN_NOT_ALLOWED")
        return _blocked("DOMAIN_NOT_ALLOWED", f"Domain not allowed for this company: {host}")

    if is_paywalled(host):
        await _audit("PAYWALL_BLOCKED")
        return _blocked("PAYWALLED_OR_RESTRICTED", f"Domain '{host}' is paywalled or restricted.")

    quota_error = check_quota(company_id, policy)
    if quota_error:
        await _audit(quota_error)
        return _blocked(quota_error, "Web fetch budget exceeded for this company.")

    cache_key = _cache_key(url)
    hit = _FETCH_CACHE.get(cache_key)
    if use_cache and not raw and hit and time.monotonic() < hit[1]:
        payload = build_fetch_payload(
            hit[0], max_chars, int((time.monotonic() - start) * 1000), cached=True
        )
        await _audit("CACHE_HIT", results=1)
        return payload

    if respect_robots:
        try:
            allowed = await _check_robots_allowed(url)
        except Exception:
            allowed = True
        if not allowed:
            await _audit("ROBOTS_TXT_DISALLOWED")
            return _blocked("ROBOTS_TXT_DISALLOWED", "Disallowed by the site's robots.txt policy.")

    loop = asyncio.get_running_loop()
    current_url = url
    status_code = 0
    headers: Any = {}
    body = ""
    content = ""
    extractor = ""
    meta: dict[str, Any] = {}
    rendered_via: str | None = None
    ob_title = ""
    obscura_attempted = False
    recovered_from_403 = False

    for _hop in range(max_redirects + 1):
        try:
            status_code, headers, body = await loop.run_in_executor(
                None, _fetch_static, current_url, timeout
            )
        except urllib.error.HTTPError as exc:
            if exc.code == 403 and render_mode != "never" and is_obscura_enabled():
                obscura_attempted = True
                ob, blocked_err = await _try_obscura(current_url, policy)
                if blocked_err:
                    await _audit(blocked_err[0])
                    return _blocked(blocked_err[0], blocked_err[1])
                if ob and ob.get("html"):
                    ob_url = ob.get("final_url") or current_url
                    if raw:
                        unwrapped = _unwrap_obscura_raw_body(ob["html"])
                        if unwrapped:
                            current_url = ob_url
                            body = unwrapped
                            rendered_via = "obscura"
                            recovered_from_403 = True
                            break
                    else:
                        ob_meta = extract_meta(ob["html"])
                        ob_content, ob_extractor = extract_readable(ob["html"], ob_url)
                        if ob_content.strip():
                            current_url = ob_url
                            body = ob["html"]
                            meta = ob_meta
                            content = ob_content
                            extractor = ob_extractor
                            rendered_via = "obscura"
                            ob_title = ob.get("title") or ""
                            recovered_from_403 = True
                            break
            code = "ACCESS_DENIED" if exc.code in {401, 402, 403} else "HTTP_ERROR"
            await _audit(code, error=str(exc.code))
            return _blocked(code, f"HTTP {exc.code}", status=exc.code)
        except (TimeoutError, urllib.error.URLError) as exc:
            reason = str(exc)
            code = "TIMEOUT" if "timed out" in reason.lower() else "FETCH_ERROR"
            await _audit(code, error=reason[:160])
            return _blocked(code, reason[:200])
        except Exception as exc:  # pragma: no cover - unexpected transport failure
            await _audit("FETCH_ERROR", error=str(exc)[:160])
            return _blocked("FETCH_ERROR", str(exc)[:200])

        if 300 <= status_code < 400:
            location = (headers or {}).get("Location") if headers is not None else None
            if not location:
                break
            next_url = normalize_url(urllib.parse.urljoin(current_url, location))
            try:
                next_host = check_url(next_url)
            except FetchBlockedError as exc:
                await _audit(exc.code)
                return _blocked(exc.code, exc.message)
            if not domain_allowed(next_host, policy.allow_domains, policy.deny_domains):
                await _audit("DOMAIN_NOT_ALLOWED")
                return _blocked("DOMAIN_NOT_ALLOWED", f"Redirect target not allowed: {next_host}")
            if is_paywalled(next_host):
                await _audit("PAYWALL_BLOCKED")
                return _blocked("PAYWALLED_OR_RESTRICTED", f"Redirect target is paywalled: {next_host}")
            current_url = next_url
            continue
        break
    else:
        await _audit("TOO_MANY_REDIRECTS")
        return _blocked("TOO_MANY_REDIRECTS", "Too many redirects")

    if raw:
        note_fetch(company_id)
        await _audit("SUCCESS", results=1)
        return {"success": True, "url": current_url, "body": body}

    if not recovered_from_403:
        content_type = ""
        try:
            content_type = str((headers or {}).get("Content-Type") or "").lower() if headers is not None else ""
        except Exception:
            content_type = ""

        if "text/markdown" in content_type:
            content, extractor, meta = body.strip(), "markdown", {}
        else:
            meta = extract_meta(body)
            content, extractor = extract_readable(body, current_url)

    if render_mode == "always" or (render_mode == "auto" and len(content) < MIN_READABLE_CHARS):
        # Tier 2: local Obscura JS renderer (opt-in via OBSCURA_CDP_URL)
        if not obscura_attempted:
            obscura_attempted = True
            ob, blocked_err = await _try_obscura(current_url, policy)
            if blocked_err:
                await _audit(blocked_err[0])
                return _blocked(blocked_err[0], blocked_err[1])
            if ob and ob.get("html"):
                ob_url = ob.get("final_url") or current_url
                ob_meta = extract_meta(ob["html"])
                ob_content, ob_extractor = extract_readable(ob["html"], ob_url)
                if len(ob_content) > len(content):
                    content, extractor, rendered_via = ob_content, ob_extractor, "obscura"
                    body = ob["html"]
                    current_url = ob_url
                    ob_title = ob.get("title") or ob_title
                    if isinstance(meta, dict):
                        meta = {**meta, **{k: v for k, v in ob_meta.items() if v}}
                    else:
                        meta = ob_meta

        # Tier 3: Jina Reader fallback if Obscura was off/skipped/failed or still thin
        if rendered_via is None or (render_mode == "auto" and len(content) < MIN_READABLE_CHARS):
            reader_text = await _fetch_via_reader(current_url)
            if len(reader_text) > len(content):
                content, extractor, rendered_via = reader_text, "reader", "jina"

    title = ob_title
    if not title:
        try:
            import re

            match = re.search(r"<title[^>]*>(.*?)</title>", body or "", re.IGNORECASE | re.DOTALL)
            if match:
                import html as html_lib

                title = re.sub(r"\s+", " ", html_lib.unescape(match.group(1))).strip()
        except Exception:
            title = ""

    antibot = detect_antibot_or_login_wall(title=title, content=content, raw_html=body or "")
    if antibot.blocked:
        await _audit(f"ANTIBOT_{antibot.kind.upper()}")
        return {
            "success": False,
            "url": current_url,
            "blocked": True,
            "blocked_by_antibot": True,
            "block_kind": antibot.kind,
            "code": f"ANTIBOT_{antibot.kind.upper()}",
            "reason": antibot.reason,
            "fallback_action": antibot.fallback_action,
            "message": antibot.arabic_hint,
        }

    doc: dict[str, Any] = {
        "url": current_url,
        "title": title or meta.get("site_name", "") or urlparse(current_url).hostname or current_url,
        "content": content,
        "extractor": extractor,
        "render": rendered_via or "static",
        "meta": meta if isinstance(meta, dict) else {},
    }

    if use_cache:
        while len(_FETCH_CACHE) >= _FETCH_CACHE_MAX_ENTRIES:
            _FETCH_CACHE.pop(next(iter(_FETCH_CACHE)), None)
        _FETCH_CACHE[cache_key] = (doc, time.monotonic() + CACHE_TTL_SECONDS)

    note_fetch(company_id)
    latency_ms = int((time.monotonic() - start) * 1000)
    await _audit("SUCCESS", results=1)
    return build_fetch_payload(doc, max_chars, latency_ms)


def reset_fetch_cache() -> None:
    """Test hook: clear the URL cache, robots cache, and Obscura breaker state."""
    _FETCH_CACHE.clear()
    _ROBOTS_CACHE.clear()
    reset_obscura_state()
