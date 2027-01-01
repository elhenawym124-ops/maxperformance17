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
