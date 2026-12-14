"""Deprecated regex action-narration stripper (compatibility shim).

Direct second-person customer address is enforced declaratively via agent
contracts (`SOUL.md` / `PERSONA.md`) and the LLM-as-Judge stage in
`validate_reply.py` rather than Arabic regex sentence dropping + hardcoded
fallback templates.
"""

from __future__ import annotations

from typing import Any

ESCALATED_FALLBACK = ""
GENERIC_FALLBACK = ""


def is_action_narration(sentence: str) -> bool:
    """Non-mutating compatibility shim (governed declaratively by Judge)."""
    return False


def strip_action_narration(text: str) -> tuple[str, list[str]]:
    """Non-mutating compatibility shim; returns text untouched."""
    return text or "", []


def narration_fallback(executed_tools: list[dict[str, Any]] | None = None) -> str:
    """No hardcoded customer reply templates (2026 Declarative Agent OS law)."""
    return ""
