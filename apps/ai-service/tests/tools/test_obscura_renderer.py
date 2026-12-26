"""Unit tests for Obscura local CDP JS renderer and fetch_page Tier-2 integration."""

from __future__ import annotations

import json
import socket
import urllib.error
from typing import Any

import pytest

from src.web import core, obscura, policy as web_policy
from src.web.safety import FetchBlockedError

SPA_SHELL = "<html><head><title>Loading...</title></head><body><div id='root'></div></body></html>"

RENDERED_STORE_HTML = """<!doctype html>
<html lang="ar">
<head>
  <title>Ellen Stores - شوزات حريمي</title>
  <meta name="description" content="أحدث تشكيلة شوزات حريمي في مصر" />
</head>
<body>
  <main>
    <h1>تشكيلة الصيف الجديدة - Ellen Stores</h1>
    <p>حذاء جلد طبيعي كعب متوسط مريح جداً للخروج والعمل متوفر بمقاسات من 37 إلى 41 بسعر 890 ج.م مع شحن سريع لكل محافظات مصر واستبدال مجاني خلال 14 يوم.</p>
    <p>شنطة كروس جلد طبيعي بألوان متعددة تناسب كل الإطلالات اليومية بسعر 650 ج.م وخصم 15% على الطلب الثاني للعملاء المسجلين.</p>
    <p>صندل صيفي مفتوح نعل طبي مريح للمشي الطويل متوفر باللون البيج والأسود والأبيض بسعر 720 ج.م شامل الضريبة.</p>
  </main>
</body>
</html>"""


@pytest.fixture(autouse=True)
def _clean_state(monkeypatch):
    core.reset_fetch_cache()
    monkeypatch.delenv("OBSCURA_CDP_URL", raising=False)
    monkeypatch.delenv("OBSCURA_SETTLE_SECONDS", raising=False)

    # Stub DNS to return a public IP so tests never touch the network
    def fake_getaddrinfo(host, port, *args, **kwargs):
        if host in {"169.254.169.254", "127.0.0.1", "localhost"}:
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (host, port or 80))]
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port or 443))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)

    async def allow_robots(url: str, user_agent: str = "MaxP-Bot") -> bool:
        return True

    async def open_policy(company_id=None, session=None):
        return web_policy.WebPolicy()

    monkeypatch.setattr(core, "_check_robots_allowed", allow_robots)
    monkeypatch.setattr(core, "load_web_policy", open_policy)
    yield
    core.reset_fetch_cache()


def test_disabled_by_default(monkeypatch):
    monkeypatch.setattr(obscura, "_get_setting", lambda attr, default: default)
    assert obscura.is_obscura_enabled() is False


def test_reads_cdp_url_from_settings_when_env_unset(monkeypatch):
    monkeypatch.delenv("OBSCURA_CDP_URL", raising=False)
    monkeypatch.setattr(
        obscura,
        "_get_setting",
        lambda attr, default: "http://127.0.0.1:9222" if attr == "obscura_cdp_url" else default,
    )
    assert obscura.is_obscura_enabled() is True
    assert obscura._get_cdp_url() == "http://127.0.0.1:9222"


def test_skip_render_domains():
    assert obscura.should_skip_obscura("https://www.amazon.eg/dp/B001") is True
    assert obscura.should_skip_obscura("https://www.noon.com/egypt-en/shoes") is True
    assert obscura.should_skip_obscura("https://m.facebook.com/somepage") is True
    assert obscura.should_skip_obscura("https://www.instagram.com/brand/") is True
    assert obscura.should_skip_obscura("https://www.tiktok.com/@brand") is True
    assert obscura.should_skip_obscura("https://ellenstores.com/shop/") is False
    assert obscura.should_skip_obscura("https://claraeg.com/") is False


def test_rewrite_ws_host_for_docker():
    rewritten = obscura._rewrite_ws_host(
        "ws://0.0.0.0:9222/devtools/browser/abc-123",
        "http://maxp-obscura:9222",
    )
    assert rewritten == "ws://maxp-obscura:9222/devtools/browser/abc-123"


