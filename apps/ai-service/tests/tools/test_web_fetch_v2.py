"""Shared web fetch — safety gates, policy, extraction, caching.

No network: the three transport seams (`_fetch_static`, `_fetch_via_reader`,
`_check_robots_allowed`) plus the DNS resolver are monkeypatched.
"""

from __future__ import annotations

import socket

import pytest

from src.tools.definitions import web
from src.web import core
from src.web import policy as web_policy
from src.web.extract import MAX_FETCH_CHARS


class _FakeResponse:
    def __init__(self, body: str, status: int = 200, headers: dict[str, str] | None = None) -> None:
        self._body = body.encode("utf-8")
        self.status = status
        self.headers = headers or {"Content-Type": "text/html; charset=utf-8"}

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *exc: object) -> None:
        return None


RICH_PAGE = """
<html><head><title>سياسة الاستبدال &amp; الإرجاع</title>
<meta name="description" content="كل ما يخص الاستبدال">
<script type="application/ld+json">{"@type": "FAQPage", "name": "returns"}</script>
</head><body>
<nav>الرئيسية | المنتجات | تواصل</nav>
<article>
<h1>سياسة الاستبدال</h1>
<p>يمكن للعميل استبدال المنتج خلال 14 يومًا من الاستلام.</p>
<p>يشترط وجود الفاتورة الأصلية وباقي الملصقات على المنتج.</p>
<h2>الاستثناءات</h2>
<ul><li>المنتجات المخصصة</li><li>منتجات العناية الشخصية</li></ul>
</article>
<script>alert('injected')</script>
<footer>جميع الحقوق محفوظة</footer>
</body></html>
"""

SPA_SHELL = '<html><head><title>متجر</title></head><body><div id="root"></div></body></html>'


def _public_dns(monkeypatch) -> None:
    def fake_getaddrinfo(host, port, *args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port or 443))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)


@pytest.fixture(autouse=True)
def _clean_state(monkeypatch):
    core.reset_fetch_cache()
    web_policy.reset_web_limits()
    _public_dns(monkeypatch)

    async def _policy(company_id=None, session=None):
        return web_policy.WebPolicy()

    monkeypatch.setattr(core, "load_web_policy", _policy)
    monkeypatch.setattr(core, "check_quota", lambda company_id, policy: None)

    async def _robots(url: str, user_agent: str = "MaxP-Bot") -> bool:
        return True

    async def _no_audit(*args, **kwargs) -> None:
        return None

    monkeypatch.setattr(core, "_check_robots_allowed", _robots)
    monkeypatch.setattr(web, "_log_audit_call", _no_audit)
    yield
    core.reset_fetch_cache()
    web_policy.reset_web_limits()


def _serve(monkeypatch, body: str, status: int = 200, headers: dict[str, str] | None = None) -> dict[str, int]:
    calls = {"static": 0}

    def fake_static(url: str, timeout: float = 8.0):
        calls["static"] += 1
        return status, headers or {"Content-Type": "text/html; charset=utf-8"}, body

    monkeypatch.setattr(core, "_fetch_static", fake_static)
    return calls


@pytest.mark.asyncio
async def test_extracts_markdown_structure_meta_and_wraps_untrusted(monkeypatch):
    _serve(monkeypatch, RICH_PAGE)

    result = await web.web_fetch(web.WebFetchInput(url="https://shop.example/returns", render="never"))

    assert result["success"] is True
    assert result["untrusted"] is True
    assert result["render"] == "static"
    assert result["title"].startswith("سياسة الاستبدال")

    content = result["content"]
    assert content.startswith('<untrusted_web_content url="https://shop.example/returns">')
    assert content.rstrip().endswith("</untrusted_web_content>")
    assert "# سياسة الاستبدال" in content
    assert "## الاستثناءات" in content
    assert "- المنتجات المخصصة" in content
    assert content.count("\n") >= 4
    assert "alert('injected')" not in content
    assert "الرئيسية | المنتجات" not in content
    assert "&amp;" not in content
    assert result["meta"]["description"] == "كل ما يخص الاستبدال"
    assert "FAQPage" in result["meta"]["jsonld_types"]


