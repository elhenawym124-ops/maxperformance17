"""web_fetch v2 — readable extraction, reader fallback, safety wrapper, cache.

No network: every outbound call is monkeypatched.
"""

from __future__ import annotations

import pytest

from src.tools.definitions import web


class _FakeResponse:
    def __init__(self, body: str, status: int = 200) -> None:
        self._body = body.encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *exc: object) -> None:
        return None


def _install_page(monkeypatch, body: str) -> dict[str, int]:
    calls = {"fetches": 0, "reader": 0}

    def fake_urlopen(request, timeout=8.0):
        calls["fetches"] += 1
        return _FakeResponse(body)

    async def fake_robots(url: str, user_agent: str = "MaxP-Bot") -> bool:
        return True

    async def fake_audit(*args, **kwargs) -> None:
        return None

    monkeypatch.setattr(web, "_safe_urlopen", fake_urlopen)
    monkeypatch.setattr(web, "_check_robots_allowed", fake_robots)
    monkeypatch.setattr(web, "_log_audit_call", fake_audit)
    return calls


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


@pytest.fixture(autouse=True)
def _clean_cache():
    web._FETCH_CACHE.clear()
    yield
    web._FETCH_CACHE.clear()


@pytest.mark.asyncio
async def test_extracts_markdown_structure_meta_and_wraps_untrusted(monkeypatch):
    _install_page(monkeypatch, RICH_PAGE)

    result = await web.web_fetch(web.WebFetchInput(url="https://shop.example/returns", render="never"))

    assert result["success"] is True
    assert result["untrusted"] is True
    assert result["render"] == "static"
    assert result["extractor"] in {"stdlib", "trafilatura"}
    assert result["title"].startswith("سياسة الاستبدال")

    content = result["content"]
    assert content.startswith('<untrusted_web_content url="https://shop.example/returns">')
    assert content.rstrip().endswith("</untrusted_web_content>")
    # structure survives (headings + list items + line breaks, not one long line)
    assert "# سياسة الاستبدال" in content
    assert "## الاستثناءات" in content
    assert "- المنتجات المخصصة" in content
    assert content.count("\n") >= 4
    # noise stripped, entities decoded
    assert "alert('injected')" not in content
    assert "الرئيسية | المنتجات" not in content
    assert "&amp;" not in content
    # metadata
    assert result["meta"]["description"] == "كل ما يخص الاستبدال"
    assert "FAQPage" in result["meta"]["jsonld_types"]


@pytest.mark.asyncio
async def test_reader_fallback_only_when_static_page_is_thin(monkeypatch):
    _install_page(monkeypatch, SPA_SHELL)

    async def fake_reader(url: str) -> str:
        return "# منتج\n\n" + ("وصف المنتج بالتفصيل. " * 40)

    monkeypatch.setattr(web, "_fetch_via_reader", fake_reader)

    result = await web.web_fetch(web.WebFetchInput(url="https://app.example/p/1"))

    assert result["render"] == "jina"
    assert result["extractor"] == "reader"
    assert "وصف المنتج بالتفصيل" in result["content"]


@pytest.mark.asyncio
async def test_render_never_skips_reader(monkeypatch):
    _install_page(monkeypatch, SPA_SHELL)
    called = {"n": 0}

    async def fake_reader(url: str) -> str:
        called["n"] += 1
        return "reader text"

    monkeypatch.setattr(web, "_fetch_via_reader", fake_reader)

    result = await web.web_fetch(
        web.WebFetchInput(url="https://app.example/p/2", render="never")
    )

    assert result["render"] == "static"
    assert called["n"] == 0


@pytest.mark.asyncio
async def test_second_call_is_served_from_cache(monkeypatch):
    calls = _install_page(monkeypatch, RICH_PAGE)
    url = "https://shop.example/cache-me"

    first = await web.web_fetch(web.WebFetchInput(url=url, render="never"))
    second = await web.web_fetch(web.WebFetchInput(url=url, render="never"))

    assert first["success"] is True
    assert second["cached"] is True
    assert calls["fetches"] == 1


@pytest.mark.asyncio
async def test_truncation_respects_max_chars(monkeypatch):
    long_page = "<html><body><article><p>" + ("كلمة " * 2000) + "</p></article></body></html>"
    _install_page(monkeypatch, long_page)

    result = await web.web_fetch(
        web.WebFetchInput(url="https://shop.example/long", render="never", max_chars=1000)
    )

    assert result["truncated"] is True
    assert result["length"] == 1000
    assert result["source_length"] > 1000


@pytest.mark.asyncio
async def test_private_host_and_robots_gates_still_win(monkeypatch):
    _install_page(monkeypatch, RICH_PAGE)

    blocked = await web.web_fetch(web.WebFetchInput(url="http://169.254.169.254/latest/meta-data"))
    assert blocked["success"] is False
    assert blocked["error"] == "SSRF_BLOCKED"

    async def deny(url: str, user_agent: str = "MaxP-Bot") -> bool:
        return False

    monkeypatch.setattr(web, "_check_robots_allowed", deny)
    denied = await web.web_fetch(web.WebFetchInput(url="https://shop.example/private"))
    assert denied["success"] is False
    assert denied["error"] == "ROBOTS_TXT_DISALLOWED"


@pytest.mark.asyncio
async def test_cache_keeps_full_doc_for_bigger_budgets(monkeypatch):
    long_page = "<html><body><article><p>" + ("كلمة " * 2000) + "</p></article></body></html>"
    calls = _install_page(monkeypatch, long_page)
    url = "https://shop.example/cache-cap"

    small = await web.web_fetch(web.WebFetchInput(url=url, render="never", max_chars=1000))
    big = await web.web_fetch(web.WebFetchInput(url=url, render="never", max_chars=4000))

    assert small["length"] == 1000
    assert small["truncated"] is True
    assert big["cached"] is True
    assert big["length"] == 4000
    assert big["truncated"] is True
    assert big["source_length"] == small["source_length"] > 4000
    assert calls["fetches"] == 1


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
