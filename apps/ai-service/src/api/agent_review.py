"""Post-action conversation re-evaluation for the orders agent chat.

Every time an agent sends a message to the customer (or performs an action on
the order), the whole conversation is re-judged by the review model and the
result is recorded. The call is deliberately non-blocking: the action has
already happened, this only scores it and recommends the next best step for
the "إعادة تقييم الإيجنت" tab.
"""

from __future__ import annotations

import json
import re
import time
from typing import Annotated, Any, Literal

import structlog
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models.conversation_review import ConversationReview
from src.db.session import get_session
from src.deps import get_company_id

logger = structlog.get_logger(__name__)
router = APIRouter()

SessionDep = Annotated[AsyncSession, Depends(get_session)]
CompanyDep = Annotated[str, Depends(get_company_id)]

REVIEW_MODEL_PRIORITY = ["deepseek-flash", "gemini-2.5-flash", "gpt-5.4-nano"]
MAX_TRANSCRIPT_MESSAGES = 12
VALID_VERDICTS = {"excellent", "good", "needs_improvement", "risky"}
VALID_NEXT_ACTIONS = {"message", "site_action", "none"}


class ReviewMessage(BaseModel):
    role: Literal["customer", "agent"]
    text: str = Field(max_length=2000)
    at: str | None = Field(default=None, max_length=40)


class ReEvalRequest(BaseModel):
    order_id: str = Field(min_length=1, max_length=120)
    trigger: Literal["message_sent", "site_action", "manual"] = "manual"
    activity_label: str | None = Field(default=None, max_length=200)
    messages: list[ReviewMessage] = Field(default_factory=list)
    order_context: dict[str, Any] = Field(default_factory=dict)
    agent_name: str | None = Field(default=None, max_length=160)
    reviewer_user_id: str | None = Field(default=None, max_length=120)


def _format_transcript(messages: list[ReviewMessage]) -> str:
    if not messages:
        return "(لا توجد رسائل محفوظة لهذا الطلب)"
    lines: list[str] = []
    for msg in messages[-MAX_TRANSCRIPT_MESSAGES:]:
        speaker = "العميل" if msg.role == "customer" else "الأيجنت"
        lines.append(f"{speaker}: {msg.text.strip()}")
    return "\n".join(lines)


