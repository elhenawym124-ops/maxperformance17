"""Regression tests for esc_fc631a5e8403 (Agency approval modes) & esc_2287e0a58550 (Telegram in-chat setup)."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agency_approval_policy import (
    AGENCY_APPROVAL_ACTIONS,
    evaluate_approval_rule,
    extract_action_amount,
)
from src.tools.definitions.agency import (
    AgencyApprovalModesGetInput,
    agency_approval_modes_get,
)
from src.tools.definitions.telegram_setup import (
    TelegramChannelSetupInput,
    telegram_channel_setup,
)
from src.tools.registry import (
    READ_TOOL_NAMES,
    ROLE_TOOLS,
    get_tool,
    unclassified_mutating_tools,
)
from src.tools.runtime_inventory import effective_chat_tools


def test_agency_approval_policy_pure_evaluation():
    assert evaluate_approval_rule(None, amount=100, today_count=0)["auto_execute"] is False
    assert evaluate_approval_rule({"mode": "HUMAN"}, amount=100, today_count=0)["auto_execute"] is False

    auto = evaluate_approval_rule({"mode": "AUTO"}, amount=50000, today_count=99)
    assert auto["auto_execute"] is True
    assert auto["mode"] == "AUTO"

    # AUTO_WITH_LIMITS within bounds
    within = evaluate_approval_rule(
        {"mode": "AUTO_WITH_LIMITS", "maxAmount": 2000, "maxDailyCount": 3},
        amount=1500,
        today_count=2,
    )
    assert within["auto_execute"] is True
    assert within["daily_count"] == 3

    # Exceeds amount cap -> falls back to HUMAN
    over_amt = evaluate_approval_rule(
        {"mode": "AUTO_WITH_LIMITS", "maxAmount": 2000, "maxDailyCount": 5},
        amount=2500,
        today_count=0,
    )
    assert over_amt["auto_execute"] is False
    assert "سقف التنفيذ" in (over_amt["fallback_reason"] or "")

    # Missing amount when maxAmount is set -> fail-closed to HUMAN
    no_amt = evaluate_approval_rule(
        {"mode": "AUTO_WITH_LIMITS", "maxAmount": 2000, "maxDailyCount": 5},
        amount=None,
        today_count=0,
    )
    assert no_amt["auto_execute"] is False

    # Exceeds daily count -> falls back to HUMAN
    over_cnt = evaluate_approval_rule(
        {"mode": "AUTO_WITH_LIMITS", "maxAmount": 5000, "maxDailyCount": 2},
        amount=500,
        today_count=2,
    )
    assert over_cnt["auto_execute"] is False
    assert "الحد اليومي" in (over_cnt["fallback_reason"] or "")


def test_extract_action_amount():
    assert extract_action_amount({"amount": 450}) == 450.0
    assert extract_action_amount({"new_daily_budget": 1200}) == 1200.0
    assert extract_action_amount({"client_id": "cli_1"}) is None
    assert "agency_payment_record" in AGENCY_APPROVAL_ACTIONS
    assert "agency_client_create" in AGENCY_APPROVAL_ACTIONS


def test_new_tools_registered_and_fail_closed_guard_clean():
    assert unclassified_mutating_tools() == []
    assert "telegram_channel_setup" in READ_TOOL_NAMES
    assert "agency_approval_modes_get" in READ_TOOL_NAMES
    assert get_tool("telegram_channel_setup") is not None
    assert get_tool("agency_approval_modes_get") is not None
    assert "telegram_channel_setup" in ROLE_TOOLS["AGENCY_MANAGER"]
    assert "agency_approval_modes_get" in ROLE_TOOLS["AGENCY_MANAGER"]

    # Persisted AGENCY_MANAGER snapshots still pick up the newly shipped tools
    merged = effective_chat_tools(["agency_overview"], "AGENCY_MANAGER")
    assert "telegram_channel_setup" in merged
    assert "agency_approval_modes_get" in merged

    # telegram_channel_setup input model must NOT accept raw bot tokens
    assert "bot_token" not in TelegramChannelSetupInput.model_fields
    assert "token" not in TelegramChannelSetupInput.model_fields


@pytest.mark.asyncio
async def test_telegram_channel_setup_and_agency_approval_modes_get():
    mock_client = AsyncMock()
    mock_client._request = AsyncMock(
        side_effect=[
            {
                "success": True,
                "isOwner": True,
                "hasBot": False,
                "linked": False,
                "channelStatus": "disconnected",
            },
            {
                "success": True,
                "data": {
                    "settings": {"approvalModes": {"agency_client_create": {"mode": "AUTO"}}},
                    "approvalActionCatalog": [{"actionType": "agency_client_create"}],
                },
            },
        ]
    )
    with patch("src.tools.definitions.telegram_setup.get_backend_client", return_value=mock_client), \
         patch("src.tools.definitions.telegram_setup.asking_user", return_value=("usr_owner", "comp_h2m")), \
         patch("src.tools.definitions.agency.get_backend_client", return_value=mock_client):
        tg_res = await telegram_channel_setup(TelegramChannelSetupInput(company_id="comp_h2m"))
        assert tg_res["success"] is True
        assert tg_res["telegram_setup_card"] is True
        assert tg_res["is_owner"] is True
        assert "ممنوع" in tg_res["note"]

        modes_res = await agency_approval_modes_get(AgencyApprovalModesGetInput(company_id="comp_h2m"))
        assert modes_res["success"] is True
        assert modes_res["approvalModes"]["agency_client_create"]["mode"] == "AUTO"