def test_crossed_out_prices_are_marked_in_the_text():
    from src.web.extract import html_to_markdown_text

    text = html_to_markdown_text(
        "<h3>اونلاين</h3><h3>وجهاً لوجه</h3>"
        '<h3 class="text-lg text-gray-500 line-through me-2">EGP 1125</h3><h3 class="text-lg">EGP 900</h3>'
        "<p><del><span><bdi>300 ج</bdi></span></del> <ins>250 ج</ins></p>"
        '<div style="text-decoration:line-through"><div>2,250</div> جنيه</div><div>1,800 جنيه</div>'
        '<a class="hover:line-through">عرض 5</a><s>نفدت</s><span>خصم 10%</span>'
    )
    assert "[مشطوب: EGP 1125]" in text and "[مشطوب: EGP 900" not in text
    assert "300 ج" in text.split("[مشطوب:")[2].split("]")[0]
    marked = text.split("[مشطوب:")[3].split("]")[0]
    assert "2,250" in marked and "جنيه" in marked and "1,800" not in marked
    assert text.count("مشطوب") == 3


@pytest.mark.asyncio
async def test_reader_fallback_only_when_static_page_is_thin(monkeypatch):
    _serve(monkeypatch, SPA_SHELL)

    async def fake_reader(url: str) -> str:
        return "# منتج\n\n" + ("وصف المنتج بالتفصيل. " * 40)

    monkeypatch.setattr(core, "_fetch_via_reader", fake_reader)

    result = await web.web_fetch(web.WebFetchInput(url="https://app.example/p/1"))

    assert result["render"] == "jina"
    assert result["extractor"] == "reader"
    assert "وصف المنتج بالتفصيل" in result["content"]


@pytest.mark.asyncio
async def test_render_never_skips_reader(monkeypatch):
    _serve(monkeypatch, SPA_SHELL)
    called = {"n": 0}

    async def fake_reader(url: str) -> str:
        called["n"] += 1
        return "reader text"

    monkeypatch.setattr(core, "_fetch_via_reader", fake_reader)

    result = await web.web_fetch(web.WebFetchInput(url="https://app.example/p/2", render="never"))

    assert result["render"] == "static"
    assert called["n"] == 0


@pytest.mark.asyncio
async def test_second_call_is_served_from_cache(monkeypatch):
    calls = _serve(monkeypatch, RICH_PAGE)
    url = "https://shop.example/cache-me"

    first = await web.web_fetch(web.WebFetchInput(url=url, render="never"))
    second = await web.web_fetch(web.WebFetchInput(url=url, render="never"))

    assert first["success"] is True
    assert second["cached"] is True
    assert calls["static"] == 1


@pytest.mark.asyncio
async def test_truncation_respects_max_chars(monkeypatch):
    long_page = "<html><body><article><p>" + ("كلمة " * 2000) + "</p></article></body></html>"
    _serve(monkeypatch, long_page)

    result = await web.web_fetch(
        web.WebFetchInput(url="https://shop.example/long", render="never", max_chars=1000)
    )

    assert result["truncated"] is True
    assert result["length"] == 1000
    assert result["source_length"] > 1000


@pytest.mark.asyncio
async def test_cache_keeps_full_doc_for_bigger_budgets(monkeypatch):
    long_page = "<html><body><article><p>" + ("كلمة " * 2000) + "</p></article></body></html>"
    calls = _serve(monkeypatch, long_page)
    url = "https://shop.example/cache-cap"

    small = await web.web_fetch(web.WebFetchInput(url=url, render="never", max_chars=1000))
    big = await web.web_fetch(web.WebFetchInput(url=url, render="never", max_chars=4000))

    assert small["length"] == 1000
    assert small["truncated"] is True
    assert big["cached"] is True
    assert big["length"] == 4000
    assert big["source_length"] == small["source_length"] > 4000
    assert calls["static"] == 1


@pytest.mark.asyncio
async def test_private_host_and_robots_gates_still_win(monkeypatch):
    _serve(monkeypatch, RICH_PAGE)

    blocked = await web.web_fetch(web.WebFetchInput(url="http://169.254.169.254/latest/meta-data"))
    assert blocked["success"] is False
    assert blocked["error"] == "SSRF_BLOCKED"

    async def deny(url: str, user_agent: str = "MaxP-Bot") -> bool:
        return False

    monkeypatch.setattr(core, "_check_robots_allowed", deny)
    denied = await web.web_fetch(web.WebFetchInput(url="https://shop.example/private"))
    assert denied["success"] is False
    assert denied["error"] == "ROBOTS_TXT_DISALLOWED"


