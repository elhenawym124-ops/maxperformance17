"""The inventory the capability manifest reads must match what the chat binds."""

from __future__ import annotations

import pytest

from src.tools.runtime_inventory import (
    MERCHANT_OPS_ONLY_TOOLS,
    SELF_EDIT_ONLY_TOOLS,
    effective_chat_tools,
    is_manager_training_session,
    manager_chat_binding,
    strip_self_edit_tools,
)


def test_manager_binding_adds_the_tools_the_chat_actually_binds():
    # 2026-12-12: the manifest advertised update_agent_instructions /
    # update_agent_capabilities (never bound here) and omitted manage_agent_skill
    # (always bound), so the agent contradicted itself four times.
    assert manager_chat_binding(["education_info"]) == [
        "education_info",
        "record_learned_rule",
        "manage_agent_skill",
        "read_agent_instructions",
        "update_agent_instructions",
        "list_company_skills",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
        "search_tools",
        "update_agent_capabilities",
        "report_platform_request",
        "read_spilled_output",
        "manage_todo",
        "ask_clarify_batch",
        "manage_chat_mute",
    ]


def test_manager_binding_never_duplicates_an_existing_tool():
    tools = manager_chat_binding(
        [
            "education_info",
            "record_learned_rule",
            "manage_agent_skill",
            "read_agent_instructions",
            "update_agent_instructions",
            "list_company_skills",
            "inspect_channel_conversations",
            "read_agent_quality_signals",
            "report_platform_request",
        ]
    )
    assert tools == [
        "education_info",
        "record_learned_rule",
        "manage_agent_skill",
        "read_agent_instructions",
        "update_agent_instructions",
        "list_company_skills",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
        "report_platform_request",
        "search_tools",
        "update_agent_capabilities",
        "read_spilled_output",
        "manage_todo",
        "ask_clarify_batch",
        "manage_chat_mute",
    ]


def test_manager_binding_tolerates_an_empty_row():
    assert manager_chat_binding(None) == [
        "record_learned_rule",
        "manage_agent_skill",
        "read_agent_instructions",
        "update_agent_instructions",
        "list_company_skills",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
        "search_tools",
        "update_agent_capabilities",
        "report_platform_request",
        "read_spilled_output",
        "manage_todo",
        "ask_clarify_batch",
        "manage_chat_mute",
    ]


def test_instruction_self_edit_is_bound_for_any_role_on_the_manager_chat():
    # 2026-12-13: an agent profile chat must be able to propose an edit to its own
    # instructions. The role gate in the registry (SELF_EDIT_ROLES) does not apply
    # on this path: the owner is the one chatting, the pipeline strips `approved`
    # from model arguments, and the write stays pinned to the running agent.
    tools = manager_chat_binding([])
    assert "read_agent_instructions" in tools
    assert "update_agent_instructions" in tools
    # 2026-12-30: it may ask for a tool too; the owner decides on the card.
    assert "update_agent_capabilities" in tools


def test_is_manager_training_session_blocks_customer_channels_and_preview():
    assert is_manager_training_session("dashboard", {"chatMode": "manager"}) is True
    assert is_manager_training_session("merchant", None) is True
    assert is_manager_training_session("dashboard", {"chatMode": "customer_preview"}) is False
    assert is_manager_training_session("store_chat", {"chatMode": "customer_preview"}) is False
    assert is_manager_training_session("whatsapp", None) is False
    assert is_manager_training_session("facebook", None) is False
    assert is_manager_training_session("messenger", None) is False


def test_strip_self_edit_tools_removes_every_self_edit_surface():
    mixed = [
        "education_info",
        "read_agent_instructions",
        "update_agent_instructions",
        "update_agent_capabilities",
        "manage_agent_skill",
        "record_learned_rule",
        "update_agent_identity",
        "list_company_skills",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
        "handoff_to_agent",
    ]
    cleaned = strip_self_edit_tools(mixed)
    assert cleaned == ["education_info", "handoff_to_agent"]
    assert not (set(cleaned) & set(SELF_EDIT_ONLY_TOOLS))


def test_merchant_ops_only_tools_covers_store_wide_shipping_pricing():
    assert "shipping_zone_set" in MERCHANT_OPS_ONLY_TOOLS
    assert "orders_bulk_status_update" in MERCHANT_OPS_ONLY_TOOLS
    assert "facebook_ad_account_connect" in MERCHANT_OPS_ONLY_TOOLS
    assert "facebook_ad_bulk_action" in MERCHANT_OPS_ONLY_TOOLS


def test_persisted_media_buyer_receives_newly_shipped_tools():
    from src.tools.runtime_inventory import held_tools

    old_snapshot = ["facebook_ad_account_info", "facebook_ad_get_decision"]
    merged = held_tools(old_snapshot, role="MEDIA_BUYER")
    for expected in (
        "facebook_ad_accounts_discover",
        "facebook_ad_account_connect",
        "facebook_ad_sync",
        "facebook_ad_daily_insights",
        "facebook_ad_connection_health",
        "facebook_ad_bulk_action",
        "store_profit_analytics",
        "workspace_apps_list",
        "workspace_app_manage",
        "tiktok_ads_report",
        "google_ads_report",
        "ads_cross_platform_summary",
    ):
        assert expected in merged, f"{expected} missing from persisted MEDIA_BUYER runtime tools"


@pytest.mark.skipif(
    not __import__("importlib").util.find_spec("agent_framework"),
    reason="registry needs agent_framework",
)
def test_effective_chat_tools_drops_tools_the_registry_does_not_have():
    tools = effective_chat_tools(
        ["education_info", "made_up_tool_xyz"],
        "EDUCATION_CENTER",
        ["education-center-info"],
    )
    assert "education_info" in tools
    assert "manage_agent_skill" in tools
    assert "made_up_tool_xyz" not in tools


def test_persisted_competitor_agent_receives_the_daily_tracking_tools():
    from src.tools.runtime_inventory import held_tools

    old_snapshot = ["competitor.search", "competitor.read.store", "web.search"]
    needed = {"competitor_check_page_changes", "competitor_auto_discover", "competitor_ad_library_search"}
    merged = held_tools(old_snapshot, role="COMPETITOR")
    assert merged[:3] == old_snapshot and needed <= set(merged)

    # A tool saved under its dotted name is not added twice, and other roles do not get these tools.
    saved = held_tools([*old_snapshot, "competitor.check.page.changes"], role="COMPETITOR")
    assert "competitor_check_page_changes" not in saved
    assert not needed & set(held_tools(old_snapshot, role="SALES"))


def test_persisted_executive_assistant_receives_email_send():
    from src.tools.runtime_inventory import held_tools

    assert "email_send" in held_tools(["order_lookup"], role="EXECUTIVE_ASSISTANT")
    assert "email_send" not in held_tools(["order_lookup"], role="FACEBOOK_SALES_SUPPORT")
    # It writes to outsiders as the company: never from a customer conversation.
    assert "email_send" in MERCHANT_OPS_ONLY_TOOLS
