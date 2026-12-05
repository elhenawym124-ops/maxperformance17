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
    # Process/meta language that betrays a search-backed bot to the customer
    # ("اللي ظهر في البحث"، "النعل موصوف بأنه…"). A person just knows the product.
    (
        re.compile(
            r"(?:اللي\s+)?(?:ظهر|طلع|بان)\s+في\s+(?:البحث|نتائج\s+البحث|الكتالوج)"
            r"|من\s+نتائج\s+البحث|نتائج\s+البحث|حسب\s+البحث|البحث\s+بيقول",
            re.IGNORECASE,
        ),
        "",
    ),
    (
        re.compile(
            r"(?:موصوف|موصوفة|مكتوب)\s+(?:بأنه|بأنها|إنه|انها)"
            r"|الوصف\s+بيقول|حسب\s+الوصف|في\s+الوصف|بيوصفه\s+بأنه",
            re.IGNORECASE,
        ),
        "",
    ),
    (
        re.compile(
            r"قاعدة\s+البيانات|الكتالوج(?:\s+بتاعنا)?|سجلاتنا|في\s+النظام|من\s+النظام",
            re.IGNORECASE,
        ),
        "",
    ),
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

# The agent sometimes narrates its own actions in the third person after a tool
# call — «تم الرد على العميلة وتصعيد الموضوع لمدير المتجر» — which reads like an
# internal log, not a reply (live Swan thread 201158344085, 2026-12-05).
_SELF_REPORT = re.compile(
    r"(?:^|(?<=[.!?؟\n]))\s*تم\s+(?:الرد|تصعيد|التصعيد|توضيح|التوضيح|تحويل\s+المحادثة|فتح\s+تذكرة)\b[^.!?؟\n]*[.!?؟]?",
    re.IGNORECASE,
)


def strip_self_reports(text: str) -> tuple[str, list[str]]:
    """Drop sentences that report the agent's own actions to the customer."""
    if not text:
        return text, []
    hits: list[str] = []

    def _drop(match: re.Match[str]) -> str:
        hits.append(match.group(0).strip()[:80])
        return ""

    cleaned = _SELF_REPORT.sub(_drop, text)
    if not hits:
        return text, []
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned, hits
# Tool/runtime errors must never reach a customer ("تعذر وضع علامة المتابعة:
# المحادثة غير موجودة" was sent live on 2026-12-05 while the ticket itself was
# created successfully).
_INTERNAL_ERROR = re.compile(
    r"تعذر\s+(?:وضع\s+علامة|الاتصال|إرسال|تنفيذ)|المحادثة\s+غير\s+موجودة"
    r"|conversation_id\s+is\s+required|company_id\s+is\s+required"
    r"|Missing\s+(?:company_id|conversation_id|order_number)"
    r"|Traceback\s+\(most\s+recent\s+call\s+last\)|Error:\s",
    re.IGNORECASE,
)

_INTERNAL_ERROR_FALLBACK = "حاضر يا فندم، هتأكد من الموضوع وأرجعلك بالتفاصيل في أقرب وقت."


def scrub_internal_errors(text: str) -> tuple[str, bool]:
    """Replace a reply that exposes a tool/runtime error with a neutral line."""
    if not text:
        return text, False
    if _INTERNAL_ERROR.search(text):
        return _INTERNAL_ERROR_FALLBACK, True
    return text, False