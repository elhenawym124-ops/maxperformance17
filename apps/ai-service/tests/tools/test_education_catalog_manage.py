"""Education catalog management tools + multi-age seasonal package visibility.

Regression tests for platform escalation esc_769db2fee314:
- Merchants needed to add seasonal camps (e.g. Winter Camp: 18h over 2 weeks)
  with custom age brackets (6-8, 9-11, 12-14, 15-17) independent of monthly levels.
- EDUCATION_CENTER agents previously only had education_package_update_price
  and could not create subjects/programs or packages or update package fields.
- education_info collapsed multi-package subjects to min(price) and dropped
  per-package ageFrom/ageTo, hiding multi-bracket camps from parents.
"""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from src.agents.compactor import ToolResultCompactor
from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import (
    create_package,
    create_subject,
    get_center_info,
    update_package,
)
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, merge_role_shipping_tools

REPO_ROOT = Path(__file__).resolve().parents[4]
AGENT_MANIFEST = REPO_ROOT / "apps" / "backend" / "agents" / "education-center-agent" / "agent.json"


def _client() -> AsyncMock:
    client = AsyncMock()
    client.get_education_subjects.return_value = []
    client.get_education_packages.return_value = []
    client.get_education_demo_days.return_value = []
    return client


def test_catalog_tools_are_registered_approval_gated_and_merchant_ops_only():
    pytest.importorskip("agent_framework")
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool
    from src.tools.role_config import get_tool_names_for_role

    role_tools = set(get_tool_names_for_role("EDUCATION_CENTER"))
    manifest = json.loads(AGENT_MANIFEST.read_text(encoding="utf-8"))
    manifest_tools = set(manifest["allowedTools"])
    manifest_approvals = set(manifest["humanApproval"]["requiredTools"])

    for name in (
        "education_subject_create",
        "education_package_create",
        "education_package_update",
        "education_package_update_price",
    ):
        tool = get_tool(name)
        assert tool is not None, f"{name} is not registered"
        assert tool.approval_mode == "always_require"
        assert name in WRITE_TOOL_NAMES
        assert name not in DIRECT_WRITE_TOOL_NAMES
        assert name in MERCHANT_OPS_ONLY_TOOLS
        assert name in role_tools
        assert name in manifest_tools
        assert name in manifest_approvals


def test_persisted_education_agent_receives_new_catalog_tools_in_runtime_merge():
    legacy_snapshot = ["education_info", "education_enroll", "education_demo_day_book"]
    merged = merge_role_shipping_tools(legacy_snapshot, "EDUCATION_CENTER")

    for name in (
        "education_subject_create",
        "education_package_create",
        "education_package_update",
        "education_package_update_price",
    ):
        assert name in merged


@pytest.mark.asyncio
async def test_create_subject_awaits_approval_and_writes_when_approved():
    client = _client()
    client.create_education_subject.return_value = {
        "success": True,
        "data": {"id": "subj_winter", "name": "Winter Camp — فترة إجازة نصف السنة", "price": 0},
    }

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        draft = await create_subject(
            "cmp_1",
            name="Winter Camp — فترة إجازة نصف السنة",
            description="باقة موسمية 18 ساعة خلال أسبوعين",
        )
        assert draft["status"] == "awaiting_approval"
        assert draft["action_type"] == "education_subject_create"
        client.create_education_subject.assert_not_awaited()

        created = await create_subject(
            "cmp_1",
            name="Winter Camp — فترة إجازة نصف السنة",
            description="باقة موسمية 18 ساعة خلال أسبوعين",
            approved=True,
        )

    assert created["success"] is True
    assert created["subject_id"] == "subj_winter"
    client.create_education_subject.assert_awaited_once()


@pytest.mark.asyncio
async def test_create_subject_is_idempotent_on_case_insensitive_name():
    client = _client()
    client.get_education_subjects.return_value = [
        {"id": "subj_existing", "name": "Winter Camp", "isActive": True}
    ]

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_subject("cmp_1", name="  winter camp  ", approved=True)

    assert result["success"] is True
    assert result["already_exists"] is True
    assert result["subject_id"] == "subj_existing"
    client.create_education_subject.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_package_unapproved_writes_nothing_and_returns_draft():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_package(
            company_id="cmp_1",
            name="Winter Camp — فئة 9-11 سنة",
            subject_name="Winter Camp — فترة إجازة نصف السنة",
            hours_count=18,
            session_duration=180,
            price=1500,
            age_from=9,
            age_to=11,
            description="3 أيام أسبوعياً × 3 ساعات لمدة أسبوعين — حضوري",
        )

    assert result["status"] == "awaiting_approval"
    assert result["action_type"] == "education_package_create"
    assert result["action_args"]["age_from"] == 9
    assert result["action_args"]["age_to"] == 11
    assert result["action_args"]["hours_count"] == 18
    assert result["action_args"]["session_duration"] == 180
    assert result["action_args"]["price"] == 1500
    assert "level_number" not in result["action_args"]
    assert "duration_months" not in result["action_args"]
    client.create_education_subject.assert_not_awaited()
    client.create_education_package.assert_not_awaited()


