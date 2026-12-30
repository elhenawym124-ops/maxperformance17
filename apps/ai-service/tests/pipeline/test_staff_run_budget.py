"""How far one turn may go: customers keep the tight budget, staff get the safe maximum."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _budget_notice, _max_rounds, _max_tool_calls, process_with_skills


def _ctx(channel: str, customer: bool, agent=None) -> PipelineContext:
    ctx = PipelineContext(message="رتّب عروض الأسبوع", thread_id="t1", company_id="comp1", customer_id="u1")
    ctx.channel = channel
    ctx.is_customer_channel = customer
    ctx.agent = agent
    return ctx


def _agent(**policies) -> SimpleNamespace:
    return SimpleNamespace(config=SimpleNamespace(policies=policies))


def test_customer_runs_keep_todays_budget():
    ctx = _ctx("whatsapp", True, _agent(max_tool_calls_per_run=8, max_rounds=None))
    assert (_max_rounds(ctx), _max_tool_calls(ctx)) == (4, 10)

    ctx = _ctx("whatsapp", True, _agent(max_rounds=6))
    assert _max_rounds(ctx) == 6


@pytest.mark.parametrize("channel", ["dashboard", "desktop", "a2a", None])
def test_staff_runs_get_the_safe_maximum(channel):
    ctx = _ctx(channel, False, _agent(max_tool_calls_per_run=8, max_rounds=None))
    assert (_max_rounds(ctx), _max_tool_calls(ctx)) == (16, 32)


def test_a_customer_flag_wins_over_a_staff_channel_name():
    assert _max_rounds(_ctx("dashboard", True, _agent())) == 4


def test_the_notice_offers_to_continue_only_to_staff():
    staff = _budget_notice(_ctx("dashboard", False), "Step limit reached for this turn (16 rounds).")
    customer = _budget_notice(_ctx("whatsapp", True), "Step limit reached for this turn (4 rounds).")

    assert "كمّل" in staff and "what is still left" in staff
    assert "كمّل" not in customer and "summarize the verified results" in customer


def _tool_response(name: str, query: str) -> MagicMock:
    response = MagicMock()
    response.text = "هبحث دلوقتي وأرجعلك"
    response.tool_calls = [{"id": f"call_{query}", "type": "function", "function": {"name": name, "arguments": f'{{"q": "{query}"}}'}}]
    response.reasoning_content = None
    return response


@pytest.mark.asyncio
async def test_when_rounds_run_out_the_model_reads_the_results_and_says_where_it_stands():
    ctx = _ctx("whatsapp", True)
    ctx.agent = MagicMock()
    ctx.agent.allowed_skills = None
    ctx.agent.model = "gemini-2.5-flash"
    ctx.agent.config.budget = {"maxRounds": 1}
    ctx.system_prompt = None
    ctx.llm_client = AsyncMock()

    with (
        patch("src.pipeline.stages.skills_pipeline.get_skill_registry") as registry,
        patch("src.pipeline.stages.skills_pipeline._raw_llm_call") as raw,
        patch("src.pipeline.stages.skills_pipeline._llm_call") as first,
    ):
        skill = MagicMock()
        skill.name = "product_search"
        skill.to_openai_tool.return_value = {"type": "function", "function": {"name": "product_search"}}
        skill.func = AsyncMock(return_value={"products": [{"productName": "Test Product"}]})
        registry.return_value.get_all.return_value = [skill]
        registry.return_value.resolve.return_value = skill

        first.return_value = _tool_response("product_search", "one")
        closing = MagicMock()
        closing.text = "خلصت البحث عن أول منتجين، وباقي المقارنة."
        closing.tool_calls = None
        # The only round asks for another tool; then the turn has no rounds left.
        raw.side_effect = [_tool_response("product_search", "two"), closing]

        result = await process_with_skills(ctx)

    assert result.final_reply == "خلصت البحث عن أول منتجين، وباقي المقارنة."
    assert raw.await_count == 2
    last = raw.await_args_list[-1]
    assert last.kwargs["tools"] == [] and last.kwargs["tool_choice"] == "none"
    messages = last.args[1]
    assert messages[-1]["role"] == "system" and messages[-1]["content"].startswith("[Budget]: Step limit reached")
    # Both tool results are in front of the model before it answers.
    assert sum(1 for message in messages if message.get("role") == "tool") == 2
