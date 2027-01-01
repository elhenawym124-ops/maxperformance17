"""Single source of truth for the tools an agent actually gets at runtime.

Why this exists (2026-12-12, agentchat_1797113866907_5iyvw): the manager-chat
capability manifest in the Node backend described the agent's tools from a
hand-written list. It advertised `update_agent_instructions` and
`update_agent_capabilities` — which the chat path never binds — and omitted
`manage_agent_skill`, which it always binds. The agent then flipped four times
in one conversation ("مش متاحة" → "موجودة والغلط مني" → "مش متاحة" → "مفيش
مسار تنفيذ") and the owner could not tell what the agent can actually do.

2026-12-13: the owner wanted the opposite behaviour on purpose — an agent in the
agent-profile chat must be able to propose an edit to its own instruction files.
`update_agent_instructions` is bound here for every role: the pipeline strips
`approved` from model arguments, so the turn can only produce an approval draft
the owner clicks, and `_self_edit_target` pins the write to the running agent in
that tenant.

2026-12-30: the owner also wanted the agent to look for a tool it lacks and ask
for it. `search_tools` finds it and `update_agent_capabilities` raises the card:
the owner lends the tool to that conversation or adds it for good. What may be
asked for is decided in `tools/tool_requests.py`.

The inventory is derived here, once, and consumed both by the chat loader
(what gets bound) and by the admin endpoint (what gets advertised).
"""

from __future__ import annotations

from typing import Any

# Bound for every role on the manager-chat path — see `_load_chat_agent`.
MANAGER_CHAT_SELF_TOOLS: tuple[str, ...] = (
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
)

# Tools that MUST NEVER be exposed or executed on customer channels or
# customer_preview mode (OWASP ASI01 / ASI06 defense-in-depth).
SELF_EDIT_ONLY_TOOLS: frozenset[str] = frozenset(
    {
        "read_agent_instructions",
        "update_agent_instructions",
        "update_agent_capabilities",
        "record_learned_rule",
        "manage_agent_skill",
        "update_agent_identity",
        "list_company_skills",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
        "report_platform_request",
    }
)

# Store-wide configuration and bulk operations mutations that stay available on
# merchant/dashboard sessions but must NEVER execute from customer channels
# or customer_preview mode (protection for customer-facing agents like ياسمين).
MERCHANT_OPS_ONLY_TOOLS: frozenset[str] = frozenset(
    {
        "shipping_zone_set",
        "shipping_company_connect",
        "shipping_company_toggle",
        "orders_bulk_status_update",
        "facebook_broadcast_24h_manage",
        "loyalty_retention_manage",
        "growth_automation_manage",
        "return_requests_list",
        "return_request_get",
        "return_options_list",
        "return_request_update",
        "return_contact_record",
        "return_courier_audit",
        "customer_chat_history",
        "returns_requests_list",
        "returns_request_get",
        "returns_request_review",
        "education_subject_create",
        "education_package_create",
        "education_package_update",
        "education_package_update_price",
        "education_demo_lead_workload",
        "education_demo_lead_assign",
        # Reads that cover every customer, not only the one in the conversation.
        "education_funnel_stats",
        "education_notification_logs",
        "education_notification_rules_read",
        "order_recent_list",
        "facebook_ad_account_connect",
        "facebook_ad_bulk_action",
        "storefront_pixel_configure",
        "product_update",
        "product_configure_conversion",
        "conversion_tool_toggle",
        "conversion_tool_set_threshold",
        "workspace_app_manage",
        "email_send",
        "browser_list_nodes",
        "browser_list_tabs",
        "browser_open_tab",
        "browser_focus_tab",
        "browser_read_page",
        "browser_extract_table",
        "browser_fill_and_click",
        "browser_submit_form",
        "order_payment_link",
    }
)


# Reachable only while the owner/manager writes from their own verified WhatsApp
# number or linked Telegram account (the backend verifies ownership before picking
# these channels). An allowlist on purpose: "not a customer channel" also covers
# phone calls and internal runs.
OWNER_WHATSAPP_CHANNEL = "whatsapp_admin"
OWNER_TELEGRAM_CHANNEL = "telegram_admin"
OWNER_DIRECT_CHANNELS: frozenset[str] = frozenset({OWNER_WHATSAPP_CHANNEL, OWNER_TELEGRAM_CHANNEL})
OWNER_WHATSAPP_TOOLS: frozenset[str] = frozenset({"save_owner_knowledge"})


