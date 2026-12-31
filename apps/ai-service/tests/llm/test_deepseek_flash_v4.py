from __future__ import annotations

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from src.llm.client import LLMClient, ProviderResponse


def test_deepseek_flash_model_normalization():
    """Verify that deepseek-v4-flash, deepseek-v4.1-flash, and deepseek-flash
    map to the official current standard 'deepseek-flash' identifier,
    and deepseek-v4-pro maps to 'deepseek-v4-pro', while preserving legacy aliases.
    """
    client_flash = LLMClient(provider="DEEPSEEK", model="deepseek-v4-flash", api_key="dummy")
    assert client_flash.model == "deepseek-v4-flash"

    client_pro = LLMClient(provider="DEEPSEEK", model="deepseek-v4-pro", api_key="dummy")
    assert client_pro.model == "deepseek-v4-pro"


@pytest.mark.asyncio
async def test_deepseek_flash_thinking_mode_options():
    """Verify that thinking mode options (reasoning_effort) are properly passed to OpenAI-compat client."""
    client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="dummy")

    mock_resp = MagicMock()
    mock_choice = MagicMock()
    mock_msg = MagicMock()
    mock_msg.content = "Final response text"
    mock_msg.tool_calls = None
    mock_msg.reasoning_content = "Chain of thought steps..."
    mock_choice.message = mock_msg
    mock_choice.finish_reason = "stop"
    mock_resp.choices = [mock_choice]
    mock_resp.usage = MagicMock()
    mock_resp.usage.model_dump.return_value = {
        "prompt_tokens": 100,
        "completion_tokens": 50,
        "total_tokens": 150,
        "prompt_cache_hit_tokens": 80,
    }
    mock_resp.model = "deepseek-flash"
    mock_resp.model_dump.return_value = {}

    with patch("openai.AsyncOpenAI") as MockAsyncOpenAI:
        mock_instance = MockAsyncOpenAI.return_value
        mock_instance.chat.completions.create = AsyncMock(return_value=mock_resp)

        # Call with reasoning_effort="high" and parallel_tool_calls=True
        res = await client.generate(
            messages=[{"role": "user", "content": "Analyze this business strategy"}],
            options={"reasoning_effort": "high", "parallel_tool_calls": True}
        )

        call_kwargs = mock_instance.chat.completions.create.call_args.kwargs
        assert call_kwargs["model"] == "deepseek-flash"
        assert call_kwargs["reasoning_effort"] == "high"
        assert call_kwargs["extra_body"]["thinking"] == {"type": "enabled", "budget_tokens": 8192}
        assert res.text == "Final response text"
        assert res.reasoning_content == "Chain of thought steps..."
        assert res.usage["prompt_cache_hit_tokens"] == 80
        assert res.usage["cache_hit_ratio"] == 0.8

        # Call with reasoning_effort="none" -> thinking is disabled
        await client.generate(
            messages=[{"role": "user", "content": "Fast query"}],
            options={"reasoning_effort": "none"}
        )
        call_kwargs_none = mock_instance.chat.completions.create.call_args.kwargs
        assert call_kwargs_none["reasoning_effort"] == "none"
        assert call_kwargs_none["extra_body"]["thinking"] == {"type": "disabled"}

        # Verify all 6 active reasoning levels set proper token budgets
        budgets = {
            "minimal": 1024,
            "low": 2048,
            "medium": 4096,
            "high": 8192,
            "xhigh": 16384,
            "max": 32768,
        }
        for level, expected_budget in budgets.items():
            await client.generate(
                messages=[{"role": "user", "content": "Budget test"}],
                options={"reasoning_effort": level}
            )
            kwargs = mock_instance.chat.completions.create.call_args.kwargs
            assert kwargs["reasoning_effort"] == level
            assert kwargs["extra_body"]["thinking"] == {"type": "enabled", "budget_tokens": expected_budget}


