"""Keep the promise an agent makes when a tool it needs is switched off.

Seen live on 2026-12-27: product search was stopped for a company, and the agent told the
customer that a teammate would follow up without telling any teammate. A reply that promises
a person now hands the conversation over; the agent itself goes on answering.
"""
from __future__ import annotations

import re
from typing import Any

import structlog

from src.tools.backend_client import get_backend_client
from src.tools.controls import TOOL_BLOCKED_ERROR, TOOL_BLOCKED_MESSAGE

logger = structlog.get_logger(__name__)

_TASHKEEL_RE = re.compile("[\u064b-\u0652\u0640]")
_CONTACT = r"(?:تابع|كلم|تواصل|رد|راجع|ساعد|رجع|بعت|اكد|أكد)"
_PROMISE_RE = re.compile(
    # "هخلي حد من الفريق يتابع معاك", "زميلي هيكلم حضرتك"
    r"(?<!\w)(?:حد|زميل\w*|موظف\w*|مسؤول\w*|مسئول\w*|ال?فريق\w*|ممثل\w*|خدمة العملاء|الدعم)(?!\w)[^\n.!؟]{0,40}?"
    rf"(?<!\w)(?:ه|ح|س)?ي{_CONTACT}\w*"
    # "هنتابع معاك", "هنرد عليك"
    rf"|(?<!\w)(?:ه|ح|س)ن{_CONTACT}\w*"
    # "هبلغ الفريق", "حولت طلبك للمسؤول"
    r"|(?<!\w)(?:ه|ح|س)?(?:بلغ|أبلغ|ابلغ|حول|أحول|احول|وصل|أوصل|اوصل)\w*[^\n.!؟]{0,30}?(?<!\w)(?:لل|ال|ل)?(?:فريق|زميل|مسؤول|مسئول|دعم|إدارة|ادارة)"
    r"|(?:teammate|colleague|our team|someone|agent)[^\n.!?]{0,30}(?:will|to) (?:follow|contact|reach|get back|call|reply)",
    re.IGNORECASE,
)


def promises_a_person(reply: str | None) -> bool:
    return bool(_PROMISE_RE.search(_TASHKEEL_RE.sub("", reply or "")))


async def hand_over_if_promised(ctx: Any, executed: list[dict[str, Any]]) -> None:
    """Flag the conversation for the team when a stopped tool led to that promise."""
    stopped = [
        str(e.get("tool") or "") for e in executed
        if isinstance(e.get("result"), dict) and e["result"].get("error") in (TOOL_BLOCKED_ERROR, TOOL_BLOCKED_MESSAGE)
    ]
    if not stopped or not ctx.is_customer_channel or ctx.dry_run or not promises_a_person(ctx.final_reply):
        return
    if any(e.get("tool") == "escalate_to_human" and e.get("status") == "success" for e in executed):
        return
    conversation_id = ctx.conversation_id or ctx.thread_id
    if not ctx.company_id or not conversation_id:
        return
    try:
        await get_backend_client().flag_conversation_for_human(
            company_id=ctx.company_id,
            conversation_id=str(conversation_id),
            reason=f"أداة موقوفة: {stopped[0]}",
            customer_id=ctx.customer_id,
            customer_request=ctx.message,
            keep_agent=True,
        )
        logger.info("stopped_tool_handed_over", company_id=ctx.company_id, tool=stopped[0])
    except Exception as exc:
        logger.error("stopped_tool_hand_over_failed", company_id=ctx.company_id, tool=stopped[0], error=str(exc)[:200])
