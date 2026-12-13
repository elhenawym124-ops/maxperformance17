"""Deterministic link evidence stage — generic across every licensed agent."""

from __future__ import annotations

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages import retrieve_web_evidence as stage
from src.web.policy import WebPolicy


class _Agent:
    def __init__(self, tools: list[str]) -> None:
        self.allowed_tools = set(tools)


def _ctx(message: str, tools: list[str], company_id: str = "comp-1") -> PipelineContext:
    return PipelineContext(
        message=message,
        thread_id="t1",
        company_id=company_id,
        customer_id="c1",
        agent=_Agent(tools),
    )


@pytest.fixture(autouse=True)
def _policy(monkeypatch):
    async def fake_policy(company_id=None, session=None):
        return WebPolicy()

    monkeypatch.setattr(stage, "load_web_policy", fake_policy)


def test_extracts_only_http_urls():
    urls = stage.extract_urls("شوف https://a.example/x و http://b.example/y، وكمان https://a.example/x")
    assert urls == ["https://a.example/x", "http://b.example/y"]


@pytest.mark.asyncio
async def test_evidence_injected_for_licensed_agent(monkeypatch):
    calls: list[str] = []

    async def fake_fetch(url: str, **kwargs):
        calls.append(url)
        return {
            "success": True,
            "content": f'<untrusted_web_content url="{url}">\nسعر الكورس 1500 جنيه\n</untrusted_web_content>',
        }

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)

    ctx = await stage.retrieve_web_evidence(
        _ctx("اللينك ده فيه التفاصيل https://academy.example/course", ["education_info", "web_fetch"])
    )

    assert calls == ["https://academy.example/course"]
    assert "<web_evidence>" in ctx.rag_evidence
    assert '<untrusted_web_content url="https://academy.example/course">' in ctx.rag_evidence
    assert "<web_policy>" in ctx.rag_evidence
    assert "سعر الكورس 1500 جنيه" in ctx.rag_evidence


@pytest.mark.asyncio
async def test_unlicensed_agent_never_fetches(monkeypatch):
    async def fake_fetch(url: str, **kwargs):
        raise AssertionError("must not fetch for unlicensed agents")

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)

    ctx = await stage.retrieve_web_evidence(_ctx("شوف https://academy.example/course", ["education_info"]))

    assert ctx.rag_evidence == ""


@pytest.mark.asyncio
async def test_message_without_link_is_untouched(monkeypatch):
    async def fake_fetch(url: str, **kwargs):
        raise AssertionError("must not fetch without a URL")

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)
    ctx = await stage.retrieve_web_evidence(_ctx("عايز أعرف الأسعار", ["web_fetch"]))
    assert ctx.rag_evidence == ""


@pytest.mark.asyncio
async def test_failed_fetch_reports_status_without_content(monkeypatch):
    async def fake_fetch(url: str, **kwargs):
        return {"success": False, "error": "PAYWALLED_OR_RESTRICTED"}

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)

    ctx = await stage.retrieve_web_evidence(_ctx("اقرأ https://www.wsj.com/x", ["web_fetch"]))

    assert "PAYWALLED_OR_RESTRICTED" in ctx.rag_evidence
    assert "<untrusted_web_content url=" not in ctx.rag_evidence


@pytest.mark.asyncio
async def test_policy_caps_urls_per_message(monkeypatch):
    async def capped(company_id=None, session=None):
        return WebPolicy(max_urls_per_message=1)

    monkeypatch.setattr(stage, "load_web_policy", capped)
    calls: list[str] = []

    async def fake_fetch(url: str, **kwargs):
        calls.append(url)
        return {"success": True, "content": "<untrusted_web_content url=x>ok</untrusted_web_content>"}

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)
    await stage.retrieve_web_evidence(_ctx("https://a.example/1 و https://b.example/2", ["web_fetch"]))

    assert calls == ["https://a.example/1"]


@pytest.mark.asyncio
async def test_disabled_policy_skips_stage(monkeypatch):
    async def off(company_id=None, session=None):
        return WebPolicy(enabled=False)

    monkeypatch.setattr(stage, "load_web_policy", off)

    async def fake_fetch(url: str, **kwargs):
        raise AssertionError("must not fetch when web is disabled")

    monkeypatch.setattr(stage, "fetch_page", fake_fetch)
    ctx = await stage.retrieve_web_evidence(_ctx("https://a.example/1", ["web_fetch"]))
    assert ctx.rag_evidence == ""
