from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.agents.base import BaseAgent, BaseAgentConfig
from src.llm.client import LLMClient, _clean_schema_for_genai, genai_tools_from_dicts
from src.pipeline.context import PipelineContext


def test_clean_schema_preserves_properties_named_like_schema_keywords():
    raw = {
        "$defs": {
            "TaskItem": {
                "type": "object",
                "properties": {
                    "id": {"type": "integer", "title": "Id", "exclusiveMinimum": 0},
                    "title": {"type": "string", "title": "Title", "description": "Task title"},
                    "default": {"type": "string", "default": "auto", "description": "Default mode"},
                    "pattern": {"type": "string", "pattern": "^[a-z]+$"},
                },
                "required": ["id", "title"],
                "additionalProperties": False,
            }
        },
        "type": "object",
        "properties": {
            "title": {"type": "string", "title": "Title", "minLength": 1, "description": "Event title"},
            "daily_budget": {"type": "number", "exclusiveMinimum": 0, "description": "Budget"},
            "website": {"type": "string", "format": "uri"},
            "tasks": {"type": "array", "items": {"$ref": "#/$defs/TaskItem"}},
            "tags": {"type": "array"},
        },
        "required": ["title", "daily_budget", "missing_orphan_field"],
    }

    cleaned = _clean_schema_for_genai(raw)

    assert "title" in cleaned["properties"]
    assert cleaned["properties"]["title"]["description"] == "Event title"
    assert "daily_budget" in cleaned["properties"]
    assert "exclusiveMinimum" not in cleaned["properties"]["daily_budget"]
    assert "format" not in cleaned["properties"]["website"]
    assert cleaned["required"] == ["title", "daily_budget"]
    assert cleaned["properties"]["tags"]["items"] == {"type": "string"}

    task_props = cleaned["properties"]["tasks"]["items"]["properties"]
    assert set(task_props.keys()) == {"id", "title", "default", "pattern"}
    assert cleaned["properties"]["tasks"]["items"]["required"] == ["id", "title"]

    # Must validate cleanly into google.genai.types.Tool / Schema
    tools = genai_tools_from_dicts(
        [{"functionDeclarations": [{"name": "sample_tool", "description": "test", "parameters": raw}]}]
    )
    assert len(tools) == 1
    assert len(tools[0].function_declarations) == 1


@pytest.mark.asyncio
async def test_record_key_failure_does_not_cooldown_on_400_generate_content_error():
    client = LLMClient(
        provider="GOOGLE",
        model="gemini-2.5-flash",
        api_key="test-key",
        company_id="co_1",
        key_id="key_google_1",
    )
    exc = Exception(
        "400 INVALID_ARGUMENT. {'error': {'code': 400, 'message': '* GenerateContentRequest.tools[0].function_declarations[5].parameters.required[0]: property is not defined', 'status': 'INVALID_ARGUMENT'}}"
    )
    exc.status_code = 400

    with (
        patch("src.llm.model_manager.model_manager.record_failure", new_callable=AsyncMock) as mock_rec,
        patch("src.llm.key_usage_tracker.record_key_failure_to_db", new_callable=AsyncMock) as mock_db,
    ):
        await client._record_key_failure(exc, latency_ms=120)

    mock_rec.assert_not_awaited()
    mock_db.assert_awaited_once()
    assert mock_db.await_args.kwargs["error_code"] == "400"


@pytest.mark.asyncio
async def test_record_key_failure_still_classifies_real_429_rate_limit():
    client = LLMClient(
        provider="GOOGLE",
        model="gemini-2.5-flash",
        api_key="test-key",
        company_id="co_1",
        key_id="key_google_1",
    )
    exc = Exception("429 RESOURCE_EXHAUSTED: rate limit exceeded")
    exc.status_code = 429

    with (
        patch("src.llm.model_manager.model_manager.record_failure", new_callable=AsyncMock) as mock_rec,
        patch("src.llm.key_usage_tracker.record_key_rate_limit_to_db", new_callable=AsyncMock),
        patch("src.llm.key_usage_tracker.record_key_failure_to_db", new_callable=AsyncMock),
    ):
        await client._record_key_failure(exc, latency_ms=90)

    mock_rec.assert_awaited_once()
    assert mock_rec.await_args.args[0] == "key_google_1"
    assert mock_rec.await_args.args[1] == "429"


