"""Tools loaded when they are needed, for the agents that carry the most.

The executive assistant and the media buyer hold over 100 tools, and describing them all took about 36,000 tokens of
every model call. In staff chats these roles start with the tools below; the names of the rest sit in the description
of ``search_tools``, and what it finds stays loaded for the conversation. Permissions do not change: a tool that is
not loaded still belongs to the agent, and calling it by name works and loads it.
"""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Iterable
from typing import Any

from src.tools.names import canonical_tool_name

_EVERY_ROLE = frozenset(
    {
        "search_tools",
        "update_agent_capabilities",
        "load_skill",
        "read_skill_resource",
        "record_learned_rule",
        "save_owner_knowledge",
        "handoff_to_agent",
        "manage_todo",
        "session_search",
        "knowledge_search",
    }
)
_STORE_BASICS = frozenset(
    {
        "company_snapshot",
        "sales_revenue",
        "order_summary",
        "order_recent_list",
        "order_lookup",
        "order_lookup_by_phone",
        "shipment_track",
        "customer_info",
        "product_search",
        "product_low_stock",
        "product_top_selling",
        "inventory_check",
        "offers_list_active",
    }
)
STARTING_TOOLS: dict[str, frozenset[str]] = {
    "EXECUTIVE_ASSISTANT": _EVERY_ROLE | _STORE_BASICS | {"my_companies_read", "store_capability", "help_guide"},
    "STORE_MANAGER": _EVERY_ROLE
    | _STORE_BASICS
    | {"order_confirm", "order_update_details", "product_update_price", "shipping_rates"},
    "MEDIA_BUYER": _EVERY_ROLE
    | {
        "facebook_ad_account_info",
        "facebook_ad_daily_insights",
        "facebook_ad_get_decision",
        "facebook_ad_analyze_product",
        "facebook_ad_create_full_draft",
        "facebook_ad_update_draft",
        "facebook_ad_page_posts",
        "facebook_ad_publish_draft",
        "facebook_ad_drafts_list",
        "facebook_ad_delete_draft",
        "edit_social_image",
        "facebook_ad_update_status",
        "facebook_ad_update_budget",
        "facebook_ad_bulk_action",
        "facebook_ad_connection_health",
        "facebook_page_read_link",
        "content_publish_post",
        "content_schedule_post",
        "facebook_ad_record_learned_rule",
        "orders_campaign_attribution_report",
        "ads_cross_platform_summary",
        "store_profit_analytics",
        "sales_revenue",
        "product_search",
        "web_search",
    },
    "SUPPORT": _EVERY_ROLE
    | {
        "order_lookup",
        "order_lookup_by_phone",
        "order_summary",
        "order_recent_list",
        "order_confirm",
        "order_update_details",
        "order_postpone",
        "order_cancel",
        "shipment_track",
        "shipping_customer_answer",
        "courier_status",
        "delayed_orders_check",
        "shipping_ticket_list",
        "shipping_ticket_create",
        "return_requests_list",
        "return_courier_audit",
        "customer_info",
        "customer_chat_history",
        "product_search",
        "inventory_check",
        "escalate_to_human",
    },
}

# Anti-drift threshold: any staff run carrying more than this many tools automatically
# activates on-demand loading even if its role wasn't manually listed in STARTING_TOOLS.
AUTO_ON_DEMAND_THRESHOLD = 20
_AUTO_DOMAIN_STARTER_CAP = 15
_AUTO_DEFAULT_STARTERS: frozenset[str] = _EVERY_ROLE | _STORE_BASICS

# In memory: the service runs one process, and after a restart the agent only has to look a tool up again.
_MAX_CONVERSATIONS = 500
_MAX_LOADED = 25
_loaded: OrderedDict[str, OrderedDict[str, None]] = OrderedDict()


def _name(spec: dict[str, Any]) -> str:
    return canonical_tool_name(str((spec.get("function") or spec).get("name") or "")).lower()


def _conversation(ctx: Any) -> str:
    thread = getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None)
    return f"{ctx.company_id}:{getattr(ctx.agent, 'id', '')}:{thread}"


