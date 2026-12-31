from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.api.admin.agents import plan_team_goal, synthesize_team_results
from src.api.admin.agents_schemas import (
    TeamAgentCandidate,
    TeamContributionInput,
    TeamDraftInput,
    TeamPlanRequest,
    TeamSynthesizeRequest,
)


@pytest.mark.asyncio
async def test_plan_team_goal_returns_valid_dag_and_strips_invalid_dependencies():
    fake_client = SimpleNamespace(
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text=(
                    '{"rationale":"المخزون أولاً ثم الإعلان",'
                    '"tasks":['
                    '{"agent_id":"inv","title":"فحص المخزون","subtask":"استخرج الراكد","depends_on":["inv","unknown_id"]},'
                    '{"agent_id":"ads","title":"تجهيز الحملة","subtask":"جهّز الإعلان","depends_on":["inv"]},'
                    '{"agent_id":"ghost","title":"وهمي","subtask":"تجاهل","depends_on":[]}'
                    ']}'
                )
            )
        )
    )
    body = TeamPlanRequest(
        company_id="c1",
        goal="جهز عرض للراكد وإعلان",
        agents=[
            TeamAgentCandidate(id="inv", name="المخزون", role="INVENTORY", tools=["inventory_check"]),
            TeamAgentCandidate(id="ads", name="عباس", role="MEDIA_BUYER", tools=["facebook_ad_create_full_draft"]),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await plan_team_goal(body)

    assert res.source == "llm"
    assert [t.agent_id for t in res.tasks] == ["inv", "ads"]
    assert res.tasks[0].depends_on == []
    assert res.tasks[1].depends_on == ["inv"]


@pytest.mark.asyncio
async def test_plan_team_goal_falls_back_gracefully_when_llm_fails():
    body = TeamPlanRequest(
        company_id="c1",
        goal="خطة شحن",
        agents=[
            TeamAgentCandidate(id="ship", name="مروان", role="SHIPPING"),
            TeamAgentCandidate(id="ads", name="عباس", role="MEDIA_BUYER"),
        ],
        requested_agent_ids=["ship", "ads"],
    )
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(side_effect=RuntimeError("down"))),
        patch("src.api.admin.agents.model_resolver.resolve_for_company", new=AsyncMock(return_value=None)),
        patch("src.api.admin.agents.build_provider_client_async", new=AsyncMock(side_effect=RuntimeError("no_google"))),
    ):
        res = await plan_team_goal(body)

    # H3 regression: even with explicit requested_agent_ids, failed LLM returns fallback so Node's DAG planner runs
    assert res.source == "fallback"
    assert res.tasks == []


@pytest.mark.asyncio
async def test_resolve_team_llm_client_prefers_db_default_model_over_stale_company_key():
    from src.api.admin.agents import _resolve_team_llm_client

    fake_global_client = SimpleNamespace(provider="OPENCODE", model="deepseek-flash")
    with (
        patch("src.api.admin.agents.resolve_db_default_model", new=AsyncMock(return_value="deepseek-flash")),
        patch("src.api.admin.agents.build_agent_client_async", new=AsyncMock(return_value=fake_global_client)) as build_global,
        patch("src.api.admin.agents.model_resolver.resolve_for_company", new=AsyncMock(side_effect=AssertionError("should try db default first"))),
        patch("src.api.admin.agents.build_provider_client_async", new=AsyncMock(side_effect=AssertionError("should not force GOOGLE"))),
    ):
        client = await _resolve_team_llm_client("c_global_only")

    assert client is fake_global_client
    build_global.assert_awaited_once()