def test_base_agent_surfaces_llm_balance_error_instead_of_empty_reply():
    agent = BaseAgent(
        config=BaseAgentConfig(
            id="agent_medhat",
            company_id="co_swan",
            name="مدحت",
            role="MEDIA_BUYER",
            model="deepseek-flash",
        )
    )
    ctx = PipelineContext(
        company_id="co_swan",
        customer_id="merchant_1",
        message="مساء الفل",
        thread_id="thread_1",
    )
    ctx.final_reply = None
    ctx.escalation_requested = True
    ctx.escalation_reason = (
        "llm_failed: APIStatusError: Error code: 402 - {'error': {'message': 'Insufficient Balance'}}"
    )

    out = agent._to_process_task_result(ctx, {"request_id": "req_1"}, "run_1")

    assert out["status"] == "ERROR"
    assert out["errorCode"] == "LLM_INSUFFICIENT_BALANCE"
    assert out["result"]["errorCode"] == "LLM_INSUFFICIENT_BALANCE"
    assert "رصيد" in out["error"]
    assert out["result"]["reply"] == ""


@pytest.mark.asyncio
async def test_skills_pipeline_falls_back_to_gemini_safety_net_after_custom_fallback_fails():
    from src.llm.client import ProviderResponse
    from src.pipeline.stages import skills_pipeline

    primary_client = LLMClient(
        provider="DEEPSEEK",
        model="deepseek-flash",
        api_key="sk-empty",
        company_id="co_swan",
        key_id="key_deepseek",
    )
    fake_agent = SimpleNamespace(
        id="agent_medhat",
        name="مدحت",
        role="MEDIA_BUYER",
        model="deepseek-flash",
        policies={"model_policy": {"default": "deepseek-flash", "fallback": "gemma-4-31b-it"}},
        allowed_tools=[],
        allowed_skills=[],
        hooks=[],
        custom_instructions="",
        persona="",
        soul="",
        rules="",
    )
    ctx = PipelineContext(
        company_id="co_swan",
        customer_id="merchant_1",
        message="مساء الفل",
        thread_id="thread_1",
        agent=fake_agent,
        llm_client=primary_client,
    )

    routing_map = {
        "deepseek-flash": SimpleNamespace(
            key_id="key_deepseek",
            provider="DEEPSEEK",
            model="deepseek-flash",
            api_key="sk-empty",
            base_url="https://api.deepseek.com",
        ),
        "gemma-4-31b-it": SimpleNamespace(
            key_id="key_ollama",
            provider="OLLAMA",
            model="gemma4:31b-cloud",
            api_key="sk-ollama",
            base_url="https://ollama.com/v1",
        ),
        "gemini-2.5-flash": SimpleNamespace(
            key_id="key_google",
            provider="GOOGLE",
            model="gemini-2.5-flash",
            api_key="sk-google",
            base_url=None,
        ),
    }
    called_models: list[str] = []

    async def fake_llm_call(c, _sys, _skills):
        m = c.llm_client.model
        called_models.append(m)
        if m == "gemini-2.5-flash":
            return ProviderResponse(text="مساء النور يا مدير!", tool_calls=[], model=m, provider="GOOGLE")
        raise RuntimeError(f"Error code: 402 Insufficient Balance on {m}")

    async def fake_get_next_key(model_name, _company_id):
        return routing_map[model_name]

    fake_registry = MagicMock()
    fake_registry.get_all.return_value = []

    with (
        patch.object(skills_pipeline, "INPUT_GUARDRAILS", []),
        patch.object(skills_pipeline, "get_skill_registry", return_value=fake_registry),
        patch.object(skills_pipeline, "_build_active_order_block", new_callable=AsyncMock, return_value=""),
        patch.object(skills_pipeline, "_build_conversation_guard", new_callable=AsyncMock, return_value=""),
        patch.object(skills_pipeline, "_llm_call", side_effect=fake_llm_call),
        patch("src.tools.app_scope.get_company_app_slugs", new_callable=AsyncMock, return_value=set()),
        patch("src.tools.carrier_scope.get_company_carrier_capabilities", new_callable=AsyncMock, return_value=set()),
        patch("src.llm.model_manager.model_manager.get_next_key", side_effect=fake_get_next_key),
    ):
        result_ctx = await skills_pipeline.process_with_skills(ctx)

    # deepseek-flash primary failed, duplicate retry on SAME key_deepseek was skipped,
    # gemma4:31b-cloud failed, then platform safety-net gemini-2.5-flash recovered!
    assert called_models == ["deepseek-flash", "gemma4:31b-cloud", "gemini-2.5-flash"]
    assert result_ctx.final_reply == "مساء النور يا مدير!"
    assert result_ctx.model_selection["model"] == "gemini-2.5-flash"


