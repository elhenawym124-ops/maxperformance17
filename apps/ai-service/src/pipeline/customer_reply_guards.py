"""Customer-channel reliability guards for Yasmine v2.1+ and all customer agents.

Eliminates three recurring live production defects observed across Swan conversations:
1. Unbacked team follow-up promises ("الفريق هيتابع/هيكلمك") without calling
   escalate_to_human -> automatically flags the inbox conversation with keep_agent=True.
2. Verbatim/near-verbatim duplicate outbound replies to the immediately preceding
   assistant turn (including after brief customer acknowledgments).
3. Unverified return/exchange numeric day windows (e.g. invented "14 يوم") and
   affirmative "already shipped" claims made without calling order/shipping lookup tools.
"""
from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from typing import Any

import structlog

from src.pipeline.stopped_tool import promises_a_person
from src.tools.backend_client import get_backend_client
from src.tools.controls import TOOL_BLOCKED_ERROR, TOOL_BLOCKED_MESSAGE

logger = structlog.get_logger(__name__)

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_TASHKEEL_RE = re.compile("[\u064b-\u0652\u0640]")
_PUNCT_RE = re.compile(r"[^\w\s]", re.UNICODE)
_WS_RE = re.compile(r"\s+")

_BACKED_FOLLOWUP_TOOLS = frozenset({
    "escalate_to_human",
    "return_exchange_request_create",
    "knowledge_ask_merchant",
    "schedule_followup",
    "shipping_ticket_create",
    "handoff_to_agent",
})

_ORDER_SHIPPING_READ_TOOLS = frozenset({
    "order_lookup",
    "order_lookup_by_phone",
    "order_recent_list",
    "order_summary",
    "order_cancel",
    "shipment_track",
    "shipping_customer_answer",
    "courier_status",
    "delayed_orders_check",
})

# Conditional FAQ prompt asking the customer to send missing details BEFORE team action
# (e.g. "ابعتلنا صورة المنتج والمقاس المطلوب وفريقنا هيكمل معاك الإجراء").
_CONDITIONAL_SEND_FIRST_RE = re.compile(
    r"(?<!\w)(?:ابعت|بعت|أرسل|ارسل|قول|شارك)(?:لنا|لي|يلي|يلنا|ي|وا)?\s+"
    r"(?:لنا\s+|لي\s+)?(?:صورة|صور|رقم|المقاس|تفاصيل|العنوان|الموديل)",
    re.IGNORECASE,
)

# Explicit unconditional handover / escalation promise that must ALWAYS be backed by a tool.
_UNCONDITIONAL_HANDOVER_RE = re.compile(
    r"(?:هخل[ّي]*\s+حد\s+من\s+الفريق|حولت\s+(?:طلبك|المحادثة|موضوعك)|تم\s+تصعيد|"
    r"الفريق\s+(?:هيكلم|حيكلم|هيتصل|حيتصل|هيتواصل|حيتواصل|هيتابع|حيتابع)\w*|"
    r"حد\s+من\s+الفريق\s+(?:هيتابع|هيتواصل|هيكلم|حيتابع|حيتواصل|حيكلم)\w*|"
    r"our team will (?:contact|call|follow up|reach out))",
    re.IGNORECASE,
)

_POLICY_WINDOW_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"(?:استبدال|استرجاع|مرتجع|تبديل|إرجاع|ارجاع)[^\n.!?؟]{0,40}خلال\s+(\d{1,3})\s*(?:يوم|يوما|يوماً|أيام|ايام)",
        re.IGNORECASE,
    ),
    re.compile(
        r"خلال\s+(\d{1,3})\s*(?:يوم|يوما|يوماً|أيام|ايام)[^\n.!?؟]{0,40}(?:استبدال|استرجاع|مرتجع|تبديل|إرجاع|ارجاع)",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:return|exchange|refund)[^\n.!?]{0,40}within\s+(\d{1,3})\s*days?",
        re.IGNORECASE,
    ),
)

_SHIPPED_CLAIM_RE = re.compile(
    r"(?:الأوردر|الاوردر|الطلب|الشحنة|شحنتك|أوردرك|اوردرك)[^\n.!?؟]{0,24}"
    r"(?:اتشحن(?:ت)?|تم\s+شحن(?:ه|ها)?|خرج(?:ت)?\s+(?:للشحن|للتوصيل)|مع\s+شركة\s+الشحن|مع\s+المندوب)",
    re.IGNORECASE,
)
_SHIPPED_CONDITIONAL_OR_NEG_RE = re.compile(
    r"(?<!\w)(?:لو|قبل|لسه|لسا|لم|مش|غير|إذا|اذا|إن|ان|بمجرد|عندما|في حالة|ف حالة|بعد ما|متشحنش|ماتشحنش|مش اتشحن)(?!\w)",
    re.IGNORECASE,
)


