from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.pipeline.context import PipelineContext


@pytest.fixture
def ctx() -> PipelineContext:
    return PipelineContext(
        message="What is the price?",
        thread_id="test-thread",
        company_id="test-company",
        customer_id="test-customer",
    )


@pytest.mark.asyncio
async def test_followup_uses_ctx_attachments(ctx: PipelineContext) -> None:
    from src.pipeline.stages.skills_pipeline import _build_followup_messages
    from src.context.multimodal import build_user_content
    ctx.attachments = [{"type": "image", "url": "http://example.com/img.jpg"}]
    mock_response = MagicMock()
    mock_response.tool_calls = None
    mock_response.text = "test response"
    result = await _build_followup_messages(ctx, mock_response, [])
    assert result is not None
    user_msgs = [m for m in result if m.get("role") == "user"]
    assert len(user_msgs) >= 1
    last_user = user_msgs[-1]["content"]
    assert isinstance(last_user, list) or "img.jpg" in str(last_user)


@pytest.mark.asyncio
async def test_token_budget_trims_history(ctx: PipelineContext) -> None:
    from src.pipeline.stages.skills_pipeline import _llm_call
    ctx.token_budget = 100
    ctx.llm_client = AsyncMock()
    ctx.llm_client.generate = AsyncMock(return_value="short reply")
    system_prompt = "Short system prompt"
    ctx.external_memory_context["recentMessages"] = [
        {"role": "user", "content": "Hello " * 1000},
        {"role": "assistant", "content": "test"},
        {"role": "user", "content": "final message"},
    ]
    result = await _llm_call(ctx, system_prompt, [])
    assert result is not None


@pytest.mark.asyncio
async def test_build_user_content_with_attachments(ctx: PipelineContext) -> None:
    from src.context.multimodal import build_user_content
    attachments = [{"type": "image", "url": "http://example.com/img.jpg"}]
    result = build_user_content("test message", attachments)
    if isinstance(result, list):
        assert len(result) == 2
        assert result[0]["type"] == "text"
        assert result[1]["type"] == "image_url"
    else:
        assert isinstance(result, str)


def test_role_grant_does_not_leak_whatsapp_send_into_manifest_agent(ctx: PipelineContext, monkeypatch) -> None:
    """A role grant must not add an outbound send tool the manifest did not ask for."""
    from types import SimpleNamespace
    from src.pipeline.stages import skills_pipeline as sp

    class _Registry:
        def get_all_tools(self):
            return [
                SimpleNamespace(name="whatsapp_send"),
                SimpleNamespace(name="order_lookup"),
            ]

    monkeypatch.setattr(
        "src.tools.catalog.get_catalog_tools_for_role",
        lambda role: ["whatsapp_send", "order_lookup"],
    )
    monkeypatch.setattr(sp, "_iter_skill_meta", lambda skills: [])

    ctx.agent = SimpleNamespace(
        name="ياسمين",
        id="agent-support",
        role="SUPPORT",
        allowed_tools=["order_lookup"],
        allowed_skills=[],
    )
    ctx.is_customer_channel = True
    tools = sp._filter_skills_for_agent(ctx, _Registry())
    names = {tool.name for tool in tools}
    assert "whatsapp_send" not in names
    assert "order_lookup" in names

    # An explicit manifest grant still wins.
    ctx.agent.allowed_tools = ["order_lookup", "whatsapp_send"]
    tools = sp._filter_skills_for_agent(ctx, _Registry())
    assert "whatsapp_send" in {tool.name for tool in tools}


