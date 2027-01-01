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

import json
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


# ── What an agent holds ────────────────────────────────────────────────────
#
# One rule for every path (staff chats, customer channels, the owner's WhatsApp, scheduled runs):
#
#     its own saved list + its template + its role  −  what its company took away  −  what its template forbids
#
# The template and the role are read live, so a tool added to either reaches every agent, whenever it was hired.
# Never add a list of names here: put the tool in the template's `agent.json` or in `role_tools.yaml`.

_REMOVED_KEY = "removed_tools"


def _key(name: Any) -> str:
    from src.tools.names import canonical_tool_name

    return canonical_tool_name(str(name or "")).lower()


def _names(value: Any) -> list[str]:
    return [str(name) for name in value if str(name or "").strip()] if isinstance(value, list | tuple | set) else []


def saved_tool_names(db_agent: Any) -> list[str]:
    """The agent's own tool list; rows from before `allowed_tools` keep it in `skills`."""
    saved = getattr(db_agent, "allowed_tools", None) or getattr(db_agent, "skills", None) or []
    if isinstance(saved, str):
        try:
            saved = json.loads(saved)
        except json.JSONDecodeError:
            return []
    return _names(saved)


def removed_tools(metadata: Any) -> list[str]:
    """Tools the company took away from this agent. They stay away although its template or role has them."""
    return _names(metadata.get(_REMOVED_KEY)) if isinstance(metadata, dict) else []


def barred_tools(template: Any = None, metadata: Any = None) -> list[str]:
    return [*_names(getattr(template, "forbidden_tools", None)), *removed_tools(metadata)]


def held_tools(saved: list[str] | None, role: str | None, template: Any = None, metadata: Any = None) -> list[str]:
    """The rule above. The agent's own list keeps its spelling; the rest come under the registry's names."""
    from src.tools.names import canonical_tool_list
    from src.tools.role_config import get_tool_names_for_role

    # A few agents carry a role name nobody describes any more: their template's role stands in for it.
    of_role = get_tool_names_for_role(str(role or "")) or get_tool_names_for_role(str(getattr(template, "role", "") or ""))
    seen: set[str] = set()
    names: list[str] = []
    for name in [*_names(saved), *canonical_tool_list([*_names(getattr(template, "allowed_tools", None)), *of_role])]:
        if _key(name) not in seen:
            seen.add(_key(name))
            names.append(name)
    if not names:
        # Built from scratch and given nothing yet: the basics, as for a role nobody described.
        from src.tools.registry import CORE_TOOL_NAMES

        names = sorted(CORE_TOOL_NAMES)
    barred = {_key(name) for name in barred_tools(template, metadata)}
    return [name for name in names if _key(name) not in barred]


def agent_tools(db_agent: Any, template: Any = None) -> list[str]:
    return held_tools(
        saved_tool_names(db_agent), getattr(db_agent, "role", None), template, getattr(db_agent, "metadata_", None)
    )


def change_tools(db_agent: Any, template: Any = None, *, add: Any = (), remove: Any = ()) -> None:
    """Give the agent tools or take them away, whether they come from its own list, its template or its role."""
    metadata = getattr(db_agent, "metadata_", None)
    added, dropped = {_key(name) for name in add}, {_key(name) for name in remove}
    held = {_key(name) for name in agent_tools(db_agent, template)}
    # Newest first: the chat tells the agent only the start of a long list.
    db_agent.allowed_tools = [
        *(name for name in _names(list(add)) if _key(name) not in held),
        *(name for name in saved_tool_names(db_agent) if _key(name) not in dropped),
    ]
    away = {_key(name) for name in removed_tools(metadata)}
    if (away | dropped) - added != away:
        kept = dict(metadata) if isinstance(metadata, dict) else {}
        db_agent.metadata_ = {**kept, _REMOVED_KEY: sorted((away | dropped) - added)}


def save_tool_list(db_agent: Any, template: Any, wanted: list[str], *, from_tools_screen: bool) -> None:
    """Store the list an app sent.

    Only the tools screen shows everything the agent holds, so only there a missing tool was switched off. Every
    other save carries a copy that may be hours old: it can add a tool, never take one away or bring one back.
    An empty list is a screen that did not load.
    """
    if not wanted:
        return
    if from_tools_screen:
        on = {_key(name) for name in wanted}
        change_tools(
            db_agent, template, add=wanted, remove=[name for name in agent_tools(db_agent, template) if _key(name) not in on]
        )
    else:
        away = {_key(name) for name in removed_tools(getattr(db_agent, "metadata_", None))}
        change_tools(db_agent, template, add=[name for name in wanted if _key(name) not in away])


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
    barred: list[str] | None = None,
) -> list[str]:
    """What the skills pipeline can actually offer this agent in a chat turn.

    Mirrors `skills_pipeline._filter_skills_for_agent`: the tools it holds ∪
    self-edit additions ∪ skill-manifest tools ∪ catalog role grants, without
    the barred ones, then restricted to tools that exist in the registry (the
    filter drops the rest, so advertising them would be the same lie in a new place).
    """
    names = manager_chat_binding(held_tools(allowed_tools, role))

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

    away = {_key(name) for name in barred or []}
    return [name for name in names if _key(name) not in away]