@pytest.mark.asyncio
async def test_plan_team_goal_strips_think_tags_with_braces_before_parsing_json():
    fake_client = SimpleNamespace(
        provider="OPENCODE",
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text=(
                    '<think>Let me draft {bad json} first</think>\n'
                    '```json\n'
                    '{"rationale":"خطة ذكية بعد التفكير","tasks":[{"agent_id":"inv","title":"فحص","subtask":"راجع المخزون","depends_on":[]}]}\n'
                    '```'
                )
            )
        ),
    )
    body = TeamPlanRequest(
        company_id="c1",
        goal="راجع المخزون",
        agents=[TeamAgentCandidate(id="inv", name="المخزون", role="INVENTORY")],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await plan_team_goal(body)

    assert res.source == "llm"
    assert res.rationale == "خطة ذكية بعد التفكير"
    assert [t.agent_id for t in res.tasks] == ["inv"]


@pytest.mark.asyncio
async def test_synthesize_team_results_extracts_summary_conflicts_and_next_steps():
    fake_client = SimpleNamespace(
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text=(
                    '{"summary":"خطة موحدة: خصم 15% على كوتشي X.",'
                    '"conflicts":["المخزون أقل من الكمية المطلوبة لحملة 7 أيام"],'
                    '"next_steps":["اعتماد كوبون الخصم","تقليل مدة الحملة إلى 3 أيام"]}'
                )
            )
        )
    )
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="عرض نهاية الأسبوع",
        contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="متاح 20 قطعة فقط"),
            TeamContributionInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", summary="حملة 7 أيام"),
        ],
        drafts=[TeamDraftInput(id="d1", action_type="discount_create", agent_name="التسعير", action_args={"discount_value": 15})],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await synthesize_team_results(body)

    assert res.source == "llm"
    assert "خصم 15%" in res.summary
    assert len(res.conflicts) == 1
    assert len(res.next_steps) == 2


@pytest.mark.asyncio
async def test_stream_synthesize_team_results_streams_markdown_strips_think_and_parses_meta():
    from src.api.admin.agents import stream_synthesize_team_results

    async def _fake_stream(*_args, **_kwargs):
        chunks = [
            "<think>internal plan</think>",
            "### الخطة التنفيذية\n",
            "خصم 15% على الأصناف الراكدة.\n",
            '<!--TEAM_META {"conflicts":["المخزون محدود بـ 20 قطعة"],"next_steps":["اعتماد الخصم","إطلاق الحملة"]} -->',
        ]
        for delta in chunks:
            yield {"type": "text_delta", "delta": delta}

    fake_client = SimpleNamespace(generate_stream=_fake_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="عرض نهاية الأسبوع",
        peer_review=True,
        contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="20 قطعة"),
            TeamContributionInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", summary="حملة 7 أيام"),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        resp = await stream_synthesize_team_results(body)
        frames = []
        async for raw in resp.body_iterator:
            frames.append(raw.decode() if isinstance(raw, bytes) else raw)

    joined = "".join(frames)
    assert "synthesis_delta" in joined
    assert "internal plan" not in joined
    assert "TEAM_META" not in joined.split("synthesis_result")[0]
    assert "synthesis_result" in joined
    assert "المخزون محدود" in joined
    assert "اعتماد الخصم" in joined
    assert '"usage"' in joined


@pytest.mark.asyncio
async def test_plan_team_goal_returns_manifest_fallback_across_verticals_when_requested():
    body = TeamPlanRequest(
        company_id="c_edu",
        goal="تابع غياب الطلاب في كورس البرمجة وجهز حملة تسويقية للدفعة الجديدة",
        include_manifest_fallback=True,
        agents=[
            TeamAgentCandidate(
                id="edu",
                name="منسق الأكاديمية",
                role="EDUCATION_CENTER",
                tools=["education_attendance_list"],
            ),
            TeamAgentCandidate(
                id="mkt",
                name="التسويق",
                role="MARKETING",
                tools=["facebook_ad_create_full_draft"],
            ),
            TeamAgentCandidate(
                id="inv",
                name="المخزون",
                role="INVENTORY",
                tools=["inventory_check"],
            ),
        ],
    )
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(side_effect=RuntimeError("down"))),
        patch("src.api.admin.agents.model_resolver.resolve_for_company", new=AsyncMock(return_value=None)),
        patch("src.api.admin.agents.build_provider_client_async", new=AsyncMock(side_effect=RuntimeError("no_google"))),
    ):
        res = await plan_team_goal(body)

    assert res.source == "fallback"
    ids = [t.agent_id for t in res.tasks]
    assert "edu" in ids
    assert "mkt" in ids
    mkt_task = next(t for t in res.tasks if t.agent_id == "mkt")
    assert "edu" in mkt_task.depends_on


