"""Customer-channel helper for reply post-processing.

Identity compliance (never self-describing as a bot/AI to customers) is enforced
declaratively via `SOUL.md` / `PERSONA.md`, the LLM-as-Judge review stage, and
evals — never by regex string rewriting that corrupts non-commerce replies.
"""

from __future__ import annotations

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


def is_customer_channel(channel: str | None) -> bool:
    return str(channel or "").strip().lower() in CUSTOMER_CHANNELS


def scrub_ai_identity(text: str) -> tuple[str, list[str]]:
    """Non-mutating compatibility shim (identity is governed declaratively, not via Regex)."""
    return text, []


def strip_self_reports(text: str) -> tuple[str, list[str]]:
    """Non-mutating compatibility shim (self-report honesty is governed by Tool Ledger + Judge)."""
    return text, []