@pytest.mark.asyncio
async def test_create_package_approved_auto_creates_subject_and_handles_custom_ages():
    client = _client()
    client.create_education_subject.return_value = {
        "success": True,
        "data": {"id": "subj_wc", "name": "Winter Camp — فترة إجازة نصف السنة"},
    }
    client.create_education_package.return_value = {
        "success": True,
        "data": {
            "id": "pkg_wc_9_11",
            "subjectId": "subj_wc",
            "name": "Winter Camp — فئة 9-11 سنة",
            "hoursCount": 18,
            "sessionDuration": 180,
            "price": 1500,
            "ageFrom": 9,
            "ageTo": 11,
            "packageType": "GROUP",
            "subject": {"id": "subj_wc", "name": "Winter Camp — فترة إجازة نصف السنة"},
        },
    }

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_package(
            company_id="cmp_1",
            name="Winter Camp — فئة 9-11 سنة",
            subject_name="Winter Camp — فترة إجازة نصف السنة",
            hours_count=18,
            session_duration=180,
            price=1500,
            age_from=9,
            age_to=11,
            description="3 أيام أسبوعياً × 3 ساعات لمدة أسبوعين — حضوري",
            approved=True,
        )

    assert result["success"] is True
    assert result["package_id"] == "pkg_wc_9_11"
    assert result["subject_id"] == "subj_wc"
    assert result["created_subject"] is True
    assert result["ages"] == "9-11"

    pkg_payload = client.create_education_package.await_args.args[1]
    assert pkg_payload["subjectId"] == "subj_wc"
    assert pkg_payload["hoursCount"] == 18
    assert pkg_payload["sessionDuration"] == 180
    assert pkg_payload["price"] == 1500
    assert pkg_payload["ageFrom"] == 9
    assert pkg_payload["ageTo"] == 11
    assert "levelNumber" not in pkg_payload
    assert "durationMonths" not in pkg_payload


@pytest.mark.asyncio
async def test_create_package_recovers_from_parallel_subject_creation_409():
    client = _client()
    client.get_education_subjects.side_effect = [
        [],
        [{"id": "subj_wc", "name": "Winter Camp", "isActive": True}],
    ]
    client.create_education_subject.side_effect = BackendAPIError(
        status_code=409,
        message="مادة بنفس الاسم موجودة بالفعل",
        error_code="CONFLICT",
    )
    client.create_education_package.return_value = {
        "success": True,
        "data": {"id": "pkg_wc_12_14", "subjectId": "subj_wc", "name": "Winter Camp 12-14", "price": 1600, "ageFrom": 12, "ageTo": 14},
    }

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await create_package(
            company_id="cmp_1",
            name="Winter Camp 12-14",
            subject_name="Winter Camp",
            hours_count=18,
            session_duration=180,
            price=1600,
            age_from=12,
            age_to=14,
            approved=True,
        )

    assert result["success"] is True
    assert result["subject_id"] == "subj_wc"
    assert client.create_education_package.await_args.args[1]["subjectId"] == "subj_wc"


@pytest.mark.asyncio
async def test_create_package_rejects_invalid_inputs():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        bad_ages = await create_package("cmp_1", "Camp", 18, 1500, age_from=15, age_to=10, approved=True)
        bad_hours = await create_package("cmp_1", "Camp", 0, 1500, approved=True)
        bad_dur = await create_package("cmp_1", "Camp", 18, 1500, session_duration=5, approved=True)
        bad_type = await create_package("cmp_1", "Camp", 18, 1500, package_type="CAMP", approved=True)

    for res in (bad_ages, bad_hours, bad_dur, bad_type):
        assert res["success"] is False
    client.create_education_package.assert_not_awaited()