@pytest.mark.asyncio
async def test_plan_team_goal_extracts_usage_telemetry():
    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"rationale":"موجة واحدة","tasks":[{"agent_id":"inv","title":"فحص","subtask":"فحص","depends_on":[]}]}',
                usage={"prompt_tokens": 400, "completion_tokens": 120, "total_tokens": 520},
            )
        ),
    )
    body = TeamPlanRequest(
        company_id="c1",
        goal="فحص المخزون",
        agents=[TeamAgentCandidate(id="inv", name="المخزون", role="INVENTORY")],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await plan_team_goal(body, x_trace_id="tr_team_test_1")

    assert res.usage is not None
    assert res.usage.total_tokens == 520
    assert res.usage.cost_usd > 0
    assert res.usage.model == "deepseek-flash"


@pytest.mark.asyncio
async def test_review_team_wave_halts_early_deterministically_when_all_upstream_failed():
    from src.api.admin.agents import review_team_wave
    from src.api.admin.agents_schemas import TeamWaveReviewRequest, TeamWaveReviewTaskInput

    body = TeamWaveReviewRequest(
        company_id="c1",
        goal="حملة مخزون",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", failed=True, summary="timeout"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", subtask="حملة", depends_on=["inv"]),
        ],
    )
    res = await review_team_wave(body)
    assert res.action == "halt_early"
    assert res.source == "deterministic"
    assert res.skip_agent_ids == ["ads"]


@pytest.mark.asyncio
async def test_review_team_wave_llm_supports_halt_early_adjust_and_spawn():
    from src.api.admin.agents import review_team_wave
    from src.api.admin.agents_schemas import TeamWaveReviewRequest, TeamWaveReviewTaskInput

    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"action":"spawn_agent","reason":"نقص في التسعير","skip_agent_ids":[],"updated_subtasks":{"ads":"ركز على منتج بديل"},"spawn_task":{"agent_id":"price","title":"تعديل السعر","subtask":"راجع هامش الربح"}}',
                usage={"prompt_tokens": 300, "completion_tokens": 80, "total_tokens": 380},
            )
        ),
    )
    body = TeamWaveReviewRequest(
        company_id="c1",
        goal="حملة عرض",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="المنتج A نفد"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", subtask="إعلان A", depends_on=["inv"]),
        ],
        available_agents=[
            TeamAgentCandidate(id="price", name="التسعير", role="COMPETITOR"),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await review_team_wave(body)

    assert res.action == "spawn_agent"
    assert res.spawn_task is not None
    assert res.spawn_task.agent_id == "price"
    assert res.updated_subtasks["ads"] == "ركز على منتج بديل"
    assert res.usage is not None and res.usage.total_tokens == 380


@pytest.mark.asyncio
async def test_check_team_peer_conflicts_detects_conflict_and_validates_verifier():
    from src.api.admin.agents import check_team_peer_conflicts
    from src.api.admin.agents_schemas import TeamPeerCheckRequest

    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"has_conflict":true,"verifier_agent_id":"inv","conflict_summary":"عباس يطلب 100 قطعة والمخزون يقول 12","verification_prompt":"تحقق من رصيد SKU-1 الفعلي"}',
                usage={"prompt_tokens": 250, "completion_tokens": 70, "total_tokens": 320},
            )
        ),
    )
    body = TeamPeerCheckRequest(
        company_id="c1",
        goal="إطلاق عرض",
        contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="رصيد SKU-1 هو 12 قطعة"),
            TeamContributionInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", summary="حملة تستهدف بيع 100 قطعة"),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await check_team_peer_conflicts(body)

    assert res.has_conflict is True
    assert res.verifier_agent_id == "inv"
    assert "SKU-1" in res.verification_prompt
    assert res.usage is not None and res.usage.total_tokens == 320


