"""Tools an agent may ask its manager for, and the ones lent to a single conversation.

A request never grants anything: it becomes an approval card, and the owner picks "this task only" (the tool is
lent to that conversation, see ``lend``) or "always" (it joins the agent's own list).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from src.tools.names import canonical_tool_name
from src.tools.runtime_inventory import (
    ASKER_ONLY_TOOLS,
    OWNER_WHATSAPP_TOOLS,
    SELF_EDIT_ONLY_TOOLS,
    SIGNED_IN_USER_TOOLS,
)

LENT_HOURS = 24
_LENT_KEY = "lent_tools"

# Each of these either widens what agents may do or is handed out by who is asking, so the page is the only way.
_NEVER_REQUESTED: frozenset[str] = (
    SELF_EDIT_ONLY_TOOLS
    | OWNER_WHATSAPP_TOOLS
    | SIGNED_IN_USER_TOOLS
    | ASKER_ONLY_TOOLS
    | {"agent_spawn", "unlock_advanced_tools", "search_tools", "platform_tools_catalog"}
)
# MCP servers have their own allowlist; desktop tools act on somebody's own computer.
_NEVER_REQUESTED_PREFIXES = ("mcp_", "desktop_")
_STAFF_PREFIXES = ("hr_", "payroll_", "internal_")


def is_requestable(tool_name: str | None, agent_role: str | None) -> bool:
    from src.agents.role_registry import get_role

    name = canonical_tool_name(tool_name).lower()
    kept_from_role = get_role(agent_role).approval_policy.get("forbidden_prefixes", _STAFF_PREFIXES)
    return bool(name) and name not in _NEVER_REQUESTED and not name.startswith((*_NEVER_REQUESTED_PREFIXES, *kept_from_role))


async def request_refusal(company_id: str, tool_name: str, agent_role: str | None, denied: Any = None) -> str | None:
    """Why this agent may not be given the tool, in the merchant's words. None when it may."""
    from src.tools.app_scope import APP_INACTIVE_MESSAGE, app_gate_refusal
    from src.tools.controls import is_tool_blocked

    name = canonical_tool_name(tool_name).lower()
    if not is_requestable(name, agent_role):
        return "الأدوات دي مش مسموح الوكيل يمنحها لنفسه — المالك يمنحها من لوحة الصلاحيات"
    if name in {canonical_tool_name(str(tool)).lower() for tool in denied or []}:
        return "الأداة دي ممنوعة على نوع الوكيل ده"
    if await is_tool_blocked(company_id, name):
        return "الأداة متوقفة مؤقتًا من فريق المنصة"
    refusal = await app_gate_refusal(company_id, name)
    if refusal:
        return APP_INACTIVE_MESSAGE if refusal == "inactive" else "تعذر التحقق من تطبيقات الشركة دلوقتي، اطلبها تاني بعد شوية"
    return None


def approval_note(tool_names: list[str], *, serves_customers: bool) -> str:
    """What the owner is agreeing to. Read from the tool itself, never from what the agent says about it."""
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool, unclassified_mutating_tools

    def acts_alone(name: str) -> bool:
        tool = get_tool(name)
        return (
            name in DIRECT_WRITE_TOOL_NAMES
            or getattr(tool, "_risk_level", "read") == "direct_write"
            or name in unclassified
        )

    def waits(name: str) -> bool:
        return name in WRITE_TOOL_NAMES or getattr(get_tool(name), "approval_mode", "") == "always_require"

    unclassified = set(unclassified_mutating_tools())
    if any(acts_alone(name) and not waits(name) for name in tool_names):
        note = "بتنفّذ من غير ما تطلب موافقتك كل مرة"
    elif any(waits(name) for name in tool_names):
        note = "كل تنفيذ هيطلب موافقتك"
    else:
        note = "قراءة فقط"
    return f"{note}. لو اتضافت دايمًا هتشتغل كمان في محادثات العملاء" if serves_customers else note


def _still_lent(metadata: Any, now: datetime) -> list[dict[str, str]]:
    rows = metadata.get(_LENT_KEY) if isinstance(metadata, dict) else None
    return [row for row in rows or [] if isinstance(row, dict) and str(row.get("until") or "") > now.isoformat()]


def lent_tools(metadata: Any, thread_id: str | None) -> list[str]:
    """Tools lent to this conversation that have not run out."""
    if not thread_id:
        return []
    return [row["tool"] for row in _still_lent(metadata, datetime.now(UTC)) if row.get("thread_id") == thread_id]


def lend(metadata: Any, tool_names: list[str], thread_id: str) -> dict[str, Any]:
    """The agent's metadata with these tools lent to one conversation, and the ones that ran out dropped."""
    now = datetime.now(UTC)
    until = (now + timedelta(hours=LENT_HOURS)).isoformat()
    kept = [
        row for row in _still_lent(metadata, now) if row.get("thread_id") != thread_id or row.get("tool") not in tool_names
    ]
    fresh = [{"tool": name, "thread_id": thread_id, "until": until} for name in tool_names]
    return {**(metadata or {}), _LENT_KEY: [*kept, *fresh]}
