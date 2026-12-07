"""Deterministic guard against internal action reports reaching a customer.

Live Swan thread (2026-12-05, jid 201000268535): after tracking a shipment and
escalating, the agent answered the customer with

    «تم الرد على العميلة وتوضيح بيانات الكابتن مع تصعيد الموضوع لمدير المتجر للمتابعة.»

— a third-person account of what the agent did, not a reply to the person.
PERSONA/AGENTS already ban system talk; prompt rules are not enough (same
finding as identity_sanitizer), so this module removes the leaked sentences.

Deliberately narrow: only sentences that talk ABOUT the customer in the third
person or narrate the agent's own delivery to them are dropped. A normal reply
that mentions the courier, the shipment, or an escalation outcome is untouched.
"""

from __future__ import annotations

import re
from typing import Any

# A customer reply never addresses the customer as a third party ("العميلة")
# and never reports its own delivery ("تم الرد", "اتوضح للعميل").
_NARRATION_PATTERNS: tuple[re.Pattern[str], ...] = (
    # «تم الرد على العميلة»، «اتوضح للعميل»، «تم إبلاغ العميلة»
    re.compile(
        r"(?:تم|اتعمل|اتّ?رد|اتّ?وضح|اتّ?بلغ|اتّ?صعّد|اتّ?حوّل)\s*"
        r"(?:الرد|توضيح|شرح|إبلاغ|تبليغ|إخبار|تصعيد|تحويل|التواصل|التعامل|تحديث)"
        r"[^\n.!؟]{0,60}?(?:العميل|العميلة|الفندم)",
        re.IGNORECASE,
    ),
    # «العميلة اترد عليها»، «العميل تم إبلاغه»
    re.compile(
        r"(?:العميل|العميلة|الفندم)[^\n.!؟]{0,40}?"
        r"(?:تم|اتعمل|اتّ?رد|اتّ?وضح|اتّ?بلغ|اتّ?صعّد|اتّ?حوّل)\s*"
        r"(?:الرد|توضيح|شرح|إبلاغ|تبليغ|تصعيد|تحويل|التعامل|التواصل)",
        re.IGNORECASE,
    ),
    # First person reporting that it already answered this very customer
    re.compile(
        r"(?:رديت|وضّ?حت|أبلغت|ابلغت|صعّ?دت|حوّ?لت)\s+(?:للعميل|للعميلة|للفندم)",
        re.IGNORECASE,
    ),
    # English equivalents
    re.compile(
        r"(?:i|we)\s+(?:have\s+|'ve\s+)?(?:replied|responded)\s+to\s+the\s+customer",
        re.IGNORECASE,
    ),
    re.compile(
        r"the\s+customer\s+(?:has\s+been|was)\s+(?:replied\s+to|informed|updated|escalated)",
        re.IGNORECASE,
    ),
)

_SENTENCE_SPLIT = re.compile(r"(?<=[.!؟\n])")

# A knowledge question is NOT a human escalation: the merchant answers it and
# the agent keeps the conversation. Only a real handoff means "a teammate will
# call you", so the fallback must never promise that for knowledge_ask_merchant.
_ESCALATION_TOOLS = {"escalate_to_human", "handoff_to_agent", "agent_handoff_to"}

ESCALATED_FALLBACK = "الموضوع في إيد فريق المتجر يا فندم، وحد هيكلم حضرتك قريب."
GENERIC_FALLBACK = "تحت أمرك يا فندم — قولّي إيه اللي محتاجه بالتحديد وأنا أظبطه معاك على طول."


def is_action_narration(sentence: str) -> bool:
    """True when a sentence reports the agent's own run instead of answering."""
    if not sentence:
        return False
    return any(pattern.search(sentence) for pattern in _NARRATION_PATTERNS)


def strip_action_narration(text: str) -> tuple[str, list[str]]:
    """Drop internal action-report sentences. Returns (text, removed_sentences)."""
    if not text or not isinstance(text, str):
        return text or "", []

    kept: list[str] = []
    hits: list[str] = []
    for part in _SENTENCE_SPLIT.split(text):
        if part.strip() and is_action_narration(part):
            hits.append(part.strip())
            continue
        kept.append(part)

    if not hits:
        return text, []

    cleaned = "".join(kept)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip(), hits


def narration_fallback(executed_tools: list[dict[str, Any]] | None = None) -> str:
    """Customer-safe line when the whole reply was an internal report.

    An escalation that actually ran is already true, so the customer is told a
    teammate will follow up; otherwise the agent asks for what is missing.
    """
    escalated = any(
        isinstance(item, dict)
        and item.get("tool") in _ESCALATION_TOOLS
        and item.get("status") == "success"
        for item in (executed_tools or [])
    )
    return ESCALATED_FALLBACK if escalated else GENERIC_FALLBACK