@pytest.mark.asyncio
async def test_deepseek_flash_legacy_and_safety_fallbacks():
    """Verify backward compatibility and safe parallel tool calling defaults."""
    client_v4 = LLMClient(provider="DEEPSEEK", model="deepseek-v4-flash", api_key="dummy")
    client_chat = LLMClient(provider="DEEPSEEK", model="deepseek-chat", api_key="dummy")
    client_pro = LLMClient(provider="DEEPSEEK", model="deepseek-v4-pro", api_key="dummy")

    mock_resp = MagicMock()
    mock_choice = MagicMock()
    mock_msg = MagicMock()
    mock_msg.content = "OK"
    mock_msg.tool_calls = None
    mock_choice.message = mock_msg
    mock_choice.finish_reason = "stop"
    mock_resp.choices = [mock_choice]
    mock_resp.usage = None
    mock_resp.model_dump.return_value = {}

    with patch("openai.AsyncOpenAI") as MockAsyncOpenAI:
        mock_instance = MockAsyncOpenAI.return_value
        mock_instance.chat.completions.create = AsyncMock(return_value=mock_resp)

        # 1. deepseek-v4-flash normalizes to official deepseek-flash
        await client_v4.generate(messages=[{"role": "user", "content": "hi"}])
        assert mock_instance.chat.completions.create.call_args.kwargs["model"] == "deepseek-flash"

        # 2. deepseek-chat remains deepseek-chat (100% backward compatible)
        await client_chat.generate(messages=[{"role": "user", "content": "hi"}])
        assert mock_instance.chat.completions.create.call_args.kwargs["model"] == "deepseek-chat"

        # 3. deepseek-v4-pro normalizes to deepseek-v4-pro
        await client_pro.generate(messages=[{"role": "user", "content": "hi"}])
        assert mock_instance.chat.completions.create.call_args.kwargs["model"] == "deepseek-v4-pro"


def test_resolve_reasoning_effort_from_agent_config():
    """Verify that _resolve_reasoning_effort correctly extracts preset reasoning effort from agent config."""
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _resolve_reasoning_effort

    # 1. From agent config dict
    mock_agent = MagicMock()
    mock_agent.config = {"reasoning_effort": "high"}
    ctx = PipelineContext(
        message="test",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        agent=mock_agent,
    )
    assert _resolve_reasoning_effort(ctx) == "high"

    # 2. From agent config object attribute
    class MockConfig:
        reasoning_effort = "low"

    mock_agent2 = MagicMock()
    mock_agent2.config = MockConfig()
    ctx2 = PipelineContext(
        message="test",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        agent=mock_agent2,
    )
    assert _resolve_reasoning_effort(ctx2) == "low"

    # 3. None by default when not configured
    mock_agent3 = MagicMock()
    mock_agent3.config = {}
    mock_agent3.policies = {}
    mock_agent3.default_options = {}
    ctx3 = PipelineContext(
        message="test",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        agent=mock_agent3,
    )
    assert _resolve_reasoning_effort(ctx3) is None

    # 4. Context direct override takes highest precedence
    ctx3.reasoning_effort = "none"
    assert _resolve_reasoning_effort(ctx3) == "none"

    # 5. Mapping from template model_policy thinking ('fast' -> 'none', 'balanced' -> 'low', 'deep' -> 'high')
    mock_agent4 = MagicMock()
    mock_agent4.config = {}
    mock_agent4.policies = {"model_policy": {"thinking": "deep"}}
    mock_agent4.default_options = {}
    ctx4 = PipelineContext(
        message="test",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        agent=mock_agent4,
    )
    assert _resolve_reasoning_effort(ctx4) == "high"

    mock_agent4.policies = {"model_policy": {"thinking": "balanced"}}
    assert _resolve_reasoning_effort(ctx4) == "low"

    mock_agent4.policies = {"model_policy": {"thinking": "fast"}}
    assert _resolve_reasoning_effort(ctx4) == "none"

    mock_agent4.policies = {"model_policy": {"thinking": "minimal"}}
    assert _resolve_reasoning_effort(ctx4) == "minimal"

    mock_agent4.policies = {"model_policy": {"thinking": "medium"}}
    assert _resolve_reasoning_effort(ctx4) == "medium"

    mock_agent4.policies = {"model_policy": {"thinking": "xhigh"}}
    assert _resolve_reasoning_effort(ctx4) == "xhigh"

    mock_agent4.policies = {"model_policy": {"thinking": "max"}}
    assert _resolve_reasoning_effort(ctx4) == "max"