def _read_tool_loading_mode(ctx: Any) -> str:
    """Read explicit ``tool_loading_mode`` ('auto' | 'eager' | 'on_demand') from agent config or model_policy."""
    agent = getattr(ctx, "agent", None)
    if agent is None:
        return "auto"
    cfg = getattr(agent, "config", None)
    sources: list[Any] = []
    if isinstance(cfg, dict):
        sources.append(cfg)
    elif cfg is not None:
        nested = getattr(cfg, "config", None)
        if isinstance(nested, dict):
            sources.append(nested)
        sources.append(cfg)
    policies = getattr(agent, "policies", None)
    if isinstance(policies, dict) and isinstance(policies.get("model_policy"), dict):
        sources.append(policies["model_policy"])
    mp = getattr(agent, "model_policy", None)
    if isinstance(mp, dict):
        sources.append(mp)
    for src in sources:
        val = src.get("tool_loading_mode") or src.get("toolLoadingMode") if isinstance(src, dict) else getattr(src, "tool_loading_mode", None)
        if val:
            mode = str(val).strip().lower()
            if mode in ("auto", "eager", "on_demand"):
                return mode
    return "auto"


def starting_tools(
    ctx: Any,
    *,
    staff_run: bool,
    total_tools: int = 0,
) -> frozenset[str] | None:
    """What this run starts with, or None when it gets every tool at once.

    Explicitly curated roles always start lean in staff chats; any other staff
    agent whose tool count grows past ``AUTO_ON_DEMAND_THRESHOLD`` automatically
    opts in so newly expanded roles never silently bloat prompt tokens.
    """
    if not (staff_run and ctx.agent):
        return None
    mode = _read_tool_loading_mode(ctx)
    if mode == "eager":
        return None
    role = str(getattr(ctx.agent, "role", "") or "").upper()
    explicit = STARTING_TOOLS.get(role)
    if explicit is not None:
        return explicit
    effective_total = total_tools or len(getattr(ctx, "tool_specs", None) or ())
    if mode == "on_demand" or effective_total > AUTO_ON_DEMAND_THRESHOLD:
        return _AUTO_DEFAULT_STARTERS
    return None


def load(ctx: Any, tool_names: Iterable[Any]) -> None:
    """Keep these tools for the rest of the conversation. Names the agent does not hold are never offered."""
    loaded = _loaded.setdefault(_conversation(ctx), OrderedDict())
    _loaded.move_to_end(_conversation(ctx))
    for name in tool_names:
        loaded[canonical_tool_name(str(name)).lower()] = None
    while len(loaded) > _MAX_LOADED:
        loaded.popitem(last=False)
    while len(_loaded) > _MAX_CONVERSATIONS:
        _loaded.popitem(last=False)


def offered(ctx: Any, specs: list[dict[str, Any]], start: frozenset[str] | None) -> list[dict[str, Any]]:
    """The specs to send now: the starting ones, then the loaded ones in the order they came (the prompt cache
    keeps everything before the first difference)."""
    if start is None or "search_tools" not in {_name(spec) for spec in specs}:
        return specs
    by_name = {_name(spec): spec for spec in specs}
    effective_start: set[str] = {name for name in by_name if name in start}
    # Non-store roles (e.g. AGENCY_MANAGER, HR, CLINIC) auto-opted into on-demand
    # have domain tools outside `_STORE_BASICS`. Derive their starter set from their
    # own tool list (Single Source of Truth) instead of hiding their core tools.
    if start is _AUTO_DEFAULT_STARTERS:
        domain_matched = [name for name in effective_start if name not in _EVERY_ROLE]
        if len(domain_matched) < 5:
            own_domain = [
                _name(spec)
                for spec in specs
                if _name(spec) not in _EVERY_ROLE
            ][:_AUTO_DOMAIN_STARTER_CAP]
            effective_start.update(own_domain)
    loaded = [name for name in _loaded.get(_conversation(ctx), ()) if name in by_name and name not in effective_start]
    waiting = sorted(by_name.keys() - effective_start - set(loaded))
    if not waiting:
        return specs
    first = [
        _listing(spec, waiting) if _name(spec) == "search_tools" else spec
        for spec in specs
        if _name(spec) in effective_start
    ]
    return [*first, *(by_name[name] for name in loaded)]


def _listing(spec: dict[str, Any], waiting: list[str]) -> dict[str, Any]:
    function = spec["function"]
    description = (
        f"{function.get('description') or ''}\nThese tools are already yours but not loaded yet. To use one, search for its exact "
        f"name (several names in one query are fine) and call it in your next step: {', '.join(waiting)}"
    )
    return {**spec, "function": {**function, "description": description}}
