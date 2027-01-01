"""Regression tests for platform escalation esc_275ebc677b0f:
- Demo Day waitlist request tool (education_demo_day_request) when no upcoming Demo Day exists.
- Persisted EDUCATION_CENTER agents receive education_demo_day_request in both manager chat
  and customer channels without leaking MERCHANT_OPS_ONLY_TOOLS onto customer channels.
- education_info surfaces a waitlist hint when upcoming_demo_days is empty.
- education_demo_day_list surfaces pending waitlist requests count & summary.
"""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import get_center_info, list_demo_days, request_demo_day
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, merge_role_shipping_tools

REPO_ROOT = Path(__file__).resolve().parents[4]
AGENT_MANIFEST = REPO_ROOT / "apps" / "backend" / "agents" / "education-center-agent" / "agent.json"


def test_demo_day_request_tool_is_direct_write_and_customer_accessible():
    pytest.importorskip("agent_framework")
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool
    from src.tools.role_config import get_tool_names_for_role

    tool = get_tool("education_demo_day_request")
    assert tool is not None
    assert tool.approval_mode == "never_require"
    assert "education_demo_day_request" in DIRECT_WRITE_TOOL_NAMES
    assert "education_demo_day_request" not in WRITE_TOOL_NAMES
    assert "education_demo_day_request" not in MERCHANT_OPS_ONLY_TOOLS
    assert "education_demo_day_request" in set(get_tool_names_for_role("EDUCATION_CENTER"))

    if AGENT_MANIFEST.exists():
        manifest = json.loads(AGENT_MANIFEST.read_text(encoding="utf-8"))
        assert "education_demo_day_request" in manifest["allowedTools"]
        assert "education_demo_day_request" not in manifest["humanApproval"]["requiredTools"]


def test_persisted_education_agent_receives_demo_day_request_in_chat_and_customer_channels():
    legacy_snapshot = ["education_info", "education_enroll", "education_demo_day_book"]
    merged = merge_role_shipping_tools(legacy_snapshot, "EDUCATION_CENTER")
    assert "education_demo_day_request" in merged

    from src.workflows.orchestration_flow import _build_runtime_agent_from_db

    fake_db_agent = SimpleNamespace(
        id="agent_cdtreps_nour_01",
        name="نور",
        role="EDUCATION_CENTER",
        company_id="cmw4rkr0o00eujuoh37tcjise",
        allowed_tools=list(legacy_snapshot),
        skills=[],
        channels=["whatsapp", "messenger"],
        allowed_skills=[],
        model="deepseek-flash",
        model_policy={},
        config={},
        persona={},
        soul="",
        template_slug="",
    )
    agent, bound_tools = _build_runtime_agent_from_db(fake_db_agent)
    assert "education_demo_day_request" in bound_tools
    # The owner writes to the same agent from their own WhatsApp, so it holds the catalog tools;
    # a customer conversation is never offered them.
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent
    from src.skills.registry import get_skill_registry

    customer = PipelineContext(message="x", thread_id="t", company_id="c", customer_id="u", agent=agent, channel="whatsapp")
    offered = {tool.name for tool in _filter_skills_for_agent(customer, get_skill_registry())}
    assert "education_demo_day_request" in offered
    assert "education_package_create" not in offered
    assert "education_subject_create" not in offered


@pytest.mark.asyncio
async def test_request_demo_day_validates_required_fields():
    res = await request_demo_day(
        company_id="cmp_1",
        student_name="   ",
        phone="01012345678",
    )
    assert "error" in res
    assert "بيانات غير مكتملة" in res["error"]


@pytest.mark.asyncio
async def test_request_demo_day_sends_payload_and_reports_staff_notification():
    client = AsyncMock()
    client.create_education_demo_day_request.return_value = {
        "success": True,
        "alreadyRequested": False,
        "data": {
            "id": "dreq_abc123",
            "studentName": "آدم شريف",
            "phone": "01055556666",
            "age": 10,
            "locationPreference": "OFFLINE",
            "branchName": "فرع مدينة نصر",
            "followUpStatus": "NEW",
            "staffNotified": True,
        },
        "message": "تم تسجيل طلب الديمو داي وإبلاغ فريق المركز للتواصل وتحديد الموعد",
    }
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await request_demo_day(
            company_id="cmp_1",
            student_name="آدم شريف",
            phone="01055556666",
            guardian_name="شريف",
            age=10,
            location_preference="OFFLINE",
            preferred_branch="مدينة نصر",
            notes="يفضل السبت",
            conversation_id="conv_42",
        )

    assert result["success"] is True
    assert result["already_requested"] is False
    assert result["request_id"] == "dreq_abc123"
    assert result["staff_notified"] is True
    assert result["branch_name"] == "فرع مدينة نصر"

    company_arg, payload = client.create_education_demo_day_request.await_args.args
    assert company_arg == "cmp_1"
    assert payload["studentName"] == "آدم شريف"
    assert payload["age"] == 10
    assert payload["locationPreference"] == "OFFLINE"
    assert payload["preferredBranch"] == "مدينة نصر"
    assert payload["conversationId"] == "conv_42"


@pytest.mark.asyncio
async def test_request_demo_day_surfaces_backend_errors():
    client = AsyncMock()
    client.create_education_demo_day_request.side_effect = BackendAPIError(
        "خطأ مؤقت", status_code=500, error_code="ERR"
    )
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await request_demo_day(
            company_id="cmp_1",
            student_name="سارة",
            phone="01000001111",
        )
    assert result["error"] == "خطأ مؤقت"


@pytest.mark.asyncio
async def test_education_info_surfaces_waitlist_hint_when_no_upcoming_demo_days():
    client = AsyncMock()
    client.get_education_subjects.return_value = [
        {"id": "s1", "name": "Winter Camp", "isActive": True}
    ]
    client.get_education_packages.return_value = [
        {"id": "p1", "subjectId": "s1", "name": "6-8", "hoursCount": 18, "price": 1500, "ageFrom": 6, "ageTo": 8, "isActive": True}
    ]
    client.get_education_demo_days.return_value = []

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        concise = await get_center_info("cmp_1")

    assert concise["upcoming_demo_days"] == []
    assert concise["demo_day_waitlist_available"] is True
    assert "education_demo_day_request" in concise["demo_day_waitlist_note"]


@pytest.mark.asyncio
async def test_list_demo_days_includes_pending_waitlist_requests():
    client = AsyncMock()
    client.get_company_timezone.return_value = "Africa/Cairo"
    client.get_education_demo_days.return_value = []
    client.get_education_branches.return_value = [{"id": "b1", "name": "فرع المعادي"}]
    client.get_education_demo_day_requests.return_value = [
        {
            "id": "dreq_1",
            "studentName": "مازن",
            "age": 8,
            "phone": "01022223333",
            "locationPreference": "ONLINE",
            "followUpStatus": "NEW",
            "createdAt": "2026-12-26T08:00:00Z",
        }
    ]

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        board = await list_demo_days("cmp_1")

    assert board["total"] == 0
    assert board["pending_requests_count"] == 1
    assert board["pending_requests"][0]["studentName"] == "مازن"