def test_resolve_reasoning_effort_from_nested_base_agent_config():
    """BaseAgent stores raw JSONB settings in BaseAgentConfig.config — must not be dropped."""
    from src.agents.base import BaseAgent, BaseAgentConfig
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _resolve_effective_reasoning_effort, _resolve_reasoning_effort

    agent = BaseAgent(
        BaseAgentConfig(
            id="agent_yasmine",
            name="ياسمين",
            role="SUPPORT",
            company_id="c1",
            model="deepseek-flash",
            config={"reasoning_effort": "medium"},
        )
    )
    ctx = PipelineContext(
        message="الاوردر فين؟",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        agent=agent,
        is_customer_channel=True,
        channel="whatsapp",
    )
    flash_client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="dummy")
    assert _resolve_reasoning_effort(ctx) == "medium"
    assert _resolve_effective_reasoning_effort(ctx, flash_client) == "medium"


def test_effective_reasoning_effort_defaults_deepseek_flash_customer_roles_to_none():
    """DeepSeek V4.1 Flash uses uniform channel-aware adaptive thinking by default;
    explicit overrides are always preserved."""
    from src.pipeline.context import PipelineContext, resolve_token_budget_for_model
    from src.pipeline.stages.skills_pipeline import _resolve_effective_reasoning_effort

    flash_client = LLMClient(provider="OPENCODE", model="deepseek-v4.1-flash", api_key="dummy")

    sales_agent = MagicMock()
    sales_agent.role = "SALES"
    sales_agent.config = {}
    sales_agent.policies = {}
    sales_agent.default_options = {}
    sales_ctx = PipelineContext(
        message="بكام؟",
        thread_id="t1",
        company_id="c1",
        customer_id="u1",
        agent=sales_agent,
        channel="whatsapp",
        is_customer_channel=True,
    )
    assert _resolve_effective_reasoning_effort(sales_ctx, flash_client) == "none"

    sales_agent.config = {}
    sales_agent.policies = {"model_policy": {"thinking": "medium"}}
    assert _resolve_effective_reasoning_effort(sales_ctx, flash_client) == "medium"

    mgr_agent = MagicMock()
    mgr_agent.role = "MEDIA_BUYER"
    mgr_agent.config = {}
    mgr_agent.policies = {}
    mgr_agent.default_options = {}
    mgr_ctx = PipelineContext(
        message="عرض الحملات", thread_id="t2", company_id="c1", customer_id="m1",
        agent=mgr_agent, channel="dashboard", is_customer_channel=False,
    )
    assert _resolve_effective_reasoning_effort(mgr_ctx, flash_client) == "low"

    # DeepSeek V4.1 Flash gets 120K active token budget (never wipes 15K+ Arabic system prompts)
    assert resolve_token_budget_for_model("deepseek-flash") == 120_000
    assert resolve_token_budget_for_model("deepseek-v4.1-flash") == 120_000


@pytest.mark.asyncio
async def test_deepseek_v4_flash_enables_parallel_tool_calls_by_default():
    """DeepSeek V4 / Flash enables parallel_tool_calls by default while honoring explicit False."""
    client_flash = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="dummy")
    client_legacy = LLMClient(provider="DEEPSEEK", model="deepseek-chat", api_key="dummy")

    mock_resp = MagicMock()
    mock_choice = MagicMock()
    mock_msg = MagicMock()
    mock_msg.content = "OK"
    mock_msg.tool_calls = None
    mock_msg.reasoning_content = None
    mock_choice.message = mock_msg
    mock_choice.finish_reason = "stop"
    mock_resp.choices = [mock_choice]
    mock_resp.usage = None
    mock_resp.model = "deepseek-flash"
    mock_resp.model_dump.return_value = {}

    sample_tool = [{"function": {"name": "order_lookup", "description": "Find order", "parameters": {"type": "object", "properties": {}}}}]

    with patch("openai.AsyncOpenAI") as MockAsyncOpenAI:
        mock_instance = MockAsyncOpenAI.return_value
        mock_instance.chat.completions.create = AsyncMock(return_value=mock_resp)

        await client_flash.generate(messages=[{"role": "user", "content": "hi"}], tools=sample_tool)
        assert mock_instance.chat.completions.create.call_args.kwargs["parallel_tool_calls"] is True

        await client_flash.generate(
            messages=[{"role": "user", "content": "hi"}],
            tools=sample_tool,
            options={"parallel_tool_calls": False},
        )
        assert mock_instance.chat.completions.create.call_args.kwargs["parallel_tool_calls"] is False

        await client_legacy.generate(messages=[{"role": "user", "content": "hi"}], tools=sample_tool)
        assert mock_instance.chat.completions.create.call_args.kwargs["parallel_tool_calls"] is False