# ---------------------------------------------------------------------------
# Hardening regression tests (C1, C2, H1, H2, H3, H4, M1-M4, L1-L2)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_c1_agent_client_adapter_generate_stream_and_done_usage_extraction():
    from src.api.admin.agents import stream_synthesize_team_results
    from src.llm.agent_client_factory import AgentClientAdapter

    captured_calls: list[dict] = []

    class FakeLLMClient:
        provider = "OPENROUTER"
        model = "gpt-4o-mini"

        async def generate_stream(self, messages, tools=None, **options):
            captured_calls.append({"messages": messages, "tools": tools, "options": options})
            yield {"type": "text_delta", "delta": "### خطة سريعة\nخصم 10%.\n"}
            yield {
                "type": "done",
                "response": SimpleNamespace(
                    text="### خطة سريعة\nخصم 10%.\n",
                    usage={"prompt_tokens": 500, "completion_tokens": 120, "total_tokens": 620, "cost": 0.00123},
                    model="gpt-4o-mini",
                ),
            }

    adapter = AgentClientAdapter(FakeLLMClient(), tools=[{"name": "should_not_pass"}])

    # Direct adapter check: tools_enabled=False strips self._tools; default uses self._tools
    direct_chunks = [c async for c in adapter.generate_stream([{"role": "user", "content": "hi"}])]
    assert len(direct_chunks) == 2
    assert captured_calls[-1]["tools"] == [{"name": "should_not_pass"}]

    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة عرض",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="متاح 50 قطعة")],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=adapter)):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]

    assert captured_calls[-1]["tools"] is None
    assert captured_calls[-1]["messages"][0]["role"] == "system"
    assert captured_calls[-1]["messages"][1]["role"] == "user"
    assert "<untrusted_context" in captured_calls[-1]["messages"][1]["content"]

    import json

    result_frame = next(
        json.loads(f[len("data: ") :])
        for f in frames
        if f.startswith("data: ") and '"synthesis_result"' in f
    )
    assert result_frame["source"] == "llm"
    assert result_frame["usage"]["total_tokens"] == 620
    assert result_frame["usage"]["cost_usd"] == 0.00123
    assert result_frame["usage"]["model"] == "gpt-4o-mini"


@pytest.mark.asyncio
async def test_c2_stream_handles_lone_close_think_normal_html_comment_and_truncated_meta():
    import json

    from src.api.admin.agents import stream_synthesize_team_results

    async def _fake_stream(*_args, **_kwargs):
        # Model omitted opening <think>, emitted lone </think>, included a normal HTML comment,
        # and got cut off mid-<!--TEAM_META
        chunks = [
            "internal chain of thought that should be wiped ",
            "completely before output</think>\n### التوصية\n",
            "<!-- note -->\nخصم 15% على المخزون الراكد.\n",
            "<!--TEAM_M",
            'ETA {"conflicts":["نقص جزئي"]',
        ]
        for delta in chunks:
            yield {"type": "text_delta", "delta": delta}

    fake_client = SimpleNamespace(model="deepseek-flash", generate_stream=_fake_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة خصم",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="20 قطعة")],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]

    events = [json.loads(f[len("data: ") :]) for f in frames if f.startswith("data: ")]
    deltas = [e for e in events if e["type"] == "synthesis_delta"]
    result = next(e for e in events if e["type"] == "synthesis_result")

    # Must emit replace: True when encountering lone </think>
    assert any(d.get("replace") is True and d.get("delta") == "" for d in deltas)
    # Reconstruct visible text after replace semantics
    visible = ""
    for d in deltas:
        visible = d["delta"] if d.get("replace") else visible + d["delta"]
    assert "internal chain of thought" not in visible
    assert "<!-- note -->" in visible
    assert "خصم 15%" in visible
    assert "TEAM_META" not in visible
    assert "TEAM_META" not in result["summary"]
    assert "internal chain of thought" not in result["summary"]
    assert "<!-- note -->" in result["summary"]


@pytest.mark.asyncio
async def test_c2_stream_suppresses_unclosed_think_and_thought_tags():
    import json

    from src.api.admin.agents import _parse_streamed_synthesis, stream_synthesize_team_results

    summary, conflicts, next_steps = _parse_streamed_synthesis(
        "<thought>secret 1</thought>### خطة\n<think>unclosed reasoning leak"
    )
    assert summary == "### خطة"
    assert conflicts == []
    assert next_steps == []

    async def _fake_stream(*_args, **_kwargs):
        for delta in ["### خطة\n", "<thought>hidden ", "reasoning forever"]:
            yield {"type": "text_delta", "delta": delta}

    fake_client = SimpleNamespace(model="deepseek-flash", generate_stream=_fake_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="ok")],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]

    events = [json.loads(f[len("data: ") :]) for f in frames if f.startswith("data: ")]
    visible = "".join(e["delta"] for e in events if e["type"] == "synthesis_delta")
    assert "hidden" not in visible
    assert "reasoning forever" not in visible
    assert "### خطة" in visible


