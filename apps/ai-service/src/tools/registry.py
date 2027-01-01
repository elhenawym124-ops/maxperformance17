from __future__ import annotations

import importlib
import pkgutil
from typing import Any

try:
    from agent_framework import FunctionInvocationContext, FunctionTool
except ImportError:
    class FunctionInvocationContext:  # type: ignore
        pass

    class FunctionTool:  # type: ignore
        def __init__(self, name: str, description: str, func: Any, input_model: Any = None, **kwargs: Any):
            self.name = name
            self.description = description
            self.func = func
            self.input_model = input_model
            self.approval_mode = kwargs.get("approval_mode", "never_require")


from src.mcp_integration.registry import get_mcp_registry
from src.skills.integration import SKILL_TOOLS, get_skill_tool_names
from src.skills.registry import get_skill_registry
from src.tools.names import canonical_tool_name

import structlog

logger = structlog.get_logger(__name__)

# -- Auto-discovery ----------------------------------------------------------
# Scan src.tools.definitions for modules exposing __all_tools__ and collect
# every FunctionTool instance automatically. Adding a new domain is now just
# a matter of creating a new module with __all_tools__.
# Private modules (starting with _ but not __) are still discovered because
# they may export tools (e.g. _unlock.py). Only __init__ and __pycache__
# are excluded.

_ALL_DOMAIN_TOOLS: list[FunctionTool] = []
_DEFINITION_MODULE_NAMES: list[str] = []


def _discover_domain_tools() -> list[FunctionTool]:
    """Import every module in src.tools.definitions that exposes __all_tools__
    and return the aggregated list of FunctionTool instances."""
    import src.tools.definitions as _pkg

    tools: list[FunctionTool] = []
    for _importer, module_name, _ispkg in pkgutil.iter_modules(_pkg.__path__):
        if module_name == "__init__" or module_name.startswith("__"):
            continue
        try:
            module = importlib.import_module(f"src.tools.definitions.{module_name}")
        except Exception as exc:
            # Silent skips hide a whole module's tools (a FunctionTool declared
            # before its handler took every education tool offline in prod).
            logger.error(
                "tool_module_import_failed",
                module=f"src.tools.definitions.{module_name}",
                error=str(exc),
            )
            continue
        module_tools = getattr(module, "__all_tools__", None)
        if module_tools is None:
            continue
        _DEFINITION_MODULE_NAMES.append(module_name)
        tools.extend(module_tools)
    return tools


_ALL_DOMAIN_TOOLS = _discover_domain_tools()

# -- Register all tools in SkillRegistry ----------------------------------

_registry = get_skill_registry()
for _t in _ALL_DOMAIN_TOOLS + list(SKILL_TOOLS):
    _registry.register_tool(_t)

# -- Tool groupings ----------------------------------------------------------

CORE_TOOL_NAMES: set[str] = {
    "product_search",
    "product_read_conversion",
    "category_list",
    "order_lookup",
    "inventory_check",
    "customer_info",
    "shipping_rates",
    "knowledge_search",
    "handoff_to_agent",
    "unlock_advanced_tools",
    "knowledge_ask_merchant",
    "affiliate_get_link",
    "read_spilled_output",
}