@pytest.mark.asyncio
async def test_deepseek_flash_preserves_full_history_with_16k_arabic_prompt_and_prefix_cache():
    """A ~16K-token Arabic system prompt (like Yasmine's 30K-char instructions) must NOT wipe
    multi-turn history on deepseek-flash, and follow-up tool rounds must reuse the exact prefix."""
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _build_followup_messages, _llm_call

    from types import SimpleNamespace

    arabic_prompt = ("قاعدة خدمة العملاء المعتمدة لمتجر الأحذية بدون تكرار التحية. " * 450).strip()
    mock_client = SimpleNamespace(
        provider="DEEPSEEK",
        model="deepseek-flash",
        generate=AsyncMock(
            return_value=ProviderResponse(
                text="",
                tool_calls=[{"id": "call_1", "type": "function", "function": {"name": "order_lookup", "arguments": "{}"}}],
                reasoning_content="Checking order status first.",
            )
        ),
    )

    ctx = PipelineContext(
        message="اتصلح ازاي؟",
        thread_id="t_yasmine",
        company_id="c_swan",
        customer_id="mgr_1",
        channel="dashboard",
        llm_client=mock_client,
        external_memory_context={
            "recentMessages": [
                {"role": "user", "content": "انت ليه كل شوية تقولي اهلا؟"},
                {"role": "assistant", "content": "حق عليّا يا فندم، مش هكررها تاني."},
                {"role": "user", "content": "هل عندك مشاكل في الذاكرة؟"},
                {"role": "assistant", "content": "لأ يا فندم، الموضوع اتصلح."},
            ]
        },
    )

    first = await _llm_call(ctx, arabic_prompt, [])
    sent_messages = mock_client.generate.await_args.kwargs["messages"]

    assert ctx.token_budget == 120_000
    assert len(sent_messages) == 6  # system + 4 intact history messages + current user turn
    assert not any("<conversation_summary>" in str(m.get("content", "")) for m in sent_messages)
    assert sent_messages[2]["content"] == "حق عليّا يا فندم، مش هكررها تاني."
    assert sent_messages[4]["content"] == "لأ يا فندم، الموضوع اتصلح."

    followup = await _build_followup_messages(
        ctx,
        first,
        [{"tool": "order_lookup", "status": "success", "result": {"found": True}}],
    )
    # Exact byte-identical prefix between round 1 and round 2 for DeepSeek KV Prefix Cache
    assert followup[: len(sent_messages)] == sent_messages
    assert followup[len(sent_messages)]["reasoning_content"] == "Checking order status first."


def test_opencode_deepseek_preserves_reasoning_content_and_strict_tools():
    """DeepSeek served via OpenCode keeps reasoning_content in tool loop & strict=True."""
    client = LLMClient(provider="OPENCODE", model="deepseek-v4.1-flash", api_key="dummy")
    msgs = client._normalize_openai_messages([
        {"role": "assistant", "content": "", "reasoning_content": "step1", "tool_calls": []}
    ])
    assert msgs[0]["reasoning_content"] == "step1"
    tools = client._sanitize_tools([
        {"function": {"name": "order_lookup", "description": "Find order", "parameters": {"type": "object", "properties": {}}}}
    ])
    assert tools[0]["function"]["strict"] is True
    assert tools[0]["function"]["parameters"]["additionalProperties"] is False


def test_thinking_level_never_hijacks_deepseek_flash_to_legacy_reasoner():
    from src.services.thinking_level import resolve_agent_model, resolve_thinking_level

    # DeepSeek Flash / V4 stays native even on high/xhigh/max/deep
    for effort in ("high", "xhigh", "max", "deep"):
        assert resolve_agent_model("deepseek-flash", {"reasoning_effort": effort}, {}) == "deepseek-flash"
        assert resolve_agent_model("deepseek-v4.1-flash", {"manager_reasoning_effort": effort}, {}, is_customer=False) == "deepseek-v4.1-flash"

    # Legacy deepseek-chat / deepseek-v3 still upgrades on deep/high
    assert resolve_agent_model("deepseek-chat", {"reasoning_effort": "high"}, {}) == "deepseek-reasoner"
    assert resolve_agent_model("deepseek-v3", {}, {"thinking": "deep"}) == "deepseek-reasoner"

    # Split customer vs manager resolution (instance config wins over model_policy)
    policy = {"customer_reasoning_effort": "low", "manager_reasoning_effort": "high"}
    assert resolve_thinking_level({}, policy, is_customer=True) == "low"
    assert resolve_thinking_level({}, policy, is_customer=False) == "deep"
    assert resolve_thinking_level({"customer_reasoning_effort": "none"}, policy, is_customer=True) == "fast"