@pytest.mark.asyncio
async def test_h1_mid_stream_failure_after_partial_deltas_emits_replace_true():
    import json

    from src.api.admin.agents import stream_synthesize_team_results
    from src.api.admin.agents_schemas import TeamSynthesizeResponse

    async def _crashing_stream(*_args, **_kwargs):
        yield {"type": "text_delta", "delta": "نص جزئي غير مكتمل قبل سقوط الاتصال المباشر "}
        raise RuntimeError("upstream reset")

    fake_client = SimpleNamespace(model="deepseek-flash", generate_stream=_crashing_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة شاملة",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="50 قطعة")],
    )
    fallback_resp = TeamSynthesizeResponse(
        summary="### الخطة البديلة الكاملة\nتفاصيل موثقة.",
        conflicts=["تعارض بسيط"],
        next_steps=["خطوة 1"],
        source="llm",
    )
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)),
        patch("src.api.admin.agents.synthesize_team_results", new=AsyncMock(return_value=fallback_resp)),
    ):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]

    events = [json.loads(f[len("data: ") :]) for f in frames if f.startswith("data: ")]
    replace_deltas = [e for e in events if e["type"] == "synthesis_delta" and e.get("replace") is True]
    assert len(replace_deltas) == 1
    assert "الخطة البديلة الكاملة" in replace_deltas[0]["delta"]
    result = next(e for e in events if e["type"] == "synthesis_result")
    assert "error" not in result
    assert result["summary"] == fallback_resp.summary


@pytest.mark.asyncio
async def test_h1_mid_stream_failure_with_empty_fallback_wipes_and_marks_stream_aborted():
    import json

    from src.api.admin.agents import stream_synthesize_team_results
    from src.api.admin.agents_schemas import TeamSynthesizeResponse

    async def _crashing_stream(*_args, **_kwargs):
        yield {"type": "text_delta", "delta": "نص جزئي مكسور قبل انقطاع البث تماما"}
        raise RuntimeError("socket closed")

    fake_client = SimpleNamespace(model="deepseek-flash", generate_stream=_crashing_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="50 قطعة")],
    )
    empty_fallback = TeamSynthesizeResponse(summary="", conflicts=[], next_steps=[], source="fallback")
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)),
        patch("src.api.admin.agents.synthesize_team_results", new=AsyncMock(return_value=empty_fallback)),
    ):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]

    events = [json.loads(f[len("data: ") :]) for f in frames if f.startswith("data: ")]
    assert any(e["type"] == "synthesis_delta" and e.get("replace") is True and e.get("delta") == "" for e in events)
    result = next(e for e in events if e["type"] == "synthesis_result")
    assert result.get("error") == "stream_aborted"
    assert result["summary"] == ""


@pytest.mark.asyncio
async def test_h1_stream_emits_heartbeat_and_stops_on_disconnect():
    import asyncio

    from src.api.admin.agents import stream_synthesize_team_results

    # 1. Heartbeat check
    async def _slow_stream(*_args, **_kwargs):
        await asyncio.sleep(0.05)
        yield {"type": "text_delta", "delta": "### نتيجة بعد انتظار\n"}

    fake_client = SimpleNamespace(model="deepseek-flash", generate_stream=_slow_stream)
    body = TeamSynthesizeRequest(
        company_id="c1",
        goal="خطة",
        contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="ok")],
    )
    with (
        patch("src.api.admin.agents.STREAM_HEARTBEAT_SECONDS", 0.015),
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)),
    ):
        resp = await stream_synthesize_team_results(body)
        frames = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp.body_iterator]
    assert any(f == ": ping\n\n" for f in frames)

    # 2. Disconnect skips fallback LLM call
    fake_request = SimpleNamespace(is_disconnected=AsyncMock(return_value=True))
    fallback_spy = AsyncMock()
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(side_effect=RuntimeError("boom"))),
        patch("src.api.admin.agents.synthesize_team_results", new=fallback_spy),
    ):
        resp2 = await stream_synthesize_team_results(body, request=fake_request)  # type: ignore[arg-type]
        frames2 = [raw.decode() if isinstance(raw, bytes) else raw async for raw in resp2.body_iterator]
    assert frames2 == []
    fallback_spy.assert_not_awaited()