ADVANCED_TOOL_NAMES: set[str] = {
    "product_low_stock",
    "product_top_selling",
    "product_performance",
    "order_summary",
    "order_recent_list",
    "sales_revenue",
    "company_snapshot",
    "my_companies_read",
    "competitor_search",
    "competitor_get_products",
    "competitor_price_compare",
    "competitor_get_ads",
    "competitor_price_changes",
    "competitor_read_store",
    "competitor_check_page_changes",
    "competitor_auto_discover",
    "competitor_ad_library_search",
    "competitor_tiktok_ad_library_search",
    "competitor_google_ads_transparency",
    "competitor_instagram_inspect",
    "competitor_youtube_analyze",
    "competitor_scan_tech",
    "competitor_battlecard",
    "competitor_timeline",
    "competitor_ad_creative_analyze",
    "competitor_google_maps_check",
    "company_connections_list",
    "google_sheets_read",
    "google_drive_list",
    "google_calendar_list",
    "inbound_email_list",
    "remote_mcp_tools_list",
    # Desktop Execution Bridge (Per-Client Browser & Local MCP — reads)
    "desktop_bridge_status",
    "desktop_browser_open",
    "desktop_browser_snapshot",
    "desktop_browser_screenshot",
    # Browser extension bridge (the acting user's own paired browser)
    "browser_list_nodes",
    "browser_list_tabs",
    "browser_open_tab",
    "browser_focus_tab",
    "browser_read_page",
    "browser_extract_table",
    "desktop_local_mcp_list",
    "desktop_workspace_list",
    "desktop_workspace_read",
    # Multi-Client Agency Ad Hub (reads)
    "agency_client_ad_profile_get",
    "agency_client_ad_drafts_list",
    "agency_client_sync_meta",
    "agency_client_orders_summary",
    # Multi-Platform Advertising (TikTok, Google, Cross-Platform — reads)
    "tiktok_ads_status",
    "tiktok_ads_campaigns_list",
    "tiktok_ads_report",
    "tiktok_ads_forms_list",
    "google_ads_status",
    "google_ads_campaigns_list",
    "google_ads_report",
    "ads_cross_platform_summary",
    "audit_read",
    "hr_attendance_today",
    "hr_team_attendance",
    "hr_monthly_attendance_report",
    "hr_attendance_attempts_report",
    "hr_my_profile",
    "hr_my_attendance",
    "hr_leave_balance",
    "hr_requests_status",
    "hr_payslip_inquiry",
    "hr_my_advances",
    "facebook_ad_analyze_product",
    "facebook_ad_drafts_list",
    "facebook_ad_get_decision",
    "facebook_ad_daily_insights",
    # facebook_ad_record_learned_rule is a WRITE tool (playbook mutation) —
    # see WRITE_TOOL_NAMES; not a read/analytics tool.
    "facebook_ad_account_info",
    "storefront_pixel_inspect",
    "orders_campaign_attribution_report",
    # Smart Seller analytics
    "lead_score",
    "abandoned_carts",
    "pipeline_overview",
    "followup_suggestions",
    "deal_params",
    "purchase_prediction",
    # Storefront management
    "conversion_tools_read",
    "payment_settings_read",
    "shipping_companies_list",
    "affiliates_list",
    "affiliate_settings_read",
    # Target & Inventory monitoring
    "order_target_settings",
    "order_target_progress",
    "inventory_variant_stock_scan",
    "inventory_burn_rate_forecast",
    # Store Suite (Complete Store Bundle)
    "unified_inbox_manage",
    "unanswered_conversations_check",
    "facebook_pages_connected_list",
    "export_report_visual",
    # Agency Cross-Client Ads Copilot (Read/Digest)
    "agency_portfolio_ads_digest",
    "agency_get_pending_actions",
    "agency_approval_modes_get",
    "agency_partner_agents_list",
    "agency_partner_agent_ask",
    "agency_vault_list",
    "agency_vault_request",
    "telegram_channel_setup",
    # Content & Publishing Analytics (/publishing)
    "content_analytics_overview",
    "content_top_posts",
    "content_post_detail",
    "content_automation_performance",
    "content_publishing_readiness",
    # Storefront design (store-designer agent)
    "store_design_read",
    "store_theme_search",
    "store_section_catalog",
    # Channel listing (channel-listing-agent)
    "channel_products_check",
    "channel_category_search",
    "channel_category_fields",
    "channel_listing_read",
    "platform_tools_catalog",
    # Carrier ticket threads & customer answering (shipping-agent T26)
    "shipping_thread_list",
    "shipping_thread_get",
    "shipping_customer_answer",
    # Turbo direct shipment conversations (محادثات الشحنات)
    "shipment_conversation_list",
    "shipment_conversation_get",
    # Returns review & omnichannel customer audit (merchant/admin gated via MERCHANT_OPS_ONLY_TOOLS)
    "return_requests_list",
    "return_request_get",
    "return_options_list",
    "return_courier_audit",
    "customer_chat_history",
    # Customer commerce intelligence (wallet/loyalty/size alternatives)
    "customer_wallet_loyalty_read",
    "product_find_alternatives",
    # Voice order confirmation postpone
    "order_postpone",
}

GATED_CORE_TOOL_NAMES: set[str] = {
    "unlock_advanced_tools",
}

# Self-editing a skill grants the agent whatever tools that skill declares.
# Derived from roles.manifest.yaml (Single Source of Truth) so internal operator
# roles (SUPER_ORCHESTRATOR, EXECUTIVE_ASSISTANT, STORE_MANAGER, MEDIA_BUYER,
# AGENCY_MANAGER, GROWTH_DIRECTOR, etc.) inherit this consistently without drift,
# while customer-facing roles stay approval-gated (OWASP ASI03 / LLM03).
def _load_self_service_skill_roles() -> set[str]:
    try:
        from src.agents.role_registry import internal_operator_roles

        roles = set(internal_operator_roles())
        if roles:
            return roles
    except Exception:
        pass
    return {
        "SUPER_ORCHESTRATOR",
        "EXECUTIVE_ASSISTANT",
        "STORE_MANAGER",
        "MEDIA_BUYER",
        "AGENCY_MANAGER",
        "GROWTH_DIRECTOR",
        "AOV_SPECIALIST",
        "CEO",
    }


SELF_SERVICE_SKILL_ROLES: set[str] = _load_self_service_skill_roles()

