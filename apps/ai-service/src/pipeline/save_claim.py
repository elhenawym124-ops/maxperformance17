"""Catch a reply that says competitor data was saved when no save was requested.

The merchant then waits for an approval card that never appears. The model gets
one more turn to request the save or to correct its own words.
"""
from __future__ import annotations

import re
from typing import Any

_TASHKEEL_RE = re.compile("[\u064b-\u0652]")
_SAVED_RE = re.compile(
    r"(?<!\w)و?(?:"
    r"(?:سجلت|حفظت|سجلنا|حفظنا)(?:ها|هم|ه)?(?:لك|لكم)?"
    r"|تمت?\s+(?:ال)?(?:حفظ|تسجيل)\w*"
    # "الإعلان اتسجل مرة واحدة" is about the ad's history, not about this turn.
    r"|(?:اتسجل|اتحفظ)(?:ت|وا|و)?(?!\s+(?:مرة|يوم|قبل))"
    r")(?!\w)"
)


def claims_unsent_save(text: str | None, executed: list[dict[str, Any]], tools: list[dict[str, Any]]) -> bool:
    """True when the agent can save, says it did, and no save ran or awaits approval this turn."""
    if not any(tool.get("function", {}).get("name") == "competitor_save" for tool in tools):
        return False
    if any(e.get("tool") == "competitor_save" and e.get("status") in ("success", "awaiting_approval") for e in executed):
        return False
    return bool(_SAVED_RE.search(_TASHKEEL_RE.sub("", text or "")))


def save_claim_followup(reply: str, *, can_call: bool = True) -> list[dict[str, str]]:
    """The reply followed by the correction the model must answer."""
    fix = (
        "If the merchant asked for the save, call competitor_save now with the exact items. Otherwise rewrite the reply"
        if can_call
        else "Rewrite the reply to say it is not saved yet and offer to save it in the next message"
    )
    return [
        {"role": "assistant", "content": reply},
        {
            "role": "system",
            "content": (
                "[Check]: Your reply says competitor data was saved, but no save was requested in this turn: "
                f"nothing was saved and the merchant sees no approval card. {fix}. Never mention this check. "
                "Repeat the reply unchanged only if it refers to a save the merchant approved earlier in this conversation."
            ),
        },
    ]
