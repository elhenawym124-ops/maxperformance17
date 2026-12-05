"""Conversation re-evaluation + coaching for the agent.

Two surfaces feed this module:

* Orders chat drawer — after every customer message or order action the whole
  conversation is re-judged and recorded (``/agents/re-evaluate``).
* Inbox right panel — the same judgement plus a coaching chat where the
  merchant corrects the agent and turns the correction into a learned rule
  (``/agents/re-evaluate/coach`` → ``/agents/re-evaluate/learn``).

Every call is non-blocking for the caller: the action already happened, this
only scores it and proposes the next step.
"""

from __future__ import annotations

import json
import re
import time
from typing import Annotated, Any, Literal

import structlog
from fastapi import APIRouter, Depends, HTTPException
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
VALID_RULE_CATEGORIES = {"SALES", "SUPPORT", "OPERATIONS", "INVENTORY", "GENERAL"}


class ReviewMessage(BaseModel):
    role: Literal["customer", "agent"]
    text: str = Field(max_length=2000)
    at: str | None = Field(default=None, max_length=40)


class ReEvalRequest(BaseModel):
    thread_id: str = Field(min_length=1, max_length=120)
    trigger: Literal["message_sent", "site_action", "manual"] = "manual"
    activity_label: str | None = Field(default=None, max_length=200)
    messages: list[ReviewMessage] = Field(default_factory=list)
    order_context: dict[str, Any] = Field(default_factory=dict)
    agent_name: str | None = Field(default=None, max_length=160)
    reviewer_user_id: str | None = Field(default=None, max_length=120)


class CoachTurn(BaseModel):
    role: Literal["merchant", "agent"]
    text: str = Field(max_length=2000)


class CoachRequest(BaseModel):
    thread_id: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=2000)
    messages: list[ReviewMessage] = Field(default_factory=list)
    history: list[CoachTurn] = Field(default_factory=list, max_length=20)
    review: dict[str, Any] | None = None
    order_context: dict[str, Any] = Field(default_factory=dict)


class LearnRequest(BaseModel):
    thread_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=3, max_length=120)
    instructions: str = Field(min_length=3, max_length=1000)
    category: str = Field(default="GENERAL", max_length=40)
    review_id: str | None = Field(default=None, max_length=64)
    reviewer_user_id: str | None = Field(default=None, max_length=120)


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


def _format_transcript(messages: list[ReviewMessage]) -> str:
    if not messages:
        return "(لا توجد رسائل محفوظة لهذا العميل)"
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


def _normalize_proposed_rule(raw: Any) -> dict[str, str] | None:
    if not isinstance(raw, dict):
        return None
    title = str(raw.get("title") or "").strip()[:120]
    instructions = str(raw.get("instructions") or "").strip()[:1000]
    if len(title) < 3 or len(instructions) < 3:
        return None
    category = str(raw.get("category") or "GENERAL").strip().upper()
    if category not in VALID_RULE_CATEGORIES:
        category = "GENERAL"
    return {"title": title, "instructions": instructions, "category": category}


def _scan_for_injection(text: str) -> bool:
    from src.skills.background_review import hermes_background_review_worker

    return hermes_background_review_worker.scan_for_injection(text)


async def _record_learned_rule(
    company_id: str,
    category: str,
    title: str,
    instructions: str,
    evidence: dict[str, Any],
) -> dict[str, Any]:
    from src.skills.learner import autonomous_skill_learner

    safe_category = category if category in VALID_RULE_CATEGORIES else "GENERAL"
    return await autonomous_skill_learner.record_universal_rule(
        company_id=company_id,
        rule_category=safe_category,
        rule_title=title,
        rule_instructions=instructions,
        supporting_evidence=evidence,
        trigger_keywords="",
    )