# Editing your own instruction files / capability list is a behaviour and
# privilege change too, but it stays self-scoped (the verified running agent
# only) and owner-approved. Education front desks run their own knowledge and
# need it; the internal operator roles above already own their configuration.
SELF_EDIT_ROLES: set[str] = SELF_SERVICE_SKILL_ROLES | {"EDUCATION_CENTER"}

READ_TOOL_NAMES: set[str] = (CORE_TOOL_NAMES | ADVANCED_TOOL_NAMES | {
    "category_list",
    "offers_list_active",
    "coupon_validate",
    "shipping_company_governorates",
    "shipping_company_areas",
    "search_area_by_text",
    "order_lookup_by_phone",
    "session_search",
    "delegate_task",
    "agent_directory",
    "support_ticket_link",
    "help_guide",
    "delayed_orders_check",
    "shipment_track",
    "courier_status",
    "web_search",
    "web_fetch",
    "search_tools",
    "platform_tools_catalog",
    "list_company_skills",
    "read_agent_instructions",
    "inspect_channel_conversations",
    "read_agent_quality_signals",
}) - GATED_CORE_TOOL_NAMES


WRITE_TOOL_NAMES: set[str] = {
    "product_create",
    "product_update",
    "product_update_price",
    "product_configure_conversion",
    "order_create_draft",
    "order_cancel",
    "order_refund",
    # Skill names for the three tools above (src/skills/register_all.py): same gate as the tool they call.
    "create_draft_order",
    "cancel_order",
    "support_refund",
    # Agency money/performance, client onboarding & multi-client ad writes: owner-approved, never silent.
    "agency_client_create",
    "agency_client_update",
    "agency_client_link_company",
    "agency_client_link_partnership",
    "agency_performance_record",
    "agency_payment_record",
    "agency_payment_reverse",
    "agency_client_ad_profile_update",
    "agency_create_client_ad_draft",
    "agency_publish_client_ad",
    "agency_task_create",
    "agency_task_update",
    "agency_partnership_request",
    "agency_partnership_revoke",
    "company_agency_partnership_manage",
    # Outbound email & delegated MCP / Desktop Browser mutations (conditional reads via approval_policy.py)
    "email_send",
    "remote_mcp_call_tool",
    "desktop_browser_act",
    "browser_fill_and_click",
    "browser_submit_form",
    "desktop_local_mcp_call",
    "desktop_workspace_write",
    # Multi-platform Ads writes & Official Ad MCP
    "tiktok_ads_update_status",
    "tiktok_ads_update_budget",
    "tiktok_ads_mcp_execute",
    "google_ads_update_status",
    "google_ads_update_budget",
    "meta_ads_mcp_call",
    "inventory_adjust",
    "discount_create",
    "discount_create_draft",
    "competitor_generate_report",
    "competitor_save",
    "competitor_schedule_tracking",
    "knowledge_create_faq",
    "knowledge_create_policy",
    "facebook_ad_create_draft",
    "facebook_ad_create_full_draft",
    "facebook_ad_publish_draft",
    "facebook_ad_delete_draft",
    "message_broadcast",
    "agent_spawn",
    "shipping_update",
    "shipping_company_connect",
    "shipping_company_toggle",
    "shipping_thread_reply",
    "hotel_reserve",
    "hotel_cancel_reservation",
    "hr_leave_request_create",
    "hr_permission_request_create",
    "hr_employee_status_update",
    "hr_advance_request_create",
    # Storefront management
    "conversion_tool_toggle",
    "conversion_tool_set_threshold",
    "payment_methods_configure",
    # Agent self-modification & tool governance (OWASP LLM06 / ASI03)
    "manage_agent_skill",
    "record_learned_rule",
    "update_agent_identity",
    "update_agent_instructions",
    "update_agent_capabilities",
    "unlock_advanced_tools",
    "report_platform_request",
    # Scheduled agent jobs persist company state — require merchant approval
    "scheduler_create_job",
    # Ad spend controls are financial mutations
    "facebook_ad_update_status",
    "facebook_ad_update_budget",
    "facebook_ad_account_connect",
    "facebook_ad_bulk_action",
    "storefront_pixel_configure",
    "facebook_ad_record_learned_rule",
    # Workspace marketplace app activation/deactivation
    "workspace_app_manage",
    "facebook_ad_schedule_review",
    "agency_execute_client_ad_action",
    "agency_execute_pending_actions",
    # Education vertical writes
    "education_enroll",
    "education_schedule_session",
    "education_cancel_session",
    # Pricing & catalog mutations are merchant-owned: always wait for the owner.
    "education_subject_create",
    "education_package_create",
    "education_package_update",
    "education_package_update_price",
    # Demo-day management (merchant-level): creating or moving an event sends
    # WhatsApp notices to every registered parent, so it waits for approval.
    "education_demo_day_create",
    "education_demo_day_update",
    # Distributing / moving leads changes team workload and ownership: supervisor-approved.
    "education_demo_lead_assign",
    # Booking vertical writes (align with hotel_* which were already gated);
    # booking_status can cancel an appointment, so it gates too
    "booking_status",
    "booking_branch_create",
    "booking_branch_update",
    "booking_branch_delete",
    "booking_doctor_create",
    "booking_doctor_update",
    "booking_doctor_delete",
    "booking_service_create",
    "booking_service_update",
    "booking_service_delete",
    "booking_service_toggle",
    "booking_appointment_update_status",
    "booking_appointments_bulk_delete",
    # Store Suite writes
    "orders_bulk_status_update",
    "order_set_preparation_hold",
    "bot_automation_manage",
    "returns_settings_manage",
    # Growth, 24h Broadcast, Loyalty Retention & Automation (conditional reads via approval_policy.py)
    "facebook_broadcast_24h_manage",
    "loyalty_retention_manage",
    "growth_automation_manage",
    # Storefront design publish/restore — live store changes always need merchant approval.
    "store_design_publish",
    "store_design_restore",
    # Publishing a product to a sales channel goes live on Amazon/noon/Jumia after approval.
    "channel_listing_publish",
}

