"""DB-backed reply-guard phrase lists.

The honesty gate used to keep its phrase lists as module constants in
``validate_reply.py``. They now live here as code DEFAULTS and are overridden
by the single platform row in ``ai.reply_guard_patterns`` (``id = 'default'``,
``patterns`` JSONB) that the super admin edits through the Node backend.
The ai-service is READ-ONLY for that table.

``load_guard_config()`` refreshes a 300s module cache and NEVER raises into the
pipeline: a missing row, a missing table, or an unreadable DB all fall back to
the code defaults.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass
from typing import Any

import structlog

logger = structlog.get_logger(__name__)

CACHE_TTL_SECONDS = 300.0
DEFAULT_ROW_ID = "default"

# JSON shape (also the shape stored in ai.reply_guard_patterns.patterns):
#   {"proactiveFollowup": [regex...], "scheduling": [...], "toolCreation": [...],
#    "dataAudit": [...], "hallucinationPhrases": [literal...],
#    "fallbacks": {"proactiveFollowup": "...", ...}}
_REGEX_KEYS = ("proactiveFollowup", "scheduling", "toolCreation", "dataAudit")

DEFAULT_PATTERNS: dict[str, Any] = {
    "toolCreation": [
        r"عملت(?:لك)?\s+(?:الأداة|أداة)",
        r"أنشأت\s+(?:الأداة|أداة)",
        r"خلّيتها\s+شغالة\s+ودائمة",
        r"أداة\s+جديدة",
        r"تم\s+إنشاء\s+(?:الأداة|أداة)",
        r"أداة\s+تجيبلك",
        r"عملت(?:لك)?\s+(?:المهارة|مهارة)",
        r"أنشأت\s+(?:المهارة|مهارة)",
    ],
    "scheduling": [
        r"من\s+بكرة(?:\s+الصبح)?(?:\s+الساعة)?",
        r"هتلاقي\s+الملخص\s+جاهز",
        r"جدولت(?:لك)?",
        r"تمت?\s+الجدولة",
        r"كل\s+يوم(?:\s+الساعة|\s+الصبح|\s+\d+)",
        r"سأقوم\s+بإرسال.*يومياً",
        r"هبعتلك\s+كل\s+يوم",
        r"جدولة\s+المهمة",
    ],
    "dataAudit": [
        r"راجعت\s+(?:البيانات|التقارير|المبيعات|الأرقام|الحسابات)(?:\s+بالكامل)?",
        r"فحصت\s+(?:البيانات|التقارير|المبيعات|الأرقام|السجلات|السيستم)",
        r"بناءً\s+على\s+فحص(?:ي)?\s+(?:للبيانات|للتقارير|للمبيعات|للسجلات)",
    ],
    # A channel agent cannot send a message on its own — promising "I'll text you
    # the moment it moves" is a promise the architecture cannot keep (live Swan
    # case, 2026-12-05: "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير").
    "proactiveFollowup": [
        r"(?:وأنا|و\s*أنا)\s*(?:[أه]بعت|[أه]كلم(?:ه)?|[أه]بلغ(?:ه)?|[أه]رتب|[أه]تابع|[أه]حاول)",
        r"(?:هقولك|هبلغك|هبعتلك|هكلمك|هخبرك|هفكرك)\s+أول\s+ما",
        r"أول\s+ما\s+(?:يتحرك|يتغير|يتحدّث|يتحدث|يوصل|يخرج|يتبعت)[^\n\.!]{0,40}(?:هقولك|هبلغك|هبعتلك|هكلمك)",
    ],
    # Literal phrases: claiming a state-changing action succeeded without the
    # matching tool having actually run.
    "hallucinationPhrases": [
        "تم تأكيد الطلب", "تم تأكيد الأوردر", "اتأكد الطلب", "اتأكد الأوردر", "تم تأكيد حجزك",
        "تم تسجيل طلبك", "تم تسجيل الطلب", "تم تسجيل الأوردر", "تم تسجيل الاوردر",
        "اتسجل الطلب", "اتسجل الأوردر", "اتسجل الاوردر", "اتعمل الطلب", "تم إنشاء الطلب",
        "order placed successfully", "your order has been placed",
        "اتلغى الطلب", "اتلغي الطلب", "تم إلغاء الطلب", "تم الغاء الطلب", "تم إلغاء الأوردر",
        "اتشحن الطلب", "تم شحن الطلب", "اتنقل للشحن", "راح للشحن", "خرج للشحن",
        "اترد للعميل", "اترجع المبلغ", "تم استرجاع المبلغ", "تم استرداد المبلغ",
        "تم تسجيلك", "سجلتك في", "سجلتك ف", "سجلت حضرتك", "سجلنا حضرتك", "سجلتلك في", "سجلتلك ف",
        # Phone-first capture (CodeTreps live case, 2026-12-08): the agent told
        # the parent "رقم حضرتك اتسجل" while customers.phone stayed empty.
        "الرقم اتسجل", "رقمك اتسجل", "رقم حضرتك اتسجل", "تم تسجيل الرقم", "تم حفظ الرقم",
        "سجلت رقمك", "سجلت الرقم", "حفظت رقمك", "الرقم متسجل عندنا", "الرقم اتسجل عندنا",
        "تم حجز موعدك", "تم تسجيل موعدك", "حجزتلك في", "حجزتلك ف", "حجزت لك في", "حجزت لحضرتك",
        "booking confirmed", "appointment confirmed", "appointment scheduled", "booked successfully",
        "order confirmed", "order has been confirmed", "order is confirmed",
        "order cancelled", "order canceled", "order has been cancelled",
        "order shipped", "order has been shipped",
        "تم تسجيل طلب الإجازة", "تم تسجيل الإجازة", "تم تسجيل إجازتك", "تم رفع طلب الإجازة",
        "تم تقديم طلب الإجازة", "تم اعتماد إجازتك", "تمت الموافقة على إجازتك",
        "تمت الموافقة على طلب الإجازة", "اتوافق على إجازتك",
        "تم تسجيل طلب الإذن", "تم تسجيل الإذن", "تم رفع طلب الإذن", "تم تسجيل الاستئذان",
        "تم تسجيل طلب السلفة", "تم رفع طلب السلفة", "تم تسجيل السلفة", "تم صرف السلفة",
        "leave request submitted", "leave request approved", "permission request submitted",
        "advance request submitted", "advance request approved",
        "تم تحويلك", "تم تحويل المحادثة", "تم تحويل حالتك", "تم التصعيد",
        "escalated to a human", "transferred to a human", "handed off to a human",
    ],
    "fallbacks": {
        "toolCreation": (
            "مش قادر أعمل أداة جديدة بنفسي لأن ده بيحتاج كود وتطوير برمجي، "
            "لكن أقدر أساعدك باستخدام الأدوات المتاحة حاليًا (زي فحص المنتجات والأسعار والمنافسين) "
            "أو تسجيل مهارة/قاعدة تشغيلية محددة."
        ),
        "scheduling": (
            "مش قادر أجدول المهمة دي بشكل تلقائي حاليًا، "
            "لكن تقدر تطلب مني الملخص ده في أي وقت تحتاجه أو تضبط تذكير تشغيلي."
        ),
        "proactiveFollowup": (
            "مش هقدر أبعتلك من نفسي يا فندم — كلّمنا هنا في أي وقت وأنا هقولك حالة الأوردر على طول."
        ),
        "dataAudit": (
            "محتاج أفحص بيانات وتقارير المتجر بالأدوات المتاحة الأول عشان أقدر أديك صورة دقيقة. "
            "تحب أفحص المبيعات أو المنتجات دلوقتي؟"
        ),
        "hallucination": "حاولت أعمل الخطوة دي بس مفيش استجابة من النظام، ممكن تجرب تاني بعد ثانية؟",
    },
}


@dataclass(frozen=True)
class GuardConfig:
    """Compiled guard lists + fallbacks for one gate pass."""

    proactive_followup: tuple[re.Pattern[str], ...]
    scheduling: tuple[re.Pattern[str], ...]
    tool_creation: tuple[re.Pattern[str], ...]
    data_audit: tuple[re.Pattern[str], ...]
    hallucination_phrases: tuple[str, ...]
    fallbacks: dict[str, str]
    patterns: dict[str, Any]
    updated_at: str | None = None
    is_default: bool = True


def compile_patterns(sources: Any) -> tuple[re.Pattern[str], ...]:
    """Compile regex sources, skipping (and warning about) invalid ones."""
    if not isinstance(sources, (list, tuple)):
        return ()
    compiled: list[re.Pattern[str]] = []
    for source in sources:
        if not isinstance(source, str) or not source.strip():
            continue
        try:
            compiled.append(re.compile(source, re.IGNORECASE))
        except re.error as exc:
            logger.warning(
                "reply_guard_config.invalid_regex_skipped",
                pattern=source[:120],
                error=str(exc),
            )
    return tuple(compiled)


def _normalized_patterns(raw: Any) -> dict[str, Any]:
    stored = raw if isinstance(raw, dict) else {}
    normalized: dict[str, Any] = {}
    for key in _REGEX_KEYS:
        value = stored.get(key)
        usable = [p for p in value if isinstance(p, str) and p.strip()] if isinstance(value, list) else []
        normalized[key] = usable or list(DEFAULT_PATTERNS[key])
    value = stored.get("hallucinationPhrases")
    phrases = [p for p in value if isinstance(p, str) and p.strip()] if isinstance(value, list) else []
    normalized["hallucinationPhrases"] = phrases or list(DEFAULT_PATTERNS["hallucinationPhrases"])
    fallbacks = dict(DEFAULT_PATTERNS["fallbacks"])
    stored_fallbacks = stored.get("fallbacks")
    if isinstance(stored_fallbacks, dict):
        for key, value in stored_fallbacks.items():
            if key in fallbacks and isinstance(value, str) and value.strip():
                fallbacks[key] = value
    normalized["fallbacks"] = fallbacks
    return normalized


def build_guard_config(
    raw: Any,
    *,
    updated_at: str | None = None,
    is_default: bool = True,
) -> GuardConfig:
    """Build a config from stored JSON. Empty/missing keys fall back to defaults."""
    patterns = _normalized_patterns(raw)
    return GuardConfig(
        proactive_followup=compile_patterns(patterns["proactiveFollowup"]),
        scheduling=compile_patterns(patterns["scheduling"]),
        tool_creation=compile_patterns(patterns["toolCreation"]),
        data_audit=compile_patterns(patterns["dataAudit"]),
        hallucination_phrases=tuple(patterns["hallucinationPhrases"]),
        fallbacks=patterns["fallbacks"],
        patterns=patterns,
        updated_at=updated_at,
        is_default=is_default,
    )


DEFAULT_CONFIG = build_guard_config(None)

_cache: GuardConfig | None = None
_cached_at: float = 0.0


def get_guard_config() -> GuardConfig:
    """Sync read for the gate: fresh cache if available, else code defaults."""
    if _cache is not None and (time.monotonic() - _cached_at) < CACHE_TTL_SECONDS:
        return _cache
    return DEFAULT_CONFIG


def reset_cache() -> None:
    global _cache, _cached_at
    _cache = None
    _cached_at = 0.0


async def _fetch_row() -> dict[str, Any] | None:
    """Read the platform row. Raises on DB problems — the caller swallows them."""
    from sqlalchemy import select

    from src.db import session as db_session
    from src.db.models.reply_guard_pattern import ReplyGuardPattern

    if db_session.async_session is None:
        await db_session.init_db()
    session_factory = db_session.async_session
    if session_factory is None:
        return None
    async with session_factory() as session:
        result = await session.execute(
            select(ReplyGuardPattern).where(ReplyGuardPattern.id == DEFAULT_ROW_ID)
        )
        row = result.scalar_one_or_none()
        if row is None:
            return None
        updated = getattr(row, "updated_at", None)
        return {
            "patterns": row.patterns or {},
            "updated_at": updated.isoformat() if hasattr(updated, "isoformat") else None,
        }


async def load_guard_config(force: bool = False) -> GuardConfig:
    """Load the platform row with a 300s TTL. Never raises into the pipeline."""
    global _cache, _cached_at
    now = time.monotonic()
    if not force and _cache is not None and (now - _cached_at) < CACHE_TTL_SECONDS:
        return _cache
    config = DEFAULT_CONFIG
    try:
        row = await _fetch_row()
        if row is not None:
            config = build_guard_config(
                row.get("patterns"),
                updated_at=row.get("updated_at"),
                is_default=False,
            )
    except Exception as exc:  # missing table / DB down / driver missing
        logger.warning("reply_guard_config.load_failed", error=str(exc)[:200])
    _cache = config
    _cached_at = now
    return config