@pytest.mark.asyncio
async def test_assembler_strips_manager_only_blocks_on_customer_and_preview():
    from src.context.assembler import ContextAssembler
    from src.pipeline.context import PipelineContext

    prompt = (
        "Public customer rules.\n"
        "<!-- MANAGER_ONLY_START -->\n"
        "Internal /returns audit & shipping_ticket_reply workflow.\n"
        "<!-- MANAGER_ONLY_END -->\n"
        "Closing rules."
    )
    assembler = ContextAssembler()

    cust_ctx = PipelineContext(
        message="السعر كام؟",
        thread_id="t1",
        company_id="c1",
        customer_id="u1",
        channel="whatsapp",
        is_customer_channel=True,
        system_prompt=prompt,
    )
    cust_static, _ = await assembler.build_system_prompt_parts(cust_ctx)
    assert "Public customer rules." in cust_static
    assert "Closing rules." in cust_static
    assert "shipping_ticket_reply" not in cust_static
    assert "MANAGER_ONLY" not in cust_static

    preview_ctx = PipelineContext(
        message="السعر كام؟",
        thread_id="t2",
        company_id="c1",
        customer_id="u1",
        channel="store_chat",
        is_customer_channel=False,
        external_memory_context={"chatMode": "customer_preview"},
        system_prompt=prompt,
    )
    preview_static, _ = await assembler.build_system_prompt_parts(preview_ctx)
    assert "shipping_ticket_reply" not in preview_static

    mgr_ctx = PipelineContext(
        message="راجع المرتجعات",
        thread_id="t3",
        company_id="c1",
        customer_id="mgr1",
        channel="dashboard",
        is_customer_channel=False,
        system_prompt=prompt,
    )
    mgr_static, _ = await assembler.build_system_prompt_parts(mgr_ctx)
    assert "shipping_ticket_reply" in mgr_static
    assert "MANAGER_ONLY_START" not in mgr_static


def test_split_reasoning_effort_and_bool_toggles():
    from types import SimpleNamespace
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _resolve_effective_reasoning_effort
    from src.pipeline.stages.visual_match import _visual_match_vision_enabled
    from src.pipeline.stopped_tool import _auto_flag_unbacked_enabled
    from src.tools.on_demand import _read_tool_loading_mode

    agent = SimpleNamespace(
        role="SUPPORT",
        model="deepseek-flash",
        config=SimpleNamespace(
            config={
                "customer_reasoning_effort": "low",
                "manager_reasoning_effort": "high",
                "visual_match_vision": "false",
                "auto_flag_unbacked_promise": "false",
                "tool_loading_mode": "eager",
            }
        ),
        policies={"model_policy": {"customer_reasoning_effort": "medium", "manager_reasoning_effort": "medium"}},
    )
    client = SimpleNamespace(model="deepseek-flash", provider="DEEPSEEK")

    cust_ctx = PipelineContext(
        message="بكام",
        thread_id="t1",
        company_id="c1",
        customer_id="u1",
        channel="whatsapp",
        is_customer_channel=True,
        agent=agent,
    )
    mgr_ctx = PipelineContext(
        message="راجع الأداء",
        thread_id="t2",
        company_id="c1",
        customer_id="m1",
        channel="dashboard",
        is_customer_channel=False,
        agent=agent,
    )
    assert _resolve_effective_reasoning_effort(cust_ctx, client) == "low"
    assert _resolve_effective_reasoning_effort(mgr_ctx, client) == "high"
    assert _visual_match_vision_enabled(cust_ctx) is False
    assert _auto_flag_unbacked_enabled(cust_ctx) is False
    assert _read_tool_loading_mode(mgr_ctx) == "eager"