DIRECT_WRITE_TOOL_NAMES: set[str] = {
    "order_create_confirmed",
    "create_confirmed_order",  # skill name of the tool above
    # Chat order for merchant review: the PENDING status is the merchant's gate,
    # so it must land immediately — approval-gating it leaves the customer without
    # an order number and the order on the merchant as manual work.
    "order_create_pending",
    "order_confirm",
    "order_update_details",
    "shipping_zone_set",
    # Live-conversation bookings: customer scheduling an appointment via chat
    # executes immediately without waiting for merchant manual approval
    "booking_reserve",
    "booking_reserve_skill",
    # Phone-first lead capture: the customer just typed their number, the write
    # is a reversible CRM backfill (one customer per number), and the rest of the
    # profile can wait. Approval-gating it would leave the lead without a phone.
    "customer_upsert_by_phone",
    # Demo Day trial booking from a live chat: free, reversible, and the
    # parent expects a confirmed slot in the same conversation. Classified
    # direct-write only — presence in WRITE_TOOL_NAMES would route it through
    # merchant approval and the booking would never land.
    "education_demo_day_book",
    # Demo Day waitlist request when no upcoming demo day exists: customer-initiated,
    # non-financial, reversible lead/request capture that must execute immediately.
    "education_demo_day_request",
    # Live-conversation replies (agents whose job is real-time customer
    # messaging) — immediate execution; bulk message_broadcast stays gated.
    "whatsapp_send",
    "facebook_reply",
    # "ابعتلي اللوكيشن": one pin in the live conversation, no merchant gate —
    # same class as whatsapp_send (the customer asked for it).
    "education_branch_location",
    # Customer explicitly asked to be contacted later / agreed on a time. The
    # follow-up row is per-conversation and customer-requested (never a
    # broadcast), so it executes immediately like whatsapp_send.
    "schedule_followup",
    # Operational carrier-ticket workflow (shipping-agent), mirrors
    # order_update_details: routine, non-financial, reversible.
    "shipping_ticket_create",
    "shipping_ticket_reply",
    "shipment_conversation_send",
    # Returns management & contact logging (merchant/admin gated via MERCHANT_OPS_ONLY_TOOLS)
    "return_request_update",
    "return_contact_record",
    # Customer self-service exchange/return intake: creates a PENDING reviewable
    # ReturnRequest after verifying customer phone ownership (never executes a refund).
    "return_exchange_request_create",
    "delayed_orders_check",
    "order_target_settings",
    "manage_todo",
    # The owner is the approver and is the one speaking; gated to their own
    # WhatsApp conversation by OWNER_WHATSAPP_TOOLS.
    "save_owner_knowledge",
    # Generates/fetches a Kashier checkout link + wallet transfer details for an
    # existing unpaid order (merchant-only via MERCHANT_OPS_ONLY_TOOLS).
    "order_payment_link",
    # Storefront design draft only: visitors never see the draft, and it stays
    # reversible/merchant-owned in Company.settings.themeDraft until publish.
    "store_design_draft_save",
    "store_design_draft_discard",
    # Channel listing drafts and validation never publish to the platform.
    "channel_listing_draft_save",
    "channel_listing_draft_delete",
    "channel_listing_validate",
    "channel_listing_status_refresh",
}