# Read what the asking person may see in their other companies, so they are offered only where that person is
# signed in (the dashboard and the apps) or linked their phone/Telegram. An allowlist, as above.
SIGNED_IN_CHANNELS: frozenset[str] = frozenset({"dashboard", "merchant"})
SIGNED_IN_USER_TOOLS: frozenset[str] = frozenset({"my_companies_read"})
# Also need to know who is asking, but belong to one agent's job: a linked owner's other agents never get them.
ASKER_ONLY_TOOLS: frozenset[str] = frozenset({"education_demo_lead_workload", "education_demo_lead_assign"})


def signed_in_user(ctx: Any) -> str | None:
    """The person whose own companies the agent may read, or None.

    In the dashboard and the apps the customer id is the signed-in user's id. On WhatsApp / Telegram it is a
    customer row, so only the id the backend sent for a linked owner counts.
    """
    channel = getattr(ctx, "channel", None)
    if is_owner_whatsapp(channel):
        return str(getattr(ctx, "asking_user_id", None) or "").strip() or None
    if str(channel or "").strip().lower() not in SIGNED_IN_CHANNELS:
        return None
    user_id = str(getattr(ctx, "customer_id", None) or "").strip()
    return user_id if user_id and user_id not in {"anonymous", "merchant_admin", "merchant"} else None


def is_owner_whatsapp(channel: Any) -> bool:
    return str(channel or "").strip().lower() in OWNER_DIRECT_CHANNELS


is_owner_direct_channel = is_owner_whatsapp


def is_manager_training_session(
    channel: Any,
    memory_context: dict[str, Any] | None = None,
) -> bool:
    """True only when the session is an authenticated manager/training turn.

    Returns False for any customer channel (WhatsApp, Messenger, storefront,
    store_chat, ...) and for the agent-profile's `customer_preview` toggle.
    """
    ctx_map = memory_context if isinstance(memory_context, dict) else {}
    chat_mode = str(ctx_map.get("chatMode") or ctx_map.get("chat_mode") or "").strip().lower()
    if chat_mode == "customer_preview":
        return False

    try:
        from src.pipeline.reply_policy import is_customer_channel

        if channel and is_customer_channel(channel):
            return False
    except Exception:
        key = str(channel or "").strip().lower()
        if key in {
            "whatsapp",
            "messenger",
            "facebook",
            "facebook_messenger",
            "instagram",
            "instagram_dm",
            "telegram",
            "chat",
            "web_chat",
            "store_chat",
            "site",
            "storefront",
        }:
            return False

    return True


def strip_self_edit_tools(allowed_tools: list[str] | None) -> list[str]:
    """Remove all self-edit/training-only tools for customer or preview sessions."""
    from src.tools.names import canonical_tool_name

    result: list[str] = []
    for tool in allowed_tools or []:
        name = str(tool or "").strip()
        if not name:
            continue
        if canonical_tool_name(name).lower() in SELF_EDIT_ONLY_TOOLS:
            continue
        if name not in result:
            result.append(name)
    return result


def _add(names: list[str], value: Any) -> None:
    name = str(value or "").strip()
    if name and name not in names:
        names.append(name)


