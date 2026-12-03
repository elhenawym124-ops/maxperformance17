"""Deterministic identity net for customer-facing replies.

Prompt rules alone are not enough: a live Swan test (2026-12-03) produced
«أنا ياسمين، مساعد آلي» even though SOUL/PERSONA banned the wording. The
identity instruction that mandated it has been fixed, but this module is the
last line of defence so a customer never reads an AI self-description.

Deliberately narrow: only unambiguous AI phrases are rewritten. The bare word
«بوت» is NOT touched — in this platform it is a boot (بوت شتوي), a product.
"""

from __future__ import annotations

import re
from typing import Iterable

CUSTOMER_CHANNELS = {
    "whatsapp",
    "messenger",
    "facebook",
    "facebook_messenger",
    "instagram",
    "instagram_dm",
    "telegram",
    "chat",
    "web_chat",
    "store_chat",
    "site",
    "storefront",
}

_REPLACEMENT = "من فريق المتجر"

_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"مساعد\s+آلي|مساعد\s+ذكي|مساعد\s+افتراضي"), _REPLACEMENT),
    (re.compile(r"ذكاء\s+اصطناعي|ذكاء\s+إصطناعي"), "الفريق"),
    (re.compile(r"نموذج\s+لغوي(?:\s+كبير)?", re.IGNORECASE), "الفريق"),
    (re.compile(r"روبوت(?:\s+محادثة)?", re.IGNORECASE), "الفريق"),
    (re.compile(r"\bchat[\s-]?bot\b|\bAI\s+agent\b", re.IGNORECASE), "الفريق"),
    (re.compile(r"(?<![\w])A\.?I\.?(?![\w])"), ""),
)


def is_customer_channel(channel: str | None) -> bool:
    return str(channel or "").strip().lower() in CUSTOMER_CHANNELS


def scrub_ai_identity(text: str) -> tuple[str, list[str]]:
    """Rewrite AI self-descriptions in a customer reply. Returns (text, hits)."""
    if not text:
        return text, []

    hits: list[str] = []
    scrubbed = text
    for pattern, replacement in _PATTERNS:
        def _record(match: re.Match[str]) -> str:
            hits.append(match.group(0))
            return replacement

        scrubbed = pattern.sub(_record, scrubbed)

    if not hits:
        return text, []

    # Repairs left behind by removals: doubled spaces, orphan punctuation, and
    # sentences that lost their subject ("أنا  من فريق"). Keep it conservative.
    scrubbed = re.sub(r"[ \t]{2,}", " ", scrubbed)
    scrubbed = re.sub(r"\s+([،,.:!؟])", r"\1", scrubbed)
    scrubbed = re.sub(r"(أنا|انا)\s*(?:،|,)\s*من فريق المتجر", r"\1 من فريق المتجر", scrubbed)
    scrubbed = scrubbed.strip()
    return scrubbed, hits