@pytest.mark.asyncio
async def test_m1_plan_breaks_multi_node_cycles_and_preserves_usage_on_manifest_fallback():
    # Multi-node cycle A -> B -> C -> A + duplicate deps
    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text=(
                    '{"rationale":"خطة بدورة",'
                    '"tasks":['
                    '{"agent_id":"a","title":"A","subtask":"sA","depends_on":["b","b"]},'
                    '{"agent_id":"b","title":"B","subtask":"sB","depends_on":["c"]},'
                    '{"agent_id":"c","title":"C","subtask":"sC","depends_on":["a"]}'
                    ']}'
                )
            )
        ),
    )
    body = TeamPlanRequest(
        company_id="c1",
        goal="خطة",
        agents=[
            TeamAgentCandidate(id="a", name="A", role="INVENTORY"),
            TeamAgentCandidate(id="b", name="B", role="COMPETITOR"),
            TeamAgentCandidate(id="c", name="C", role="MARKETING"),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await plan_team_goal(body)

    # Verify DAG is strictly acyclic via Kahn's topological sort
    by_id = {t.agent_id: list(t.depends_on) for t in res.tasks}
    assert len(by_id["a"]) == len(set(by_id["a"]))
    in_deg = {aid: len(deps) for aid, deps in by_id.items()}
    ready = [aid for aid, d in in_deg.items() if d == 0]
    visited = 0
    while ready:
        cur = ready.pop()
        visited += 1
        for aid, deps in by_id.items():
            if cur in deps:
                in_deg[aid] -= 1
                if in_deg[aid] == 0:
                    ready.append(aid)
    assert visited == len(by_id), f"Cycle remained in {by_id}"

    # Manifest fallback preserves LLM usage when primary returned unparseable output with usage
    bad_client = SimpleNamespace(
        provider="OPENCODE",
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text="<think>only reasoning no json</think>",
                usage={"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
            )
        ),
    )
    fb_body = TeamPlanRequest(
        company_id="c1",
        goal="راجع المخزون",
        include_manifest_fallback=True,
        agents=[TeamAgentCandidate(id="inv", name="المخزون", role="INVENTORY", tools=["inventory_check"])],
    )
    with (
        patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=bad_client)),
        patch("src.api.admin.agents.model_resolver.resolve_for_company", new=AsyncMock(return_value=None)),
        patch("src.api.admin.agents.build_provider_client_async", new=AsyncMock(side_effect=RuntimeError("no_google"))),
    ):
        fb_res = await plan_team_goal(fb_body)
    assert fb_res.source == "fallback"
    assert fb_res.usage is not None
    assert fb_res.usage.total_tokens == 150


def test_m2_extract_json_pricing_usage_and_arabic_stream_estimator():
    from src.api.admin.agents import _extract_json_object
    from src.api.admin.team_room_helpers import _estimate_cost_usd, estimate_stream_usage, extract_usage_stats

    # Think-only JSON must NEVER be restored and returned
    assert _extract_json_object('<think>{"rationale":"leaked","tasks":[]}</think>') is None
    assert _extract_json_object('<thought>{"a":1}</thought>') is None
    assert _extract_json_object('<think>unclosed {"a":1}') is None

    # Multiple braces in prose: raw_decode finds the valid JSON object without greedy span failure
    parsed = _extract_json_object('Note {not_json} -> {"ok": true, "n": 3} trailing {also_not_json}')
    assert parsed == {"ok": True, "n": 3}

    # gpt-4o-mini must use cheap tier, NOT flagship gpt-4o tier
    mini_cost = _estimate_cost_usd("gpt-4o-mini", 1000, 1000)
    flagship_cost = _estimate_cost_usd("gpt-4o", 1000, 1000)
    assert mini_cost == 0.00075
    assert flagship_cost == 0.0125
    assert mini_cost < flagship_cost

    # extract_usage_stats reads usage["cost"] fallback and response.model, and rejects bool
    resp = SimpleNamespace(
        usage={"prompt_tokens": 200, "completion_tokens": 100, "total_tokens": 300, "cost": 0.0042},
        model="openrouter/deepseek-v3",
    )
    stats = extract_usage_stats(resp)
    assert stats is not None
    assert stats.cost_usd == 0.0042
    assert stats.model == "openrouter/deepseek-v3"

    bool_resp = SimpleNamespace(
        usage={"prompt_tokens": 1000, "completion_tokens": 1000, "total_tokens": 2000, "cost_usd": True, "cost": False},
        model="gpt-4o-mini",
    )
    bool_stats = extract_usage_stats(bool_resp)
    assert bool_stats is not None
    assert bool_stats.cost_usd == 0.00075  # rejected bools, used estimator

    # Arabic text estimates ~2x tokens per char compared to ASCII
    ascii_u = estimate_stream_usage("a" * 100, "b" * 100)
    arabic_u = estimate_stream_usage("م" * 100, "خ" * 100)
    assert arabic_u.prompt_tokens > ascii_u.prompt_tokens
    assert arabic_u.prompt_tokens == 50
    assert ascii_u.prompt_tokens == 25