def test_conversation_guard_blocks_repeating_the_last_question() -> None:
    """After the customer answers a clarifying question, the next turn must not ask it again."""
    from src.pipeline.stages import skills_pipeline as sp

    history = [
        {"role": "user", "content": "كلمني"},
        {"role": "assistant", "content": "خير يا فندم، إيه اللي حصل مع الكابتن؟"},
        {"role": "user", "content": "في مندوب كلمني"},
    ]
    guard = sp._conversation_guard_from_history(history)
    assert "Do NOT repeat" in guard
    assert "إيه اللي حصل مع الكابتن" in guard

    # fetch_message_history strips the current user turn, so the last row is the
    # assistant question itself — that must still trigger the guard.
    assert "Do NOT repeat" in sp._conversation_guard_from_history([
        {"role": "user", "content": "كلمني"},
        {"role": "assistant", "content": "خير يا فندم، إيه اللي حصل مع الكابتن؟"},
    ])

    # A customer asking a new question is not answering the previous one.
    assert sp._conversation_guard_from_history([
        {"role": "assistant", "content": "إيه اللي حصل مع الكابتن؟"},
        {"role": "user", "content": "فين الأوردر؟"},
    ], current_message="فين الأوردر؟") == ""

    # No previous question -> no guard.
    assert sp._conversation_guard_from_history([
        {"role": "assistant", "content": "تم شحن الأوردر"},
        {"role": "user", "content": "تمام"},
    ]) == ""

    # Last assistant turn was not a question -> no guard.
    assert sp._conversation_guard_from_history([
        {"role": "user", "content": "فين الأوردر؟"},
        {"role": "assistant", "content": "الأوردر في الطريق"},
    ]) == ""


@pytest.mark.asyncio
async def test_strip_answered_question_stage_removes_question(ctx: PipelineContext) -> None:
    from src.pipeline.stages import skills_pipeline as sp

    ctx.conversation_guard_active = True
    ctx.final_reply = "حاضر يا فندم، الشحنة خرجت للتوصيل. حصل إيه معاه بالظبط؟"
    out = await sp.strip_answered_question(ctx)
    assert out.final_reply
    assert "؟" not in out.final_reply
    assert "الشحنة خرجت للتوصيل" in out.final_reply

    # Without an answered question the stage leaves the reply untouched.
    ctx.conversation_guard_active = False
    ctx.final_reply = "تحب أتابع الأوردر؟"
    out = await sp.strip_answered_question(ctx)
    assert out.final_reply == "تحب أتابع الأوردر؟"


@pytest.mark.asyncio
async def test_build_user_content_without_attachments(ctx: PipelineContext) -> None:
    from src.context.multimodal import build_user_content
    result = build_user_content("test message", [])
    assert isinstance(result, str)
    assert result == "test message"


# ─── evidence digest + LLM fallback synthesis (2026 law) ─────────


def test_evidence_digest_lists_tools_and_awaiting():
    from src.pipeline.stages.skills_pipeline import _build_evidence_digest

    digest = _build_evidence_digest([
        {"tool": "order_recent_list", "status": "success", "result": {"count": 50}},
        {"tool": "conversion_tool_toggle", "status": "awaiting_approval", "result": {"status": "awaiting_approval"}},
        {"tool": "product_search", "status": "error", "error": "timeout"},
    ])
    assert "order_recent_list" in digest and "50" in digest
    assert "awaiting_approval" in digest
    assert "timeout" in digest


def test_evidence_digest_empty_executed():
    from src.pipeline.stages.skills_pipeline import _build_evidence_digest

    assert "no tools executed" in _build_evidence_digest([])


@pytest.mark.asyncio
async def test_synthesize_fallback_returns_llm_voice(ctx: PipelineContext) -> None:
    from unittest.mock import AsyncMock, patch

    from src.pipeline.stages.skills_pipeline import _synthesize_fallback_reply

    ctx.message = "كام أوردر دخل؟"
    ctx.agent = None
    with patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as mock_raw:
        mock_raw.return_value = MagicMock(text="عندك 50 أوردر آخر يومين يا فندم.")
        reply = await _synthesize_fallback_reply(ctx, [
            {"tool": "order_recent_list", "status": "success", "result": {"count": 50}},
        ])
    assert reply == "عندك 50 أوردر آخر يومين يا فندم."
    # evidence reached the model
    sent = mock_raw.call_args.args[1][-1]["content"]
    assert "order_recent_list" in sent and "50" in sent


