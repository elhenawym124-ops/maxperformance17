"""Structured multi-question clarification batch tool (Hermes Clarify Batch pattern).

Instead of dragging a merchant through 4 separate back-and-forth turns before drafting a campaign
or pricing update, the agent calls `ask_clarify_batch` once to render a single compact card with
quick-select options and free-text fallback.
"""

from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.facts import ToolFacts

MAX_QUESTIONS = 5
MAX_CHOICES = 6


class ClarifyQuestionItem(BaseModel):
    id: str = Field(description="Short unique question key (e.g. 'discount_pct', 'channel')")
    question: str = Field(description="Clear, concise Arabic/English question for the merchant")
    choices: list[str] = Field(
        default_factory=list,
        description="Optional quick-pick answer buttons (up to 6 concise choices)",
    )
    multi_select: bool = Field(
        default=False,
        description="Set true when the merchant may pick multiple options",
    )


class AskClarifyBatchInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    title: str = Field(
        default="أسئلة سريعة قبل التنفيذ",
        description="Short Arabic heading for the clarification card",
    )
    questions: list[ClarifyQuestionItem] = Field(
        description="1 to 5 focused clarifying questions to collect in one turn",
    )


async def ask_clarify_batch_handler(input_data: AskClarifyBatchInput) -> dict[str, Any]:
    if not input_data.questions:
        return {"success": False, "error": "questions list is required"}

    cleaned_questions: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, q in enumerate(input_data.questions[:MAX_QUESTIONS], start=1):
        qid = (q.id or f"q{idx}").strip()[:40]
        if qid in seen_ids:
            qid = f"{qid}_{idx}"
        seen_ids.add(qid)
        q_text = " ".join((q.question or "").split()).strip()[:300]
        if not q_text:
            continue
        choices = [
            " ".join(str(c).split()).strip()[:120]
            for c in (q.choices or [])[:MAX_CHOICES]
            if str(c).strip()
        ]
        cleaned_questions.append(
            {
                "id": qid,
                "question": q_text,
                "choices": choices,
                "multi_select": bool(q.multi_select),
            }
        )

    if not cleaned_questions:
        return {"success": False, "error": "No valid questions provided"}

    batch = {
        "title": " ".join((input_data.title or "أسئلة سريعة قبل التنفيذ").split()).strip()[:140],
        "questions": cleaned_questions,
    }
    return {
        "success": True,
        "clarify_batch": batch,
        "message": f"تم عرض بطاقة توضيح بـ {len(cleaned_questions)} أسئلة للتاجر. توقّف الآن وانتظر إجابات التاجر قبل التنفيذ.",
    }


def format_clarify_batch_result(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return f"تعذر إنشاء بطاقة التوضيح: {result.get('error')}"
    batch = result.get("clarify_batch") or {}
    lines = [f"### ❓ {batch.get('title', 'أسئلة سريعة قبل التنفيذ')}"]
    for idx, q in enumerate(batch.get("questions") or [], start=1):
        choices = q.get("choices") or []
        suffix = f" ({' / '.join(choices)})" if choices else ""
        lines.append(f"{idx}. {q.get('question', '')}{suffix}")
    return "\n".join(lines)


ask_clarify_batch_tool = FunctionTool(
    name="ask_clarify_batch",
    description=(
        "Present 1 to 5 focused clarifying questions with quick-pick choices in a single compact card "
        "when key details are missing before executing a campaign, pricing change, or workflow. "
        "After calling this tool, summarize briefly and wait for the merchant's answers."
    ),
    func=ask_clarify_batch_handler,
    input_model=AskClarifyBatchInput,
    format_result=format_clarify_batch_result,
    facts=ToolFacts("أسئلة التوضيح", "light"),
)

__all_tools__ = [ask_clarify_batch_tool]