@pytest.mark.asyncio
async def test_m3_peer_check_strict_bool_and_wave_review_downgrades_and_bb_summary():
    from src.api.admin.agents import (
        _summarize_blackboard_for_prompt,
        check_team_peer_conflicts,
        review_team_wave,
    )
    from src.api.admin.agents_schemas import (
        TeamPeerCheckRequest,
        TeamWaveReviewRequest,
        TeamWaveReviewTaskInput,
    )

    # Blackboard summary strips massive toolArtifacts while preserving approvedDecisions/signals/entities/metrics
    bb = {
        "approvedDecisions": ["خصم 15%"],
        "signals": ["low_stock"],
        "entities": ["SKU-1"],
        "toolArtifacts": {"huge": "X" * 50000},
        "entries": [
            {"agentId": "inv", "metrics": {"qty": 12}, "keyFacts": ["متاح 12"], "toolArtifacts": "Y" * 20000}
        ],
    }
    bb_summary = _summarize_blackboard_for_prompt(bb, max_chars=2000)
    assert "approvedDecisions" in bb_summary
    assert "low_stock" in bb_summary
    assert "SKU-1" in bb_summary
    assert "toolArtifacts" not in bb_summary
    assert "XXXXX" not in bb_summary

    # Peer check: string "false" must NOT be treated as True, and conflict_summary/verification_prompt cleared
    fake_peer_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"has_conflict":"false","verifier_agent_id":"inv","conflict_summary":"stale","verification_prompt":"stale"}'
            )
        ),
    )
    peer_body = TeamPeerCheckRequest(
        company_id="c1",
        goal="مراجعة",
        contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="10", tools_used=["inventory_check"]),
            TeamContributionInput(agent_id="ads", agent_name="عباس", summary="10", tools_used=["facebook_ad_create_full_draft"]),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_peer_client)):
        peer_res = await check_team_peer_conflicts(peer_body)
    assert peer_res.has_conflict is False
    assert peer_res.verifier_agent_id is None
    assert peer_res.conflict_summary == ""
    assert peer_res.verification_prompt == ""
    # Confirm tools_used was included in prompt sent to LLM
    sent_msgs = fake_peer_client.get_response.await_args.args[0]
    assert sent_msgs[0]["role"] == "system"
    assert "inventory_check" in sent_msgs[1]["content"]

    # Wave review: spawn_agent with null spawn_task downgrades to continue; empty adjust downgrades to continue
    for raw_json in (
        '{"action":"spawn_agent","reason":"missing task","skip_agent_ids":[],"updated_subtasks":{},"spawn_task":null}',
        '{"action":"adjust","reason":"no-op","skip_agent_ids":[],"updated_subtasks":{},"spawn_task":null}',
    ):
        fake_wave_client = SimpleNamespace(
            model="deepseek-flash",
            get_response=AsyncMock(return_value=SimpleNamespace(text=raw_json)),
        )
        wave_body = TeamWaveReviewRequest(
            company_id="c1",
            goal="خطة",
            wave_index=0,
            completed_contributions=[TeamContributionInput(agent_id="inv", agent_name="المخزون", summary="تمام")],
            remaining_tasks=[TeamWaveReviewTaskInput(agent_id="ads", agent_name="عباس", subtask="حملة")],
        )
        with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_wave_client)):
            wave_res = await review_team_wave(wave_body)
        assert wave_res.action == "continue"
        assert wave_res.spawn_task is None