# Fail-closed guard: a mutating tool name that appears in NEITHER approval
# list would default to approval_mode="never_require" (execute immediately).
# Tests assert this set is empty — a new write tool MUST be classified in
# WRITE_TOOL_NAMES (merchant approval) or DIRECT_WRITE_TOOL_NAMES (explicit
# immediate execution) at introduction time.
MUTATING_NAME_TOKENS: frozenset[str] = frozenset({
    "create", "update", "delete", "remove", "cancel", "refund", "adjust",
    "configure", "toggle", "send", "broadcast", "publish", "spawn", "reserve",
    "enroll", "schedule", "record", "set", "reply", "manage", "settings",
})


def unclassified_mutating_tools() -> list[str]:
    """Mutating-named tools missing from both approval classification lists.

    Matching is segment-based (underscore/dot split). Explicit read-oriented tools
    (containing segment "read", e.g. `payment_settings_read`, `affiliate_settings_read`)
    and read telemetry (`unified_inbox_manage`) are non-mutating reads.
    Scoped to SkillRegistry domain tools (the chat-pipeline surface); dotted
    manager_tools live outside the SkillRegistry and are unreachable there.
    """
    from src.tools.names import canonical_tool_name

    classified = WRITE_TOOL_NAMES | DIRECT_WRITE_TOOL_NAMES
    offending: list[str] = []
    for tool in _registry.get_all_tools():
        canonical = canonical_tool_name(tool.name)
        segments = set(canonical.lower().replace(".", "_").split("_"))
        # Explicit read-oriented tools and pure telemetry are non-mutating
        if "read" in segments or canonical in {"unified_inbox_manage"}:
            continue
        if segments & MUTATING_NAME_TOKENS and canonical not in classified:
            offending.append(canonical)
    return sorted(offending)


def _resolve_tool_set(names: set[str]) -> list[FunctionTool]:
    """Resolve a set of tool names to FunctionTool instances via registry."""
    resolved: list[FunctionTool] = []
    seen: set[str] = set()
    for name in names:
        tool = _registry.resolve(name)
        if tool and tool.name not in seen:
            resolved.append(tool)
            seen.add(tool.name)
    return resolved


# Set approval modes on write tools (via registry for unified lookup)
for _name in WRITE_TOOL_NAMES:
    _tool = _registry.resolve(_name)
    if _tool:
        _tool.approval_mode = "always_require"

for _name in DIRECT_WRITE_TOOL_NAMES:
    _tool = _registry.resolve(_name)
    if _tool:
        _tool.approval_mode = "never_require"

CORE_TOOLS: list[FunctionTool] = _resolve_tool_set(CORE_TOOL_NAMES)
ADVANCED_TOOLS: list[FunctionTool] = _resolve_tool_set(ADVANCED_TOOL_NAMES)
READ_TOOLS: list[FunctionTool] = _resolve_tool_set(READ_TOOL_NAMES)
WRITE_TOOLS: list[FunctionTool] = _resolve_tool_set(WRITE_TOOL_NAMES)

# Fail-closed startup guard: mutating tools left unclassified default to
# never_require (immediate execution). Warn loudly at import time — the
# test suite turns this into a hard failure.
_unclassified = unclassified_mutating_tools()
if _unclassified:
    import warnings

    warnings.warn(
        "Unclassified mutating tools default to no-approval execution: "
        + ", ".join(_unclassified)
        + " — add them to WRITE_TOOL_NAMES or DIRECT_WRITE_TOOL_NAMES.",
        stacklevel=2,
    )

# -- Backward-compatible re-exports ------------------------------------------
# Import individual tool instances so that existing code doing
#   from src.tools.registry import product_search_tool
# still works. These are resolved from SkillRegistry by canonical name.

