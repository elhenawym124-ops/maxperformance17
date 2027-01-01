"""What an agent is missing from its template, and how to bring it up to date.

Hiring copies the template into the agent, so a template that improves later leaves the agent behind. Both the
notice and the update itself read `pending_update`, so the screen never promises something the update does not do.

Kept as the company left it: channels, tools and skills it added, its limits, and every text it edited. A text is
replaced only when it is, letter for letter, an older version of the same template's file.
"""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from src.agents.loader import canonical_template_slug
from src.services.agent_registry import saved_tool_names
from src.tools.names import canonical_tool_name, canonical_tool_set

# persona key -> template column
_TEXTS = {
    "soulInstructions": "instructions_soul",
    "agentInstructions": "instructions_agents",
    "toolsInstructions": "instructions_tools",
    "personaInstructions": "instructions_persona",
}
_PAST_TEXTS_FILE = Path(__file__).resolve().parent.parent / "agents" / "template_past_texts.json"


def text_fingerprint(text: str | None) -> str:
    return hashlib.md5(str(text or "").replace("\r\n", "\n").strip().encode("utf-8"), usedforsecurity=False).hexdigest()


@lru_cache(maxsize=1)
def _past_texts() -> dict[str, dict[str, list[str]]]:
    """Fingerprints of every past version of the template files, built by scripts/build_template_past_texts.mjs."""
    return json.loads(_PAST_TEXTS_FILE.read_text(encoding="utf-8"))


def _outdated_texts(agent: Any, template: Any) -> list[str]:
    persona = agent.persona or {}
    past = _past_texts().get(canonical_template_slug(template.slug), {})
    outdated = []
    for key, column in _TEXTS.items():
        own, current = persona.get(key), getattr(template, column, None)
        # An empty text already reads the template's.
        if not own or not current:
            continue
        mark = text_fingerprint(own)
        if mark != text_fingerprint(current) and mark in past.get(key, ()):
            outdated.append(key)
    return outdated


def pending_update(agent: Any, template: Any) -> dict[str, Any]:
    """The difference between the agent and its template, limited to what the update would change."""
    saved = saved_tool_names(agent)
    own_tools = canonical_tool_set(saved)
    forbidden = canonical_tool_set(getattr(template, "forbidden_tools", None))
    own_skills = set(agent.allowed_skills or [])
    diff: dict[str, Any] = {
        "templateVersion": template.version,
        "instanceVersion": agent.version,
        "addedTools": [tool for tool in template.allowed_tools or [] if canonical_tool_name(tool) not in own_tools],
        "removedTools": [tool for tool in saved if canonical_tool_name(tool) in forbidden],
        "addedSkills": [skill for skill in template.allowed_skills or [] if skill not in own_skills],
        "outdatedTexts": _outdated_texts(agent, template),
    }
    # "blank" is the base of every agent built from scratch: nothing there is missing from it.
    diff["available"] = canonical_template_slug(template.slug) != "blank" and bool(
        agent.version != template.version
        or diff["addedTools"]
        or diff["removedTools"]
        or diff["addedSkills"]
        or diff["outdatedTexts"]
    )
    return diff


def apply_update(agent: Any, template: Any) -> dict[str, Any]:
    """Bring the agent up to its template and return what changed."""
    diff = pending_update(agent, template)
    removed = set(diff["removedTools"])
    agent.allowed_tools = [tool for tool in saved_tool_names(agent) if tool not in removed] + diff["addedTools"]
    agent.allowed_skills = [*(agent.allowed_skills or []), *diff["addedSkills"]]
    # Guardrails hold the company's own limits (a discount cap), so they win; nobody edits the run budget.
    agent.guardrails = {**(template.guardrails or {}), **(agent.guardrails or {})}
    agent.budget = {**(agent.budget or {}), **(template.budget or {})}
    agent.version = template.version

    config = dict(agent.config or {})
    for key, value in (template.config or {}).items():
        if config.get(key) is None or (key == "channelToolProfiles" and isinstance(value, dict)):
            config[key] = value
    agent.config = config

    if diff["outdatedTexts"]:
        persona = dict(agent.persona or {})
        for key in diff["outdatedTexts"]:
            persona[key] = getattr(template, _TEXTS[key])
        agent.persona = persona
        if "soulInstructions" in diff["outdatedTexts"]:
            agent.soul = template.instructions_soul
    return diff