def _normalize_text(text: str | None) -> str:
    clean = _TASHKEEL_RE.sub("", (text or "").translate(_ARABIC_DIGITS)).lower()
    clean = _PUNCT_RE.sub(" ", clean)
    return _WS_RE.sub(" ", clean).strip()


def _message_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, dict) and item.get("type") == "text" and item.get("text"):
                parts.append(str(item["text"]))
            elif isinstance(item, str):
                parts.append(item)
        return " ".join(parts)
    return ""


def _tool_succeeded(executed: list[dict[str, Any]] | None, allowed_names: frozenset[str]) -> bool:
    for item in executed or []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("tool") or item.get("name") or "")
        if name not in allowed_names:
            continue
        status = str(item.get("status") or "").lower()
        res = item.get("result")
        if status in ("success", "ok", "awaiting_approval", "pending_approval"):
            if isinstance(res, dict) and res.get("success") is False:
                continue
            return True
    return False


def _any_write_tool_succeeded(executed: list[dict[str, Any]] | None) -> bool:
    if not executed:
        return False
    try:
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

        writes = frozenset(DIRECT_WRITE_TOOL_NAMES | WRITE_TOOL_NAMES)
    except Exception:
        writes = _BACKED_FOLLOWUP_TOOLS
    return _tool_succeeded(executed, writes)


def is_duplicate_customer_reply(ctx: Any, reply: str) -> tuple[bool, str]:
    """Return (True, prev_reply) if `reply` duplicates the immediately preceding assistant turn."""
    if not reply or _any_write_tool_succeeded(getattr(ctx, "executed_tools", None)):
        return False, ""

    norm_reply = _normalize_text(reply)
    if len(norm_reply) < 24:
        return False, ""

    prev_assistant = ""
    for msg in reversed(getattr(ctx, "messages", None) or []):
        if not isinstance(msg, dict):
            continue
        role = str(msg.get("role") or "").lower()
        if role == "assistant":
            text = _message_text(msg.get("content"))
            if text.strip():
                prev_assistant = text.strip()
                break

    if not prev_assistant:
        session_state = getattr(ctx, "session_state", None) or {}
        prev_assistant = str(session_state.get("last_assistant_reply") or "").strip()

    if not prev_assistant:
        return False, ""

    norm_prev = _normalize_text(prev_assistant)
    if len(norm_prev) < 24:
        return False, ""

    if norm_reply == norm_prev:
        return True, prev_assistant

    ratio = SequenceMatcher(None, norm_reply, norm_prev).ratio()
    if ratio >= 0.88:
        return True, prev_assistant

    return False, ""


def _verified_knowledge_corpus(ctx: Any) -> str:
    parts: list[str] = [
        str(getattr(ctx, "rag_evidence", "") or ""),
        str(getattr(ctx, "static_company_knowledge", "") or ""),
        str(getattr(ctx, "message", "") or ""),
    ]
    for ev in getattr(ctx, "tool_evidence", None) or []:
        if isinstance(ev, dict):
            parts.append(json.dumps(ev.get("result", {}), ensure_ascii=False, default=str))
    return "\n".join(parts).translate(_ARABIC_DIGITS)


def _history_mentions_shipped(ctx: Any) -> bool:
    texts = [str(getattr(ctx, "message", "") or "")]
    for msg in (getattr(ctx, "messages", None) or [])[-6:]:
        if isinstance(msg, dict) and str(msg.get("role") or "").lower() == "user":
            texts.append(_message_text(msg.get("content")))
    joined = _TASHKEEL_RE.sub("", " ".join(texts))
    return bool(_SHIPPED_CLAIM_RE.search(joined))


