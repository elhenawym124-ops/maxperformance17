"""A member of staff gives a goal; the agent carries it to the end.

Staff chats inherited the customer-chat habits (one question per turn, the fewest tools, wait for a "yes"), so a
third of the staff replies offered the next step («تحب أراجع...؟») instead of taking it. What fixes that: the rules
below in the prompt, a directive after tool results that says "go on" rather than "reply now", one check before a reply
that stops early, and a plan that outlives the turn.

Nothing here widens what an agent may do. After the check the agent follows its own suggestion, not a request, so for the
rest of the turn actions that never show a card are refused. The others keep the owner's rules: a card, or an approval
the owner saved.
"""

from __future__ import annotations

import json
import re
from html import escape
from typing import Any

import structlog
from sqlalchemy import text

from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

STAFF_EXECUTION_BLOCK = """<staff_execution>
You are working for a member of the company's staff, not serving a customer. They give you a goal; you own it until it is done. A greeting or a thank-you is not a goal: answer it in a line or two, with no tools and no report.
1. Before you reply, do everything the request needs that your tools can do. Reading, checking, comparing, calculating, searching and preparing a draft never need permission: do them, do not offer them. When you are about to write «لو تحب أحسبها» or «أقدر أجهزلك القائمة», do it first and put the result in the reply.
2. Decide. Look up a missing detail first. If it is still open, take the most sensible option and say in one line what you assumed. Ask only when a wrong guess would cost money, reach a customer or could not be undone, or when only this person knows the answer. Then finish everything else first and ask for all of it in one message.
3. When the person asked for an action, call its tool: the system shows an approval card by itself when one is needed, so do not ask for a "yes" in words first. An action that was your own idea (a message to a customer, a price, an order, a campaign) is a suggestion: never run it unasked.
4. While one action waits for approval, go on with every step that does not depend on it. List what is waiting once, at the end.
5. When a step fails, read the error and try another way (other arguments, another tool) before you report it. Do not repeat a read whose result you already have.
6. Stay inside the request. The final reply says what was done and its results, what waits for approval, and what is left and why. You may add one useful next step as a statement, not as a question.<plan_rule/>
Rules in your instructions that were written for customer conversations (one question per turn, the fewest tools, splitting a long request) do not apply here. These stay: never say something ran when it did not, an approval card is always the person's decision, show the exact text or price first when your instructions require it and the person has not seen it, and confirm the details before filing a request in the person's own name (leave, advance, permission).
</staff_execution>"""

_PLAN_RULE = (
    "\n7. For four steps or more, write the plan with manage_todo first and update it as steps finish: BLOCKED for a step "
    "that waits for an approval, and in `note` the ids and figures that later steps need."
)

# Sits under the first tool results. The customer version says "write a reply, ask for the rest", which ended staff tasks there.
STAFF_FOLLOWUP_DIRECTIVE = (
    "If the request still needs a step you can take, call the next tools now and do not reply yet. Look up what is missing "
    "before you ask the person for it. When nothing is left to do, write the final reply grounded strictly in the tool "
    "results, following the language, dialect, tone and domain rules in your instructions."
)

CONTINUE_PAST_APPROVAL = (
    " This one action waits, the task does not: first do every other step that does not depend on it, "
    "then mention what is waiting once in the final reply."
)