@pytest.mark.asyncio
async def test_update_package_patches_only_provided_fields_and_validates_ages():
    client = _client()
    client.get_education_package.return_value = {
        "id": "pkg_1",
        "name": "Winter Camp 9-11",
        "ageFrom": 9,
        "ageTo": 11,
        "price": 1500,
    }
    client.update_education_package.return_value = {
        "success": True,
        "data": {"id": "pkg_1", "name": "Winter Camp 9-11", "price": 1550},
    }

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        empty = await update_package("cmp_1", "pkg_1", name="   ", approved=True)
        assert empty["success"] is False

        bad_age = await update_package("cmp_1", "pkg_1", age_from=14, approved=True)
        assert bad_age["success"] is False

        draft = await update_package("cmp_1", "pkg_1", description="حضوري داخل المركز", price=1550)
        assert draft["status"] == "awaiting_approval"
        assert draft["action_type"] == "education_package_update"
        client.update_education_package.assert_not_awaited()

        updated = await update_package(
            "cmp_1",
            "pkg_1",
            name="",  # empty LLM echo must not blank real name
            description="حضوري داخل المركز",
            price=1550,
            approved=True,
        )

    assert updated["success"] is True
    assert updated["updated_fields"] == ["description", "price"]
    client.update_education_package.assert_awaited_once_with(
        "cmp_1", "pkg_1", {"description": "حضوري داخل المركز", "price": 1550}
    )


@pytest.mark.asyncio
async def test_education_info_surfaces_all_multi_age_seasonal_tiers_in_concise_and_detailed():
    client = _client()
    client.get_education_subjects.return_value = [
        {"id": "subj_1", "name": "Level 1 - Intro", "description": "المستوى 1 — أعمار 6-9 سنة", "isActive": True},
        {"id": "subj_wc", "name": "Winter Camp — إجازة نصف السنة", "description": "6 أيام × 3 ساعات", "isActive": True},
        {"id": "subj_off", "name": "Archived Camp", "description": "قديم", "isActive": False},
    ]
    client.get_education_packages.return_value = [
        {"id": "pkg_l1", "subjectId": "subj_1", "name": "باقة المستوى 1", "hoursCount": 8, "sessionDuration": 120, "price": 1200, "ageFrom": 6, "ageTo": 9, "isActive": True},
        {"id": "pkg_wc_1", "subjectId": "subj_wc", "name": "فئة 6-8 سنوات", "hoursCount": 18, "sessionDuration": 180, "price": 1500, "ageFrom": 6, "ageTo": 8, "description": "حضوري", "packageType": "GROUP", "isActive": True},
        {"id": "pkg_wc_2", "subjectId": "subj_wc", "name": "فئة 9-11 سنة", "hoursCount": 18, "sessionDuration": 180, "price": 1500, "ageFrom": 9, "ageTo": 11, "description": "حضوري", "packageType": "GROUP", "isActive": True},
        {"id": "pkg_wc_3", "subjectId": "subj_wc", "name": "فئة 12-14 سنة", "hoursCount": 18, "sessionDuration": 180, "price": 1600, "ageFrom": 12, "ageTo": 14, "description": "حضوري", "packageType": "GROUP", "isActive": True},
        {"id": "pkg_wc_4", "subjectId": "subj_wc", "name": "فئة 15-17 سنة", "hoursCount": 18, "sessionDuration": 180, "price": 1700, "ageFrom": 15, "ageTo": 17, "description": "حضوري", "packageType": "GROUP", "isActive": True},
        {"id": "pkg_wc_off", "subjectId": "subj_wc", "name": "فئة ملغية", "hoursCount": 18, "sessionDuration": 180, "price": 999, "ageFrom": 18, "ageTo": 20, "isActive": False},
    ]

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        concise = await get_center_info("cmp_1")
        detailed = await get_center_info("cmp_1", response_format="detailed")

    # Concise preserves the 1 monthly level + all 4 active Winter Camp age tiers
    assert len(concise["levels"]) == 5
    ages_prices = {(row["ages"], row["price"], row["hours"]) for row in concise["levels"]}
    assert ("6-9", 1200, 8) in ages_prices
    assert ("6-8", 1500, 18) in ages_prices
    assert ("9-11", 1500, 18) in ages_prices
    assert ("12-14", 1600, 18) in ages_prices
    assert ("15-17", 1700, 18) in ages_prices
    assert concise["price_range"] == {"from": 1200, "to": 1700, "currency": "EGP"}
    assert "packages" not in json.dumps(concise, ensure_ascii=False)

    # Compactor keeps all 5 rows intact
    seen = ToolResultCompactor.enforce_budget(
        ToolResultCompactor.compact(concise, tool_name="education_info"),
        tool_name="education_info",
    )
    compacted_levels = seen["levels"]["items"] if isinstance(seen.get("levels"), dict) else seen["levels"]
    assert len(compacted_levels) == 5

    # Detailed filters inactive subject/package and exposes age_from/age_to/ages/description
    assert detailed["total_subjects"] == 2
    wc_subject = next(s for s in detailed["subjects"] if s["id"] == "subj_wc")
    assert len(wc_subject["packages"]) == 4
    p_9_11 = next(p for p in wc_subject["packages"] if p["id"] == "pkg_wc_2")
    assert p_9_11["ages"] == "9-11"
    assert p_9_11["age_from"] == 9
    assert p_9_11["age_to"] == 11
    assert p_9_11["description"] == "حضوري"
    assert p_9_11["session_duration_minutes"] == 180


