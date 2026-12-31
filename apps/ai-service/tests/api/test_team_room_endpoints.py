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
