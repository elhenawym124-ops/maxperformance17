"""The instruction texts an agent runs on.

One rule for every path: a text the company wrote is the company's; anything else is read from the template, live.

Hiring used to copy the template's texts into the agent, so most saved texts are only an old version of the
template's file. Such a copy is told by its fingerprint and counts as "nothing of its own". Rows are left as they
are: no text is deleted, and reading them the old way again is a change in this file only.
"""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from src.agents.loader import canonical_template_slug, own_rules
from src.services.template_release import previous_texts, texts_for

# persona key -> (name in the prompt, template column)
TEXTS = {
    "soulInstructions": ("soul", "instructions_soul"),
    "agentInstructions": ("agents", "instructions_agents"),
    "toolsInstructions": ("tools", "instructions_tools"),
    "personaInstructions": ("persona", "instructions_persona"),
}
_PAST_TEXTS_FILE = Path(__file__).resolve().parent.parent / "agents" / "template_past_texts.json"


def text_fingerprint(text: str | None) -> str:
    return hashlib.md5(str(text or "").replace("\r\n", "\n").strip().encode("utf-8"), usedforsecurity=False).hexdigest()


@lru_cache(maxsize=1)
def _past_texts() -> dict[str, dict[str, list[str]]]:
    """Fingerprints of every past version of the template files, built by scripts/build_template_past_texts.mjs."""
    return json.loads(_PAST_TEXTS_FILE.read_text(encoding="utf-8"))


def is_past_text(key: str, text: str | None, slug: str | None) -> bool:
    past = _past_texts().get(canonical_template_slug(str(slug or "")), {})
    return bool(text) and text_fingerprint(text) in past.get(key, ())


def is_copy(key: str, text: str | None, template: Any) -> bool:
    """True when the text is the template's own, in its current or any past version. Blank lines are nobody's text."""
    if text and not text.strip():
        return True
    column = TEXTS[key][1]
    texts = [getattr(template, column, None), previous_texts(template).get(column)]
    known = [text_fingerprint(known) for known in texts if isinstance(known, str) and known.strip()]
    if not text or not known:
        return False
    return text_fingerprint(text) in known or is_past_text(key, text, getattr(template, "slug", None))


def own_texts(persona: dict[str, Any] | None, template: Any) -> dict[str, str]:
    """What the company wrote itself: persona key -> text, or "" where it follows the template."""
    persona = persona or {}
    texts = {key: str(persona.get(key) or "") for key in TEXTS}
    return {key: "" if is_copy(key, text, template) else text for key, text in texts.items()}


def texts_in_use(
    persona: dict[str, Any] | None, template: Any, company_id: str | None, legacy_soul: str | None = None
) -> dict[str, str]:
    """soul / agents / tools / persona, as the agent is prompted with them.

    Two companies can read different texts of one template while a change is on its way: see `template_release`.

    `legacy_soul` is the `soul` column, from before `persona`. It counts where `persona` has no soul.
    """
    legacy_soul = str(legacy_soul or "")
    saved = own_texts(persona, template)
    if not saved["soulInstructions"] and not is_copy("soulInstructions", legacy_soul, template):
        saved["soulInstructions"] = legacy_soul
    of_template = texts_for(template, company_id)
    texts = {name: saved[key] or of_template[column] for key, (name, column) in TEXTS.items()}
    texts["soul"] = texts["soul"] or legacy_soul
    return texts


def rules_in_use(rules: str | None, persona: dict[str, Any] | None, template: Any) -> str:
    """The `rules` column without what hiring copied there: the AGENTS.md of that day."""
    if is_copy("agentInstructions", rules, template):
        return ""
    return own_rules(rules, (persona or {}).get("agentInstructions"), getattr(template, "instructions_agents", None))


def without_copies(persona: dict[str, Any], template: Any) -> dict[str, Any]:
    """The persona to save. A screen sends back every text it showed: the template's are not stored as the company's."""
    return {key: "" if key in TEXTS and is_copy(key, value, template) else value for key, value in persona.items()}