@pytest.mark.asyncio
async def test_gateway_strips_spoofed_approval_and_executes_only_when_approval_granted():
    pytest.importorskip("agent_framework")
    from src.tools.gateway import ToolResultStatus, gateway

    client = _client()
    client.create_education_subject.return_value = {
        "success": True,
        "data": {"id": "subj_wc", "name": "Winter Camp"},
    }
    client.create_education_package.return_value = {
        "success": True,
        "data": {
            "id": "pkg_wc_1",
            "subjectId": "subj_wc",
            "name": "Winter Camp — 6-8",
            "hoursCount": 18,
            "sessionDuration": 180,
            "price": 1500,
            "ageFrom": 6,
            "ageTo": 8,
            "packageType": "GROUP",
        },
    }

    with (
        patch("src.tools.education_tools.get_backend_client", return_value=client),
        patch("src.tools.app_scope.is_app_active", new=AsyncMock(return_value=True)),
    ):
        # Spoofed approved=True from model must STILL route to awaiting_approval
        blocked = await gateway.execute(
            "education_package_create",
            "cmp_1",
            input_data={
                "name": "Winter Camp — 6-8",
                "subject_name": "Winter Camp",
                "hours_count": 18,
                "session_duration": 180,
                "price": 1500,
                "age_from": 6,
                "age_to": 8,
                "approved": True,
            },
            approval_granted=False,
        )
        assert blocked["status"] == ToolResultStatus.AWAITING_APPROVAL
        client.create_education_package.assert_not_awaited()

        # Trusted approval_granted=True executes cleanly
        ok = await gateway.execute(
            "education_package_create",
            "cmp_1",
            input_data={
                "name": "Winter Camp — 6-8",
                "subject_name": "Winter Camp",
                "hours_count": 18,
                "session_duration": 180,
                "price": 1500,
                "age_from": 6,
                "age_to": 8,
            },
            approval_granted=True,
        )
        assert ok["status"] == ToolResultStatus.SUCCESS
        assert ok["result"]["success"] is True
        assert ok["result"]["package_id"] == "pkg_wc_1"
        client.create_education_package.assert_awaited_once()



@pytest.mark.asyncio
async def test_same_package_name_is_a_new_package_for_another_age_group_only():
    client = _client()
    client.get_education_subjects.return_value = [{"id": "subj_wc", "name": "Winter Camp", "isActive": True}]
    client.get_education_packages.return_value = [
        {"id": "pkg_6_8", "subjectId": "subj_wc", "name": "Winter Camp", "price": 1500, "ageFrom": 6, "ageTo": 8, "isActive": True},
    ]
    client.create_education_package.return_value = {"success": True, "data": {"id": "pkg_9_11", "subjectId": "subj_wc", "name": "Winter Camp"}}

    async def create(age_from, age_to):
        return await create_package(
            "cmp_1", "Winter Camp", 18, 1500, subject_id="subj_wc", age_from=age_from, age_to=age_to, approved=True
        )

    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        repeated = await create(6, 8)
        assert repeated["already_exists"] is True and repeated["package_id"] == "pkg_6_8"
        client.create_education_package.assert_not_awaited()

        other_ages = await create(9, 11)

    assert other_ages["success"] is True and "already_exists" not in other_ages
    assert other_ages["package_id"] == "pkg_9_11"
    client.create_education_package.assert_awaited_once()
