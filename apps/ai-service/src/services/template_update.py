"""What an agent is missing from its template, and how to bring it up to date.

Skills are copied into the agent at hiring, so a template that improves later leaves the agent behind. Tools and the
texts nobody edited are read live instead: see `runtime_inventory.held_tools` and `agent_texts`. Both the notice and
the update itself read
`pending_update`, so the screen never promises something the update does not do.

Kept as the company left it: channels, tools, skills it added, its limits, and every text it edited. A text is
replaced only when it is, letter for letter, an older version of the same template's file.
"""
from __future__ import annotations

from typing import Any

from src.agents.loader import canonical_template_slug
from src.services.agent_texts import TEXTS, follows_template, is_copy, text_fingerprint


def _outdated_texts(agent: Any, template: Any) -> list[str]:
    if follows_template(agent.channels):
        return []
    persona = agent.persona or {}
    return [
        key
        for key, (_, column) in TEXTS.items()
        if is_copy(key, persona.get(key), template)
        and text_fingerprint(persona[key]) != text_fingerprint(getattr(template, column))
    ]


def pending_update(agent: Any, template: Any) -> dict[str, Any]:
    """The difference between the agent and its template, limited to what the update would change."""
    own_skills = set(agent.allowed_skills or [])
    diff: dict[str, Any] = {
        "templateVersion": template.version,
        "instanceVersion": agent.version,
        "addedSkills": [skill for skill in template.allowed_skills or [] if skill not in own_skills],
        "outdatedTexts": _outdated_texts(agent, template),
    }
    # "blank" is the base of every agent built from scratch: nothing there is missing from it.
    diff["available"] = canonical_template_slug(template.slug) != "blank" and bool(
        diff["addedSkills"] or diff["outdatedTexts"]
    )
    return diff


def apply_update(agent: Any, template: Any) -> dict[str, Any]:
    """Bring the agent up to its template and return what changed."""
    diff = pending_update(agent, template)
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
            persona[key] = getattr(template, TEXTS[key][1])
        agent.persona = persona
        if "soulInstructions" in diff["outdatedTexts"]:
            agent.soul = template.instructions_soul
    return diff