# "تحب أراجع الحملات؟", "عايزني أكمل؟", "أبدأ بالتقرير؟": a step in the first person, offered as a question. Not when it is
# quoted («تحب أبعتلك الصور؟») and not "تحب أي حاجة تانية؟", which offers nothing.
_OFFER_RE = re.compile(
    r"(?<![\w«\"“])(?:(?:لو\s+)?(?:تحب|تحبي|تحبوا|حابب|حابة|عايزني|عاوزني|عايزاني|تفضل|تفضلي)\s+(?:إني\s+|اني\s+)?"
    r"(?!(?:أي|اي|أنت|انت|استفسار)(?!\w))(?:أ|ا(?!ل)|ن)\w+"
    r"|(?:أبدأ|ابدأ|أكمل|اكمل|أنفذ|انفذ|أراجع|اراجع|أجهز|اجهز|أعمل|اعمل)(?:ها|ه|هم)?(?!\w)"
    r"|(?i:would you like me to|do you want me to|shall i|should i)\b)[^؟?\n]*[؟?]"
)
# The same offers in other words: "قولي أبدأ بأنهي واحدة", "أقدر أحسبها لو تحب", "لو حابب، أجهزلك القائمة", "ولا نبدأ بالمرتجعات؟".
_SOFT_OFFER_RE = re.compile(
    r"(?<![\w«\"“])(?:"
    r"(?:قولي|قلي|قوليلي|قول لي|قل لي)\s+(?:لو\s+تحب|تحب|أبدأ|ابدأ|نبدأ|أكمل|اكمل|نكمل|موافق|كمل)(?!\w)"
    r"|(?:أقدر|اقدر|ممكن)\s[^\n]{0,160}?(?:لو|إذا|اذا)\s+(?:تحب|تحبي|حابب|حابة|حبيت)(?!\w)"
    r"|(?:لو|إذا|اذا)\s+(?:تحب|تحبي|حابب|حابة|حبيت)[،,]?\s+(?:أ|ا(?!ل)|ن|ه)\w+"
    r"|ولا\s+(?:أ|ن)\w+[^؟?\n]*[؟?])"
)
# "تحب أساعدك في إيه؟", "نبدأ منين؟": nothing is offered yet, the person really has to say.
_OPEN_QUESTION_RE = re.compile(r"(?<!\w)(?:في|ب|ل)?(?:إيه|ايه|أنهي|انهي|منين|مين|فين|امتى|إمتى)(?!\w)")
_GREETING_RE = re.compile(
    r"\W*(?:السلام عليكم|سلام|[أا]هلا|هاي|هلا|[إا]زيك|عامل[ةه]? [إا]يه|صباح|مساء|شكرا|تسلم|hi|hello|hey|thanks)(?!\w).{0,25}", re.IGNORECASE
)
_TASHKEEL_RE = re.compile("[\u064b-\u0652]")
_TAIL_CHARS = 260

# After the check every tool whose name says it changes, sends or costs something is refused, unless it is gated.
_ACTING_TOKENS = frozenset({"postpone", "ask", "handoff", "delegate", "escalate", "complaint", "refund", "generate", "edit", "setup"})
_HARMLESS = frozenset(
    {
        "manage_todo",
        "store_design_draft_save",
        "channel_listing_draft_save",
        "channel_listing_validate",
        "channel_listing_status_refresh",
        "channel_template_save",
        "channel_template_export",
        "channel_listing_image_isolate",
        "delayed_orders_check",
        "unified_inbox_manage",
    }
)


def serves_staff(ctx: Any) -> bool:
    """A signed-in member of staff, or a run nobody watches. Not an agent called by another one ("a2a"): a customer may be
    at the other end of that call."""
    from src.tools.runtime_inventory import is_manager_training_session

    if getattr(ctx, "is_customer_channel", False) or str(getattr(ctx, "channel", "") or "").strip().lower() == "a2a":
        return False
    memory = getattr(ctx, "external_memory_context", None) or getattr(ctx, "memory_context", None)
    return is_manager_training_session(getattr(ctx, "channel", None), memory if isinstance(memory, dict) else None)


def staff_execution_block(agent: Any) -> str:
    holds = {canonical_tool_name(str(t)) for t in getattr(agent, "allowed_tools", None) or ()}
    return STAFF_EXECUTION_BLOCK.replace("<plan_rule/>", _PLAN_RULE if "manage_todo" in holds else "")


def _unfinished_steps(executed: list[dict[str, Any]]) -> list[str]:
    """Steps still open in the plan this turn wrote; none when the turn kept no plan."""
    for item in reversed(executed):
        if item.get("tool") == "manage_todo" and item.get("status") == "success":
            plan = (item.get("result") or {}).get("plan") or {}
            return [str(t.get("title")) for t in plan.get("tasks") or [] if t.get("status") in ("PENDING", "IN_PROGRESS")]
    return []


def stops_early(reply: str | None, executed: list[dict[str, Any]], message: str | None = None) -> bool:
    """True when the reply hands back a step the agent could take, or leaves its own plan half done."""
    if _GREETING_RE.fullmatch((message or "").strip()):
        return False
    if any(item.get("status") == "awaiting_approval" for item in executed):
        return False
    tail = _TASHKEEL_RE.sub("", (reply or "").strip())[-_TAIL_CHARS:]
    offer = _OFFER_RE.search(tail)
    if (offer and not _OPEN_QUESTION_RE.search(offer.group(0))) or _SOFT_OFFER_RE.search(tail):
        return True
    return bool(_unfinished_steps(executed)) and not tail.endswith(("?", "؟"))


