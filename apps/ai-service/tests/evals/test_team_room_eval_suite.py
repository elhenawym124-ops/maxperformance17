"""Golden evaluation suite for Team Room v4 (2026 Multi-Agent Architecture).

Covers:
1. Multi-vertical manifest-driven fallback planning across Education, Dental Lab,
   Agency, Clinic, Hotel, HR, and E-commerce (all sourced from roles.manifest.yaml).
2. Read->Write DAG wave dependency ordering without cycles.
3. Inter-wave dynamic gating (halt_early on zero stock / failed dependencies).
4. Bounded 1-round peer conflict verification gating.
5. Streaming synthesis `<think>` stripping + `<!--TEAM_META ... -->` extraction.
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.api.admin.agents import (
    _parse_streamed_synthesis,
    check_team_peer_conflicts,
    review_team_wave,
)
from src.api.admin.agents_schemas import (
    TeamAgentCandidate,
    TeamContributionInput,
    TeamPeerCheckRequest,
    TeamPlanRequest,
    TeamWaveReviewRequest,
    TeamWaveReviewTaskInput,
)
from src.api.admin.team_room_helpers import build_manifest_fallback_plan


@pytest.mark.parametrize(
    "vertical,goal,expected_agent_id",
    [
        ("education", "راجع حضور الطلاب في كورس التصميم واشتراكات الدفعة الجديدة", "ag_edu"),
        ("dental_lab", "افحص حالات تركيبات الزيركون المتأخرة في معمل الأسنان", "ag_dental"),
        ("clinic", "نظم مواعيد المرضى والكشوفات المتأخرة في العيادة", "ag_clinic"),
        ("hotel", "راجع إشغال غرف الفندق وحجوزات النزلاء للموسم", "ag_hotel"),
        ("hr", "راجع حضور وانصراف الموظفين وكشف الرواتب والإجازات", "ag_hr"),
        ("agency", "جهز تقرير تسليمات عملاء الوكالة ومشاريع الشهر", "ag_agency"),
        ("ecommerce", "استخرج الأصناف الراكدة في المخزون وجهز حملة إعلانات", "ag_inv"),
    ],
)
def test_eval_manifest_fallback_selects_right_vertical_specialist(
    vertical: str,
    goal: str,
    expected_agent_id: str,
):
    roster = [
        TeamAgentCandidate(id="ag_edu", name="الأكاديمية", role="EDUCATION_CENTER", tools=["education_student_list"]),
        TeamAgentCandidate(id="ag_dental", name="المعمل", role="DENTAL_LAB", tools=["dental_case_list"]),
        TeamAgentCandidate(id="ag_clinic", name="العيادة", role="CLINIC", tools=["clinic_appointment_list"]),
        TeamAgentCandidate(id="ag_hotel", name="الفندق", role="HOTEL", tools=["hotel_room_availability"]),
        TeamAgentCandidate(id="ag_hr", name="الموارد البشرية", role="HR", tools=["hr_attendance_report"]),
        TeamAgentCandidate(id="ag_agency", name="الوكالة", role="AGENCY", tools=["agency_client_health"]),
        TeamAgentCandidate(id="ag_inv", name="المخزون", role="INVENTORY", tools=["inventory_check"]),
        TeamAgentCandidate(id="ag_ads", name="الإعلانات", role="MEDIA_BUYER", tools=["facebook_ad_create_full_draft"]),
    ]
    plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id=f"c_{vertical}",
            goal=goal,
            agents=roster,
            max_agents=3,
            include_manifest_fallback=True,
        )
    )
    selected_ids = [t.agent_id for t in plan.tasks]
    assert expected_agent_id in selected_ids, f"[{vertical}] expected {expected_agent_id} in {selected_ids}"
    # No self-dependencies or cycles
    for task in plan.tasks:
        assert task.agent_id not in task.depends_on


def test_eval_manifest_fallback_places_read_stage_before_write_stage():
    roster = [
        TeamAgentCandidate(id="ag_inv", name="المخزون", role="INVENTORY", tools=["inventory_check"]),
        TeamAgentCandidate(id="ag_comp", name="المنافسين", role="COMPETITOR", tools=["competitor_price_compare"]),
        TeamAgentCandidate(id="ag_ads", name="الإعلانات", role="MEDIA_BUYER", tools=["facebook_ad_create_full_draft"]),
    ]
    plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_ecom",
            goal="افحص المخزون وأسعار المنافسين ثم جهّز حملة إعلانات",
            agents=roster,
            include_manifest_fallback=True,
        )
    )
    by_id = {t.agent_id: t for t in plan.tasks}
    assert by_id["ag_inv"].depends_on == []
    assert by_id["ag_comp"].depends_on == []
    assert set(by_id["ag_ads"].depends_on) == {"ag_inv", "ag_comp"}


@pytest.mark.asyncio
async def test_eval_wave_review_halts_early_on_zero_stock_signal():
    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"action":"halt_early","reason":"المنتج المستهدف رصيده 0 في المخزون ولا يمكن إطلاق الحملة.","skip_agent_ids":["ads"],"updated_subtasks":{},"spawn_task":null}',
                usage={"prompt_tokens": 220, "completion_tokens": 55, "total_tokens": 275},
            )
        ),
    )
    body = TeamWaveReviewRequest(
        company_id="c1",
        goal="أطلق حملة خصم 20% على كوتشي X",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="كوتشي X: الكمية 0 (نفد بالكامل)"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", subtask="حملة كوتشي X", depends_on=["inv"]),
        ],
        blackboard={"zero_stock_detected": True, "entries": [{"agentId": "inv", "numbers": [0]}]},
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await review_team_wave(body)

    assert res.action == "halt_early"
    assert "ads" in res.skip_agent_ids


@pytest.mark.asyncio
async def test_eval_peer_check_rejects_hallucinated_verifier_id():
    fake_client = SimpleNamespace(
        model="deepseek-flash",
        get_response=AsyncMock(
            return_value=SimpleNamespace(
                text='{"has_conflict":true,"verifier_agent_id":"ghost_agent","conflict_summary":"تعارض","verification_prompt":"تحقق"}',
            )
        ),
    )
    body = TeamPeerCheckRequest(
        company_id="c1",
        goal="مراجعة الأسعار",
        contributions=[
            TeamContributionInput(agent_id="inv", agent_name="المخزون", role="INVENTORY", summary="10 قطع"),
            TeamContributionInput(agent_id="ads", agent_name="عباس", role="MEDIA_BUYER", summary="حملة 50 قطعة"),
        ],
    )
    with patch("src.api.admin.agents._resolve_team_llm_client", new=AsyncMock(return_value=fake_client)):
        res = await check_team_peer_conflicts(body)

    assert res.has_conflict is False
    assert res.verifier_agent_id is None


def test_eval_stream_synthesis_meta_parser_strips_think_and_extracts_json():
    raw = (
        "<think>comparing inventory vs ads budget {ignored}</think>\n"
        "### القرار النهائي\n"
        "- خصم 15% لمدة 3 أيام فقط.\n"
        '<!--TEAM_META {"conflicts":["المخزون يكفي 3 أيام فقط"],"next_steps":["اعتماد الخصم","تفعيل الحملة"]} -->'
    )
    summary, conflicts, next_steps = _parse_streamed_synthesis(raw)
    assert "<think>" not in summary
    assert "TEAM_META" not in summary
    assert "خصم 15%" in summary
    assert conflicts == ["المخزون يكفي 3 أيام فقط"]
    assert next_steps == ["اعتماد الخصم", "تفعيل الحملة"]


def test_eval_h3_education_academy_routes_to_education_not_dental_lab():
    roster = [
        TeamAgentCandidate(id="ag_dental", name="المعمل", role="DENTAL_LAB", tools=["dental_case_list"]),
        TeamAgentCandidate(id="ag_edu", name="المنسق", role="EDUCATION_CENTER", tools=["education_student_list"]),
        TeamAgentCandidate(id="ag_hr", name="الموارد", role="HR_ASSISTANT", tools=["hr_attendance_report"]),
        TeamAgentCandidate(id="ag_ads", name="الإعلانات", role="MEDIA_BUYER", tools=["facebook_ad_create_full_draft"]),
    ]
    # "أكاديمية" contains substring "كاد" and "three leads" contains "hr" and "ads":
    # word-boundary matching + EDUCATION domain must route ONLY to ag_edu, NOT ag_dental/ag_hr/ag_ads.
    plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_edu_h3",
            goal="خطة توسع أكاديمية جديدة ومتابعة three leads فقط",
            agents=roster,
            max_agents=2,
            include_manifest_fallback=True,
        )
    )
    selected_ids = [t.agent_id for t in plan.tasks]
    assert selected_ids[0] == "ag_edu"
    assert "ag_dental" not in selected_ids
    assert "ag_hr" not in selected_ids
    assert "ag_ads" not in selected_ids


def test_eval_h4_deterministic_wave_review_keeps_wave3_task_while_wave2_dep_pending():
    from src.api.admin.team_room_helpers import deterministic_wave_review

    body = TeamWaveReviewRequest(
        company_id="c_h4",
        goal="خطة ثلاث موجات",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="task_a", agent_name="A", role="INVENTORY", failed=True, summary="timeout"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="task_b", agent_name="B", role="COMPETITOR", subtask="تحليل", depends_on=[]),
            TeamWaveReviewTaskInput(
                agent_id="task_c",
                agent_name="C",
                role="MARKETING",
                subtask="حملة",
                depends_on=["task_a", "task_b"],
            ),
        ],
    )
    res = deterministic_wave_review(body)
    # task_b is still pending, so task_c must NOT be skipped yet
    assert res is None


def test_eval_l1_read_only_analysts_stage1_and_store_product_pricing_stage2():
    roster = [
        TeamAgentCandidate(id="ca", name="ليلى", role="CONTENT_ANALYST", tools=[]),
        TeamAgentCandidate(id="sm", name="مدير المتجر", role="STORE_MANAGER", tools=[]),
        TeamAgentCandidate(id="pc", name="المنتجات", role="PRODUCT_CREATOR", tools=[]),
        TeamAgentCandidate(id="pr", name="التسعير", role="PRICING", tools=[]),
    ]
    plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_l1",
            goal="تحليل محتوى وتفاعل ثم تعديل تسعير وكتالوج المنتجات في المتجر",
            agents=roster,
            requested_agent_ids=["ca", "sm", "pc", "pr"],
            include_manifest_fallback=True,
        )
    )
    by_id = {t.agent_id: t for t in plan.tasks}
    assert by_id["ca"].depends_on == []
    assert by_id["sm"].depends_on == ["ca"]
    assert by_id["pc"].depends_on == ["ca"]
    assert by_id["pr"].depends_on == ["ca"]


def test_eval_r2_m2a_transitive_deterministic_wave_review_halts_early():
    from src.api.admin.team_room_helpers import deterministic_wave_review

    # A(failed) -> B -> C must skip BOTH B and C and halt_early (even if C appears before B)
    body = TeamWaveReviewRequest(
        company_id="c_trans",
        goal="خطة ثلاثية متتابعة",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="A", agent_name="المخزون", role="INVENTORY", failed=True, summary="timeout"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="B", agent_name="التسعير", role="PRICING", subtask="تسعير", depends_on=["A"]),
            TeamWaveReviewTaskInput(agent_id="C", agent_name="الإعلانات", role="MEDIA_BUYER", subtask="حملة", depends_on=["B"]),
        ],
    )
    res = deterministic_wave_review(body)
    assert res is not None
    assert res.action == "halt_early"
    assert res.source == "deterministic"
    assert res.skip_agent_ids == ["B", "C"]

    # Reverse task ordering also converges to halt_early skipping both B and C
    rev_body = TeamWaveReviewRequest(
        company_id="c_trans_rev",
        goal="خطة عكسية",
        wave_index=0,
        completed_contributions=[
            TeamContributionInput(agent_id="A", agent_name="المخزون", role="INVENTORY", failed=True, summary="timeout"),
        ],
        remaining_tasks=[
            TeamWaveReviewTaskInput(agent_id="C", agent_name="الإعلانات", role="MEDIA_BUYER", subtask="حملة", depends_on=["B"]),
            TeamWaveReviewTaskInput(agent_id="B", agent_name="التسعير", role="PRICING", subtask="تسعير", depends_on=["A"]),
        ],
    )
    rev_res = deterministic_wave_review(rev_body)
    assert rev_res is not None
    assert rev_res.action == "halt_early"
    assert set(rev_res.skip_agent_ids) == {"B", "C"}


def test_eval_r2_m2b_arabic_routing_avoids_false_positives_and_covers_browser_and_onboarding():
    roster = [
        TeamAgentCandidate(id="ag_support", name="خدمة العملاء", role="SUPPORT", tools=["ticket_list"]),
        TeamAgentCandidate(id="ag_dental", name="المعمل", role="DENTAL_LAB", tools=["dental_case_list"]),
        TeamAgentCandidate(id="ag_agency", name="الوكالة", role="AGENCY", tools=["agency_client_health"]),
        TeamAgentCandidate(id="ag_inv", name="المخزون", role="INVENTORY", tools=["inventory_check"]),
        TeamAgentCandidate(id="ag_growth", name="النمو", role="GROWTH", tools=["growth_funnel"]),
        TeamAgentCandidate(id="ag_browser", name="مساعد المتصفح", role="BROWSER_COPILOT", tools=["browser_read_page"]),
        TeamAgentCandidate(id="ag_onboard", name="الإعداد", role="ONBOARDING", tools=[]),
    ]

    # 1. "الدعم الفني" + "العميل" must route to SUPPORT, NOT DENTAL_LAB ("فني") or AGENCY ("عميل")
    support_plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_ar1",
            goal="مراجعة شكاوى الدعم الفني وتأخر الرد على العميل",
            agents=roster,
            max_agents=3,
            include_manifest_fallback=True,
        )
    )
    support_ids = [t.agent_id for t in support_plan.tasks]
    assert support_ids[0] == "ag_support"
    assert "ag_dental" not in support_ids
    assert "ag_agency" not in support_ids

    # 2. "نموذج استلام بضاعة جديدة للمخزن" must route to INVENTORY, NOT GROWTH ("نمو" inside "نموذج")
    inv_plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_ar2",
            goal="تجهيز نموذج استلام بضاعة جديدة للمخزن",
            agents=roster,
            max_agents=3,
            include_manifest_fallback=True,
        )
    )
    inv_ids = [t.agent_id for t in inv_plan.tasks]
    assert inv_ids[0] == "ag_inv"
    assert "ag_growth" not in inv_ids

    # 3. BROWSER_COPILOT and ONBOARDING domains match and separate into Stage 1 -> Stage 2
    ops_plan = build_manifest_fallback_plan(
        TeamPlanRequest(
            company_id="c_ar3",
            goal="استخراج جدول من تبويب المتصفح ثم إعداد المتجر وربط القنوات",
            agents=roster,
            max_agents=3,
            include_manifest_fallback=True,
        )
    )
    ops_by_id = {t.agent_id: t for t in ops_plan.tasks}
    assert "ag_browser" in ops_by_id
    assert "ag_onboard" in ops_by_id
    assert ops_by_id["ag_browser"].depends_on == []
    assert "ag_browser" in ops_by_id["ag_onboard"].depends_on
