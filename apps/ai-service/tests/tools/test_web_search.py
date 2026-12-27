"""Tests for web_search provider fallback chain (Serper -> Jina -> Gemini Grounding -> DDG -> Wikipedia)."""
from __future__ import annotations

import json
import pytest

from src.tools.definitions import web


class _FakeHttpResp:
    def __init__(self, payload: dict | str, status: int = 200) -> None:
        self._raw = (payload if isinstance(payload, str) else json.dumps(payload)).encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> _FakeHttpResp:
        return self

    def __exit__(self, *exc: object) -> None:
        return None


@pytest.fixture(autouse=True)
def _reset_search_state(monkeypatch):
    web._SEARCH_CACHE.clear()
    web._COMPANY_RATE_LIMITS.clear()
    web._TASK_CALL_COUNTS.clear()

    async def _no_audit(*args, **kwargs):
        return None

    monkeypatch.setattr(web, "_log_audit_call", _no_audit)
    yield
    web._SEARCH_CACHE.clear()


@pytest.mark.asyncio
async def test_web_search_uses_gemini_google_search_grounding_when_serper_absent(monkeypatch):
    async def _fake_key(provider: str = "GOOGLE") -> str | None:
        return "test-google-key" if provider == "GOOGLE" else None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)

    seen_urls: list[str] = []

    def _fake_urlopen(req, timeout=8.0):
        seen_urls.append(req.full_url)
        assert req.headers.get("X-goog-api-key") == "test-google-key"
        return _FakeHttpResp({
            "candidates": [{
                "content": {"parts": [{"text": "أكاديمية الذكي و Codez Academy في الإسكندرية"}]},
                "groundingMetadata": {
                    "groundingChunks": [
                        {"web": {"uri": "https://codez-academy.com/", "title": "Codez Academy"}},
                        {"web": {"uri": "https://zakyacademy.com/", "title": "أكاديمية الذكي"}},
                    ],
                    "groundingSupports": [
                        {"segment": {"text": "أكاديمية برمجة أطفال في الإسكندرية"}, "groundingChunkIndices": [0, 1]},
                    ],
                },
            }],
        })

    monkeypatch.setattr(web, "_safe_urlopen", _fake_urlopen)

    res = await web.web_search(web.WebSearchInput(query="أكاديمية برمجة أطفال الإسكندرية", limit=5))
    assert res["success"] is True
    assert res["provider"].startswith("Google Search (Gemini Grounding")
    assert [r["title"] for r in res["results"]] == ["Codez Academy", "أكاديمية الذكي"]
    assert all("wikipedia.org" not in r["link"] for r in res["results"])
    assert any("generativelanguage.googleapis.com" in u for u in seen_urls)


@pytest.mark.asyncio
async def test_web_search_does_not_pollute_ddg_results_with_wikipedia(monkeypatch):
    async def _no_keys(provider: str = "GOOGLE") -> str | None:
        return None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _no_keys)

    ddg_html = (
        '<a class="result-link" href="https://codez-academy.com/">Codez Academy</a>'
        '<td class="result-snippet">أكاديمية برمجة للأطفال</td>'
    )
    wiki_called = False

    def _fake_post(url, data, headers=None, timeout=8.0):
        return 200, ddg_html

    def _fake_get(url, headers=None, timeout=8.0):
        nonlocal wiki_called
        wiki_called = True
        return 200, "{}"

    monkeypatch.setattr(web, "_http_post_sync", _fake_post)
    monkeypatch.setattr(web, "_http_get_sync", _fake_get)

    res = await web.web_search(web.WebSearchInput(query="أكاديمية برمجة الإسكندرية", limit=5))
    assert res["success"] is True and res["count"] == 1
    assert res["results"][0]["source"] == "DuckDuckGo Web"
    assert wiki_called is False


