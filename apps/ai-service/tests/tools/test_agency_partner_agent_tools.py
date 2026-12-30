from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest


def test_partner_agent_tools_registered_and_exposed():
    from src.tools.app_bindings import app_slug_for_tool
    from src.tools.registry import READ_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool, get_tool_names_for_role
    from src.tools.runtime_inventory import merge_role_shipping_tools

    agency_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    assert {"agency_partner_agents_list", "agency_partner_agent_ask"} <= agency_tools

    merged = set(merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER"))
    assert {"agency_partner_agents_list", "agency_partner_agent_ask"} <= merged

    assert "agency_partner_agents_list" in READ_TOOL_NAMES
    assert "agency_partner_agent_ask" in READ_TOOL_NAMES
    assert "agency_partner_agent_ask" not in WRITE_TOOL_NAMES
    assert get_tool("agency_partner_agents_list") is not None
    assert get_tool("agency_partner_agent_ask") is not None
    assert app_slug_for_tool("agency_partner_agents_list") == "marketing-agency-pro"
    assert app_slug_for_tool("agency_partner_agent_ask") == "marketing-agency-pro"


@pytest.mark.asyncio
async def test_agency_partner_agents_list_for_client_and_all():
    from src.tools.definitions import agency as ag

    fake_manager = SimpleNamespace(
        _load_company_agents_from_db=AsyncMock(return_value=[]),
        list_agents=AsyncMock(
            return_value=[
                {"id": "ag_mb", "name": "مدحت — مدير إعلانات", "role": "MEDIA_BUYER", "status": "ACTIVE"},
                {"id": "ag_hr", "name": "مستشارة HR", "role": "HR_ASSISTANT", "status": "ACTIVE"},
            ]
        ),
    )

    async def _fake_post(cid, path, body, extra_headers=None):
        assert cid == "h2m"
        assert path == "/partnerships/authorize-agent-access"
        return {
            "success": True,
            "data": {
                "partnershipId": "part_75e47739de77ab99",
                "agencyCompanyId": "h2m",
                "agencyName": "H2m",
                "clientCompanyId": "swan_cid",
                "clientName": "Swan",
                "approvedModules": {"ads": "MANAGE", "orders_inventory": "REPORT_ONLY", "inbox": "NONE", "hr": "NONE"},
            },
        }

    with (
        patch("src.services.agent_manager_service.get_agent_manager_service", return_value=fake_manager),
        patch.object(ag, "_agency_post", side_effect=_fake_post),
    ):
        res = await ag.agency_partner_agents_list(
            ag.AgencyPartnerAgentsListInput(client="Swan", company_id="h2m")
        )

    assert res["success"] is True
    assert res["client_company_id"] == "swan_cid"
    by_role = {a["role"]: a for a in res["agents"]}
    assert by_role["MEDIA_BUYER"]["reachable"] is True
    assert by_role["HR_ASSISTANT"]["reachable"] is False


@pytest.mark.asyncio
async def test_agency_partner_agent_ask_picks_ads_agent_audits_and_runs_read_only():
    from src.tools.definitions import agency as ag

    recorded_posts: list[dict] = []
    captured_task: dict = {}

    async def _fake_post(cid, path, body, extra_headers=None):
        recorded_posts.append(body)
        return {
            "success": True,
            "data": {
                "partnershipId": "part_75e47739de77ab99",
                "agencyCompanyId": "h2m",
                "agencyName": "H2m",
                "clientCompanyId": "swan_cid",
                "clientName": "Swan",
                "approvedModules": {"ads": "MANAGE", "orders_inventory": "NONE", "inbox": "NONE", "hr": "NONE"},
            },
        }

    async def _fake_run_agent_task(**kwargs):
        captured_task.update(kwargs)
        return {
            "success": True,
            "reply": "حساب الإعلانات المربوط act_1655883795917522 وفيه 3 حملات نشطة.",
            "agent_id": "ag_mb",
            "agent_name": "مدحت — مدير إعلانات",
            "role": "MEDIA_BUYER",
        }

    fake_manager = SimpleNamespace(
        _load_company_agents_from_db=AsyncMock(return_value=[]),
        list_agents=AsyncMock(
            return_value=[
                {"id": "ag_hr", "name": "HR", "role": "HR_ASSISTANT", "status": "ACTIVE"},
                {"id": "ag_mb", "name": "مدحت — مدير إعلانات", "role": "MEDIA_BUYER", "status": "ACTIVE"},
            ]
        ),
        run_agent_task=AsyncMock(side_effect=_fake_run_agent_task),
    )

    with (
        patch("src.services.agent_manager_service.get_agent_manager_service", return_value=fake_manager),
        patch.object(ag, "_agency_post", side_effect=_fake_post),
    ):
        res = await ag.agency_partner_agent_ask(
            ag.AgencyPartnerAgentAskInput(
                client="Swan",
                task_goal="ما هو حساب الإعلانات المربوط والحملات الشغالة؟",
                company_id="h2m",
            )
        )

    assert res["success"] is True
    assert res["target_role"] == "MEDIA_BUYER"
    assert res["agent_id"] == "ag_mb"
    assert "act_1655883795917522" in res["briefing"]
    assert captured_task["company_id"] == "swan_cid"
    assert captured_task["agent_id"] == "ag_mb"
    assert captured_task["extra_task_fields"]["channel"] == "agency_partner_a2a"
    assert captured_task["extra_task_fields"]["partner_read_only"] is True
    assert captured_task["extra_task_fields"]["partner_approved_modules"] == {
        "ads": "MANAGE",
        "orders_inventory": "NONE",
        "inbox": "NONE",
        "hr": "NONE",
    }
    assert any(p.get("action") == "ASK_AGENT" for p in recorded_posts)


@pytest.mark.asyncio
async def test_agency_partner_agent_ask_denies_disallowed_module():
    from src.tools.definitions import agency as ag

    async def _fake_post(cid, path, body, extra_headers=None):
        return {
            "success": True,
            "data": {
                "partnershipId": "part_1",
                "agencyCompanyId": "h2m",
                "agencyName": "H2m",
                "clientCompanyId": "swan_cid",
                "clientName": "Swan",
                "approvedModules": {"ads": "MANAGE", "orders_inventory": "NONE", "inbox": "NONE", "hr": "NONE"},
            },
        }

    fake_manager = SimpleNamespace(
        _load_company_agents_from_db=AsyncMock(return_value=[]),
        list_agents=AsyncMock(
            return_value=[{"id": "ag_hr", "name": "HR", "role": "HR_ASSISTANT", "status": "ACTIVE"}]
        ),
        run_agent_task=AsyncMock(),
    )

    with (
        patch("src.services.agent_manager_service.get_agent_manager_service", return_value=fake_manager),
        patch.object(ag, "_agency_post", side_effect=_fake_post),
    ):
        res = await ag.agency_partner_agent_ask(
            ag.AgencyPartnerAgentAskInput(
                client="Swan",
                target_role="HR_ASSISTANT",
                task_goal="هات رواتب الموظفين",
                company_id="h2m",
            )
        )

    assert res["success"] is False
    assert res["error"] == "PARTNER_MODULE_DENIED"
    fake_manager.run_agent_task.assert_not_called()


def test_skills_pipeline_partner_read_only_and_module_filtering():
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent

    class _FakeRegistry:
        def __init__(self, names: list[str]):
            self._tools = [SimpleNamespace(name=n) for n in names]

        def get_all_tools(self):
            return list(self._tools)

    tool_pool = [
        "facebook_ad_account_info",
        "facebook_ad_update_budget",
        "order_summary",
        "order_cancel",
        "hr_employees_list",
        "inspect_channel_conversations",
        "delegate_task",
        "my_companies_read",
        "agency_overview",
    ]
    ctx = PipelineContext(
        message="فحص الإعلانات",
        thread_id="partner_a2a_1",
        company_id="swan_cid",
        customer_id="anon",
        channel="agency_partner_a2a",
        partner_read_only=True,
        partner_approved_modules={"ads": "REPORT_ONLY", "orders_inventory": "NONE", "inbox": "NONE", "hr": "NONE"},
        agent=SimpleNamespace(name="Swan EA", role="EXECUTIVE_ASSISTANT", allowed_skills=[], allowed_tools=tool_pool),
    )

    filtered = {t.name for t in _filter_skills_for_agent(ctx, _FakeRegistry(tool_pool))}
    assert "facebook_ad_account_info" in filtered
    assert "facebook_ad_update_budget" not in filtered
    assert "order_summary" not in filtered
    assert "order_cancel" not in filtered
    assert "hr_employees_list" not in filtered
    assert "inspect_channel_conversations" not in filtered
    assert "delegate_task" not in filtered
    assert "my_companies_read" not in filtered
    assert "agency_overview" not in filtered