def finish_followup(reply: str | None, executed: list[dict[str, Any]]) -> list[dict[str, str]]:
    """The reply, then the check the model must answer."""
    left = _unfinished_steps(executed)
    plan = f" Your plan still has open steps: {'; '.join(left[:8])}." if left else ""
    return [
        {"role": "assistant", "content": reply or ""},
        {
            "role": "system",
            "content": (
                f"[Check]: Your reply stops before the task is finished.{plan} If the step you offered or left belongs to the "
                "request, or only reads, compares or prepares something that completes the answer, do it now with your tools, "
                "then write the full final reply. Do not start a different task. If it changes something or messages someone "
                "and the person did not ask for it, or only they can choose, do not do it: send the same reply and say in one "
                "short line what you need from them. Never mention this check."
            ),
        },
    ]


def refused_after_check(tool_name: str, tool: Any, arguments: dict[str, Any]) -> bool:
    """After the check the agent acts on its own suggestion: nothing that changes something without a card.

    Judged by the name as well as the lists, because some tools are registered under a second name that no list holds.
    """
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, MUTATING_NAME_TOKENS, WRITE_TOOL_NAMES

    name = canonical_tool_name(tool_name).lower()
    if name in _HARMLESS or name in WRITE_TOOL_NAMES or getattr(tool, "approval_mode", "") == "always_require":
        return False  # harmless, or it shows a card
    if name == "store_capability":
        return str(arguments.get("action") or "").strip().lower() == "execute"
    if name.startswith("bridge_"):
        return not name.startswith("bridge_get_")
    words = set(name.replace(".", "_").split("_"))
    return name in DIRECT_WRITE_TOOL_NAMES or ("read" not in words and bool(words & (MUTATING_NAME_TOKENS | _ACTING_TOKENS)))


async def open_plan_block(ctx: Any) -> str:
    """The unfinished plan of this conversation, for the prompt. Empty when there is none."""
    from src.tools.definitions.todo import conversation_key, remember_plan, remembered_plan

    conversation = str(getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None) or "")
    key = conversation_key(ctx.company_id, conversation)
    plan = remembered_plan(key)
    if plan is None and conversation and ctx.session:
        # The chat already stores each tool result with its message, so a restart loses nothing.
        try:
            row = (
                await ctx.session.execute(
                    text(
                        'SELECT m."toolCalls" FROM public.agent_studio_messages m '
                        'JOIN public.agent_studio_sessions s ON s.id = m."sessionId" AND s."companyId" = :company '
                        'WHERE m."sessionId" = :conversation AND m.role = \'assistant\' AND m."isDeleted" IS NOT TRUE '
                        "AND m.\"createdAt\" > NOW() - INTERVAL '3 days' "
                        'AND jsonb_path_exists(m."toolCalls", '
                        '\'$[*] ? (@.tool == "manage_todo" && exists(@.result.plan.tasks))\') '
                        'ORDER BY m."createdAt" DESC LIMIT 1'
                    ),
                    {"company": ctx.company_id, "conversation": conversation},
                )
            ).fetchone()
        except Exception as exc:
            logger.warning("open_plan_lookup_failed", error=str(exc)[:200])
            await ctx.session.rollback()
            return ""
        calls = row[0] if row else None
        calls = json.loads(calls) if isinstance(calls, str) else calls
        for item in reversed(calls or []):
            if isinstance(item, dict) and item.get("tool") == "manage_todo" and (item.get("result") or {}).get("plan"):
                plan = item["result"]["plan"]
                remember_plan(key, plan)
                break
    tasks = [t for t in (plan or {}).get("tasks") or [] if isinstance(t, dict)]
    if all(t.get("status") == "DONE" for t in tasks):
        return ""
    lines = [str(plan.get("title") or "")[:120]]
    for t in tasks[:20]:
        note = f" ({str(t['note'])[:300]})" if t.get("note") else ""
        lines.append(f"  {t.get('id')}. [{t.get('status')}] {str(t.get('title'))[:200]}{note}")
    # A title or a note can quote a page or a customer: it stays text, never markup of this prompt.
    steps = escape("\n".join(lines), quote=False)
    return (
        f"\n<open_plan>\n{steps}\n"
        "Your own plan from earlier in this conversation. When the person says to continue, or an approval came through, go on from "
        "the first open step without repeating finished ones. If they ask about something else, answer that instead.\n</open_plan>"
    )
