"""Who is talking, and from where.

Pure helpers + thin SQL lookups used by the context assembler to tell the
agent which channel/account reached it and whether the same person is already
known from another channel. Kept free of heavy imports so it stays unit
testable without Redis, HTTP clients or an LLM stack.
"""
from __future__ import annotations

import structlog
from sqlalchemy import text

logger = structlog.get_logger(__name__)

# Agents on a customer number are written to qualify and sell, so without this
# they ask the owner how old their child is (found live 2026-12-25).
OWNER_ON_WHATSAPP_LINES = (
    "  Sender: the company owner/manager, on their own WhatsApp — NOT a customer",
    "  - The platform verified this number: never ask them to prove who they are.",
    "  - Report to them; never qualify, sell, offer a booking, or ask for their phone number.",
    "  - \"The management\" is this person: never answer that you will ask the management.",
    "  - When they state a business fact (price, date, offer, policy, new program) or tell you how to answer"
    " customers (tone, wording, what to ask), store each with save_owner_knowledge. Say it is saved only after"
    " the tool succeeds in this turn.",
    "  - Facts from a voice note: restate the numbers and get a confirmation before saving.",
    "  - If my_companies_read is offered, answer from it when they ask about sales, orders or customers of their"
    " companies, whatever your own job is. Write plain short WhatsApp lines, no tables.",
)

OWNER_ON_TELEGRAM_LINES = (
    "  Sender: the company owner/manager, on their own verified Telegram account — NOT a customer",
    "  - The platform verified this Telegram account: never ask them to prove who they are.",
    "  - Report to them; never qualify, sell, offer a booking, or ask for their phone number.",
    "  - \"The management\" is this person: never answer that you will ask the management.",
    "  - When they state a business fact (price, date, offer, policy, new program) or tell you how to answer"
    " customers (tone, wording, what to ask), store each with save_owner_knowledge. Say it is saved only after"
    " the tool succeeds in this turn.",
    "  - If my_companies_read is offered, answer from it when they ask about sales, orders or customers of their"
    " companies, whatever your own job is. Write clear short Telegram lines.",
)

CHANNEL_LABELS_AR: dict[str, str] = {
    "whatsapp": "واتساب",
    "whatsapp_admin": "واتساب",
    "telegram": "تليجرام",
    "telegram_admin": "تليجرام",
    "messenger": "ماسنجر",
    "facebook": "ماسنجر",
    "instagram": "انستجرام",
    "tiktok": "تيك توك",
    "web_chat": "شات الموقع",
    "dashboard": "لوحة التحكم",
    "merchant": "لوحة التحكم",
    "voice": "مكالمة هاتفية",
}


def channel_label_ar(channel: str | None) -> str:
    """Arabic label for a runtime channel key (unknown keys pass through)."""
    key = str(channel or "").strip().lower()
    return CHANNEL_LABELS_AR.get(key, key or "غير معروف")


def build_conversation_context_block(
    *,
    channel: str | None,
    account_label: str | None,
    is_customer_channel: bool,
    known_channels: list[str] | None = None,
) -> str:
    """The "who is talking and from where" block injected into the prompt.

    Separate from the customer profile because merchant/dashboard chats have
    no customer row but still need to know which surface they are on.
    """
    current = str(channel or "").strip().lower()
    lines = [f"  Channel: {channel_label_ar(current)}"]
    if account_label:
        lines.append(f"  Account: {account_label}")
    if current == "whatsapp_admin":
        lines.extend(OWNER_ON_WHATSAPP_LINES)
    elif current == "telegram_admin":
        lines.extend(OWNER_ON_TELEGRAM_LINES)
    else:
        lines.append(
            "  Sender: " + ("customer" if is_customer_channel else "merchant / team member")
        )

    others = [
        channel_label_ar(name)
        for name in (known_channels or [])
        if str(name).strip().lower() and str(name).strip().lower() != current
    ]
    if others:
        lines.append("  Also reached the company on: " + "، ".join(dict.fromkeys(others)))

    return "\n<conversation_context>\n" + "\n".join(lines) + "\n</conversation_context>"


async def fetch_customer_channels(
    session,
    *,
    company_id: str,
    customer_id: str,
) -> list[str]:
    """Channels this person has already used with this company.

    Best-effort: a missing column or a failed lookup must never cost the
    customer a reply, so this returns [] instead of raising.
    """
    if not customer_id or session is None:
        return []
    try:
        result = await session.execute(
            text(
                'SELECT "whatsappId", "telegramId", "facebookId", "instagramId" '
                'FROM public.customers WHERE id = :id AND "companyId" = :cid LIMIT 1'
            ),
            {"id": customer_id, "cid": company_id},
        )
        row = result.fetchone()
    except Exception as exc:
        logger.warning("customer_channels_lookup_failed", error=str(exc))
        return []
    if not row:
        return []
    return [
        channel
        for index, channel in enumerate(("whatsapp", "telegram", "messenger", "instagram"))
        if row[index]
    ]


async def fetch_channel_account_label(
    session,
    *,
    company_id: str,
    channel: str | None,
    account_id: str | None,
) -> str | None:
    """Human label of the exact account the customer wrote to.

    The agent must be able to say "you're writing to the sales number", which
    needs the session/bot/page name — not just the channel key.
    """
    if not account_id or session is None:
        return None

    key = str(channel or "").strip().lower()
    params = {"aid": str(account_id), "cid": company_id}
    try:
        if key in ("whatsapp", "whatsapp_admin"):
            result = await session.execute(
                text(
                    'SELECT name, "phoneNumber" FROM public.whatsapp_sessions '
                    'WHERE id = :aid AND "companyId" = :cid LIMIT 1'
                ),
                params,
            )
            row = result.fetchone()
            if not row:
                return None
            name, phone = row[0], row[1]
            return f"{name} — {phone}" if phone else name

        if key in ("telegram", "telegram_admin"):
            result = await session.execute(
                text(
                    'SELECT label, "botUsername" FROM public.telegram_configs '
                    'WHERE id = :aid AND "companyId" = :cid LIMIT 1'
                ),
                params,
            )
            row = result.fetchone()
            if not row:
                return None
            label, username = row[0], row[1]
            return f"{label} — @{username}" if username else label

        if key in ("messenger", "facebook", "instagram"):
            result = await session.execute(
                text(
                    'SELECT "pageName", "instagramAccountName" FROM public.facebook_pages '
                    'WHERE "pageId" = :aid AND "companyId" = :cid LIMIT 1'
                ),
                params,
            )
            row = result.fetchone()
            if not row:
                return None
            if key == "instagram" and row[1]:
                return row[1]
            return row[0]
    except Exception as exc:
        logger.warning("channel_account_label_lookup_failed", error=str(exc))
        return None
    return None