@pytest.mark.asyncio
async def test_turn_telemetry_and_runtime_config_overrides():
    from types import SimpleNamespace
    from src.agents.base import _build_turn_telemetry
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _llm_call

    agent = SimpleNamespace(
        role="SUPPORT",
        model="deepseek-flash",
        config=SimpleNamespace(
            tool_choice=None,
            config={
                "manager_reasoning_effort": "medium",
                "parallel_tool_calls": False,
                "token_budget": 32000,
            },
        ),
    )
    mock_client = SimpleNamespace(
        provider="DEEPSEEK",
        model="deepseek-v4.1-flash",
        generate=AsyncMock(
            return_value=ProviderResponse(
                text="تمام يا مدير",
                reasoning_content="Checked metrics and verified cache.",
                model="deepseek-v4.1-flash",
                provider="DEEPSEEK",
                usage={
                    "prompt_tokens": 10000,
                    "completion_tokens": 250,
                    "prompt_cache_hit_tokens": 8500,
                },
            )
        ),
    )
    ctx = PipelineContext(
        message="ملخص اليوم",
        thread_id="t_tel",
        company_id="c1",
        customer_id="m1",
        channel="dashboard",
        agent=agent,
        llm_client=mock_client,
    )
    await _llm_call(ctx, "Base prompt", [])

    call_kwargs = mock_client.generate.await_args.kwargs
    assert call_kwargs["reasoning_effort"] == "medium"
    assert call_kwargs["parallel_tool_calls"] is False
    assert ctx.token_budget == 32000

    telemetry = _build_turn_telemetry(ctx, None, "deepseek-flash", "DEEPSEEK")
    assert telemetry["model"] == "deepseek-v4.1-flash"
    assert telemetry["provider"] == "DEEPSEEK"
    assert telemetry["reasoningEffort"] == "medium"
    assert "Checked metrics" in telemetry["reasoningContent"]
    assert telemetry["promptTokens"] == 10000
    assert telemetry["cachedTokens"] == 8500
    assert telemetry["cacheHitRatio"] == 0.85
    assert telemetry["outputTokens"] == 250
    assert telemetry["tokenBudget"] == 32000
    assert telemetry["historyCompacted"] is False


def test_workflow_snapshot_preserves_turn_telemetry_across_stages():
    from src.pipeline.context import PipelineContext
    from src.pipeline.sdk_workflow import PipelineWorkflowSnapshot

    ctx = PipelineContext(
        message="ملخص",
        thread_id="t1",
        company_id="c1",
        customer_id="m1",
        channel="dashboard",
    )
    ctx.actual_model = "deepseek-v4.1-flash"
    ctx.actual_provider = "DEEPSEEK"
    ctx.llm_usage = {"prompt_tokens": 12000, "completion_tokens": 180, "cached_tokens": 10200}
    ctx.history_compacted = True
    ctx.history_dropped_count = 3
    ctx.offered_tool_count = 24

    snap = PipelineWorkflowSnapshot.from_context(ctx)
    restored = snap.to_context()
    assert restored.actual_model == "deepseek-v4.1-flash"
    assert restored.actual_provider == "DEEPSEEK"
    assert restored.llm_usage == {"prompt_tokens": 12000, "completion_tokens": 180, "cached_tokens": 10200}
    assert restored.history_compacted is True
    assert restored.history_dropped_count == 3
    assert restored.offered_tool_count == 24


@pytest.mark.asyncio
async def test_stream_openai_compat_handles_dict_usage_without_attribute_error():
    """_stream_openai_compat returns ChatCompletion.construct with usage as a dict;
    _generate_openai_compat must extract prompt_cache_hit_tokens cleanly without calling .model_dump() on a dict."""
    from openai.types.chat import ChatCompletion

    client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="dummy")
    streamed_completion = ChatCompletion.construct(
        id="chatcmpl-1",
        created=1,
        model="deepseek-flash",
        object="chat.completion",
        usage={"prompt_tokens": 10000, "completion_tokens": 100, "prompt_cache_hit_tokens": 9000},
        choices=[
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": "تمام", "reasoning_content": "quick check"},
            }
        ],
    )
    with patch.object(client, "_get_pooled_openai_client", return_value=MagicMock()), patch.object(
        client, "_stream_openai_compat", new=AsyncMock(return_value=streamed_completion)
    ):
        resp = await client._generate_openai_compat(
            messages=[{"role": "user", "content": "اختبار"}],
            tools=None,
            options={"on_text": lambda _: None},
        )
    assert resp.text == "تمام"
    assert resp.provider == "DEEPSEEK"
    assert resp.usage["prompt_tokens"] == 10000
    assert resp.usage["prompt_cache_hit_tokens"] == 9000
    assert resp.usage["cache_hit_ratio"] == 0.9