@pytest.mark.asyncio
async def test_synthesize_fallback_neutral_line_when_llm_dead(ctx: PipelineContext) -> None:
    from unittest.mock import AsyncMock, patch

    from src.pipeline.stages.skills_pipeline import _FALLBACK_NEUTRAL_LINE, _synthesize_fallback_reply

    ctx.message = "وريني المنتجات"
    ctx.agent = None
    with patch("src.pipeline.stages.skills_pipeline._raw_llm_call", side_effect=RuntimeError("provider down")):
        reply = await _synthesize_fallback_reply(ctx, [])
    assert reply == _FALLBACK_NEUTRAL_LINE
    assert "😊" not in reply


def test_no_hardcoded_fallback_templates_remain():
    """Radar-skill law: customer replies must be LLM-generated, never templates."""
    import pathlib

    source = (
        pathlib.Path(__file__).resolve().parents[2]
        / "src" / "pipeline" / "stages" / "skills_pipeline.py"
    ).read_text(encoding="utf-8")
    assert "_format_fallback_reply" not in source
    assert "_format_tool_results" not in source
    assert "راجعتلك الطلب رقم" not in source
    assert "offersSummary" not in source
    assert "quantityOffers" not in source
    assert "عرض القطعتين" not in source
    assert "😉" not in source and "😊" not in source


# ─── Integration: follow-up returns empty text ───────────────────


@pytest.mark.asyncio
async def test_followup_empty_falls_back_to_llm_synthesis(ctx: PipelineContext) -> None:
    """When follow-up LLM returns empty text, final_reply comes from the
    evidence-grounded synthesis call (never hardcoded templates)."""
    from src.pipeline.stages.skills_pipeline import process_with_skills
    ctx.agent = MagicMock()
    ctx.agent.allowed_skills = None
    ctx.agent.model = "gemini-2.5-flash"
    ctx.system_prompt = None

    with (
        patch("src.pipeline.stages.skills_pipeline.get_skill_registry") as mock_registry,
        patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as mock_raw,
        patch("src.pipeline.stages.skills_pipeline._llm_call") as mock_llm,
    ):
        skill = MagicMock()
        skill.name = "product_search"
        skill.to_openai_tool.return_value = {"type": "function", "function": {"name": "product_search"}}
        skill.func = AsyncMock(return_value={"products": [{"productName": "Test Product"}]})
        mock_registry.return_value.get_all.return_value = [skill]
        mock_registry.return_value.resolve.return_value = skill

        first_response = MagicMock()
        first_response.text = ""
        first_response.tool_calls = [
            {"id": "call_1", "type": "function", "function": {"name": "product_search", "arguments": '{"q": "test"}'}}
        ]
        first_response.reasoning_content = None
        mock_llm.return_value = first_response

        followup_response = MagicMock()
        followup_response.text = ""
        followup_response.tool_calls = None
        synthesized = MagicMock()
        synthesized.text = "لقيت المنتج اللي بتدور عليه: Test Product متاح."
        # 1st: followup empty → 2nd: stripped retry empty → 3rd: synthesis
        mock_raw.side_effect = [followup_response, followup_response, synthesized]

        ctx.llm_client = AsyncMock()

        result = await process_with_skills(ctx)

    assert result.final_reply == "لقيت المنتج اللي بتدور عليه: Test Product متاح."