product_search_tool = _registry.resolve("product_search")
product_create_tool = _registry.resolve("product_create")
product_update_tool = _registry.resolve("product_update")
product_low_stock_tool = _registry.resolve("product_low_stock")
product_top_selling_tool = _registry.resolve("product_top_selling")
product_update_price_tool = _registry.resolve("product_update_price")
product_performance_tool = _registry.resolve("product_performance")
category_list_tool = _registry.resolve("category_list")
order_lookup_tool = _registry.resolve("order_lookup")
order_lookup_by_phone_tool = _registry.resolve("order_lookup_by_phone")
order_create_draft_tool = _registry.resolve("order_create_draft")
order_create_confirmed_tool = _registry.resolve("order_create_confirmed")
order_summary_tool = _registry.resolve("order_summary")
order_recent_list_tool = _registry.resolve("order_recent_list")
order_confirm_tool = _registry.resolve("order_confirm")
order_update_details_tool = _registry.resolve("order_update_details")
order_cancel_tool = _registry.resolve("order_cancel")
order_refund_tool = _registry.resolve("order_refund")
customer_info_tool = _registry.resolve("customer_info")
customer_top_buyers_tool = _registry.resolve("customer_top_buyers")
inventory_check_tool = _registry.resolve("inventory_check")
inventory_adjust_tool = _registry.resolve("inventory_adjust")
sales_revenue_tool = _registry.resolve("sales_revenue")
company_snapshot_tool = _registry.resolve("company_snapshot")
discount_create_tool = _registry.resolve("discount_create")
discount_create_draft_tool = _registry.resolve("discount_create_draft")
whatsapp_send_tool = _registry.resolve("whatsapp_send")
shipping_zone_set_tool = _registry.resolve("shipping_zone_set")
shipping_company_governorates_tool = _registry.resolve("shipping_company_governorates")
shipping_company_areas_tool = _registry.resolve("shipping_company_areas")
search_area_by_text_tool = _registry.resolve("search_area_by_text")
competitor_search_tool = _registry.resolve("competitor_search")
competitor_get_products_tool = _registry.resolve("competitor_get_products")
competitor_price_compare_tool = _registry.resolve("competitor_price_compare")
competitor_get_ads_tool = _registry.resolve("competitor_get_ads")
competitor_generate_report_tool = _registry.resolve("competitor_generate_report")
knowledge_search_tool = _registry.resolve("knowledge_search")
scheduler_create_job_tool = _registry.resolve("scheduler_create_job")
knowledge_create_faq_tool = _registry.resolve("knowledge_create_faq")
knowledge_create_policy_tool = _registry.resolve("knowledge_create_policy")
facebook_ad_create_draft_tool = _registry.resolve("facebook_ad_create_draft")
facebook_ad_create_full_draft_tool = _registry.resolve("facebook_ad_create_full_draft")
facebook_ad_publish_draft_tool = _registry.resolve("facebook_ad_publish_draft")
facebook_ad_drafts_list_tool = _registry.resolve("facebook_ad_drafts_list")
facebook_ad_delete_draft_tool = _registry.resolve("facebook_ad_delete_draft")
facebook_ad_analyze_product_tool = _registry.resolve("facebook_ad_analyze_product")
facebook_ad_get_decision_tool = _registry.resolve("facebook_ad_get_decision")
facebook_ad_daily_insights_tool = _registry.resolve("facebook_ad_daily_insights")
facebook_ad_record_learned_rule_tool = _registry.resolve("facebook_ad_record_learned_rule")
facebook_ad_account_info_tool = _registry.resolve("facebook_ad_account_info")
storefront_pixel_inspect_tool = _registry.resolve("storefront_pixel_inspect")
storefront_pixel_configure_tool = _registry.resolve("storefront_pixel_configure")
orders_campaign_attribution_report_tool = _registry.resolve("orders_campaign_attribution_report")
export_report_visual_tool = _registry.resolve("export_report_visual")
agency_approval_modes_get_tool = _registry.resolve("agency_approval_modes_get")
telegram_channel_setup_tool = _registry.resolve("telegram_channel_setup")
message_broadcast_tool = _registry.resolve("message_broadcast")
agent_spawn_tool = _registry.resolve("agent_spawn")
agent_handoff_to_tool = _registry.resolve("handoff_to_agent")
audit_read_tool = _registry.resolve("audit_read")
hr_attendance_today_tool = _registry.resolve("hr_attendance_today")
hr_team_attendance_tool = _registry.resolve("hr_team_attendance")
hr_monthly_attendance_report_tool = _registry.resolve("hr_monthly_attendance_report")
hr_attendance_attempts_report_tool = _registry.resolve("hr_attendance_attempts_report")
hr_my_advances_tool = _registry.resolve("hr_my_advances")
hr_employee_status_update_tool = _registry.resolve("hr_employee_status_update")
hr_advance_request_create_tool = _registry.resolve("hr_advance_request_create")
unlock_advanced_tools_tool = _registry.resolve("unlock_advanced_tools")
# Promotion / Offer tools
offers_list_active_tool = _registry.resolve("offers_list_active")
coupon_validate_tool = _registry.resolve("coupon_validate")

# Smart Seller tools
lead_score_tool = _registry.resolve("lead_score")
abandoned_carts_tool = _registry.resolve("abandoned_carts")
pipeline_overview_tool = _registry.resolve("pipeline_overview")
followup_suggestions_tool = _registry.resolve("followup_suggestions")
deal_params_tool = _registry.resolve("deal_params")
purchase_prediction_tool = _registry.resolve("purchase_prediction")

