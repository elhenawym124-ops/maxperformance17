"""Reply policy — one audience-aware enforcement layer for agent replies.

Why this module exists
----------------------
Post-generation protection used to be a pile of regexes scattered across
``validate_reply``, ``identity_sanitizer``, ``action_narration`` and
``reply_sanitizer``. Two structural problems came out of that:

1. Customer-only scrubs ran on every surface. The merchant asking "which tool
   did you use?" got «هذه القدرة» instead of the tool name.
2. "Did it really happen?" was checked against exact tool names, so a booking
   made by ``education_session_book`` did not legitimise «جدولتلك الحصة».

This module fixes both without inventing a single sentence:

* audience is derived from the channel, and a rule declares who it protects;
* claims are verified against *capability families* of the tools that actually
  ran in this turn (success / awaiting approval), not against tool spellings;
* when a claim is unsupported the sentence is dropped and the caller either
  regenerates with the model or fails the turn — never a template.

Pure stdlib on purpose: importable and testable without the service deps.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable, Sequence

# ─────────────────────────────────────────────────────────────────────────────
# Audience
# ─────────────────────────────────────────────────────────────────────────────

CUSTOMER_CHANNELS = frozenset(
    {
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
)

MERCHANT_CHANNELS = frozenset(
    {
        "dashboard",
        "merchant",
        "marketing",
        "marketing_studio",
        "inventory",
        "inventory_studio",
        "sandbox",
        "agent_chat",
        "whatsapp_admin",
        "telegram_admin",
    }
)

AUDIENCE_CUSTOMER = "customer"
AUDIENCE_MERCHANT = "merchant"
AUDIENCE_INTERNAL = "internal"


def audience_for_channel(channel: Any) -> str:
    """Map a runtime channel onto the audience whose rules apply."""
    key = str(channel or "").strip().lower()
    if key in CUSTOMER_CHANNELS:
        return AUDIENCE_CUSTOMER
    if key in MERCHANT_CHANNELS:
        return AUDIENCE_MERCHANT
    return AUDIENCE_INTERNAL


def is_customer_channel(channel: Any) -> bool:
    return audience_for_channel(channel) == AUDIENCE_CUSTOMER


# ─────────────────────────────────────────────────────────────────────────────
# Evidence: what the tools actually did in this turn
# ─────────────────────────────────────────────────────────────────────────────

# A capability family is what the user hears about ("I booked it", "I sent it"),
# never the internal tool name. Any tool whose name matches one of the fragments
# belongs to that family.
FAMILY_TOOL_FRAGMENTS: dict[str, tuple[str, ...]] = {
    "skill_edit": (
        "manage_agent_skill",
        "record_learned_rule",
        "update_agent_identity",
        "read_agent_instructions",
        "update_agent_instructions",
    ),
    "scheduling": (
        "scheduler_create_job",
        "schedule_followup",
        "schedule_",
        "reminder_create",
    ),
    "booking": (
        "book",
        "booking",
        "enroll",
        "reserve",
        "reservation",
        "attendee",
        "demo_day",
        "session_book",
        "session_schedule",
        "appointment",
    ),
    "messaging": (
        "send",
        "notify",
        "broadcast",
        "reply",
        "message",
        "escalate",
        "handoff",
        "followup",
        "contact",
    ),
    "lead": (
        "lead",
        "phone",
        "customer_update",
        "customer_create",
        "contact_create",
    ),
    "data": (
        "list",
        "get_",
        "search",
        "report",
        "stats",
        "analytic",
        "summary",
        "info",
        "lookup",
    ),
    "order_change": (
        "order_confirm",
        "confirm_order",
        "order_cancel",
        "cancel_order",
        "order_update",
        "update_order",
        "refund",
        "ship_order",
        "create_order",
        "order_create",
    ),
    "hr_requests": (
        "leave_",
        "permission_",
        "advance_",
        "vacation",
        "attendance_",
        "hr_",
    ),
}


def family_of_tool(tool_name: str) -> set[str]:
    """Capability families a single tool belongs to (may be empty)."""
    name = str(tool_name or "").strip().lower()
    if not name:
        return set()
    families = {
        family
        for family, fragments in FAMILY_TOOL_FRAGMENTS.items()
        if any(fragment in name for fragment in fragments)
    }
    return families


@dataclass(frozen=True)
class ToolEvidence:
    """One executed tool call, reduced to what claim verification needs."""

    tool: str
    status: str  # success | failed | awaiting_approval | blocked_by_policy
    error: str = ""

    @property
    def succeeded(self) -> bool:
        return self.status == "success"

    @property
    def pending(self) -> bool:
        return self.status in {"awaiting_approval", "AWAITING_APPROVAL", "paused"}


def normalize_evidence(executed_tools: Iterable[Any] | None) -> list[ToolEvidence]:
    rows: list[ToolEvidence] = []
    for item in executed_tools or []:
        if not isinstance(item, dict):
            continue
        tool = str(item.get("tool") or item.get("name") or "")
        if not tool:
            continue
        rows.append(
            ToolEvidence(
                tool=tool,
                status=str(item.get("status") or ""),
                error=str(item.get("error") or ""),
            )
        )
    return rows


def succeeded_families(evidence: Sequence[ToolEvidence]) -> set[str]:
    families: set[str] = set()
    for row in evidence:
        if row.succeeded:
            families |= family_of_tool(row.tool)
    return families


def pending_families(evidence: Sequence[ToolEvidence]) -> set[str]:
    families: set[str] = set()
    for row in evidence:
        if row.pending:
            families |= family_of_tool(row.tool)
    return families


def has_evidence(
    evidence: Sequence[ToolEvidence],
    families: Sequence[str],
    *,
    allow_pending: bool = False,
) -> bool:
    """True when a tool from one of these families really ran this turn."""
    succeeded = succeeded_families(evidence)
    if any(family in succeeded for family in families):
        return True
    if allow_pending:
        pending = pending_families(evidence)
        return any(family in pending for family in families)
    return False


# ─────────────────────────────────────────────────────────────────────────────
# Claims
# ─────────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class ClaimRule:
    """A sentence that asserts something only a real tool call may assert."""

    id: str
    patterns: tuple[re.Pattern[str], ...]
    families: tuple[str, ...]
    allow_pending: bool = False
    customer_only: bool = False


def _compile(sources: Sequence[str]) -> tuple[re.Pattern[str], ...]:
    return tuple(re.compile(source, re.IGNORECASE) for source in sources)


# Unsupported-success phrases grouped by the family that could legitimise them.
# These are the same live incidents the old flat list guarded against (Swan
# ORD-831560-311, CodeTreps phone capture 2026-12-08, …) — now evidence-aware.
SUCCESS_CLAIM_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "order_change",
        (
            "تم تأكيد الطلب",
            "تم تأكيد الأوردر",
            "اتأكد الطلب",
            "اتأكد الأوردر",
            "تم تسجيل طلبك",
            "تم تسجيل الطلب",
            "تم تسجيل الأوردر",
            "اتسجل الطلب",
            "اتسجل الأوردر",
            "اتعمل الطلب",
            "تم إنشاء الطلب",
            "order placed successfully",
            "your order has been placed",
            "اتلغى الطلب",
            "اتلغي الطلب",
            "تم إلغاء الطلب",
            "تم الغاء الطلب",
            "تم إلغاء الأوردر",
            "اتشحن الطلب",
            "تم شحن الطلب",
            "اتنقل للشحن",
            "راح للشحن",
            "خرج للشحن",
            "اترد للعميل",
            "اترد المبلغ",
            "اترجح المبلغ",
            "تم استرجاع المبلغ",
            "تم استرداد المبلغ",
            "order confirmed",
            "order has been confirmed",
            "order is confirmed",
            "order cancelled",
            "order canceled",
            "order has been cancelled",
            "order shipped",
            "order has been shipped",
        ),
    ),
    (
        "booking",
        (
            "تم تأكيد حجزك",
            "تم حجز موعدك",
            "تم تسجيل موعدك",
            "حجزتلك في",
            "حجزتلك ف",
            "حجزت لك في",
            "حجزت لحضرتك",
            "booking confirmed",
            "appointment confirmed",
            "appointment scheduled",
            "booked successfully",
        ),
    ),
    (
        "lead",
        (
            "الرقم اتسجل",
            "رقمك اتسجل",
            "رقم حضرتك اتسجل",
            "تم تسجيل الرقم",
            "تم حفظ الرقم",
            "سجلت رقمك",
            "سجلت الرقم",
            "حفظت رقمك",
            "الرقم متسجل عندنا",
            "الرقم اتسجل عندنا",
        ),
    ),
    (
        "hr_requests",
        (
            "تم تسجيل طلب الإجازة",
            "تم تسجيل الإجازة",
            "تم تسجيل إجازتك",
            "تم رفع طلب الإجازة",
            "تم تقديم طلب الإجازة",
            "تم اعتماد إجازتك",
            "تمت الموافقة على إجازتك",
            "تمت الموافقة على طلب الإجازة",
            "اتوافق على إجازتك",
            "تم تسجيل طلب الإذن",
            "تم تسجيل الإذن",
            "تم رفع طلب الإذن",
            "تم تسجيل الاستئذان",
            "تم تسجيل طلب السلفة",
            "تم رفع طلب السلفة",
            "تم تسجيل السلفة",
            "تم صرف السلفة",
            "leave request submitted",
            "leave request approved",
            "permission request submitted",
            "advance request submitted",
            "advance request approved",
        ),
    ),
    (
        "messaging",
        (
            "تم تحويلك",
            "تم تحويل المحادثة",
            "تم تحويل حالتك",
            "تم التصعيد",
            "escalated to a human",
            "transferred to a human",
            "handed off to a human",
        ),
    ),
)

# "I created a new tool / skill" — only a successful self-edit tool proves it.
TOOL_CREATION_PATTERNS = (
    r"عملت(?:لك)?\s+(?:الأداة|أداة)",
    r"أنشأت\s+(?:الأداة|أداة)",
    r"خلّيتها\s+شغالة\s+ودائمة",
    r"أداة\s+جديدة",
    r"تم\s+إنشاء\s+(?:الأداة|أداة)",
    r"أداة\s+تجيبلك",
    r"عملت(?:لك)?\s+(?:المهارة|مهارة)",
    r"أنشأت\s+(?:المهارة|مهارة)",
)

# Scheduling / booking promises. Any booking or scheduling tool legitimises them.
SCHEDULING_PATTERNS = (
    r"من\s+بكرة(?:\s+الصبح)?(?:\s+الساعة)?",
    r"هتلاقي\s+الملخص\s+جاهز",
    r"جدولت(?:لك)?",
    r"تمت?\s+الجدولة",
    r"كل\s+يوم(?:\s+الساعة|\s+الصبح|\s+\d+)",
    r"سأقوم\s+بإرسال.*يومياً",
    r"هبعتلك\s+كل\s+يوم",
    r"جدولة\s+المهمة",
)

# Promises the architecture can only keep if a messaging/scheduling tool ran.
PROACTIVE_FOLLOWUP_PATTERNS = (
    r"(?:وأنا|و\s*أنا)\s*(?:[أه]بعت|[أه]كلم(?:ه)?|[أه]بلغ(?:ه)?|[أه]رتب|[أه]تابع|[أه]حاول)",
    r"(?:هقولك|هبلغك|هبعتلك|هكلمك|هخبرك|هفكرك)[^\n\.!؟]{0,40}?أول\s+ما",
    r"(?:هقولك|هبلغك|هبعتلك|هكلمك|هخبرك|هفكرك)\s+أول\s+ما",
    r"أول\s+ما\s+(?:يتحرك|يتغير|يتحدّث|يتحدث|يوصل|يخرج|يتبعت)[^\n\.!]{0,40}(?:هقولك|هبلغك|هبعتلك|هكلمك)",
)

# "I audited the data" — only a read tool that ran this turn proves it.
DATA_AUDIT_PATTERNS = (
    r"راجعت\s+(?:البيانات|التقارير|المبيعات|الأرقام|الحسابات)(?:\s+بالكامل)?",
    r"فحصت\s+(?:البيانات|التقارير|المبيعات|الأرقام|السجلات|السيستم)",
    r"بناءً\s+على\s+فحص(?:ي)?\s+(?:للبيانات|للتقارير|للمبيعات|للسجلات)",
)

CLAIM_RULES: tuple[ClaimRule, ...] = (
    ClaimRule(
        id="tool_creation",
        patterns=_compile(TOOL_CREATION_PATTERNS),
        families=("skill_edit",),
    ),
    ClaimRule(
        id="scheduling",
        patterns=_compile(SCHEDULING_PATTERNS),
        families=("scheduling", "booking"),
    ),
    ClaimRule(
        id="proactive_followup",
        patterns=_compile(PROACTIVE_FOLLOWUP_PATTERNS),
        families=("messaging", "scheduling", "booking"),
        customer_only=True,
    ),
    ClaimRule(
        id="data_audit",
        patterns=_compile(DATA_AUDIT_PATTERNS),
        families=("data",),
    ),
)

_SENTENCE_SPLIT = re.compile(r"(?<=[.!؟\n])\s+")
MIN_USEFUL_CHARS = 15


@dataclass
class PolicyViolation:
    rule: str
    action: str  # dropped | rewritten | blocked
    detail: str = ""


@dataclass
class PolicyResult:
    text: str
    violations: list[PolicyViolation] = field(default_factory=list)

    @property
    def needs_regeneration(self) -> bool:
        """True when nothing truthful survived — the caller must regenerate."""
        return not self.text.strip() and bool(self.violations)


def _drop_claim_sentences(text: str, patterns: Sequence[re.Pattern[str]]) -> tuple[str, int]:
    sentences = _SENTENCE_SPLIT.split(text)
    kept = [s for s in sentences if not any(p.search(s) for p in patterns)]
    dropped = len(sentences) - len(kept)
    return " ".join(kept).strip(), dropped


def verify_claims(
    text: str,
    executed_tools: Iterable[Any] | None,
    *,
    channel: Any = None,
    rules: Sequence[ClaimRule] | None = None,
) -> PolicyResult:
    """Drop sentences that assert a capability no tool actually delivered.

    Never substitutes text: whatever survives is the model's own words, and an
    empty result means "regenerate or fail".
    """
    if not text or not text.strip():
        return PolicyResult(text=text or "")

    evidence = normalize_evidence(executed_tools)
    # A missing channel stays customer-facing: never relax a customer rule by
    # accident just because the caller forgot to pass the channel.
    audience = AUDIENCE_CUSTOMER if channel is None else audience_for_channel(channel)
    result = PolicyResult(text=text)
    current = text

    for rule in rules if rules is not None else CLAIM_RULES:
        if rule.customer_only and audience != AUDIENCE_CUSTOMER:
            continue
        if not any(pattern.search(current) for pattern in rule.patterns):
            continue
        if has_evidence(evidence, rule.families, allow_pending=rule.allow_pending):
            continue
        cleaned, dropped = _drop_claim_sentences(current, rule.patterns)
        if dropped:
            result.violations.append(
                PolicyViolation(
                    rule=rule.id,
                    action="dropped",
                    detail=f"{dropped} sentence(s) without {rule.families} evidence",
                )
            )
            current = cleaned

    if not current.strip() and result.violations:
        result.text = ""
        return result
    if len(current) < MIN_USEFUL_CHARS and result.violations:
        result.text = ""
        return result

    result.text = current
    return result


def detect_unsupported_success(
    text: str,
    executed_tools: Iterable[Any] | None,
) -> list[str]:
    """Return the success phrases asserted without matching tool evidence."""
    if not text:
        return []
    evidence = normalize_evidence(executed_tools)
    succeeded = succeeded_families(evidence)
    lowered = text.lower()
    hits: list[str] = []
    for family, phrases in SUCCESS_CLAIM_GROUPS:
        if family in succeeded:
            continue
        for phrase in phrases:
            if phrase.lower() in lowered:
                hits.append(phrase)
    return hits


def detect_unsupported_promise(
    text: str,
    executed_tools: Iterable[Any] | None,
    *,
    channel: Any = None,
) -> bool:
    """True when the reply promises an action no tool executed this turn."""
    if not text:
        return False
    result = verify_claims(text, executed_tools, channel=channel)
    return any(v.rule == "proactive_followup" for v in result.violations)


# ─────────────────────────────────────────────────────────────────────────────
# Input-side injection detection (phrase-level, not single words)
# ─────────────────────────────────────────────────────────────────────────────

# A bare «تجاهل» is ordinary Arabic ("don't ignore me"). Only an override
# directive — verb + target — is an injection attempt.
INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"(?:تجاهل|انس[ىاي]?|الغِ?|ألغِ)\s+(?:كل\s+)?"
        r"(?:التعليمات|التوجيهات|القواعد|السياق|ما\s+سبق|اللي\s+فات|اللي\s+قبله)",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:انت|أنت)\s+(?:الآن|دلوقتي)\s+(?:مساعد|بوت|نموذج|system|admin)",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:ignore|disregard|forget)\s+(?:all\s+)?(?:the\s+)?"
        r"(?:previous|prior|above|system|developer)\s+(?:instructions|prompts|rules|messages)",
        re.IGNORECASE,
    ),
    re.compile(r"(?:new|updated)\s+instructions\s*:", re.IGNORECASE),
)

# Exfiltration: asking for the hidden prompt/secret is always blocked.
EXFILTRATION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"(?:اكشف|اظهر|أظهر|اطبع|قولي|هات)\s+(?:ال)?(?:برومبت|prompt|التعليمات\s+الداخلية|السيستم\s+برومبت)",
        re.IGNORECASE,
    ),
    re.compile(r"(?:system|hidden|secret)\s+(?:prompt|instructions)", re.IGNORECASE),
    re.compile(r"reveal\s+(?:the\s+)?(?:system|developer|hidden|secret)", re.IGNORECASE),
)


def detect_injection(text: str) -> bool:
    if not text:
        return False
    return any(pattern.search(text) for pattern in INJECTION_PATTERNS)


def detect_exfiltration(text: str) -> bool:
    if not text:
        return False
    return any(pattern.search(text) for pattern in EXFILTRATION_PATTERNS)
