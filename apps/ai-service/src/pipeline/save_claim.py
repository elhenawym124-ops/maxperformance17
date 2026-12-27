"""Catch a reply that says something was saved when no save was requested.

Competitor data: the merchant waits for an approval card that never appears.
Owner on WhatsApp: the owner trusts that customers now get the new information.
The model gets one more turn to request the save or to correct its own words.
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


_COMPETITOR_SAVE = "competitor_save"
_OWNER_SAVE = "save_owner_knowledge"
# The owner chat also says "added" for a save.
_ADDED_RE = re.compile(
    r"(?<!\w)(?<!ما )(?<!لم )(?<!لو )و?(?:(?:[أا]?ضف(?:ت|نا)|دون(?:ت|ا))(?:ها|هم|ه)?(?:لك|لكم)?"
    r"|تمت?\s+(?:ال)?[إا]ضاف[ةته]\w*|(?:اتضاف|اتخزن)ت?)(?!\w)"
)
# "تمام، هرد عليهم باختصار" accepts a standing instruction that ends with this chat.
# Only verbs about talking to customers or keeping a note: "تمام، هذا هو السعر" is not a promise.
_ACCEPTED_RE = re.compile(
    r"^\W*(?:تمام|حاضر|أكيد|اكيد|ماشي|طيب|فهمت|تحت أمرك|من عيني\w*)(?!\w)[^\n]{0,60}?(?<!\w)(?<!مش )(?:ه|سأ)"
    r"(?:رد|قول|سأل|اسأل|بلغ|خلي|ستخدم|لتزم|راعي|مشي|كتب|ختصر|وضح|رحب|طلب|سجل|حفظ|ضيف|عتمد|طبق)\w*"
)
_NOTHING_SAVED_NOTE = "(مفيش حاجة جديدة اتحفظت من الرسالة دي.)"


def _offered_saves(tools: list[dict[str, Any]]) -> set[str]:
    return {tool.get("function", {}).get("name") for tool in tools} & {_COMPETITOR_SAVE, _OWNER_SAVE}


def _saved_this_turn(executed: list[dict[str, Any]], names: set[str]) -> bool:
    return any(
        e.get("tool") in names
        and e.get("status") in ("success", "awaiting_approval")
        and (e.get("result") or {}).get("success") is not False
        for e in executed
    )


def _changed_something(executed: list[dict[str, Any]]) -> bool:
    """A booking or an order also makes "تم التسجيل" true, or waits for an approval."""
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

    return _saved_this_turn(executed, DIRECT_WRITE_TOOL_NAMES | WRITE_TOOL_NAMES)


def _claims_owner_save(clean: str) -> bool:
    return bool(_SAVED_RE.search(clean) or _ADDED_RE.search(clean) or _ACCEPTED_RE.search(clean))


def claims_unsent_save(text: str | None, executed: list[dict[str, Any]], tools: list[dict[str, Any]]) -> bool:
    """True when the agent can save, says it did, and no save ran or awaits approval this turn."""
    offered = _offered_saves(tools)
    if not offered or _saved_this_turn(executed, offered):
        return False
    clean = _TASHKEEL_RE.sub("", text or "")
    if _OWNER_SAVE not in offered:
        return bool(_SAVED_RE.search(clean))
    return _claims_owner_save(clean)


def note_unsaved_owner_claim(text: str, executed: list[dict[str, Any]]) -> str:
    """Last resort for the owner chat: a claim that survived the correction carries the truth."""
    clean = _TASHKEEL_RE.sub("", text or "")
    if not _claims_owner_save(clean) or _changed_something(executed):
        return text
    return f"{text.rstrip()}\n\n{_NOTHING_SAVED_NOTE}"


def _owner_followup(reply: str, offered: set[str], can_call: bool) -> list[dict[str, str]]:
    other = f" (or {_COMPETITOR_SAVE} for competitor data)" if _COMPETITOR_SAVE in offered else ""
    fix = (
        "If the owner's last message holds a business fact, or an instruction on how to answer customers, "
        f"call {_OWNER_SAVE} now{other}. Otherwise rewrite the reply without saying that it was saved"
        if can_call
        else "In the reply, change only the part that says it was saved: it is not saved yet, offer to save it in the "
        "next message. Keep every other fact and answer as it is"
    )
    return [
        {"role": "assistant", "content": reply},
        {
            "role": "system",
            "content": (
                f"[Check]: {_OWNER_SAVE} did not store anything in this turn, and what you only promise is lost after this chat. {fix}. "
                "Never mention this check. Repeat the reply unchanged only if it refers to something stored earlier in this "
                "conversation or to another action that succeeded (a booking, an order), or if there is nothing to store."
            ),
        },
    ]


def save_claim_followup(
    reply: str, *, can_call: bool = True, tools: list[dict[str, Any]] | None = None
) -> list[dict[str, str]]:
    """The reply followed by the correction the model must answer."""
    offered = _offered_saves(tools or [])
    if _OWNER_SAVE in offered:
        return _owner_followup(reply, offered, can_call)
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