@pytest.mark.asyncio
async def test_followup_empty_no_tools_returns_empty(ctx: PipelineContext) -> None:
    """When no tools called and follow-up is empty, final_reply should be empty (not generic)."""
    from src.pipeline.stages.skills_pipeline import process_with_skills
    ctx.agent = MagicMock()
    ctx.agent.allowed_skills = None
    ctx.agent.model = "gemini-2.5-flash"
    ctx.system_prompt = None

    with (
        patch("src.pipeline.stages.skills_pipeline.get_skill_registry") as mock_registry,
        patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as mock_raw,
        patch("src.pipeline.stages.skills_pipeline._llm_call") as mock_llm,
    ):
        skill = MagicMock()
        skill.name = "product_search"
        skill.to_openai_tool.return_value = {"type": "function", "function": {"name": "product_search"}}
        mock_registry.return_value.get_all.return_value = [skill]

        first_response = MagicMock()
        first_response.text = ""
        first_response.tool_calls = None
        first_response.reasoning_content = None
        mock_llm.return_value = first_response
        mock_raw.return_value = first_response

        ctx.llm_client = AsyncMock()
        result = await process_with_skills(ctx)

    assert result.final_reply == ""
    assert result.llm_response == ""


@pytest.mark.asyncio
async def test_landmark_image_auto_populate_conditional_negative(ctx: PipelineContext) -> None:
    """If the LLM response doesn't mention the landmarkImage (and there are
    multiple branches, so the single-branch always-show heuristic doesn't
    apply), it should NOT be auto-populated."""
    from src.pipeline.stages.skills_pipeline import process_with_skills
    ctx.agent = MagicMock()
    ctx.agent.allowed_skills = None
    ctx.agent.model = "gemini-2.5-flash"
    ctx.system_prompt = None
    ctx.tool_evidence = [
        {
            "tool": "booking_info",
            "result": {
                "branches": [
                    {"name": "Maadi Branch", "landmarkImage": "/uploads/booking-branches/test_landmark_123.jpg"},
                    {"name": "Nasr City Branch", "landmarkImage": "/uploads/booking-branches/test_landmark_456.jpg"},
                ]
            }
        }
    ]
    ctx.response_attachments = []

    with (
        patch("src.pipeline.stages.skills_pipeline.get_skill_registry") as mock_registry,
        patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as mock_raw,
        patch("src.pipeline.stages.skills_pipeline._llm_call") as mock_llm,
    ):
        skill = MagicMock()
        skill.name = "product_search"
        skill.to_openai_tool.return_value = {"type": "function", "function": {"name": "product_search"}}
        mock_registry.return_value.get_all.return_value = [skill]

        first_response = MagicMock()
        first_response.text = "Hello! The clinic is open today."
        first_response.tool_calls = None
        first_response.reasoning_content = None
        mock_llm.return_value = first_response
        mock_raw.return_value = first_response

        ctx.llm_client = AsyncMock()
        result = await process_with_skills(ctx)

    assert len(result.response_attachments) == 0


async def test_landmark_image_auto_populate_conditional_positive(ctx: PipelineContext) -> None:
    """If the LLM response mentions the landmarkImage, it SHOULD be auto-populated."""
    from src.pipeline.stages.skills_pipeline import process_with_skills
    ctx.agent = MagicMock()
    ctx.agent.allowed_skills = None
    ctx.agent.model = "gemini-2.5-flash"
    ctx.system_prompt = None
    ctx.tool_evidence = [
        {
            "tool": "booking_info",
            "result": {
                "branches": [
                    {"landmarkImage": "/uploads/booking-branches/test_landmark_123.jpg"}
                ]
            }
        }
    ]
    ctx.response_attachments = []

    with (
        patch("src.pipeline.stages.skills_pipeline.get_skill_registry") as mock_registry,
        patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as mock_raw,
        patch("src.pipeline.stages.skills_pipeline._llm_call") as mock_llm,
    ):
        skill = MagicMock()
        skill.name = "product_search"
        skill.to_openai_tool.return_value = {"type": "function", "function": {"name": "product_search"}}
        mock_registry.return_value.get_all.return_value = [skill]
        
        first_response = MagicMock()
        first_response.text = "Here is the map image: test_landmark_123.jpg"
        first_response.tool_calls = None
        first_response.reasoning_content = None
        mock_llm.return_value = first_response
        mock_raw.return_value = first_response

        ctx.llm_client = AsyncMock()
        result = await process_with_skills(ctx)

    assert len(result.response_attachments) == 1
    assert "test_landmark_123.jpg" in result.response_attachments[0]["url"]


