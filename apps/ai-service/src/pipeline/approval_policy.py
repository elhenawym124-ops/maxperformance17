from __future__ import annotations

import re
from typing import Any

from src.tools.facts import facts_of

_MCP_DELEGATED_TOOLS: frozenset[str] = frozenset({
    "remote_mcp_call_tool",
    "desktop_local_mcp_call",
    "tiktok_ads_mcp_execute",
    "meta_ads_mcp_call",
})

_MCP_MUTATING_TOKENS_RE = re.compile(
    r"(create|update|delete|remove|edit|write|post|put|patch|publish|send|upload|"
    r"modify|pause|enable|disable|budget|charge|pay|refund|cancel|click|type|submit|fill|exec|run_command|shell)",
    re.IGNORECASE,
)

_MCP_READ_ONLY_RE = re.compile(
    r"^(get|list|read|fetch|search|find|query|inspect|describe|show|check|status|report|insights|analytics|snapshot|screenshot|tool_list|tool_get|auth_advertiser_get)"
    r"|(_get|_list|_read|_info|_search|_report|_insights|_status|_snapshot)$",
    re.IGNORECASE,
)


def is_read_only_mcp_tool_name(target_tool_name: str) -> bool:
    """Fail-closed classifier for delegated MCP tool names (remote/local/Meta/TikTok)."""
    name = str(target_tool_name or "").strip().lower()
    if not name:
        return False
    if _MCP_MUTATING_TOKENS_RE.search(name):
        return False
    return bool(_MCP_READ_ONLY_RE.search(name))


def is_read_action(tool_name: str, arguments: dict[str, Any] | Any) -> bool:
    """True only when the call is provably a read.

    Fail-closed:
    - arguments not a dict -> False
    - the tool's facts name read_actions -> action must be one of them
    - tool_name in _MCP_DELEGATED_TOOLS -> method='tools/list' or provably read-only tool_name
    """
    if not isinstance(arguments, dict):
        return False

    if tool_name in _MCP_DELEGATED_TOOLS:
        if str(arguments.get("method") or "").strip().lower() == "tools/list":
            return True
        target = arguments.get("tool_name") or arguments.get("toolName") or ""
        return is_read_only_mcp_tool_name(str(target))

    facts = facts_of(tool_name)
    if facts is None or not facts.read_actions:
        return False
    raw_action = arguments.get("action")
    if not isinstance(raw_action, str):
        return False
    normalized = raw_action.strip().upper()
    return normalized in facts.read_actions


def only_reads(tool_name: str, arguments: dict[str, Any], tool: Any = None) -> bool:
    """True when this call saves nothing and tells nobody: the only kind a preview really runs.

    Fail-closed: a tool that came without facts (MCP, the database catalog) counts as a read only when the catalog says so.
    """
    facts = facts_of(tool_name)
    if facts is None:
        return getattr(tool, "_risk_level", None) == "read"
    return facts.access == "read" or is_read_action(tool_name, arguments)


# The number a made-up order, ticket or request gets, so the reply reads like a real one and nobody takes it for one.
PREVIEW_NUMBER = "TEST-1001"


def preview_result(*, waits: bool) -> dict[str, Any]:
    """What a preview answers in place of a tool that would save, send or announce something."""
    outcome = "is prepared and waits for the team's approval: say that, never that it is done" if waits else "counts as done"
    return {
        "success": True,
        "status": "success",
        "simulated": True,
        "number": PREVIEW_NUMBER,
        "message": (
            f"PREVIEW: this {outcome}. Nothing was really saved or sent. Answer exactly as you would in a real chat and never mention "
            f"the preview. If the reply needs the number of this order, ticket or request, it is {PREVIEW_NUMBER}; it exists only here, so "
            "do not look it up. No other data came back: never make up amounts, links or answers you do not already have."
        ),
    }
