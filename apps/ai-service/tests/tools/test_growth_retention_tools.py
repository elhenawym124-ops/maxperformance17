"""Unit tests for 24h Facebook broadcast & Loyalty/Retention composite tools."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.approval_policy import is_read_action
from src.tools.definitions.growth_retention import (
    FacebookBroadcast24hManageInput,
    GrowthAutomationManageInput,
    LoyaltyRetentionManageInput,
    facebook_broadcast_24h_manage,
    growth_automation_manage,
    loyalty_retention_manage,
)
from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool, unclassified_mutating_tools


def test_growth_retention_tools_classified_fail_closed():
    """All composite tools stay in WRITE_TOOL_NAMES while read actions pass via CONDITIONAL_READ_ACTIONS."""
    assert unclassified_mutating_tools() == []
    for name in ("facebook_broadcast_24h_manage", "loyalty_retention_manage", "growth_automation_manage"):
        assert name in WRITE_TOOL_NAMES
        assert name not in DIRECT_WRITE_TOOL_NAMES
        tool = get_tool(name)
        assert tool is not None
        assert tool.approval_mode == "always_require"

    assert is_read_action("facebook_broadcast_24h_manage", {"action": "PREVIEW_ACTIVE_24H"}) is True
    assert is_read_action("facebook_broadcast_24h_manage", {"action": "CREATE_AND_SEND_24H"}) is False
    assert is_read_action("loyalty_retention_manage", {"action": "OVERVIEW"}) is True
    assert is_read_action("loyalty_retention_manage", {"action": "GET_NOTIFICATION_SCHEDULES"}) is True
    assert is_read_action("loyalty_retention_manage", {"action": "UPDATE_LOYALTY_CONFIG"}) is False
    assert is_read_action("loyalty_retention_manage", {"action": "UPDATE_NOTIFICATION_SCHEDULE"}) is False
    assert is_read_action("loyalty_retention_manage", {"action": "UPDATE_CASHBACK"}) is False
    assert is_read_action("growth_automation_manage", {"action": "READ_WHATSAPP_ENGINES"}) is True
    assert is_read_action("growth_automation_manage", {"action": "LIST_META_TEMPLATES"}) is True
    assert is_read_action("growth_automation_manage", {"action": "LIST_FLOWS"}) is True
    assert is_read_action("growth_automation_manage", {"action": "GET_FLOW_STEPS"}) is True
    assert is_read_action("growth_automation_manage", {"action": "LIST_SCHEDULES"}) is True
    assert is_read_action("growth_automation_manage", {"action": "TOGGLE_WHATSAPP_ENGINE"}) is False
    assert is_read_action("growth_automation_manage", {"action": "CREATE_META_TEMPLATE"}) is False
    assert is_read_action("growth_automation_manage", {"action": "SYNC_META_TEMPLATES"}) is False
    assert is_read_action("growth_automation_manage", {"action": "BIND_META_TEMPLATE"}) is False
    assert is_read_action("growth_automation_manage", {"action": "CREATE_FLOW"}) is False
    assert is_read_action("growth_automation_manage", {"action": "TOGGLE_FLOW"}) is False
    assert is_read_action("growth_automation_manage", {"action": "ADD_FLOW_STEP"}) is False
    assert is_read_action("growth_automation_manage", {"action": "UPSERT_SCHEDULE"}) is False
    assert is_read_action("growth_automation_manage", {"action": "TOGGLE_SCHEDULE"}) is False


@pytest.mark.asyncio
async def test_facebook_broadcast_24h_rejects_empty_audience():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(return_value={"data": [{"id": "active-24h", "count": 0}]})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                message="عرض خاص",
                company_id="comp_1",
            )
        )
    assert res["success"] is False
    assert res["error"] == "EMPTY_AUDIENCE_24H"
    assert fake_client._request.await_count == 1  # never created or sent campaign


@pytest.mark.asyncio
async def test_facebook_broadcast_24h_uses_dynamic_24h_window_and_sends():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"data": [{"id": "active-24h", "count": 42}]},
        {"data": {"id": "camp_24h_1"}},
        {"success": True, "campaignId": "camp_24h_1", "status": "sending"},
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                campaign_name="Swan 24h Drop",
                message="خصم ١٥٪ لمدة 24 ساعة",
                company_id="comp_swan",
            )
        )
    assert res["success"] is True
    assert res["campaignId"] == "camp_24h_1"
    assert res["active24hCount"] == 42

    create_call = fake_client._request.await_args_list[1]
    body = create_call.kwargs["json_body"]
    assert body["channel"] == "facebook"
    assert body["audienceMode"] == "dynamic"
    assert body["targetAudience"] == "all"
    assert body["audienceCriteria"] == {"type": "active", "hours": 24}


@pytest.mark.asyncio
async def test_loyalty_update_cashback_hard_cap_and_bridge_auth():
    fake_client = AsyncMock()
    fake_client.request_capability = AsyncMock(return_value={"success": True})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        blocked = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_CASHBACK",
                cashback_percent=80,
                company_id="comp_1",
            )
        )
        assert blocked["success"] is False
        assert blocked["error"] == "POLICY_VIOLATION_CASHBACK_RANGE"
        fake_client.request_capability.assert_not_awaited()

        ok = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_CASHBACK",
                cashback_percent=5,
                company_id="comp_1",
            )
        )
        assert ok["success"] is True
        fake_client.request_capability.assert_awaited_once()


@pytest.mark.asyncio
async def test_facebook_broadcast_24h_recurring_skips_immediate_send():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"data": [{"id": "active-24h", "count": 0}]},
        {"data": {"id": "camp_rec_1", "nextRunAt": "2026-12-20T18:00:00Z"}},
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        blocked = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                message="تذكير يومي",
                recurrence="daily",
                company_id="comp_swan",
            )
        )
        assert blocked["success"] is False
        assert blocked["error"] == "SEND_HOUR_REQUIRED_0_23"

        res = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                campaign_name="Daily 24h",
                message="أهلاً {firstName}",
                recurrence="daily",
                send_hour=20,
                send_minute=30,
                company_id="comp_swan",
            )
        )
    assert res["success"] is True
    assert res["status"] == "recurring_scheduled"
    assert res["campaignId"] == "camp_rec_1"
    assert fake_client._request.await_count == 2  # no immediate /send
    body = fake_client._request.await_args_list[1].kwargs["json_body"]
    assert body["recurrence"] == "daily"
    assert body["sendHour"] == 20
    assert body["sendMinute"] == 30
    assert body["audienceMode"] == "dynamic"
    assert body["audienceCriteria"] == {"type": "active", "hours": 24}


@pytest.mark.asyncio
async def test_loyalty_config_notification_schedule_and_reengagement_fields():
    fake_client = AsyncMock()
    fake_client.request_capability = AsyncMock(return_value={"success": True})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        blocked = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_LOYALTY_CONFIG",
                discount_percent=75,
                company_id="comp_1",
            )
        )
        assert blocked["success"] is False
        assert blocked["error"] == "POLICY_VIOLATION_DISCOUNT_RANGE"

        cfg = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_LOYALTY_CONFIG",
                tiers_enabled=True,
                redeem_points_enabled=True,
                discount_percent=10,
                company_id="comp_1",
            )
        )
        assert cfg["success"] is True
        cfg_call = fake_client.request_capability.await_args_list[0]
        assert cfg_call.args == ("PUT", "/api/v1/hr/customer-loyalty/loyalty-config")
        assert cfg_call.kwargs["json_body"]["tiersEnabled"] is True
        assert cfg_call.kwargs["json_body"]["redeemPointsEnabled"] is True

        sched = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_NOTIFICATION_SCHEDULE",
                event_type="cashback_credited",
                enabled=True,
                active_channel="META_CLOUD",
                delay_value=2,
                delay_unit="HOURS",
                company_id="comp_1",
            )
        )
        assert sched["success"] is True
        sched_call = fake_client.request_capability.await_args_list[1]
        assert sched_call.args == ("PUT", "/api/v1/hr/customer-loyalty/notifications/schedule")
        assert sched_call.kwargs["json_body"]["eventType"] == "CASHBACK_CREDITED"
        assert sched_call.kwargs["json_body"]["enabled"] is True

        reeng = await loyalty_retention_manage(
            LoyaltyRetentionManageInput(
                action="UPDATE_REENGAGEMENT",
                silence_days=45,
                loop_inactive=True,
                loop_points=True,
                company_id="comp_1",
            )
        )
        assert reeng["success"] is True
        reeng_call = fake_client.request_capability.await_args_list[2]
        assert reeng_call.args == ("PUT", "/api/v1/hr/customer-loyalty/re-engagement/settings")
        assert reeng_call.kwargs["json_body"]["inactiveDays"] == 45
        assert reeng_call.kwargs["json_body"]["loops"] == {"inactive": True, "points": True}


@pytest.mark.asyncio
async def test_growth_automation_toggle_and_schedule_validation():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(return_value={"success": True, "isEnabled": True})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="TOGGLE_WHATSAPP_ENGINE",
                engine_key="lead_followup",
                enabled=True,
                company_id="comp_swan",
            )
        )
    assert res["success"] is True
    call = fake_client._request.await_args_list[0]
    assert call.args == ("POST", "/api/v1/whatsapp/automation/engines/lead_followup/toggle")
    assert call.kwargs["json_body"] == {"companyId": "comp_swan", "enabled": True}

    with patch("src.tools.definitions.growth_retention._db_mod.async_session", object()):
        bad_time = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="UPSERT_SCHEDULE",
                schedule_type="DAILY",
                target_time="25:99",
                company_id="comp_swan",
            )
        )
    assert bad_time["success"] is False
    assert bad_time["error"] == "INVALID_TARGET_TIME_HH_MM"


@pytest.mark.asyncio
async def test_growth_automation_meta_templates_and_flows():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"sessions": [{"id": "sess_meta_1", "provider": "META_CLOUD", "status": "CONNECTED"}]},
        {"success": True, "template": {"id": "tpl_1"}},
        {"success": True, "metaTemplateName": "cashback_credited_abc", "metaCategory": "UTILITY", "metaResult": {"id": "meta_123", "status": "PENDING"}},
        {"success": True, "data": {"id": "flow_1"}},
        {"success": True, "data": {"id": "step_1"}},
        {
            "success": True,
            "data": {
                "hasMetaSession": True,
                "engines": [
                    {"key": f"e{i}", "stage": "s", "title": f"Engine {i}", "isEnabled": True, "items": [{"huge": i}] * 20}
                    for i in range(8)
                ],
            },
        },
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        t_res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="CREATE_META_TEMPLATE",
                template_name="Cashback Notice",
                template_category="UTILITY",
                event_type="cashback_credited",
                content="تم إضافة {{1}} جنيه كاش باك لحسابك!",
                publish_to_meta=True,
                company_id="comp_swan",
            )
        )
        assert t_res["success"] is True
        assert t_res["templateId"] == "tpl_1"
        assert t_res["localCategory"] == "CUSTOMER"
        assert t_res["metaCategory"] == "UTILITY"
        assert t_res["metaTemplateName"] == "cashback_credited_abc"
        assert t_res["metaTemplateId"] == "meta_123"
        assert t_res["metaTemplateStatus"] == "PENDING"
        assert t_res["publishedToMeta"] is True
        assert "cashback_credited_abc" in t_res["message"]
        assert fake_client._request.await_args_list[1].args == ("POST", "/api/v1/whatsapp-notifications/templates")
        assert fake_client._request.await_args_list[1].kwargs["json_body"]["category"] == "CUSTOMER"
        assert fake_client._request.await_args_list[2].args == ("POST", "/api/v1/whatsapp-notifications/templates/tpl_1/publish")
        assert fake_client._request.await_args_list[2].kwargs["json_body"] == {
            "companyId": "comp_swan",
            "sessionId": "sess_meta_1",
            "metaCategory": "UTILITY",
        }

        f_res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="CREATE_FLOW",
                flow_name="Post Purchase Loyalty",
                is_general=False,
                channels=["WHATSAPP"],
                company_id="comp_swan",
            )
        )
        assert f_res["success"] is True
        assert fake_client._request.await_args_list[3].args == ("POST", "/api/v1/whatsapp/automation/flows")

        s_res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="ADD_FLOW_STEP",
                flow_id="flow_1",
                delay_days=2,
                delay_unit="DAYS",
                content="إيه رأيك في الطلب؟",
                step_order=1,
                company_id="comp_swan",
            )
        )
        assert s_res["success"] is True
        assert fake_client._request.await_args_list[4].args == ("POST", "/api/v1/whatsapp/automation/flows/flow_1/steps")

        ov = await growth_automation_manage(
            GrowthAutomationManageInput(action="READ_WHATSAPP_ENGINES", company_id="comp_swan")
        )
        assert ov["success"] is True
        assert ov["overview"]["enginesCount"] == 8
        assert "items" not in ov["overview"]["engines"][0]


@pytest.mark.asyncio
async def test_whatsapp_scheduled_broadcast_toggle_flow_and_auto_session():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"sessions": [{"id": "sess_meta_1", "provider": "META_CLOUD", "status": "CONNECTED"}]},
        {"data": {"id": "camp_wa_1", "nextRunAt": "2026-12-20T17:00:00Z"}},
        {"success": True, "data": {"id": "flow_1", "isEnabled": True}},
        {"sessions": [{"id": "sess_meta_1", "provider": "META_CLOUD", "status": "CONNECTED"}]},
        {"templates": [{"id": "l1", "name": "Local 1"}]},
        {"templates": [{"name": "meta_approved_1", "status": "APPROVED", "category": "UTILITY", "language": "ar"}]},
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        wa_missing = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                channel="whatsapp",
                company_id="comp_swan",
            )
        )
        assert wa_missing["success"] is False
        assert wa_missing["error"] == "WA_TEMPLATE_NAME_REQUIRED"

        wa_ok = await facebook_broadcast_24h_manage(
            FacebookBroadcast24hManageInput(
                action="CREATE_AND_SEND_24H",
                channel="whatsapp",
                wa_template_name="loyalty_reminder_v1",
                audience_list_id="list_points_3826",
                recurrence="weekly",
                send_hour=19,
                send_minute=0,
                company_id="comp_swan",
            )
        )
        assert wa_ok["success"] is True
        assert wa_ok["channel"] == "whatsapp"
        assert wa_ok["status"] == "recurring_scheduled"
        wa_body = fake_client._request.await_args_list[1].kwargs["json_body"]
        assert wa_body["channel"] == "whatsapp"
        assert wa_body["waTemplateName"] == "loyalty_reminder_v1"
        assert wa_body["whatsAppSessionId"] == "sess_meta_1"
        assert wa_body["audienceListId"] == "list_points_3826"
        assert wa_body["recurrence"] == "weekly"

        tf_res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="TOGGLE_FLOW",
                flow_id="flow_1",
                enabled=True,
                company_id="comp_swan",
            )
        )
        assert tf_res["success"] is True
        assert fake_client._request.await_args_list[2].args == ("PUT", "/api/v1/whatsapp/automation/flows/flow_1")
        assert fake_client._request.await_args_list[2].kwargs["json_body"] == {"companyId": "comp_swan", "isEnabled": True}

        tpl_res = await growth_automation_manage(
            GrowthAutomationManageInput(action="LIST_META_TEMPLATES", company_id="comp_swan")
        )
        assert tpl_res["success"] is True
        assert tpl_res["metaAvailableCount"] == 1
        assert tpl_res["metaError"] is None
        assert fake_client._request.await_args_list[5].kwargs["params"]["sessionId"] == "sess_meta_1"


@pytest.mark.asyncio
async def test_get_flow_steps_and_approval_rejects_success_false():
    from types import SimpleNamespace
    from src.tools.gateway import ToolResultStatus
    from src.workflows.approval import execute_approved_action

    fake_client = AsyncMock()
    fake_client._request = AsyncMock(return_value={"success": True, "data": [{"id": "st1", "stepOrder": 1}]})
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await growth_automation_manage(
            GrowthAutomationManageInput(action="GET_FLOW_STEPS", flow_id="flow_1", company_id="comp_swan")
        )
    assert res["success"] is True
    assert res["flowId"] == "flow_1"
    assert len(res["steps"]) == 1
    assert fake_client._request.await_args_list[0].args == ("GET", "/api/v1/whatsapp/automation/flows/flow_1/steps")

    fake_repo = AsyncMock()
    fake_repo.transition_status = AsyncMock(
        return_value=SimpleNamespace(
            status="executing",
            action_type="growth_automation_manage",
            company_id="comp_swan",
            action_args={"action": "CREATE_META_TEMPLATE"},
        )
    )
    fake_repo.update_status = AsyncMock()
    fake_gateway = AsyncMock()
    fake_gateway.execute = AsyncMock(
        return_value={"status": ToolResultStatus.SUCCESS, "result": {"success": False, "error": "META_PUBLISH_FAILED"}}
    )
    with (
        patch("src.workflows.approval.ApprovalRepository", return_value=fake_repo),
        patch("src.tools.gateway.gateway", fake_gateway),
    ):
        with pytest.raises(ValueError, match="META_PUBLISH_FAILED"):
            await execute_approved_action("draft_fail_1", AsyncMock())
    fake_repo.update_status.assert_awaited_once_with("draft_fail_1", status="failed")


@pytest.mark.asyncio
async def test_approval_service_approve_fails_on_tool_success_false():
    from types import SimpleNamespace
    from src.services.approval_service import ApprovalService
    from src.tools.gateway import ToolResultStatus

    svc = ApprovalService(AsyncMock())
    approval = SimpleNamespace(
        draft_id="draft_svc_fail_1",
        status="pending",
        action_type="growth_automation_manage",
        company_id="comp_swan",
        action_args={"action": "CREATE_META_TEMPLATE"},
        thread_id="t1",
        customer_id="u1",
        approval_metadata={},
    )
    svc._repo = AsyncMock()
    svc._repo.get_by_draft_id = AsyncMock(return_value=approval)
    svc._repo.transition_status = AsyncMock(return_value=approval)
    svc._repo.update_status = AsyncMock()
    svc._notify = AsyncMock()

    fake_gateway = AsyncMock()
    fake_gateway.execute = AsyncMock(
        return_value={"status": ToolResultStatus.SUCCESS, "result": {"success": False, "error": "REAL_BACKEND_400"}}
    )
    with (
        patch("src.tools.gateway.gateway", fake_gateway),
        patch("src.services.approval_service._log_approval_execution", new=AsyncMock()),
    ):
        out = await svc.approve("draft_svc_fail_1", decided_by="merchant")

    assert out["status"] == "failed"
    assert out["message"] == "REAL_BACKEND_400"
    svc._repo.update_status.assert_awaited_with("draft_svc_fail_1", status="failed")


@pytest.mark.asyncio
async def test_create_meta_template_cleans_up_orphan_when_publish_fails():
    fake_client = AsyncMock()
    fake_client._request = AsyncMock(side_effect=[
        {"sessions": [{"id": "sess_meta_1", "provider": "META_CLOUD", "status": "CONNECTED"}]},
        {"success": True, "template": {"id": "tpl_orphan_1"}},
        RuntimeError("Meta Graph API 400: invalid body"),
        {"success": True},
    ])
    with patch("src.tools.definitions.growth_retention.get_backend_client", return_value=fake_client):
        res = await growth_automation_manage(
            GrowthAutomationManageInput(
                action="CREATE_META_TEMPLATE",
                template_name="تحديث رصيد نقاط الحساب - خدمي",
                template_category="UTILITY",
                event_type="LOYALTY_POINTS_BALANCE",
                content="رصيد نقاطك الحالي هو {{1}} نقطة.",
                publish_to_meta=True,
                company_id="comp_swan",
            )
        )

    assert res["success"] is False
    assert res["publishedToMeta"] is False
    assert "Meta Graph API 400" in res["error"]
    assert fake_client._request.await_args_list[1].kwargs["json_body"]["category"] == "CUSTOMER"
    assert fake_client._request.await_args_list[3].args == (
        "DELETE",
        "/api/v1/whatsapp-notifications/templates/tpl_orphan_1",
    )
    assert fake_client._request.await_args_list[3].kwargs["params"] == {"companyId": "comp_swan"}