# Target and stock monitor tools
order_target_settings_tool = _registry.resolve("order_target_settings")
order_target_progress_tool = _registry.resolve("order_target_progress")
inventory_variant_stock_scan_tool = _registry.resolve("inventory_variant_stock_scan")
inventory_burn_rate_forecast_tool = _registry.resolve("inventory_burn_rate_forecast")
support_ticket_link_tool = _registry.resolve("support_ticket_link")
help_guide_tool = _registry.resolve("help_guide")
web_search_tool = _registry.resolve("web_search")
web_fetch_tool = _registry.resolve("web_fetch")
content_analytics_overview_tool = _registry.resolve("content_analytics_overview")
content_top_posts_tool = _registry.resolve("content_top_posts")
content_post_detail_tool = _registry.resolve("content_post_detail")
content_automation_performance_tool = _registry.resolve("content_automation_performance")
content_publishing_readiness_tool = _registry.resolve("content_publishing_readiness")
store_design_read_tool = _registry.resolve("store_design_read")
store_theme_search_tool = _registry.resolve("store_theme_search")
store_section_catalog_tool = _registry.resolve("store_section_catalog")
store_design_draft_save_tool = _registry.resolve("store_design_draft_save")
store_design_draft_discard_tool = _registry.resolve("store_design_draft_discard")
store_design_publish_tool = _registry.resolve("store_design_publish")
store_design_restore_tool = _registry.resolve("store_design_restore")
channel_products_check_tool = _registry.resolve("channel_products_check")
channel_category_search_tool = _registry.resolve("channel_category_search")
channel_category_fields_tool = _registry.resolve("channel_category_fields")
channel_listing_read_tool = _registry.resolve("channel_listing_read")
channel_listing_draft_save_tool = _registry.resolve("channel_listing_draft_save")
channel_listing_validate_tool = _registry.resolve("channel_listing_validate")
channel_listing_status_refresh_tool = _registry.resolve("channel_listing_status_refresh")
channel_listing_draft_delete_tool = _registry.resolve("channel_listing_draft_delete")
channel_listing_publish_tool = _registry.resolve("channel_listing_publish")

# Backward-compatible re-exports of Input models from definitions modules.
from src.tools.definitions.web import (  # noqa: E402 F401
    WebSearchInput,
    WebFetchInput,
)
from src.tools.definitions.targets import (  # noqa: E402 F401
    OrderTargetSettingsInput,
    OrderTargetProgressInput,
)
from src.tools.definitions.stock_monitor import (  # noqa: E402 F401
    InventoryVariantStockScanInput,
    InventoryBurnRateForecastInput,
)
from src.tools.definitions.product import (  # noqa: E402 F401
    ProductSearchInput,
    ProductCreateInput,
    ProductLowStockInput,
    ProductTopSellingInput,
    ProductUpdatePriceInput,
    ProductPerformanceInput,
    CategoryListInput,
)
from src.tools.definitions.order import (  # noqa: E402 F401
    OrderLookupInput,
    OrderLookupByPhoneInput,
    OrderCreateDraftInput,
    OrderCreateConfirmedInput,
    OrderSummaryInput,
    OrderRecentListInput,
    OrderConfirmInput,
    OrderUpdateDetailsInput,
    OrderCancelInput,
    OrderRefundInput,
)
from src.tools.definitions.customer import (  # noqa: E402 F401
    CustomerInfoInput,
    CustomerTopBuyersInput,
)
from src.tools.definitions.inventory import (  # noqa: E402 F401
    InventoryCheckInput,
    InventoryAdjustInput,
)
from src.tools.definitions.sales import (  # noqa: E402 F401
    SalesRevenueInput,
    CompanySnapshotInput,
    DiscountCreateDraftInput,
    DiscountCreateInput,
    WhatsappSendInput,
)
from src.tools.definitions.competitor import (  # noqa: E402 F401
    CompetitorSearchInput,
    CompetitorGetProductsInput,
    CompetitorPriceCompareInput,
    CompetitorGetAdsInput,
    CompetitorGenerateReportInput,
)
from src.tools.definitions.shipping import (  # noqa: E402 F401
    ShippingRatesInput,
    ShippingZoneSetInput,
    ShippingUpdateInput,
    ShippingCompanyGovernoratesInput,
    ShippingCompanyAreasInput,
    SearchAreaByTextInput,
    ShipmentTrackInput,
    CourierStatusInput,
)
from src.tools.definitions.governance import (  # noqa: E402 F401
    SchedulerCreateJobInput,
    KnowledgeCreateFaqInput,
    KnowledgeCreatePolicyInput,
    FacebookAdCreateDraftInput,
    MessageBroadcastInput,
)
from src.tools.definitions.facebook_ads import (  # noqa: E402 F401
    FacebookAdAnalyzeProductInput,
    FacebookAdCreateFullDraftInput,
    FacebookAdPublishDraftInput,
    FacebookAdGetDecisionInput,
)
from src.tools.definitions.facebook import (  # noqa: E402 F401
    FacebookReplyInput,
)
from src.tools.definitions.agents import (  # noqa: E402 F401
    AgentSpawnInput,
    AgentHandoffToInput,
)
from src.tools.definitions.audit import (  # noqa: E402 F401
    AuditReadInput,
)
from src.tools.definitions.hr import (  # noqa: E402 F401
    HrAttendanceTodayInput,
    HrTeamAttendanceInput,
)
from src.tools.definitions._unlock import (  # noqa: E402 F401
    UnlockAdvancedToolsInput,
    unlock_advanced_tools,
    unlock_advanced_tools_tool,
)
from src.tools.definitions.smart_seller import (  # noqa: E402 F401
    LeadScoreInput,
    AbandonedCartsInput,
    PipelineOverviewInput,
    FollowupSuggestionsInput,
    DealParamsInput,
    PurchasePredictionInput,
)
from src.tools.definitions.support_links import (  # noqa: E402 F401
    SupportTicketLinkInput,
)
from src.tools.definitions.help_guides import (  # noqa: E402 F401
    HelpGuideInput,
)
from src.tools.definitions.promotions import (  # noqa: E402 F401
    OffersListActiveInput,
    CouponValidateInput,
)

