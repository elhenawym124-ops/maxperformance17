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
from src.skills.register_all import ALL_SKILLS
from src.skills.registry import get_skill_registry
from src.tools.facts import TOOL_FACTS, ToolNames, load as load_tool_facts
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

_without_facts = load_tool_facts(_ALL_DOMAIN_TOOLS + list(SKILL_TOOLS), ALL_SKILLS)
if _without_facts:
    logger.error("tools_without_facts_wait_for_approval", tools=_without_facts)

# -- Tool groupings ----------------------------------------------------------

# Every list below comes from the facts in each tool's definition (src/tools/facts.py). Never add a name here.
CORE_TOOL_NAMES = ToolNames(lambda facts: facts.basic)

ADVANCED_TOOL_NAMES = ToolNames(lambda facts: facts.unlockable)

GATED_CORE_TOOL_NAMES = ToolNames(lambda facts: facts.basic and facts.access == "approval")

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

READ_TOOL_NAMES = ToolNames(lambda facts: facts.access in ("read", "light"))


WRITE_TOOL_NAMES = ToolNames(lambda facts: facts.access == "approval")

DIRECT_WRITE_TOOL_NAMES = ToolNames(lambda facts: facts.access == "direct")


# A second look at the facts: a name that says it changes something, on a tool that says it only looks.
MUTATING_NAME_TOKENS: frozenset[str] = frozenset({
    "create", "update", "delete", "remove", "cancel", "refund", "adjust",
    "configure", "toggle", "send", "broadcast", "publish", "spawn", "reserve",
    "enroll", "schedule", "record", "set", "reply", "manage", "settings",
})


def unclassified_mutating_tools() -> list[str]:
    """Tools whose name says they change something while their facts say they only look. Tests keep this empty."""
    return sorted(
        name
        for name, facts in TOOL_FACTS.items()
        if facts.access == "read"
        # `payment_settings_read` reads settings, and the inbox tool only counts.
        and "read" not in (segments := set(name.lower().split("_")))
        and name != "unified_inbox_manage"
        and segments & MUTATING_NAME_TOKENS
    )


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
facebook_ad_update_draft_tool = _registry.resolve("facebook_ad_update_draft")
facebook_ad_page_posts_tool = _registry.resolve("facebook_ad_page_posts")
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
hr_attendance_adjust_tool = _registry.resolve("hr_attendance_adjust")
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
content_publish_post_tool = _registry.resolve("content_publish_post")
content_schedule_post_tool = _registry.resolve("content_schedule_post")
facebook_page_read_link_tool = _registry.resolve("facebook_page_read_link")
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
channel_listing_offer_update_tool = _registry.resolve("channel_listing_offer_update")
channel_template_save_tool = _registry.resolve("channel_template_save")
channel_template_read_tool = _registry.resolve("channel_template_read")
channel_template_export_tool = _registry.resolve("channel_template_export")
channel_listing_image_isolate_tool = _registry.resolve("channel_listing_image_isolate")
channel_listing_image_use_tool = _registry.resolve("channel_listing_image_use")
telegram_channel_posts_read_tool = _registry.resolve("telegram_channel_posts_read")
telegram_products_import_tool = _registry.resolve("telegram_products_import")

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