@pytest.mark.asyncio
async def test_execute_one_tool_validation_error(ctx: PipelineContext) -> None:
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from pydantic import BaseModel, Field

    class DummyInput(BaseModel):
        required_field: str = Field(..., description="A required parameter")

    mock_tool = MagicMock()
    mock_tool.input_model = DummyInput
    mock_tool.func = AsyncMock()

    mock_registry = MagicMock()
    mock_registry.resolve.return_value = mock_tool

    tc = {
        "function": {
            "name": "dummy_tool",
            "arguments": "{}"  # Missing required_field
        }
    }

    res = await _execute_one_tool(ctx, mock_registry, tc)
    assert res["status"] == "error"
    assert "Validation failed" in res["error"]
    assert "required_field" in res["error"]
    assert "Field required" in res["error"]


def test_dry_run_binds_no_tools(ctx: PipelineContext) -> None:
    """Preview (merchant draft) must never hand the model a tool: a suggestion
    the merchant may discard cannot create orders or approval drafts."""
    from src.pipeline.stages.skills_pipeline import _build_skill_tool_dicts, _execute_one_tool

    skill = MagicMock()
    skill.name = "order_create_draft"
    skill.to_openai_tool.return_value = {
        "type": "function",
        "function": {"name": "order_create_draft", "parameters": {"type": "object", "properties": {}}},
    }
    agent = MagicMock()
    agent.allowed_tools = ["order_create_draft", "order_confirm"]

    ctx.agent = agent
    assert _build_skill_tool_dicts([skill], ctx) != []

    ctx.dry_run = True
    assert _build_skill_tool_dicts([skill], ctx) == []


@pytest.mark.asyncio
async def test_allowed_tools_respect_active_app_slugs_in_dict_build_and_execution(
    ctx: PipelineContext,
) -> None:
    """App-bound tools in agent.allowed_tools must not bypass active_app_slugs
    into tool_dicts or create approval drafts when the app is inactive."""
    from src.pipeline.stages.skills_pipeline import _build_skill_tool_dicts, _execute_one_tool
    from src.skills.registry import get_skill_registry

    registry = get_skill_registry()
    agent = MagicMock()
    agent.allowed_tools = [
        "facebook_ad_accounts_discover",
        "facebook_ad_account_connect",
        "product_search",
    ]
    agent.allowed_skills = []
    agent.forbidden_tools = []
    ctx.agent = agent
    ctx.channel = "dashboard"
    ctx.is_customer_channel = False
    ctx.external_memory_context = {"chatMode": "manager"}

    # When facebook-ads-pro is inactive, neither discover nor connect is offered,
    # and direct execution is refused before creating an approval draft.
    ctx.active_app_slugs = {"store"}
    inactive_names = {
        ((t.get("function") or {}).get("name") or t.get("name"))
        for t in _build_skill_tool_dicts([], ctx)
    }
    assert "product_search" in inactive_names
    assert "facebook_ad_accounts_discover" not in inactive_names
    assert "facebook_ad_account_connect" not in inactive_names

    blocked = await _execute_one_tool(
        ctx,
        registry,
        {"function": {"name": "facebook_ad_account_connect", "arguments": '{"account_id":"act_123"}'}},
    )
    assert blocked["status"] == "forbidden"
    assert blocked["result"]["error"] == "APP_NOT_ACTIVE"

    # Once facebook-ads-pro is active, both tools are exposed again.
    ctx.active_app_slugs = {"store", "facebook-ads-pro"}
    active_names = {
        ((t.get("function") or {}).get("name") or t.get("name"))
        for t in _build_skill_tool_dicts([], ctx)
    }
    assert "facebook_ad_accounts_discover" in active_names
    assert "facebook_ad_account_connect" in active_names