@pytest.mark.asyncio
async def test_spa_uses_obscura_first_and_skips_jina(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    monkeypatch.setattr(core, "_fetch_static", lambda url, timeout=8.0: (200, {"Content-Type": "text/html"}, SPA_SHELL))

    jina_calls = {"n": 0}

    async def fake_obscura(url: str, **kwargs):
        return {
            "html": RENDERED_STORE_HTML,
            "title": "Ellen Stores - شوزات حريمي",
            "final_url": url,
        }

    async def fake_jina(url: str) -> str:
        jina_calls["n"] += 1
        return "jina fallback"

    monkeypatch.setattr(core, "fetch_via_obscura", fake_obscura)
    monkeypatch.setattr(core, "_fetch_via_reader", fake_jina)

    res = await core.fetch_page("https://spa-store.example/catalog", render="auto")

    assert res["success"] is True
    assert res["render"] == "obscura"
    assert "890" in res["content"]
    assert res["title"] == "Ellen Stores - شوزات حريمي"
    assert jina_calls["n"] == 0


@pytest.mark.asyncio
async def test_spa_falls_back_to_jina_when_obscura_fails(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    monkeypatch.setattr(core, "_fetch_static", lambda url, timeout=8.0: (200, {"Content-Type": "text/html"}, SPA_SHELL))

    async def failing_obscura(url: str, **kwargs):
        return None

    async def fake_jina(url: str) -> str:
        return "# Jina Content\n\n" + ("منتج متاح بسعر 500 جنيه مصري " * 30)

    monkeypatch.setattr(core, "fetch_via_obscura", failing_obscura)
    monkeypatch.setattr(core, "_fetch_via_reader", fake_jina)

    res = await core.fetch_page("https://spa-store.example/fallback", render="auto")

    assert res["success"] is True
    assert res["render"] == "jina"
    assert "500" in res["content"]


@pytest.mark.asyncio
async def test_static_403_recovers_via_obscura_when_enabled(monkeypatch):
    def raise_403(url: str, timeout: float = 8.0):
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)

    monkeypatch.setattr(core, "_fetch_static", raise_403)

    # 1) Disabled: preserves ACCESS_DENIED
    disabled_res = await core.fetch_page("https://ellenstores.com/shop/", render="auto")
    assert disabled_res["success"] is False
    assert disabled_res["error"] == "ACCESS_DENIED"
    assert disabled_res["statusCode"] == 403

    # 2) Enabled + render="never": still ACCESS_DENIED
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    never_res = await core.fetch_page("https://ellenstores.com/shop/", render="never")
    assert never_res["success"] is False
    assert never_res["error"] == "ACCESS_DENIED"

    # 3) Enabled + render="auto": Obscura recovers the store page
    async def fake_obscura(url: str, **kwargs):
        return {
            "html": RENDERED_STORE_HTML,
            "title": "Ellen Stores - شوزات حريمي",
            "final_url": url,
        }

    monkeypatch.setattr(core, "fetch_via_obscura", fake_obscura)
    ok_res = await core.fetch_page("https://ellenstores.com/shop/", render="auto")
    assert ok_res["success"] is True
    assert ok_res["render"] == "obscura"
    assert "Ellen Stores" in ok_res["content"]
    assert "890" in ok_res["content"]


@pytest.mark.asyncio
async def test_client_side_js_ssrf_redirect_is_blocked(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    monkeypatch.setattr(core, "_fetch_static", lambda url, timeout=8.0: (200, {"Content-Type": "text/html"}, SPA_SHELL))

    jina_calls = {"n": 0}

    async def fake_render_once(url, ws_url, **kwargs):
        return {
            "html": "<html><body>ami-id: secret-metadata</body></html>",
            "title": "metadata",
            "final_url": "http://169.254.169.254/latest/meta-data/",
        }

    async def fake_resolve(cdp_url, timeout=3.0):
        return "ws://127.0.0.1:9222"

    async def fake_jina(url: str) -> str:
        jina_calls["n"] += 1
        return "should not run"

    monkeypatch.setattr(obscura, "_resolve_ws_url", fake_resolve)
    monkeypatch.setattr(obscura, "_render_once", fake_render_once)
    monkeypatch.setattr(core, "_fetch_via_reader", fake_jina)

    res = await core.fetch_page("https://evil-spa.example/js-redirect", render="auto")

    assert res["success"] is False
    assert res["error"] == "SSRF_BLOCKED"
    assert jina_calls["n"] == 0


@pytest.mark.asyncio
async def test_client_side_redirect_to_paywalled_domain_is_blocked(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    monkeypatch.setattr(core, "_fetch_static", lambda url, timeout=8.0: (200, {"Content-Type": "text/html"}, SPA_SHELL))

    async def fake_obscura(url: str, **kwargs):
        return {
            "html": RENDERED_STORE_HTML,
            "title": "WSJ",
            "final_url": "https://www.wsj.com/articles/paid",
        }

    monkeypatch.setattr(core, "fetch_via_obscura", fake_obscura)

    res = await core.fetch_page("https://redirector.example/out", render="auto")
    assert res["success"] is False
    assert res["error"] == "PAYWALLED_OR_RESTRICTED"


@pytest.mark.asyncio
async def test_circuit_breaker_opens_after_three_failures(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    attempts = {"n": 0}

    async def fake_resolve(cdp_url, timeout=3.0):
        return "ws://127.0.0.1:9222"

    async def boom(url, ws_url, **kwargs):
        attempts["n"] += 1
        raise ConnectionRefusedError("obscura down")

    monkeypatch.setattr(obscura, "_resolve_ws_url", fake_resolve)
    monkeypatch.setattr(obscura, "_render_once", boom)

    for _ in range(3):
        assert await obscura.fetch_via_obscura("https://shop.example/a") is None

    assert obscura.is_circuit_open() is True
    assert attempts["n"] == 3

    # 4th call must short-circuit without touching _render_once
    assert await obscura.fetch_via_obscura("https://shop.example/b") is None
    assert attempts["n"] == 3


class _FakeCDPWebSocket:
    """In-memory mock WebSocket implementing minimal CDP responses."""

    def __init__(self, *, fail_eval: bool = False) -> None:
        self.methods: list[str] = []
        self._queue: list[str] = []
        self._fail_eval = fail_eval

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def send(self, raw: str) -> None:
        msg = json.loads(raw)
        method = msg["method"]
        req_id = msg["id"]
        self.methods.append(method)

        if method == "Target.createBrowserContext":
            self._queue.append(json.dumps({"id": req_id, "result": {"browserContextId": "ctx-1"}}))
        elif method == "Target.createTarget":
            self._queue.append(json.dumps({"id": req_id, "result": {"targetId": "tgt-1"}}))
        elif method == "Target.attachToTarget":
            self._queue.append(json.dumps({"id": req_id, "result": {"sessionId": "sess-1"}}))
        elif method == "Page.enable":
            self._queue.append(json.dumps({"id": req_id, "result": {}}))
        elif method == "Page.navigate":
            self._queue.append(json.dumps({"id": req_id, "result": {"frameId": "f-1"}}))
            self._queue.append(json.dumps({"method": "Page.loadEventFired", "sessionId": "sess-1"}))
        elif method == "Runtime.evaluate":
            if self._fail_eval:
                self._queue.append(
                    json.dumps({"id": req_id, "error": {"code": -32000, "message": "eval failed"}})
                )
            else:
                val = json.dumps(
                    {
                        "html": RENDERED_STORE_HTML,
                        "title": "Ellen Stores - شوزات حريمي",
                        "url": "https://ellenstores.com/shop/",
                    }
                )
                self._queue.append(
                    json.dumps({"id": req_id, "result": {"result": {"type": "string", "value": val}}})
                )
        elif method in {"Target.closeTarget", "Target.disposeBrowserContext"}:
            self._queue.append(json.dumps({"id": req_id, "result": {}}))

    async def recv(self) -> str:
        return self._queue.pop(0)


@pytest.mark.asyncio
async def test_cdp_always_disposes_context_and_closes_target(monkeypatch):
    fake_ws = _FakeCDPWebSocket()
    monkeypatch.setattr(obscura.websockets, "connect", lambda *a, **kw: fake_ws)

    res = await obscura._render_once(
        "https://ellenstores.com/shop/",
        "ws://127.0.0.1:9222",
        timeout=5.0,
        settle_seconds=0.0,
    )

    assert "Ellen Stores" in res["html"]
    assert res["title"] == "Ellen Stores - شوزات حريمي"
    assert "Target.createBrowserContext" in fake_ws.methods
    assert "Target.closeTarget" in fake_ws.methods
    assert "Target.disposeBrowserContext" in fake_ws.methods

    # Even when Runtime.evaluate fails, cleanup MUST still run
    failing_ws = _FakeCDPWebSocket(fail_eval=True)
    monkeypatch.setattr(obscura.websockets, "connect", lambda *a, **kw: failing_ws)

    with pytest.raises(obscura._CDPError):
        await obscura._render_once(
            "https://ellenstores.com/shop/",
            "ws://127.0.0.1:9222",
            timeout=5.0,
            settle_seconds=0.0,
        )

    assert "Target.closeTarget" in failing_ws.methods
    assert "Target.disposeBrowserContext" in failing_ws.methods


@pytest.mark.asyncio
async def test_raw_403_unwraps_woocommerce_json_via_obscura(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")

    def raise_403(url: str, timeout: float = 8.0):
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)

    woo_json = json.dumps([{"id": 1, "name": "كوتشي كاجوال", "prices": {"price": "119900", "currency_code": "EGP", "currency_minor_unit": 2}}])

    async def fake_obscura(url: str, **kwargs):
        return {
            "html": f"<html><head></head><body><pre>{woo_json}</pre></body></html>",
            "title": "",
            "final_url": url,
        }

    monkeypatch.setattr(core, "_fetch_static", raise_403)
    monkeypatch.setattr(core, "fetch_via_obscura", fake_obscura)

    res = await core.fetch_page("https://ellenstores.com/wp-json/wc/store/v1/products", raw=True)

    assert res["success"] is True
    parsed = json.loads(res["body"])
    assert len(parsed) == 1
    assert parsed[0]["name"] == "كوتشي كاجوال"


def test_woocommerce_arabic_screen_reader_prices_skip_original_and_keep_title():
    from src.tools.definitions.competitor_store import _extract_text_packages

    content = (
        "## حذاء جلد طبيعي كعب 5 سم Code 418\n"
        "[مشطوب: 1,399 جنيه ] السعر الأصلي هو: 1,399 جنيه. 1,199 جنيه السعر الحالي هو: 1,199 جنيه.\n"
    )
    items = _extract_text_packages(content, "https://ellenstores.com/shop/")
    assert len(items) == 1
    assert items[0]["price"] == 1199.0
    assert items[0]["currency"] == "EGP"
    assert "Code 418" in items[0]["name"]
    assert "السعر الأصلي" not in items[0]["name"]
    assert "السعر الحالي" not in items[0]["name"]


@pytest.mark.asyncio
async def test_obscura_forwards_optional_platform_proxy_url(monkeypatch):
    monkeypatch.setenv("OBSCURA_CDP_URL", "http://127.0.0.1:9222")
    monkeypatch.setenv("OBSCURA_PROXY_URL", "http://eg-proxy.example:8080")

    captured: dict[str, Any] = {}

    async def fake_resolve(cdp_url, timeout=3.0):
        return "ws://127.0.0.1:9222"

    async def fake_render(url, ws_url, **kwargs):
        captured.update(kwargs)
        return {"html": RENDERED_STORE_HTML, "title": "Ellen", "final_url": url}

    monkeypatch.setattr(obscura, "_resolve_ws_url", fake_resolve)
    monkeypatch.setattr(obscura, "_render_once", fake_render)

    res = await obscura.fetch_via_obscura("https://ellenstores.com/shop/")
    assert res is not None
    assert captured["proxy_url"] == "http://eg-proxy.example:8080"