@pytest.mark.asyncio
async def test_web_search_falls_back_to_wikipedia_only_when_relevant(monkeypatch):
    async def _no_keys(provider: str = "GOOGLE") -> str | None:
        return None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _no_keys)
    monkeypatch.setattr(web, "_http_post_sync", lambda *a, **k: (202, "challenge"))
    monkeypatch.setattr(
        web,
        "_http_get_sync",
        lambda *a, **k: (200, json.dumps({"query": {"search": [
            {"title": "عمران خان", "snippet": "ممثل هندي"},
            {"title": "تعريف البرمجة", "snippet": "البرمجة هي عملية كتابة التعليمات البرمجية"},
        ]}})),
    )

    res = await web.web_search(web.WebSearchInput(query="تعريف البرمجة", limit=3))
    assert res["success"] is True and res["provider"] == "Wikipedia (fallback)"
    assert res["count"] == 1 and res["results"][0]["title"] == "تعريف البرمجة"

    web._SEARCH_CACHE.clear()
    unrelated = await web.web_search(web.WebSearchInput(query="أكاديمية برمجة أطفال الإسكندرية", limit=3))
    assert unrelated["success"] is True and unrelated["count"] == 0 and unrelated["provider"] == "none"


@pytest.mark.asyncio
async def test_web_search_resolves_grounding_redirects_and_deduplicates(monkeypatch):
    async def _fake_key(provider: str = "GOOGLE") -> str | None:
        return "test-google-key" if provider == "GOOGLE" else None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)

    def _fake_urlopen(req, timeout=8.0):
        return _FakeHttpResp({
            "candidates": [{
                "content": {"parts": [{"text": "Academies in Alexandria"}]},
                "groundingMetadata": {
                    "groundingChunks": [
                        {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/AAA", "title": "megaminds-academy.com"}},
                        {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/BBB", "title": "metanoiaplanet.org"}},
                        {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/CCC", "title": "metanoiaplanet.org"}},
                    ],
                    "groundingSupports": [
                        {"segment": {"text": "Megaminds Academy — robotics and programming"}, "groundingChunkIndices": [0]},
                        {"segment": {"text": "Metanoia Planet — robotics for children"}, "groundingChunkIndices": [1, 2]},
                    ],
                },
            }],
        })

    def _fake_resolve(url: str, fallback_title: str = "", timeout: float = 3.0) -> str:
        if url.endswith("/AAA"):
            return "https://megaminds-academy.com/programs"
        if url.endswith("/BBB"):
            return "https://metanoiaplanet.org/"
        if url.endswith("/CCC"):
            return "https://metanoiaplanet.org/kids"
        return url

    monkeypatch.setattr(web, "_safe_urlopen", _fake_urlopen)
    monkeypatch.setattr(web, "_resolve_grounding_redirect_sync", _fake_resolve)

    res = await web.web_search(web.WebSearchInput(query="أكاديمية برمجة أطفال الإسكندرية", limit=5))
    assert res["success"] is True and res["count"] == 2
    assert [r["link"] for r in res["results"]] == [
        "https://megaminds-academy.com/programs",
        "https://metanoiaplanet.org/",
    ]
    assert all("vertexaisearch.cloud.google.com" not in r["link"] for r in res["results"])


@pytest.mark.asyncio
async def test_web_search_prefers_flash_lite_and_retries_transient_503(monkeypatch):
    import urllib.error

    async def _fake_key(provider: str = "GOOGLE") -> str | None:
        return "test-google-key" if provider == "GOOGLE" else None

    async def _no_sleep(_sec: float) -> None:
        return None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)
    monkeypatch.setattr(web.asyncio, "sleep", _no_sleep)

    calls: list[str] = []

    def _fake_urlopen(req, timeout=8.0):
        calls.append(req.full_url)
        if len(calls) == 1:
            raise urllib.error.HTTPError(req.full_url, 503, "Unavailable", {}, None)
        return _FakeHttpResp({
            "candidates": [{
                "content": {"parts": [{"text": "Megaminds Academy"}]},
                "groundingMetadata": {
                    "groundingChunks": [
                        {"web": {"uri": "https://megaminds-academy.com/", "title": "Megaminds Academy"}},
                    ],
                },
            }],
        })

    monkeypatch.setattr(web, "_safe_urlopen", _fake_urlopen)

    res = await web.web_search(web.WebSearchInput(query="أكاديمية برمجة الإسكندرية", limit=5))
    assert res["success"] is True and res["count"] == 1
    assert len(calls) == 2
    assert all("gemini-2.5-flash-lite" in u for u in calls)
    assert all("gemini-2.0-flash" not in u for u in calls)


def test_key_resolver_casts_provider_enum_to_text():
    import inspect
    from src.llm import key_resolver

    src_async = inspect.getsource(key_resolver.get_active_key)
    src_sync = inspect.getsource(key_resolver.get_active_key_sync)
    assert "provider::text = :provider" in src_async
    assert "provider::text = %s" in src_sync


@pytest.mark.asyncio
async def test_web_search_allowed_domains_filters_results_and_cache(monkeypatch):
    async def _fake_key(provider: str = "GOOGLE") -> str | None:
        return "test-google-key" if provider == "GOOGLE" else None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _fake_key)

    captured_queries: list[str] = []

    def _fake_urlopen(req, timeout=8.0):
        body = json.loads(req.data.decode("utf-8"))
        captured_queries.append(body["contents"][0]["parts"][0]["text"])
        return _FakeHttpResp({
            "candidates": [{
                "content": {"parts": [{"text": "Meta updates"}]},
                "groundingMetadata": {
                    "groundingChunks": [
                        {"web": {"uri": "https://developers.facebook.com/docs/marketing-api/changelog", "title": "Meta Changelog"}},
                        {"web": {"uri": "https://random-blog.example.com/meta-rumors", "title": "Random Blog"}},
                        {"web": {"uri": "https://www.facebook.com/business/news", "title": "Meta Business News"}},
                    ],
                },
            }],
        })

    monkeypatch.setattr(web, "_safe_urlopen", _fake_urlopen)

    restricted = await web.web_search(
        web.WebSearchInput(
            query="Meta Ads updates",
            limit=5,
            allowed_domains=["developers.facebook.com", "facebook.com"],
        )
    )
    assert restricted["success"] is True
    assert restricted["allowed_domains"] == ["developers.facebook.com", "facebook.com"]
    assert [r["link"] for r in restricted["results"]] == [
        "https://developers.facebook.com/docs/marketing-api/changelog",
        "https://www.facebook.com/business/news",
    ]
    assert "site:" not in captured_queries[0]
    assert "developers.facebook.com" in captured_queries[0]

    # Unrestricted search with the same query must NOT reuse the restricted cache entry.
    unrestricted = await web.web_search(web.WebSearchInput(query="Meta Ads updates", limit=5))
    assert unrestricted["cached"] is False
    assert len(unrestricted["results"]) == 3


@pytest.mark.asyncio
async def test_web_search_allowed_domains_skips_wikipedia_fallback(monkeypatch):
    async def _no_keys(provider: str = "GOOGLE") -> str | None:
        return None

    monkeypatch.setattr("src.llm.key_resolver.get_active_key", _no_keys)
    monkeypatch.setattr(web, "_http_post_sync", lambda *a, **k: (202, "challenge"))
    wiki_called = False

    def _fake_get(*a, **k):
        nonlocal wiki_called
        wiki_called = True
        return 200, "{}"

    monkeypatch.setattr(web, "_http_get_sync", _fake_get)

    res = await web.web_search(
        web.WebSearchInput(
            query="Meta Ads changelog",
            limit=5,
            allowed_domains=["developers.facebook.com"],
        )
    )
    assert res["success"] is True
    assert res["count"] == 0
    assert wiki_called is False

