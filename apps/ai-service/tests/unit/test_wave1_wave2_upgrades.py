from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from src.config import get_settings
from src.main import create_app


@pytest.mark.asyncio
async def test_anthropic_native_messages_api():
    """LLMClient with provider='ANTHROPIC' must call /v1/messages with x-api-key and parse tool_use."""
    from src.llm.client import LLMClient

    client = LLMClient(provider="ANTHROPIC", model="claude-sonnet-4-6", api_key="sk-ant-test")
    assert client.base_url == "https://api.anthropic.com"

    fake_resp = MagicMock()
    fake_resp.raise_for_status = MagicMock()
    fake_resp.json.return_value = {
        "model": "claude-sonnet-4-6",
        "stop_reason": "tool_use",
        "content": [
            {"type": "text", "text": "Checking stock."},
            {"type": "tool_use", "id": "toolu_123", "name": "product_search", "input": {"query": "shoes"}},
        ],
        "usage": {"input_tokens": 1000, "output_tokens": 50, "cache_read_input_tokens": 800},
    }

    mock_hc = AsyncMock()
    mock_hc.__aenter__.return_value.post = AsyncMock(return_value=fake_resp)

    with patch("httpx.AsyncClient", return_value=mock_hc):
        res = await client._generate_anthropic(
            messages=[
                {"role": "system", "content": "Be helpful."},
                {"role": "user", "content": "Find shoes"},
            ],
            tools=[{"type": "function", "function": {"name": "product_search", "description": "search", "parameters": {"type": "object"}}}],
            options={},
        )

    assert res.provider == "ANTHROPIC"
    assert res.text == "Checking stock."
    assert len(res.tool_calls) == 1
    assert res.tool_calls[0]["function"]["name"] == "product_search"
    assert res.usage["prompt_cache_hit_tokens"] == 800


def test_ollama_base_url_includes_v1():
    from src.llm.client import LLMClient

    c = LLMClient(provider="OLLAMA", model="gemma4", api_key="ollama")
    assert c.base_url == "http://localhost:11434/v1"


def test_deepseek_dsml_parses_json_objects_and_arrays():
    from src.llm.tool_parsers.deepseek_v4 import _parse_param_value

    assert _parse_param_value('{"city": "Cairo", "qty": 2}', "false") == {"city": "Cairo", "qty": 2}
    assert _parse_param_value('["a", "b"]', None) == ["a", "b"]


def test_normalize_gemma4_flat_tool_calls():
    from src.llm.client import LLMClient

    normalized = LLMClient._normalize_parsed_tool_calls(
        [{"name": "order_lookup", "arguments": {"orderNumber": "ORD-1"}}]
    )
    assert len(normalized) == 1
    assert normalized[0]["type"] == "function"
    assert normalized[0]["function"]["name"] == "order_lookup"


@pytest.mark.asyncio
async def test_model_manager_cooldown_and_key_resolver_invalidation():
    from src.llm.key_resolver import _cache, _get_cached_key, invalidate_key_cache
    from src.llm.model_manager import ModelManager

    mm = ModelManager()
    await mm.record_failure("key_bad", "429")
    assert "key_bad" in mm._cooldowns
    await mm.record_success("key_bad", {"total_tokens": 10})
    assert "key_bad" not in mm._cooldowns

    _cache["GOOGLE"] = ("secret-key", 10**12)
    assert _get_cached_key("GOOGLE") == "secret-key"
    invalidate_key_cache("GOOGLE")
    assert _get_cached_key("GOOGLE") is None


def test_corrective_rag_arabic_reformulation_and_no_web_leak():
    from src.rag.corrective_rag import CorrectiveRAGEngine, RAGGrading

    q = CorrectiveRAGEngine._reformulate_query("أسعار الشحن للقاهرة", RAGGrading(avg_relevance=0.4, sufficient=False, count=1))
    assert "details" not in q
    assert "specific" not in q
    assert "اسعار" in q


@pytest.mark.asyncio
async def test_multimodal_audio_and_pdf_ingestion():
    from src.context.multimodal import ingest_audio_and_pdf_attachments

    with patch(
        "src.context.multimodal._transcribe_or_parse_via_gemini",
        AsyncMock(side_effect=["عايز أطلب كوتشي مقاس 42", "فاتورة رقم 991 بمبلغ 450 جنيه"]),
    ):
        msg, rem = await ingest_audio_and_pdf_attachments(
            "",
            [
                {"type": "audio", "mime_type": "audio/ogg", "base64_data": "AAAA"},
                {"type": "document", "filename": "invoice.pdf", "mime_type": "application/pdf", "base64_data": "BBBB"},
                {"type": "image", "data_url": "data:image/jpeg;base64,CCCC"},
            ],
        )

    assert "عايز أطلب كوتشي مقاس 42" in msg
    assert "فاتورة رقم 991" in msg
    assert len(rem) == 1
    assert rem[0]["type"] == "image"


@pytest.mark.asyncio
async def test_dynamic_search_tools_discovery():
    from src.tools.definitions.tool_search import SearchToolsInput, search_tools

    fake_tool = MagicMock()
    fake_tool.name = "shipping_rates"
    fake_tool.description = "Get shipping governorate rates"
    fake_tool.approval_mode = "never_require"
    fake_tool.input_model = None

    mock_reg = MagicMock()
    mock_reg.get_all_tools.return_value = [fake_tool]

    with patch("src.skills.registry.get_skill_registry", return_value=mock_reg):
        res = await search_tools(SearchToolsInput(company_id="c1", query="shipping"))

    assert res["success"] is True
    assert res["count"] == 1
    assert res["tools"][0]["name"] == "shipping_rates"


def test_chat_stream_emits_ag_ui_sse_events():
    from src.db.session import get_session

    app = create_app()
    app.dependency_overrides[get_session] = lambda: AsyncMock()
    client = TestClient(app)

    with patch(
        "src.api.chat.run_orchestration",
        AsyncMock(
            return_value={
                "reply": "سعر المنتج 450 جنيه ومتوفر حالياً.",
                "thread_id": "t_stream",
                "tool_results": [{"tool": "product_search", "status": "success"}],
                "response_attachments": [],
            }
        ),
    ):
        token = get_settings().maxp_service_token
        resp = client.post(
            "/chat/stream",
            json={"message": "بكام الكوتشي؟"},
            headers={"X-Company-Id": "comp1", "X-Customer-Id": "cust1", "Authorization": f"Bearer {token}"},
        )

    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")
    body = resp.text
    assert "event: run_started" in body
    assert "event: tool_call_start" in body
    assert "event: tool_call_end" in body
    assert "event: text_delta" in body
    assert "event: run_finished" in body