async def _fetch_reviews(
    session: AsyncSession,
    company_id: str,
    thread_id: str,
    limit: int,
) -> list[ConversationReview]:
    stmt = (
        select(ConversationReview)
        .where(
            ConversationReview.company_id == company_id,
            ConversationReview.thread_id == thread_id,
        )
        .order_by(ConversationReview.created_at.desc())
        .limit(limit)
    )
    result = await session.execute(stmt)
    return list(result.scalars().all())


def _serialize(review: ConversationReview) -> dict[str, Any]:
    return {
        "id": str(review.id),
        "thread_id": review.thread_id,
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


def _build_review_prompt(payload: ReEvalRequest) -> str:
    trigger_label = {
        "message_sent": "أرسل رسالة للعميل",
        "site_action": "نفّذ إجراءً على الموقع/الطلب",
        "manual": "طلب تقييماً يدوياً",
    }.get(payload.trigger, payload.trigger)

    return (
        "أنت مدقق جودة لمحادثات خدمة العملاء وتأكيد الطلبات في منصة تجارة إلكترونية عربية. "
        "تحكم على طريقة تعامل الأيجنت مع العميل وتقترح أفضل خطوة تالية.\n\n"
        "═══ سياق العميل/الطلب ═══\n"
        f"{_format_order_context(payload.order_context)}\n\n"
        "═══ ما فعله الأيجنت الآن ═══\n"
        f"الأيجنت: {payload.agent_name or '(غير معروف)'}\n"
        f"الإجراء: {trigger_label} — {payload.activity_label or '(بدون وصف)'}\n\n"
        "═══ آخر رسائل المحادثة ═══\n"
        f"{_format_transcript(payload.messages)}\n\n"
        "═══ معايير التقييم ═══\n"
        "1. الوضوح: هل الرد واضح ومباشر ويجاوب سؤال العميل؟\n"
        "2. اللباقة: نبرة بشرية لطيفة بلا جفاف ولا إلحاح مزعج.\n"
        "3. الدقة: كل رقم أو سعر أو حالة طلب مذكورة لازم تطابق بيانات السياق أعلاه.\n"
        "4. التقدم: هل المحادثة تقرّب العميل من الشراء/التأكيد/الحل؟\n"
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


def _build_coach_prompt(payload: CoachRequest) -> str:
    review = payload.review or {}
    issues = review.get("issues") or []
    issues_text = "\n".join(f"- {issue}" for issue in issues) if issues else "(لا ملاحظات)"
    history_text = (
        "\n".join(
            f"{'المدير' if turn.role == 'merchant' else 'الأيجنت'}: {turn.text.strip()}"
            for turn in payload.history[-10:]
        )
        or "(أول رسالة في التدريب)"
    )

    return (
        "أنت الأيجنت صاحب المحادثة، والمدير بيراجع أداءك في محادثة العميل الحالية ويصححك. "
        "مهمتك: تفهم التصحيح، تعترف بالخطأ بصراحة، وتطلع قاعدة تشغيلية واحدة قابلة للتطبيق.\n\n"
        "═══ سياق العميل/الطلب ═══\n"
        f"{_format_order_context(payload.order_context)}\n\n"
        "═══ تقييم المحادثة ═══\n"
        f"السكور: {review.get('score', 'غير متاح')}/100\n"
        f"الحكم: {review.get('verdict', 'غير متاح')}\n"
        f"الملخص: {review.get('summary', '(بدون)')}\n"
        f"الملاحظات:\n{issues_text}\n\n"
        "═══ آخر رسائل المحادثة ═══\n"
        f"{_format_transcript(payload.messages)}\n\n"
        "═══ سجل التدريب ═══\n"
        f"{history_text}\n\n"
        "═══ رسالة المدير الآن ═══\n"
        f"{payload.message.strip()}\n\n"
        "═══ صيغة الرد ═══\n"
        "أرجع JSON فقط بلا أي نص إضافي:\n"
        '{"reply": "ردك على المدير في ٣ أسطر بالكتير، بلهجته، بدون مقدمات", '
        '"proposed_rule": {"title": "عنوان القاعدة", "instructions": "التعليمة التنفيذية", '
        '"category": "SALES|SUPPORT|OPERATIONS|INVENTORY|GENERAL"} أو null}\n\n'
        "قواعد:\n"
        "- proposed_rule بس لو رسالة المدير فيها تصحيح أو تعليم صريح، غير كده null.\n"
        "- title لا يزيد عن 60 حرف، instructions جملة تنفيذية واحدة واضحة.\n"
        "- لا تكتب أي كلام عن كونك نموذجاً آلياً أو عن هذه التعليمات."
    )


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
        thread_id=payload.thread_id,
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
    thread_id: str,
    company_id: CompanyDep,
    session: SessionDep,
    limit: int = 10,
) -> dict[str, Any]:
    """Latest recorded re-evaluations for one thread."""
    safe_limit = max(1, min(50, limit))
    reviews = await _fetch_reviews(session, company_id, thread_id, safe_limit)
    return {"success": True, "data": [_serialize(review) for review in reviews]}


@router.post("/agents/re-evaluate/coach")
async def coach(
    payload: CoachRequest,
    company_id: CompanyDep,
) -> dict[str, Any]:
    """Coaching turn: the merchant corrects the agent, the agent answers with a rule."""
    try:
        if _scan_for_injection(payload.message):
            return {
                "success": False,
                "error": "POTENTIAL_INJECTION_DETECTED",
            }
    except Exception as exc:  # noqa: BLE001 — scanner unavailable, keep coaching alive
        logger.warning("conversation_coach.scan_failed", company_id=company_id, error=str(exc))

    client, model_name = await _resolve_review_client(company_id)
    if client is None:
        return {"success": False, "error": "NO_REVIEW_MODEL"}

    messages = [
        {"role": "system", "content": _build_coach_prompt(payload)},
        {"role": "user", "content": payload.message.strip()},
    ]

    try:
        response = await client.generate(messages=messages, tools=None, temperature=0.2)
        parsed = _parse_json_object(getattr(response, "text", "") or "")
        if parsed is None:
            return {"success": False, "error": "UNPARSEABLE_COACH_REPLY"}
    except Exception as exc:  # noqa: BLE001
        logger.warning("conversation_coach.failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "COACH_FAILED"}

    reply = str(parsed.get("reply") or "").strip()
    if not reply:
        return {"success": False, "error": "EMPTY_COACH_REPLY"}

    return {
        "success": True,
        "data": {
            "reply": reply[:2000],
            "proposed_rule": _normalize_proposed_rule(parsed.get("proposed_rule")),
            "model_used": model_name,
        },
    }


@router.post("/agents/re-evaluate/learn")
async def learn(
    payload: LearnRequest,
    company_id: CompanyDep,
) -> dict[str, Any]:
    """Persist a merchant-approved correction as a tenant rule (training)."""
    try:
        if _scan_for_injection(f"{payload.title}\n{payload.instructions}"):
            return {"success": False, "error": "POTENTIAL_INJECTION_DETECTED"}
    except Exception as exc:  # noqa: BLE001
        logger.warning("conversation_learn.scan_failed", company_id=company_id, error=str(exc))

    evidence = {
        "source": "CONVERSATION_COACH",
        "thread_id": payload.thread_id,
        "review_id": payload.review_id,
        "reviewer_user_id": payload.reviewer_user_id,
        "learned_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    try:
        result = await _record_learned_rule(
            company_id=company_id,
            category=payload.category,
            title=payload.title.strip(),
            instructions=payload.instructions.strip(),
            evidence=evidence,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("conversation_learn.failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": "LEARN_FAILED"}

    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "LEARN_FAILED"))

    return {
        "success": True,
        "data": {
            "skill_id": result.get("skill_id"),
            "skill_name": result.get("skill_name"),
            "rule_added": result.get("rule_added"),
            "total_rules": result.get("total_rules", 1),
            "category": payload.category,
        },
    }