@pytest.mark.asyncio
async def test_skills_pipeline_exhausts_all_primary_model_keys_before_switching_models():
    from src.llm.client import ProviderResponse
    from src.pipeline.stages import skills_pipeline

    primary_client = LLMClient(
        provider="OPENCODE",
        model="deepseek-v4.1-flash",
        api_key="sk-expired-1",
        company_id="co_swan",
        key_id="k_oc_1",
    )
    fake_agent = SimpleNamespace(
        id="agent_yasmin",
        name="ياسمين",
        role="SUPPORT",
        model="deepseek-flash",
        policies={"model_policy": {"default": "deepseek-flash"}},
        allowed_tools=[],
        allowed_skills=[],
        hooks=[],
        custom_instructions="",
        persona="",
        soul="",
        rules="",
    )
    ctx = PipelineContext(
        company_id="co_swan",
        customer_id="cust_1",
        message="بكام الكوتشي",
        thread_id="thread_oc_1",
        agent=fake_agent,
        llm_client=primary_client,
    )

    opencode_pool = [
        SimpleNamespace(key_id="k_oc_1", provider="OPENCODE", model="deepseek-v4.1-flash", api_key="sk-1", base_url="https://opencode.ai/inference/go/openai/v1"),
        SimpleNamespace(key_id="k_oc_2", provider="OPENCODE", model="deepseek-v4.1-flash", api_key="sk-2", base_url="https://opencode.ai/inference/go/openai/v1"),
        SimpleNamespace(key_id="k_oc_3", provider="OPENCODE", model="deepseek-v4.1-flash", api_key="sk-3", base_url="https://opencode.ai/inference/go/openai/v1"),
    ]
    called_targets: list[tuple[str | None, str]] = []

    async def fake_llm_call(c, _sys, _skills):
        called_targets.append((c.llm_client._key_id, c.llm_client.model))
        if c.llm_client._key_id in ("k_oc_1", "k_oc_2"):
            raise RuntimeError("Error code: 403 - Your OpenCode Go subscription has ended.")
        return ProviderResponse(text="سعره 550 جنيه يا فندم", tool_calls=[], model=c.llm_client.model, provider=c.llm_client.provider)

    async def fake_get_next_key(model_name, _company_id, *, exclude_key_ids=None, allow_cooled_fallback=True):
        if model_name == "deepseek-v4.1-flash":
            for item in opencode_pool:
                if exclude_key_ids and item.key_id in exclude_key_ids:
                    continue
                return item
            raise RuntimeError("ALL_KEYS_UNAVAILABLE")
        raise AssertionError(f"Must not fall back to other model '{model_name}' while primary model has healthy keys!")

    fake_registry = MagicMock()
    fake_registry.get_all.return_value = []

    with (
        patch.object(skills_pipeline, "INPUT_GUARDRAILS", []),
        patch.object(skills_pipeline, "get_skill_registry", return_value=fake_registry),
        patch.object(skills_pipeline, "_build_active_order_block", new_callable=AsyncMock, return_value=""),
        patch.object(skills_pipeline, "_build_conversation_guard", new_callable=AsyncMock, return_value=""),
        patch.object(skills_pipeline, "_llm_call", side_effect=fake_llm_call),
        patch("src.tools.app_scope.get_company_app_slugs", new_callable=AsyncMock, return_value=set()),
        patch("src.tools.carrier_scope.get_company_carrier_capabilities", new_callable=AsyncMock, return_value=set()),
        patch("src.llm.model_manager.model_manager.get_next_key", side_effect=fake_get_next_key),
    ):
        result_ctx = await skills_pipeline.process_with_skills(ctx)

    # Exhausted expired keys #1 and #2, rotated to healthy key #3 on SAME primary model, NEVER touched gemini!
    assert called_targets == [
        ("k_oc_1", "deepseek-v4.1-flash"),
        ("k_oc_2", "deepseek-v4.1-flash"),
        ("k_oc_3", "deepseek-v4.1-flash"),
    ]
    assert result_ctx.final_reply == "سعره 550 جنيه يا فندم"
    assert result_ctx.model_selection["model"] == "deepseek-v4.1-flash"
    assert result_ctx.model_selection["source"] == "same_model_key_rotation"