# -- Role-based access -------------------------------------------------------

from src.tools.role_config import load_role_tools  # noqa: E402

ROLE_TOOLS: dict[str, list[str]] = load_role_tools()


def get_tools_for_role(role: str) -> list[FunctionTool]:
    role_upper = role.upper()
    tool_names = ROLE_TOOLS.get(role_upper)
    tools: list[FunctionTool] = []
    if tool_names is not None:
        tools = [t for n in tool_names if (t := _registry.resolve(n)) is not None]
    else:
        tools = list(CORE_TOOLS)

    # Hermes Universal Self-Learning: record_learned_rule is learning (safe for
    # every role). manage_agent_skill edits the agent's own capabilities, so it
    # stays scoped to roles that own the agent configuration.
    universal_learner = _registry.resolve("record_learned_rule")
    if universal_learner and universal_learner not in tools:
        tools.append(universal_learner)
    if role_upper in SELF_SERVICE_SKILL_ROLES:
        skill_manager = _registry.resolve("manage_agent_skill")
        if skill_manager and skill_manager not in tools:
            tools.append(skill_manager)
    if role_upper in SELF_EDIT_ROLES:
        for self_edit_name in ("read_agent_instructions", "update_agent_instructions", "update_agent_capabilities"):
            self_edit_tool = _registry.resolve(self_edit_name)
            if self_edit_tool and self_edit_tool not in tools:
                tools.append(self_edit_tool)
    return tools


def self_tool_names_for_role(role: str) -> list[str]:
    """Tools an agent uses on itself: learning, and for some roles editing its own instructions and tools."""
    role_upper = role.upper()
    names = ["record_learned_rule"]
    if role_upper in SELF_SERVICE_SKILL_ROLES:
        names.append("manage_agent_skill")
    if role_upper in SELF_EDIT_ROLES:
        names += ["read_agent_instructions", "update_agent_instructions", "update_agent_capabilities"]
    return names


def get_tool_names_for_role(role: str) -> list[str]:
    tool_names = ROLE_TOOLS.get(role.upper())
    names = list(tool_names) if tool_names is not None else sorted(CORE_TOOL_NAMES)
    return names + [name for name in self_tool_names_for_role(role) if name not in names]


def get_tool_name_list(tools: list[FunctionTool]) -> list[str]:
    return [tool.name for tool in tools]


def resolve_tools_from_names(names: list[str]) -> list[FunctionTool]:
    resolved: list[FunctionTool] = []
    seen: set[str] = set()
    for name in names:
        canonical = canonical_tool_name(name)
        tool = _registry.resolve(canonical)
        if tool and tool.name not in seen:
            resolved.append(tool)
            seen.add(tool.name)
    return resolved


def get_read_tools() -> list[FunctionTool]:
    return list(READ_TOOLS)


def get_write_tools() -> list[FunctionTool]:
    return list(WRITE_TOOLS)


def get_all_tools() -> list[FunctionTool]:
    from src.tools.manager_tools import get_manager_tools
    return _registry.get_all_tools() + get_manager_tools() + get_mcp_tools()


def get_tool(name: str) -> FunctionTool | None:
    return _registry.resolve(canonical_tool_name(name))


async def _mcp_gateway_placeholder(input_data: dict[str, Any]) -> dict[str, Any]:
    return dict(input_data)


def get_mcp_tools() -> list[FunctionTool]:
    tools: list[FunctionTool] = []
    for tool in get_mcp_registry().get_all_tools():
        name = str(tool.get("name") or "")
        if not name.startswith("mcp_"):
            continue
        tools.append(
            FunctionTool(
                name=name,
                description=str(tool.get("description") or ""),
                func=_mcp_gateway_placeholder,
                input_model=tool.get("input_schema") or {"type": "object"},
                approval_mode="never_require",
            )
        )
    return tools