def merge_role_shipping_tools(
    allowed_tools: list[str] | None,
    role: str | None = None,
) -> list[str]:
    """Ensure persisted DB agents receive newly added Turbo ticket & shipment chat tools.

    Existing DB agents carry a saved `allowed_tools` snapshot from spawn time and
    skip the `if not allowed_tools` role fallback, so newly introduced tools like
    `shipment_conversation_*` never reached live agent-profile chats.
    """
    from src.tools.names import canonical_tool_name

    tools: list[str] = []
    for tool in allowed_tools or []:
        _add(tools, tool)

    canonical_set = {canonical_tool_name(t).lower() for t in tools}

    role_granted: set[str] = set()
    if role:
        try:
            from src.tools.role_config import get_tool_names_for_role

            role_granted = {
                canonical_tool_name(t).lower()
                for t in get_tool_names_for_role(str(role).upper())
            }
        except Exception:
            role_granted = set()

    shipping_signal = {
        "shipping_ticket_list",
        "shipping_ticket_get",
        "shipping_thread_list",
        "shipment_track",
        "courier_status",
    }
    has_shipping_surface = bool(canonical_set & shipping_signal) or bool(
        role_granted & {"shipment_conversation_list", "shipment_conversation_get"}
    )

    if has_shipping_surface:
        for candidate in ("shipment_conversation_list", "shipment_conversation_get"):
            if candidate not in canonical_set:
                _add(tools, candidate)
                canonical_set.add(candidate)

        if "shipment_conversation_send" in role_granted or "shipping_ticket_reply" in canonical_set:
            if "shipment_conversation_send" not in canonical_set:
                _add(tools, "shipment_conversation_send")
                canonical_set.add("shipment_conversation_send")

    for ticket_tool in ("shipping_ticket_list", "shipping_ticket_get"):
        if ticket_tool in role_granted and ticket_tool not in canonical_set:
            _add(tools, ticket_tool)
            canonical_set.add(ticket_tool)

    for returns_or_chat_tool in (
        "return_requests_list",
        "return_request_get",
        "return_options_list",
        "return_request_update",
        "return_contact_record",
        "return_courier_audit",
        "customer_chat_history",
    ):
        if returns_or_chat_tool in role_granted and returns_or_chat_tool not in canonical_set:
            _add(tools, returns_or_chat_tool)
            canonical_set.add(returns_or_chat_tool)

    # Persisted EDUCATION_CENTER agents keep their spawn-time allowed_tools snapshot;
    # ensure newly shipped catalog management & waitlist tools reach live sessions.
    for edu_shipped_tool in (
        "education_subject_create",
        "education_package_create",
        "education_package_update",
        "education_package_update_price",
        "education_demo_day_request",
        "education_demo_lead_workload",
        "education_demo_lead_assign",
    ):
        if edu_shipped_tool in role_granted and edu_shipped_tool not in canonical_set:
            _add(tools, edu_shipped_tool)
            canonical_set.add(edu_shipped_tool)

    # Persisted MEDIA_BUYER agents keep their spawn-time allowed_tools snapshot;
    # ensure newly shipped multi-platform, BM discovery, bulk control, and profit
    # analytics tools reach live sessions automatically.
    for media_buyer_shipped_tool in (
        "product_create",
        "product_update",
        "product_update_price",
        "product_read_conversion",
        "product_configure_conversion",
        "conversion_tools_read",
        "conversion_tool_toggle",
        "conversion_tool_set_threshold",
        "inventory_adjust",
        "category_list",
        "storefront_pixel_inspect",
        "storefront_pixel_configure",
        "facebook_ad_accounts_discover",
        "facebook_ad_account_connect",
        "facebook_ad_sync",
        "facebook_ad_drafts_list",
        "facebook_ad_delete_draft",
        "edit_social_image",
        "facebook_ad_daily_insights",
        "facebook_ad_connection_health",
        "facebook_ad_bulk_action",
        "store_profit_analytics",
        "workspace_apps_list",
        "workspace_app_manage",
        "tiktok_ads_status",
        "tiktok_ads_campaigns_list",
        "tiktok_ads_report",
        "tiktok_ads_update_status",
        "tiktok_ads_update_budget",
        "google_ads_status",
        "google_ads_campaigns_list",
        "google_ads_report",
        "google_ads_update_status",
        "google_ads_update_budget",
        "ads_cross_platform_summary",
        "agency_vault_list",
        "agency_vault_request",
        "order_payment_link",
        "shipping_rates",
        "shipping_zone_set",
        "shipping_companies_list",
        "shipping_company_governorates",
        "shipping_company_areas",
        "search_area_by_text",
        "web_search",
        "web_fetch",
    ):
        if media_buyer_shipped_tool in role_granted and media_buyer_shipped_tool not in canonical_set:
            _add(tools, media_buyer_shipped_tool)
            canonical_set.add(media_buyer_shipped_tool)

    # Persisted COMPETITOR agents keep their spawn-time allowed_tools snapshot, and the daily
    # tracking run uses it as saved; add the tools that run's instruction depends on.
    for competitor_shipped_tool in (
        "competitor_check_page_changes",
        "competitor_auto_discover",
        "competitor_ad_library_search",
        "competitor_tiktok_ad_library_search",
        "competitor_google_ads_transparency",
    ):
        if competitor_shipped_tool in role_granted and competitor_shipped_tool not in canonical_set:
            _add(tools, competitor_shipped_tool)
            canonical_set.add(competitor_shipped_tool)

    # Persisted AGENCY_MANAGER agents keep their spawn-time allowed_tools snapshot;
    # ensure newly shipped client creation, linking, ad digest, write, and web tools reach them.
    for agency_shipped_tool in (
        "agency_overview",
        "agency_clients_list",
        "agency_client_report",
        "agency_invoices_list",
        "agency_collections",
        "agency_activity_list",
        "agency_client_create",
        "agency_client_update",
        "agency_client_link_company",
        "agency_client_link_partnership",
        "agency_performance_record",
        "agency_payment_record",
        "agency_payment_reverse",
        "agency_invoice_share_link",
        "agency_client_ad_profile_get",
        "agency_client_ad_profile_update",
        "agency_client_sync_meta",
        "agency_client_orders_summary",
        "agency_portfolio_ads_digest",
        "agency_client_ad_drafts_list",
        "agency_approval_modes_get",
        "agency_tasks_list",
        "agency_task_create",
        "agency_task_update",
        "agency_partnerships_list",
        "agency_partnership_request",
        "agency_partnership_revoke",
        "agency_partnership_audit_list",
        "agency_partner_agents_list",
        "agency_partner_agent_ask",
        "agency_vault_list",
        "agency_vault_request",
        "scheduler_create_job",
        "manage_todo",
        "workspace_apps_list",
        "workspace_app_manage",
        "telegram_channel_setup",
        "handoff_to_agent",
        "delegate_task",
        "export_report_visual",
        "web_search",
        "web_fetch",
    ):
        if agency_shipped_tool in role_granted and agency_shipped_tool not in canonical_set:
            _add(tools, agency_shipped_tool)
            canonical_set.add(agency_shipped_tool)

    # Persisted EXECUTIVE_ASSISTANT agents keep their spawn-time allowed_tools snapshot too.
    for ea_shipped_tool in (
        "email_send",
        "company_agency_partnerships_list",
        "company_agency_partnership_manage",
    ):
        if ea_shipped_tool in role_granted and ea_shipped_tool not in canonical_set:
            _add(tools, ea_shipped_tool)
            canonical_set.add(ea_shipped_tool)
    for team_tool in ("agent_directory", "agent_spawn"):
        if team_tool in role_granted and team_tool not in canonical_set:
            _add(tools, team_tool)
            canonical_set.add(team_tool)
    # The same for the roles that answer for all of the user's companies.
    if "my_companies_read" in role_granted and "my_companies_read" not in canonical_set:
        _add(tools, "my_companies_read")

    if "order_payment_link" in role_granted and "order_payment_link" not in canonical_set:
        _add(tools, "order_payment_link")
        canonical_set.add("order_payment_link")

    for designer_shipped_tool in (
        "search_tools",
        "platform_tools_catalog",
        "company_connections_list",
        "remote_mcp_tools_list",
        "remote_mcp_call_tool",
        "desktop_local_mcp_list",
        "desktop_local_mcp_call",
        "desktop_workspace_list",
        "desktop_workspace_read",
        "desktop_workspace_write",
    ):
        if designer_shipped_tool in role_granted and designer_shipped_tool not in canonical_set:
            _add(tools, designer_shipped_tool)
            canonical_set.add(designer_shipped_tool)

    for hr_shipped_tool in (
        "hr_attendance_today",
        "hr_team_attendance",
        "hr_monthly_attendance_report",
        "hr_attendance_attempts_report",
        "hr_employee_status_update",
    ):
        if hr_shipped_tool in role_granted and hr_shipped_tool not in canonical_set:
            _add(tools, hr_shipped_tool)
            canonical_set.add(hr_shipped_tool)

    return tools