def _format_order_context(order_context: dict[str, Any]) -> str:
    if not order_context:
        return "(لا توجد بيانات طلب)"
    try:
        text = json.dumps(order_context, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = str(order_context)
    return text[:4000]


def _build_review_prompt(payload: ReEvalRequest) -> str:
    trigger_label = {
        "message_sent": "أرسل رسالة للعميل",
        "site_action": "نفّذ إجراءً على الموقع/الطلب",
        "manual": "طلب تقييماً يدوياً",
    }.get(payload.trigger, payload.trigger)
    activity = payload.activity_label or "(بدون وصف)"
    agent_name = payload.agent_name or "(غير معروف)"

    return (
        "أنت مدقق جودة لمحادثات تأكيد الطلبات في منصة تجارة إلكترونية عربية. "
        "تحكم على طريقة تعامل الأيجنت مع العميل وتقترح أفضل خطوة تالية.\n\n"
        "═══ بيانات الطلب ═══\n"
        f"{_format_order_context(payload.order_context)}\n\n"
        "═══ ما فعله الأيجنت الآن ═══\n"
        f"الأيجنت: {agent_name}\n"
        f"الإجراء: {trigger_label} — {activity}\n\n"
        "═══ آخر رسائل المحادثة ═══\n"
        f"{_format_transcript(payload.messages)}\n\n"
        "═══ معايير التقييم ═══\n"
        "1. الوضوح: هل الرد واضح ومباشر ويجاوب سؤال العميل؟\n"
        "2. اللباقة: نبرة بشرية لطيفة بلا جفاف ولا إلحاح مزعج.\n"
        "3. الدقة: كل رقم أو سعر أو حالة طلب مذكورة لازم تطابق بيانات الطلب أعلاه.\n"
        "4. التقدم: هل المحادثة تقرّب الطلب من التأكيد/الدفع/الشحن؟\n"
        "5. الوعود: لا وعود شحن أو خصم أو إلغاء لم تُنفّذ فعلياً.\n"
        "6. الإجراء التالي: هل الأفضل رسالة للعميل أم إجراء على الطلب نفسه؟\n\n"
        "═══ صيغة الرد ═══\n"
        "أرجع JSON فقط بلا أي نص إضافي:\n"
        '{"score": <0-100>, '
        '"verdict": "excellent|good|needs_improvement|risky", '
        '"summary": "سطر واحد يلخص حالة المحادثة", '
        '"issues": ["ملاحظة سلبية محددة"], '
        '"strengths": ["نقطة قوة محددة"], '
        '"next_action": {"kind": "message|site_action|none", '
        '"label": "الخطوة التالية باختصار", '
        '"draft_message": "نص رسالة جاهزة فقط لو kind=message وإلا فاضي"}}\n'
        "لا تذكر أي شيء عن كونك نموذجاً آلياً."
    )


async def _resolve_review_client(company_id: str) -> tuple[Any | None, str]:
    """Resolve the cheapest configured review model (per-company keys)."""
    from src.llm.client import LLMClient
    from src.llm.model_manager import model_manager

    models: list[str] = []
    try:
        global_config = await model_manager.get_global_ui_config()
        preferred = (global_config or {}).get("settings", {}).get("reviewModel")
        if preferred:
            models.append(str(preferred))
    except Exception:
        pass
    models.extend(m for m in REVIEW_MODEL_PRIORITY if m not in models)

    for model_name in models:
        try:
            routing = await model_manager.get_next_key(model_name, company_id)
        except Exception:
            continue
        if routing:
            return (
                LLMClient(
                    provider=routing.provider,
                    model=routing.model,
                    api_key=routing.api_key,
                    base_url=routing.base_url,
                ),
                routing.model,
            )
    return None, ""


def _parse_json_object(text: str) -> dict[str, Any] | None:
    """Extract a JSON object from model output (bare, fenced, or embedded)."""
    if not text:
        return None
    candidates = [text]
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence:
        candidates.append(fence.group(1))
    brace = re.search(r"\{.*\}", text, re.DOTALL)
    if brace:
        candidates.append(brace.group())
    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except (json.JSONDecodeError, TypeError, ValueError):
            continue
        if isinstance(parsed, dict):
            return parsed
    return None


def _as_text_list(value: Any, limit: int = 6) -> list[str]:
    if not isinstance(value, list):
        return []
    items = [str(item).strip() for item in value if str(item).strip()]
    return items[:limit]


def _normalize_verdict(raw: Any) -> dict[str, Any]:
    verdict_raw = raw if isinstance(raw, dict) else {}

    score: int | None
    try:
        score = max(0, min(100, int(float(verdict_raw.get("score")))))
    except (TypeError, ValueError):
        score = None

    verdict = str(verdict_raw.get("verdict") or "").strip()
    if verdict not in VALID_VERDICTS:
        verdict = "needs_improvement" if score is not None and score < 70 else "good"

    next_action_raw = verdict_raw.get("next_action")
    next_action_raw = next_action_raw if isinstance(next_action_raw, dict) else {}
    kind = str(next_action_raw.get("kind") or "none").strip()
    if kind not in VALID_NEXT_ACTIONS:
        kind = "none"

    return {
        "score": score,
        "verdict": verdict,
        "summary": str(verdict_raw.get("summary") or "").strip()[:600],
        "issues": _as_text_list(verdict_raw.get("issues")),
        "strengths": _as_text_list(verdict_raw.get("strengths")),
        "next_action": {
            "kind": kind,
            "label": str(next_action_raw.get("label") or "").strip()[:200],
            "draft_message": (
                str(next_action_raw.get("draft_message") or "").strip()[:1200]
                if kind == "message"
                else ""
            ),
        },
    }


async def _fetch_reviews(
    session: AsyncSession,
    company_id: str,
    order_id: str,
    limit: int,
) -> list[ConversationReview]:
    stmt = (
        select(ConversationReview)
        .where(
            ConversationReview.company_id == company_id,
            ConversationReview.order_id == order_id,
        )
        .order_by(ConversationReview.created_at.desc())
        .limit(limit)
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())


def _serialize(review: ConversationReview) -> dict[str, Any]:
    return {
        "id": str(review.id),
        "order_id": review.order_id,
        "trigger": review.trigger,
        "activity_label": review.activity_label,
        "score": review.score,
        "verdict": review.verdict,
        "summary": review.summary,
        "issues": review.issues or [],
        "strengths": review.strengths or [],
        "next_action": review.next_action
        or {"kind": "none", "label": "", "draft_message": ""},
        "model_used": review.model_used,
        "latency_ms": review.latency_ms,
        "created_at": review.created_at.isoformat() if review.created_at else None,
    }


@router.post("/agents/re-evaluate")
async def re_evaluate(
    payload: ReEvalRequest,
    company_id: CompanyDep,
    session: SessionDep,
) -> dict[str, Any]:
    """Re-judge the conversation after an action and record the result."""
    client, model_name = await _resolve_review_client(company_id)
    if client is None:
        logger.warning("conversation_review.no_model", company_id=company_id)
        return {"success": False, "error": "NO_REVIEW_MODEL"}

    messages = [
        {"role": "system", "content": _build_review_prompt(payload)},
        {"role": "user", "content": "قيّم المحادثة الآن وأرجع JSON فقط."},
    ]

    started = time.monotonic()
    try:
        response = await client.generate(messages=messages, tools=None, temperature=0.1)
        latency_ms = int((time.monotonic() - started) * 1000)
        parsed = _parse_json_object(getattr(response, "text", "") or "")
        if parsed is None:
            logger.warning("conversation_review.parse_failed", company_id=company_id)
            return {"success": False, "error": "UNPARSEABLE_REVIEW"}
    except Exception as exc:  # noqa: BLE001 — never break the caller's action
        logger.warning("conversation_review.failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "REVIEW_FAILED"}

    normalized = _normalize_verdict(parsed)

    review = ConversationReview(
        company_id=company_id,
        order_id=payload.order_id,
        reviewer_user_id=payload.reviewer_user_id,
        agent_name=payload.agent_name,
        trigger=payload.trigger,
        activity_label=payload.activity_label,
        score=normalized["score"],
        verdict=normalized["verdict"],
        summary=normalized["summary"],
        issues=normalized["issues"],
        strengths=normalized["strengths"],
        next_action=normalized["next_action"],
        model_used=model_name,
        latency_ms=latency_ms,
        verdict_raw=parsed,
    )

    try:
        session.add(review)
        await session.commit()
        await session.refresh(review)
    except Exception as exc:  # noqa: BLE001 — the verdict is still useful to return
        logger.warning("conversation_review.persist_failed", company_id=company_id, error=str(exc))

    return {"success": True, "data": _serialize(review)}


@router.get("/agents/re-evaluate")
async def list_re_evaluations(
    order_id: str,
    company_id: CompanyDep,
    session: SessionDep,
    limit: int = 10,
) -> dict[str, Any]:
    """Latest recorded re-evaluations for one order."""
    safe_limit = max(1, min(50, limit))
    reviews = await _fetch_reviews(session, company_id, order_id, safe_limit)
    return {"success": True, "data": [_serialize(review) for review in reviews]}