@pytest.mark.asyncio
async def test_redirect_to_metadata_ip_is_blocked(monkeypatch):
    """The classic SSRF: a public page 302s to the cloud metadata endpoint."""

    def fake_static(url: str, timeout: float = 8.0):
        return 302, {"Location": "http://169.254.169.254/latest/meta-data/"}, ""

    monkeypatch.setattr(core, "_fetch_static", fake_static)

    result = await web.web_fetch(web.WebFetchInput(url="https://evil.example/redirect", render="never"))

    assert result["success"] is False
    assert result["error"] == "SSRF_BLOCKED"


@pytest.mark.asyncio
async def test_redirect_to_private_hostname_is_blocked(monkeypatch):
    def fake_static(url: str, timeout: float = 8.0):
        return 301, {"Location": "http://10.0.0.5/admin"}, ""

    monkeypatch.setattr(core, "_fetch_static", fake_static)

    result = await web.web_fetch(web.WebFetchInput(url="https://evil.example/hop", render="never"))

    assert result["success"] is False
    assert result["error"] == "SSRF_BLOCKED"


@pytest.mark.asyncio
async def test_hostname_resolving_to_private_ip_is_blocked(monkeypatch):
    def private_dns(host, port, *args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port or 443))]

    monkeypatch.setattr(socket, "getaddrinfo", private_dns)

    result = await web.web_fetch(web.WebFetchInput(url="https://internal.example/", render="never"))

    assert result["success"] is False
    assert result["error"] == "SSRF_BLOCKED"


@pytest.mark.asyncio
async def test_paywall_and_domain_policy_are_enforced(monkeypatch):
    _serve(monkeypatch, RICH_PAGE)

    paywalled = await web.web_fetch(web.WebFetchInput(url="https://www.wsj.com/articles/x"))
    assert paywalled["success"] is False
    assert paywalled["error"] == "PAYWALLED_OR_RESTRICTED"

    async def restricted(company_id=None, session=None):
        return web_policy.WebPolicy(deny_domains={"blocked.example"})

    monkeypatch.setattr(core, "load_web_policy", restricted)
    denied = await web.web_fetch(web.WebFetchInput(url="https://blocked.example/page"))
    assert denied["success"] is False
    assert denied["error"] == "DOMAIN_NOT_ALLOWED"


@pytest.mark.asyncio
async def test_disabled_policy_blocks_everything(monkeypatch):
    _serve(monkeypatch, RICH_PAGE)

    async def off(company_id=None, session=None):
        return web_policy.WebPolicy(enabled=False)

    monkeypatch.setattr(core, "load_web_policy", off)

    result = await web.web_fetch(web.WebFetchInput(url="https://shop.example/returns"))

    assert result["success"] is False
    assert result["error"] == "WEB_DISABLED"


def test_reader_header_block_is_stripped():
    raw = (
        "Title: Example Domain\n\nURL Source: https://example.com/\n\n"
        "Published Time: Thu, 10 Dec 2026 21:00:20 GMT\n\n"
        "Warning: This page maybe not yet fully loaded\n\n# Example Domain\n\nنص الصفحة."
    )

    cleaned = web._clean_reader_output(raw)

    assert "Title:" not in cleaned
    assert "URL Source:" not in cleaned
    assert "Published Time:" not in cleaned
    assert "Warning:" not in cleaned
    assert cleaned.startswith("# Example Domain")
    assert "نص الصفحة." in cleaned


def test_fetch_tool_description_declares_untrusted_content():
    assert "untrusted" in web.web_fetch_tool.description.lower()
    assert MAX_FETCH_CHARS >= 4000


@pytest.mark.parametrize("compress", [True, False])
def test_page_text_is_readable_when_the_server_gzips_unasked(monkeypatch, compress):
    import gzip
    import io

    page = RICH_PAGE.encode() + b"\x00tail"
    response = io.BytesIO(gzip.compress(page) if compress else page)
    response.status, response.headers = 200, {}
    monkeypatch.setattr(core, "_open", lambda request, timeout: response)
    _, _, body = core._fetch_static("https://example.com/")
    assert body == RICH_PAGE + "tail"


def test_gzip_bomb_stays_within_the_size_cap(monkeypatch):
    import gzip
    import io

    monkeypatch.setattr(core, "MAX_WEB_RESPONSE_BYTES", 1000)
    assert len(core._read_text(io.BytesIO(gzip.compress(b"a" * 500_000)))) == 1000