def manager_chat_binding(allowed_tools: list[str] | None) -> list[str]:
    """Exactly what `_load_chat_agent` appends before building the agent."""
    tools: list[str] = []
    for tool in allowed_tools or []:
        _add(tools, tool)
    for tool in MANAGER_CHAT_SELF_TOOLS:
        _add(tools, tool)
    return tools


def effective_chat_tools(
    allowed_tools: list[str] | None,
    role: str | None,
    allowed_skills: list[str] | None = None,
) -> list[str]:
    """What the skills pipeline can actually offer this agent in a chat turn.

    Mirrors `skills_pipeline._filter_skills_for_agent`: agent row tools ∪
    self-edit additions ∪ skill-manifest tools ∪ catalog role grants, then
    restricted to tools that exist in the registry (the filter drops the rest,
    so advertising them would be the same lie in a new place).
    """
    names = manager_chat_binding(merge_role_shipping_tools(allowed_tools, role))

    skills = [str(skill) for skill in (allowed_skills or []) if str(skill).strip()]
    if skills:
        try:
            from src.skills.integration import get_skill_allowed_tools, get_skill_tool_names

            for skill in skills:
                for tool in get_skill_allowed_tools(skill):
                    _add(names, tool)
            for tool in get_skill_tool_names():
                _add(names, tool)
        except Exception:  # pragma: no cover - fail-soft inventory
            pass

    try:
        from src.tools.catalog import get_catalog_tools_for_role

        for tool in get_catalog_tools_for_role(role):
            _add(names, tool)
    except Exception:  # pragma: no cover - fail-soft inventory
        pass

    try:
        from src.tools.names import canonical_tool_name
        from src.tools.registry import get_all_tools

        registered = {canonical_tool_name(str(tool.name)).lower() for tool in get_all_tools()}
        names = [name for name in names if canonical_tool_name(name).lower() in registered]
    except Exception:  # pragma: no cover - registry unavailable
        pass

    return names