def check_unverified_customer_claims(ctx: Any, reply: str) -> list[str]:
    """Detect unverified return/exchange day windows and unverified shipped-status claims."""
    if not reply:
        return []

    violations: list[str] = []
    clean = _TASHKEEL_RE.sub("", reply).translate(_ARABIC_DIGITS)

    # 1. Return/exchange numeric day window must be grounded in retrieved knowledge/tool evidence.
    mentioned_days: set[str] = set()
    for pat in _POLICY_WINDOW_PATTERNS:
        for match in pat.finditer(clean):
            mentioned_days.add(match.group(1))

    if mentioned_days:
        corpus = _verified_knowledge_corpus(ctx)
        unverified = [d for d in sorted(mentioned_days) if not re.search(rf"(?<!\d){re.escape(d)}(?!\d)", corpus)]
        if unverified:
            violations.append(
                f"UNVERIFIED_POLICY_WINDOW: Reply states return/exchange window ({', '.join(unverified)} days) "
                "that does not appear in store policies, FAQs, or tool evidence. Remove the unverified number "
                "and stick strictly to the verified store policy."
            )

    # 2. Affirmative "already shipped" claim requires order/shipping lookup in this turn (unless customer stated it).
    if not _tool_succeeded(getattr(ctx, "executed_tools", None), _ORDER_SHIPPING_READ_TOOLS):
        for sentence in re.split(r"[\n.!?؟]+", clean):
            seg = sentence.strip()
            if not seg or not _SHIPPED_CLAIM_RE.search(seg):
                continue
            if _SHIPPED_CONDITIONAL_OR_NEG_RE.search(seg):
                continue
            if not _history_mentions_shipped(ctx):
                violations.append(
                    "UNVERIFIED_SHIPMENT_STATUS: Reply asserts that the order has already shipped without "
                    "calling order_lookup or shipment_track. Ask for the order number or verify via tool first."
                )
                break

    return violations


def evaluate_customer_reply_guards(ctx: Any, reply: str) -> list[str]:
    """Run fast deterministic customer-channel quality checks (duplicate reply + unverified claims)."""
    violations: list[str] = []

    is_dup, _ = is_duplicate_customer_reply(ctx, reply)
    if is_dup:
        violations.append(
            "DUPLICATE_REPLY: Your reply duplicates your immediately preceding assistant message verbatim. "
            "Do not repeat the same summary; if the customer sent a brief acknowledgment, reply with one "
            "short distinct closing line, otherwise provide only genuinely new information or next steps."
        )

    violations.extend(check_unverified_customer_claims(ctx, reply))
    return violations


def _is_unbacked_team_followup_promise(reply: str | None) -> bool:
    clean = _TASHKEEL_RE.sub("", reply or "")
    if not clean or not promises_a_person(clean):
        return False
    if _UNCONDITIONAL_HANDOVER_RE.search(clean):
        return True
    # Allow conditional FAQ wording ("ابعتلنا صورة المنتج والمقاس وفريقنا هيكمل معاك")
    # when the agent is explicitly waiting for customer info first.
    if _CONDITIONAL_SEND_FIRST_RE.search(clean):
        return False
    return True


async def hand_over_unbacked_followup_promise(ctx: Any, executed: list[dict[str, Any]]) -> None:
    """Guarantee that an unconditional promise of human team follow-up actually notifies the inbox.

    Complement to `stopped_tool.hand_over_if_promised`: covers live cases where no tool was
    disabled, yet the model promised team follow-up/callback without calling `escalate_to_human`,
    `return_exchange_request_create`, `knowledge_ask_merchant`, `schedule_followup`, or
    `shipping_ticket_create`.
    """
    if not getattr(ctx, "is_customer_channel", False) or getattr(ctx, "dry_run", False):
        return
    if not _is_unbacked_team_followup_promise(getattr(ctx, "final_reply", None)):
        return
    if _tool_succeeded(executed, _BACKED_FOLLOWUP_TOOLS):
        return
    # Skip if stopped_tool.hand_over_if_promised already handled a blocked tool in this turn.
    if any(
        isinstance(e.get("result"), dict) and e["result"].get("error") in (TOOL_BLOCKED_ERROR, TOOL_BLOCKED_MESSAGE)
        for e in (executed or [])
    ):
        return

    company_id = getattr(ctx, "company_id", None)
    conversation_id = getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None)
    if not company_id or not conversation_id:
        return

    try:
        await get_backend_client().flag_conversation_for_human(
            company_id=str(company_id),
            conversation_id=str(conversation_id),
            reason="وعد بمتابعة الفريق للعميل (تصعيد تلقائي لضمان المتابعة)",
            customer_id=getattr(ctx, "customer_id", None),
            customer_request=getattr(ctx, "message", None),
            target_role="human_store_manager",
            keep_agent=True,
        )
        if isinstance(getattr(ctx, "executed_tools", None), list):
            ctx.executed_tools.append(
                {
                    "tool": "escalate_to_human",
                    "status": "success",
                    "result": {"flagged": True, "auto_guard": "unbacked_followup_promise"},
                }
            )
        logger.info(
            "unbacked_followup_promise_auto_escalated",
            company_id=company_id,
            conversation_id=str(conversation_id),
        )
    except Exception as exc:
        logger.error(
            "unbacked_followup_promise_escalation_failed",
            company_id=company_id,
            conversation_id=str(conversation_id),
            error=str(exc)[:200],
        )
