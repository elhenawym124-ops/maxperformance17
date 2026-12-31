"""Agent budget resolution utilities (pure stdlib).

Handles extraction and safe bounds for per-run tool budgets and rounds limits:
- Customer/default agents: maxRounds default 4, maxToolCallsPerRun default 10.
- Internal operator/agency agents (MEDIA_BUYER, MARKETING, EXECUTIVE_ASSISTANT, ...):
  default 10 rounds / 20 tool calls, for callers that pass the role.
- Hard safety caps: maxRounds <= 16, maxToolCallsPerRun <= 32.
- Staff conversations (any run that is not on a customer channel) get the safety
  caps as a floor: the chat pipeline passes a budget without a role, so the operator
  defaults never reached it and every agent stopped after 4 rounds.
"""
from __future__ import annotations

from typing import Any

DEFAULT_MAX_ROUNDS = 4
OPERATOR_DEFAULT_MAX_ROUNDS = 10
SAFE_CAP_MAX_ROUNDS = 16
SUPER_CAP_MAX_ROUNDS = 24
MIN_SAFE_ROUNDS = 1

DEFAULT_MAX_TOOL_CALLS = 10
OPERATOR_DEFAULT_MAX_TOOL_CALLS = 20
SAFE_CAP_MAX_TOOL_CALLS = 32
SUPER_CAP_MAX_TOOL_CALLS = 48
MIN_SAFE_TOOL_CALLS = 1

# A member of staff asked for the task and watches it run: let it go as far as is safe.
STAFF_RUN_MIN_ROUNDS = SAFE_CAP_MAX_ROUNDS
STAFF_RUN_MIN_TOOL_CALLS = SAFE_CAP_MAX_TOOL_CALLS

SUPER_ROLES: frozenset[str] = frozenset({
    "SUPER_ORCHESTRATOR",
})


def _load_operator_roles() -> frozenset[str]:
    try:
        from src.agents.role_registry import internal_operator_roles

        roles = internal_operator_roles()
        if roles:
            return roles | SUPER_ROLES
    except Exception:
        pass
    return frozenset({
        "SUPER_ORCHESTRATOR",
        "MEDIA_BUYER",
        "MARKETING",
        "EXECUTIVE_ASSISTANT",
        "CEO",
        "STORE_MANAGER",
        "GROWTH_DIRECTOR",
        "AGENCY_MANAGER",
        "COMPETITOR",
        "AOV_SPECIALIST",
        "STORE_DESIGNER",
        "CHANNEL_LISTER",
    })


def is_operator_role(role: str | None) -> bool:
    """Single source of truth check derived from roles.manifest.yaml."""
    if not role:
        return False
    role_upper = str(role).strip().upper()
    if role_upper in SUPER_ROLES:
        return True
    try:
        from src.agents.role_registry import is_internal_operator_role

        return is_internal_operator_role(role_upper)
    except Exception:
        return role_upper in OPERATOR_ROLES


OPERATOR_ROLES: frozenset[str] = _load_operator_roles()


def _extract_role(source: Any) -> str:
    if source is None:
        return ""
    if isinstance(source, dict):
        return str(source.get("role") or "").strip().upper()
    agent = getattr(source, "agent", source)
    role = getattr(agent, "role", None)
    if not role:
        cfg = getattr(agent, "config", None)
        role = getattr(cfg, "role", None) if cfg is not None else None
        if not role and isinstance(cfg, dict):
            role = cfg.get("role")
    return str(role or "").strip().upper()


def _extract_budget(source: Any) -> Any:
    if isinstance(source, dict):
        if "maxRounds" not in source and "maxToolCallsPerRun" not in source and isinstance(source.get("budget"), dict):
            return source["budget"]
        return source
    agent = getattr(source, "agent", source)
    cfg = getattr(agent, "config", agent)
    b = getattr(cfg, "budget", None)
    if b is None and isinstance(cfg, dict):
        b = cfg.get("budget")
    if b is None:
        policies = getattr(agent, "policies", None)
        if isinstance(policies, dict) and (
            "max_tool_calls_per_run" in policies or "max_rounds" in policies
        ):
            b = {
                "maxToolCallsPerRun": policies.get("max_tool_calls_per_run"),
                "maxRounds": policies.get("max_rounds"),
            }
    return b


def resolve_max_rounds(source: Any) -> int:
    """Extract max tool rounds from an agent manifest budget, dict, or object.

    Safe bounds: default 4 (10 for operator roles), min floor 1, safe cap 16
    (24 for SUPER_ROLES such as SUPER_ORCHESTRATOR).
    """
    if source is None:
        return DEFAULT_MAX_ROUNDS

    role = _extract_role(source)
    cap = SUPER_CAP_MAX_ROUNDS if role in SUPER_ROLES else SAFE_CAP_MAX_ROUNDS
    default_rounds = (
        SUPER_CAP_MAX_ROUNDS
        if role in SUPER_ROLES
        else (OPERATOR_DEFAULT_MAX_ROUNDS if is_operator_role(role) else DEFAULT_MAX_ROUNDS)
    )
    budget = _extract_budget(source)

    if isinstance(budget, dict) and budget.get("maxRounds") is not None:
        try:
            val = int(budget["maxRounds"])
            return max(MIN_SAFE_ROUNDS, min(val, cap))
        except (TypeError, ValueError):
            pass

    return default_rounds


def resolve_max_tool_calls(source: Any) -> int:
    """Extract max tool calls per run from an agent manifest budget, dict, or object.

    Safe bounds: default 10 (20 for operator roles), min floor 1, safe cap 32
    (48 for SUPER_ROLES such as SUPER_ORCHESTRATOR).
    """
    if source is None:
        return DEFAULT_MAX_TOOL_CALLS

    role = _extract_role(source)
    cap = SUPER_CAP_MAX_TOOL_CALLS if role in SUPER_ROLES else SAFE_CAP_MAX_TOOL_CALLS
    default_calls = (
        SUPER_CAP_MAX_TOOL_CALLS
        if role in SUPER_ROLES
        else (OPERATOR_DEFAULT_MAX_TOOL_CALLS if is_operator_role(role) else DEFAULT_MAX_TOOL_CALLS)
    )
    budget = _extract_budget(source)

    if isinstance(budget, dict) and budget.get("maxToolCallsPerRun") is not None:
        try:
            val = int(budget["maxToolCallsPerRun"])
            return max(MIN_SAFE_TOOL_CALLS, min(val, cap))
        except (TypeError, ValueError):
            pass

    return default_calls