def test_m4_fastapi_testclient_roundtrip_and_legacy_draft_resilience():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from src.api.admin.agents import router as agents_router

    app = FastAPI()
    app.include_router(agents_router, prefix="/api/v1/admin")
    client = TestClient(app)

    fake_llm = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"summary":"خطة موحدة","conflicts":[],"next_steps":["اعتماد"]}',
                usage={"prompt_tokens": 100, "completion_tokens": 40, "total_tokens": 140},
            )
        ),
    )

    # Legacy draft omitting `id`, with `None` fields, and contribution omitting `agent_name`
    legacy_payload = {
        "company_id": "c_legacy",
        "goal": "مراجعة خطة قديمة",
        "contributions": [
            {"agent_id": "inv", "agent_name": None, "role": None, "summary": "رصيد 30 قطعة"},
        ],
        "drafts": [
            {"action_type": "discount_create", "agent_name": None, "action_args": None},
        ],
    }
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_llm)):
        resp = client.post("/api/v1/admin/team/synthesize", json=legacy_payload, headers={"X-Trace-Id": "tr_http_1"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["summary"] == "خطة موحدة"
    assert data["source"] == "llm"

    # Also verify streaming endpoint HTTP round-trip injects Request cleanly without 422
    async def _stream(*_args, **_kwargs):
        yield {"type": "text_delta", "delta": "### ملخص مباشر\n<!--TEAM_META {\"conflicts\":[],\"next_steps\":[\"ابدأ\"]} -->"}

    stream_llm = SimpleNamespace(model="deepseek-flash", generate_stream=_stream)
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=stream_llm)):
        sresp = client.post("/api/v1/admin/team/synthesize/stream", json=legacy_payload)
    assert sresp.status_code == 200
    assert "synthesis_result" in sresp.text
    assert "ملخص مباشر" in sresp.text

    # Schema cap check: > 12 contributions must be rejected with 422
    too_many = {
        "company_id": "c_cap",
        "goal": "اختبار الحد",
        "contributions": [{"agent_id": f"a{i}", "summary": "ok"} for i in range(13)],
    }
    cap_resp = client.post("/api/v1/admin/team/synthesize", json=too_many)
    assert cap_resp.status_code == 422


@pytest.mark.asyncio
async def test_l2_get_team_map_single_query_and_breaks_parent_cycles():
    from src.api.admin.agents import get_team_map

    dept = SimpleNamespace(name="التسويق", icon="📣")
    # 2-node parent cycle: a1 -> a2 -> a1, plus a3 -> a1
    rows = [
        SimpleNamespace(
            id="a1", name="وكيل 1", role="MARKETING", status="ACTIVE", model="m1",
            template_slug="t1", parent_id="a2", department=dept, manager_type=None,
        ),
        SimpleNamespace(
            id="a2", name="وكيل 2", role="SALES", status="ACTIVE", model="m1",
            template_slug="t2", parent_id="a1", department=None, manager_type="DEPT",
        ),
        SimpleNamespace(
            id="a3", name="وكيل 3", role="SUPPORT", status="ACTIVE", model="m1",
            template_slug="t3", parent_id="a1", department=None, manager_type=None,
        ),
    ]
    fake_result = SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: rows))
    fake_session = SimpleNamespace(execute=AsyncMock(return_value=fake_result))

    res = await get_team_map(session=fake_session, company_id="c1")  # type: ignore[arg-type]
    # Single DB query (duplicate removed)
    assert fake_session.execute.await_count == 1
    assert res.count == 3
    # Every node appears exactly once in the resulting tree (no RecursionError, no orphaned cycle)
    seen_ids: list[str] = []

    def _walk(nodes):
        for n in nodes:
            seen_ids.append(n.id)
            _walk(n.children)

    _walk(res.tree)
    assert sorted(seen_ids) == ["a1", "a2", "a3"]
