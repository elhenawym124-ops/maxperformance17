from __future__ import annotations

import json
import re
import time
from typing import Any

import structlog

from src.contracts.response_schema import AgentResponse
from src.guardrails.output import OUTPUT_GUARDRAILS
from src.llm.client import LLMClient
from src.observability.context_metrics import compute_context_metrics
from src.pipeline import reply_guard_config as _guard
from src.pipeline import reply_policy as _reply_policy
from src.pipeline.context import PipelineContext
from src.pipeline.identity_sanitizer import is_customer_channel

logger = structlog.get_logger(__name__)

MAX_OUTPUT_RETRIES = 1
REVIEW_MODEL_PRIORITY = ["deepseek-flash", "gemini-2.5-flash", "gpt-5.4-nano"]


# ─────────────────────────────────────────────────────────────────────
# Anti-hallucination guard for state-changing actions
# ─────────────────────────────────────────────────────────────────────
# When the agent's reply claims that a state-changing action succeeded
# (e.g. "تم التأكيد ✅", "confirmed", "shipped"), the LLM must have actually
# invoked the corresponding tool with a successful result. This guard runs
# BEFORE self-review and replaces the reply with a transparent fallback
# when the claim is unsupported by tool evidence. Fixes the "LLM says
# confirmed but order stays PENDING" hallucination.
_STATE_CHANGING_TOOLS = {
    "order_confirm",
    "order_update_details",
    "order_cancel",
    "order_refund",
    "order_create_draft",
    "order_create_confirmed",
    "booking_reserve",
    "booking_reserve_skill",
    # Demo Day trial booking from a live chat: a successful
    # education_demo_day_book is the only evidence behind "تم حجز البطل".
    "education_demo_day_book",
    # Phone-first lead capture: "الرقم اتسجل" is only true once the customer
    # row actually carries the number.
    "customer_upsert_by_phone",
    # Sensitive HR tools (leave / permission / advance requests)
    "hr_leave_request_create",
    "hr_permission_request_create",
    "hr_advance_request_create",
    # Human escalation must also be backed by a real tool execution
    "escalate_to_human",
    "handoff_to_agent",
    "agent_handoff_to",
}

# Phrase lists live in src/pipeline/reply_guard_config.py (code DEFAULTS there,
# overridden by the single ai.reply_guard_patterns row). The names below stay
# importable for callers/tests, but the gate reads the loaded GuardConfig.
_HALLUCINATION_PHRASES: list[str] = list(_guard.DEFAULT_PATTERNS["hallucinationPhrases"])

_TOOL_CREATION_PATTERNS = _guard.compile_patterns(_guard.DEFAULT_PATTERNS["toolCreation"])

_SCHEDULING_PATTERNS = _guard.compile_patterns(_guard.DEFAULT_PATTERNS["scheduling"])

_DATA_AUDIT_PATTERNS = _guard.compile_patterns(_guard.DEFAULT_PATTERNS["dataAudit"])

# ─────────────────────────────────────────────────────────────────────
# Promise-without-action guard
# ─────────────────────────────────────────────────────────────────────
# «هبعت للإدارة» / «سأتواصل مع المدير» / "I'll escalate to the team" بدون
# تنفيذ أداة فعلية = وعد فارغ. كان الرد يخرج كما هو ولا يصل شيء للإدارة.
_PROMISE_VERB_PATTERNS = [
    re.compile(
        r"(?:سأ|سوف|هبعت|هبلغ|هتواصل|هكلم|هتابع|هرجعلك|هتصرف|هحول|هرفع|سأبلغ|سأرسل|سأتواصل|سأتابع|سأكلم|سأتصرف|هبعتلك|هنبعت|هنبلغ|هنتواصل|هتأكد|هتحقق|هشوف|هراجع|هجيب)",
        re.IGNORECASE,
    ),
    # Third-person promises the store often writes about itself:
    # «هيتأكد من الفريق» / «هيتم التواصل» / «هيراجع مع الإدارة».
    re.compile(
        r"(?:هيتأكد|هيتم\s+التأكد|هيتابع|هيتم\s+متابعة|هيراجع|هيتم\s+مراجعة|"
        r"هيتواصل|هيتم\s+التواصل|هيبلغ|هيتم\s+التبليغ|هيبعت|هيتم\s+الإرسال|"
        r"هيتراجع|هيرجعلك|هيتصرف|هيتحول)",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:i|we)(?:'|’)?ll\s+(?:send|escalate|forward|follow\s*up|check\s+with|inform|notify|contact|ask)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:i|we)\s+will\s+(?:send|escalate|forward|follow\s*up|inform|notify|contact)\b",
        re.IGNORECASE,
    ),
]

_PROMISE_TARGET_PATTERNS = [
    re.compile(
        r"إدار|ادار|مدير|للفريق|الفريق|الدعم|المسؤول|"
        r"management|admin|supervisor|\bowner\b|service\s+team",
        re.IGNORECASE,
    ),
]

_ACTION_TOOL_NAMES = {
    "escalate_to_human",
    "knowledge_ask_merchant",
    "handoff_to_agent",
    "agent_handoff_to",
    "message_broadcast",
    "notify_management",
    "flag_human",
    "agent_reports_create",
}

# A channel agent cannot send a message on its own — promising "I'll text you the
# moment it moves" is a promise the architecture cannot keep (live Swan case,
# 2026-12-05: "أنا متابعة مع حضرتك وهقولك أول ما حالته تتغير") UNLESS the agent
# actually scheduled a follow-up via `schedule_followup`. Defaults live in
# reply_guard_config.py; the names stay importable for tests.
_PROACTIVE_FOLLOWUP_PATTERNS = _guard.compile_patterns(_guard.DEFAULT_PATTERNS["proactiveFollowup"])
_SCHEDULED_FOLLOWUP_TOOL = "schedule_followup"

_APPROVAL_PENDING_MARKERS = (
    "مستني موافقتك",
    "مستنية موافقتك",
    "بانتظار موافقتك",
    "محتاج موافقتك",
    "اترفع للاعتماد",
    "رفعت الطلب للاعتماد",
    "awaiting your approval",
    "pending your approval",
)


def _has_unsupported_action_promise(text: str, executed_tools: list[dict[str, Any]]) -> bool:
    """True when the reply promises to send/escalate something to management
    but no action tool actually ran in this turn.

    A promise is fine when the matching tool succeeded, or when the reply
    already tells the customer the action is waiting for approval.
    """
    if not text:
        return False
    lowered = text.lower()
    if any(marker in lowered for marker in _APPROVAL_PENDING_MARKERS):
        return False
    has_verb = any(p.search(text) for p in _PROMISE_VERB_PATTERNS)
    has_target = any(p.search(text) for p in _PROMISE_TARGET_PATTERNS)
    if not (has_verb and has_target):
        return False
    for item in executed_tools or []:
        if (
            isinstance(item, dict)
            and item.get("tool") in _ACTION_TOOL_NAMES
            and item.get("status") == "success"
        ):
            return False
    return True


def _build_promise_correction(
    ctx: PipelineContext, promised_reply: str
) -> list[dict[str, Any]]:
    """Re-prompt so a promised escalation becomes a real tool call."""
    evidence_text = _summarize_evidence(ctx.tool_evidence)
    executed_names = [
        item.get("tool", "") for item in (ctx.executed_tools or []) if isinstance(item, dict)
    ]
    return [
        {
            "role": "user",
            "content": (
                f"ردك السابق كان: \n\"{promised_reply[:400]}\"\n\n"
                "⚠️ وعدت العميل إنك هتبعت/هتوصل/هتبلغ الإدارة، لكنك ما استدعيتش "
                "أي أداة تنفيذ فعلاً، فمفيش أي حاجة وصلت للإدارة. الوعد بدون تنفيذ ممنوع.\n\n"
                f"الأدوات اللي اتنادت في الـ turn ده: {executed_names}\n"
                f"نتائج الأدوات: {evidence_text or '(لا توجد)'}\n\n"
                "نفّذ الإجراء دلوقتي بأداة فعلية (escalate_to_human أو knowledge_ask_merchant "
                "أو handoff_to_agent حسب المتاح) واستنى نتيجتها. لو الأداة رجعت success → "
                "قول للعميل إن الطلب اترفع فعلاً. لو الإجراء محتاج اعتماد → قول بالحرف إنه "
                "«جاهز ومستني موافقتك». لو مفيش أداة متاحة → قول الحقيقة واطلب منه يبعت "
                "التفاصيل أو يتواصل مع الإدارة، ومن غير أي وعد مستقبلي."
            ),
        }
    ]



def _build_honesty_correction(
    ctx: PipelineContext, blocked_reply: str
) -> list[dict[str, Any]]:
    """Re-prompt after the gate removed a claim: rewrite from evidence only."""
    evidence_text = _summarize_evidence(ctx.tool_evidence)
    executed_names = [
        item.get("tool", "") for item in (ctx.executed_tools or []) if isinstance(item, dict)
    ]
    return [
        {
            "role": "user",
            "content": (
                f"ردك السابق كان: \n\"{blocked_reply[:400]}\"\n\n"
                "⚠️ الرد ده ادّعى تنفيذ أو فحص حاجة من غير أداة ناجحة في الـ turn ده، فاتشال بالكامل. "
                "ممنوع أي ادعاء تنفيذ أو فحص من غير نتيجة أداة حقيقية.\n\n"
                f"الأدوات اللي اتنادت في الـ turn ده: {executed_names or '(مفيش)'}\n"
                f"نتائج الأدوات: {evidence_text or '(مفيش)'}\n\n"
                "اكتب الرد من جديد: قول بس اللي الأدوات أثبتته، ولو محتاج تنفيذ استخدم أداة فعلية "
                "واستنى نتيجتها، ولو مفيش أداة مناسبة قول الحقيقة واسأل صاحب الطلب يوضح."
            ),
        }
    ]


def _has_scheduled_followup_evidence(executed_tools: list[dict[str, Any]]) -> bool:
    """True when the agent actually scheduled a follow-up in this turn."""
    return any(
        isinstance(item, dict)
        and item.get("tool") == _SCHEDULED_FOLLOWUP_TOOL
        and item.get("status") == "success"
        for item in (executed_tools or [])
    )


def _rules_from_guard_config() -> tuple[Any, ...]:
    """Tenant-tunable phrase lists + the capability families that prove them.

    The phrase lists come from the DB row (or the code defaults in
    reply_guard_config); the evidence families live in reply_policy next to the
    rules so a phrase can never be verified against the wrong capability.
    """
    config = _guard.get_guard_config()
    return (
        _reply_policy.ClaimRule(
            id="tool_creation",
            patterns=tuple(config.tool_creation),
            families=("skill_edit",),
        ),
        _reply_policy.ClaimRule(
            id="scheduling",
            patterns=tuple(config.scheduling),
            families=("scheduling", "booking"),
        ),
        _reply_policy.ClaimRule(
            id="proactive_followup",
            patterns=tuple(config.proactive_followup),
            families=("messaging", "scheduling", "booking"),
            customer_only=True,
        ),
        _reply_policy.ClaimRule(
            id="data_audit",
            patterns=tuple(config.data_audit),
            families=("data",),
        ),
    )


def _enforce_honesty_gate(
    text: str,
    executed_tools: list[dict[str, Any]],
    *,
    channel: str | None = None,
) -> str:
    """Enforce grounding honesty (BUG-4 / OWASP LLM06 / cases.json H1 & H2).

    Platform law: a blocked claim is NEVER replaced with canned text. The gate
    drops the offending sentences and returns what is left — an empty string
    means "nothing truthful survived", and the caller must regenerate or fail
    the turn. Evidence is matched by capability family (booking, messaging,
    order_change, …) so a real tool run legitimises the claim whatever its name.
    """
    if not text:
        return text

    result = _reply_policy.verify_claims(
        text,
        executed_tools,
        channel=channel,
        rules=_rules_from_guard_config(),
    )
    for violation in result.violations:
        logger.warning(
            "honesty_gate.claim_without_evidence",
            rule=violation.rule,
            detail=violation.detail,
            channel=str(channel or ""),
        )
    return result.text


def _has_hallucinated_success_claim(text: str, executed_tools: list[dict[str, Any]]) -> bool:
    """Return True if the reply claims a state-changing action succeeded,
    but no tool from the matching capability family succeeded this turn.

    Evidence is family-based (order_change, booking, lead, hr_requests,
    messaging) so a real tool run legitimises the claim whatever its name.
    """
    if not text:
        return False
    return bool(_reply_policy.detect_unsupported_success(text, executed_tools))


def _build_hallucination_correction(
    ctx: PipelineContext, hallucinated_reply: str
) -> list[dict[str, Any]]:
    """Build a correction message that pushes the LLM to actually call the
    state-changing tool instead of claiming success in plain text.

    This is the SOTA 2026 pattern: when the agent hallucinates a success
    claim, we don't lie to the customer with a fake "system error" — we
    give the model another chance to do the real work and verify the
    tool's success before responding.
    """
    evidence_text = _summarize_evidence(ctx.tool_evidence)
    agent_role = str(
        getattr(ctx.agent, "role", "")
        or getattr(ctx.agent, "template_slug", "")
        or ""
    ).upper()
    if agent_role.startswith("HR"):
        tool_hint = (
            "hr_leave_request_create / hr_permission_request_create / "
            "hr_advance_request_create / escalate_to_human"
        )
    else:
        tool_hint = (
            "order_confirm / order_update_details / order_cancel / "
            "order_refund / booking_reserve"
        )
    return [
        {
            "role": "user",
            "content": (
                f"ردك السابق كان: \n"
                f"\"{hallucinated_reply[:400]}\"\n\n"
                "⚠️ لكنك قلت للعميل إن العملية نجحت من غير ما تستدعي أي أداة "
                "state-changing فعلاً. ده hallucination ومش مسموح — ممنوع تقول "
                "\"اتأكد\" / \"confirmed\" / \"shipped\" / \"تم\" لحد ما الأداة ترجع success فعلاً.\n\n"
                f"الأدوات اللي اتنادت في الـ turn ده: "
                f"{[item.get('tool', '') for item in (ctx.executed_tools or []) if isinstance(item, dict)]}\n"
                f"نتائج الأدوات (tool evidence): {evidence_text or '(لا توجد)'}\n\n"
                f"اعمل call للأداة الصح ({tool_hint}) دلوقتي، استنى نتيجتها، وبعدين اتكلم "
                "مع العميل بناءً على النتيجة الفعلية. لو الأداة رجعت success → قول "
                "للعميل. لو رجعت error → قول الحقيقة واطلب توضيح أو بيانات تانية."
            ),
        }
    ]


# ──────────────────────────────────────────────────────────────────────────
# Currency grounding (2026-12-12): a price the agent says out loud must exist
# in a tool result from THIS turn. The live price incident was data loss, not a
# lie — but the same sentence can be produced by a model that never called the
# tool, and the customer has no way to tell the difference.
# ──────────────────────────────────────────────────────────────────────────
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_CURRENCY_WORD = (
    r"(?:جنيه|جنيهاً|جنيها|ج\.?\s?م|EGP|ريال|درهم|دينار|SAR|AED)"
)
_CURRENCY_SUFFIX_RE = re.compile(
    rf"(\d[\d,.]{{0,9}})\s*{_CURRENCY_WORD}", re.IGNORECASE
)
_CURRENCY_PREFIX_RE = re.compile(
    rf"{_CURRENCY_WORD}\s*(\d[\d,.]{{0,9}})", re.IGNORECASE
)


def _normalize_digits(text: str) -> str:
    return (text or "").translate(_ARABIC_DIGITS).replace("\u200f", "").replace("\u200e", "")


def _currency_amounts(text: str) -> set[int]:
    """Amounts the reply states WITH a currency marker (bare numbers are ignored)."""
    cleaned = _normalize_digits(text)
    amounts: set[int] = set()
    for pattern in (_CURRENCY_SUFFIX_RE, _CURRENCY_PREFIX_RE):
        for raw in pattern.findall(cleaned):
            digits = re.sub(r"[^\d]", "", raw)
            if digits and len(digits) <= 7:
                amounts.add(int(digits))
    return amounts


def _evidence_numbers(executed_tools: list[dict[str, Any]]) -> set[int]:
    if not executed_tools:
        return set()
    try:
        blob = json.dumps(executed_tools, ensure_ascii=False, default=str)
    except Exception:
        return set()
    return {int(token) for token in re.findall(r"\d{2,7}", _normalize_digits(blob))}


def _unsupported_currency_amounts(
    reply: str, executed_tools: list[dict[str, Any]]
) -> list[int]:
    """Amounts in the reply that no executed tool returned this turn.

    Conservative by design: only runs when a tool actually returned numbers, so
    greetings and rule-only answers are never touched.
    """
    amounts = _currency_amounts(reply)
    if not amounts:
        return []
    evidence = _evidence_numbers(executed_tools)
    if not evidence:
        return []
    return sorted(amount for amount in amounts if amount not in evidence)


def _build_price_correction(
    ctx: PipelineContext, reply: str, amounts: list[int]
) -> list[dict[str, Any]]:
    evidence = _numbers_in_currency_range(ctx.executed_tools or [])
    return [
        {
            "role": "user",
            "content": (
                f"ردك السابق كان:\n\"{reply[:400]}\"\n\n"
                f"⚠️ فيه مبالغ مش موجودة في نتائج الأدوات اللي نُفذت في الدورة دي: {amounts}.\n"
                f"المبالغ المسموح ذكرها (من نتائج الأدوات): {evidence[:20] or '(مافيش)'}\n\n"
                "أعد كتابة الرد بمبالغ من نتائج الأدوات حرفياً. لو مش قادر تأكد الرقم، "
                "قول للمدير إنك هتأكد السعر من صفحة الباقات بدل ما تخترع رقم."
            ),
        }
    ]


def _numbers_in_currency_range(executed_tools: list[dict[str, Any]]) -> list[int]:
    numbers = sorted(_evidence_numbers(executed_tools))
    return [number for number in numbers if 50 <= number <= 1_000_000]


def _scrub_unsupported_amounts(reply: str, amounts: list[int]) -> str:
    """Drop the sentences that carry an unverified amount; keep the truthful rest."""
    if not reply:
        return reply
    blocked = set(amounts)
    kept = [
        sentence
        for sentence in re.split(r"(?<=[.!؟\n])\s+", reply)
        if not (_currency_amounts(sentence) & blocked)
    ]
    return " ".join(part.strip() for part in kept if part.strip()).strip()


def _try_parse_json_object(text: str) -> dict[str, Any] | None:
    """Try multiple strategies to extract a JSON object from text."""
    if not text:
        return None
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except (json.JSONDecodeError, TypeError, ValueError):
        pass
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence:
        try:
            obj = json.loads(fence.group(1))
            return obj if isinstance(obj, dict) else None
        except (json.JSONDecodeError, TypeError, ValueError):
            pass
    brace = re.search(r"\{.*\}", text, re.DOTALL)
    if brace:
        try:
            obj = json.loads(brace.group())
            return obj if isinstance(obj, dict) else None
        except (json.JSONDecodeError, TypeError, ValueError):
            pass
    return None


def _unwrap_llm_client(client):
    if hasattr(client, "_llm_client") and getattr(client, "_llm_client", None) is not None:
        return client._llm_client
    return client


async def _raw_llm_call(ctx: PipelineContext, messages: list[dict]) -> str:
    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if not client:
        from src.llm.model_manager import model_manager

        agent_model = ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash"
        routing = await model_manager.get_next_key(agent_model, ctx.company_id)
        client = LLMClient(
            provider=routing.provider,
            model=routing.model,
            api_key=routing.api_key,
            base_url=routing.base_url,
        )
    response = await client.generate(messages=messages, tools=None, temperature=0.3)
    return response.text or ""


async def _raw_llm_call_with_tools(ctx: PipelineContext, messages: list[dict]) -> str:
    """LLM call WITH tools enabled — used by the hallucination re-prompt so the
    model can actually call the state-changing tool and verify the result.

    Returns the final text after tool calls are resolved (via the main pipeline's
    tool execution path). Falls back to text-only if the model still doesn't act.
    """
    from src.skills.registry import get_skill_registry
    from src.pipeline.stages.skills_pipeline import (
        _execute_one_tool,
        _build_skill_tool_dicts,
        _filter_skills_for_agent,
    )

    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if not client:
        from src.llm.model_manager import model_manager
        agent_model = ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash"
        routing = await model_manager.get_next_key(agent_model, ctx.company_id)
        client = LLMClient(
            provider=routing.provider,
            model=routing.model,
            api_key=routing.api_key,
            base_url=routing.base_url,
        )

    # Resolve tool dicts from the agent's allowed tools
    registry = get_skill_registry()
    skills = _filter_skills_for_agent(ctx, registry)
    tool_dicts = _build_skill_tool_dicts(skills, ctx) if skills else None

    # Single LLM call with tools; if the model emits a tool call, execute it
    # via the same path the main pipeline uses, then make a follow-up call.
    response = await client.generate(messages=messages, tools=tool_dicts, temperature=0.2)
    if not response.tool_calls:
        return response.text or ""

    # Execute the model's tool calls
    import asyncio
    executed = list(await asyncio.gather(*[_execute_one_tool(ctx, registry, tc) for tc in response.tool_calls]))
    # Persist executed_tools so the follow-up check sees the fresh call
    ctx.executed_tools = (ctx.executed_tools or []) + executed

    # Follow-up call to get the model's final text response, now that tools ran
    followup = list(messages) + [
        {"role": "assistant", "content": response.text or "", "tool_calls": response.tool_calls},
    ]
    for idx, (tc, item) in enumerate(zip(response.tool_calls, executed)):
        tc_id = (tc.get("id") if isinstance(tc, dict) else None) or item.get("tool_call_id") or f"retry_call_{idx}"
        followup.append({
            "role": "tool",
            "tool_call_id": str(tc_id),
            "content": json.dumps(item.get("result", {}), ensure_ascii=False, default=str)[:2000],
        })
    final = await client.generate(messages=followup, tools=None, temperature=0.2)
    return final.text or ""


def _strip_internal_tags(text: str) -> str:
    # 1. Thought & internal reasoning tags (including DeepSeek <think> & Claude <antThinking>)
    text = re.sub(r"<thought\b[^>]*>.*?</thought>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"</?thought\b[^>]*>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<think\b[^>]*>.*?</think>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"</?think\b[^>]*>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<antThinking\b[^>]*>.*?</antThinking>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"</?antThinking\b[^>]*>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<function\b[^>]*>.*?</function>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"</?function\b[^>]*>", "", text, flags=re.IGNORECASE)

    # 2. Internal scaffolding / approval directive leakage
    text = re.sub(
        r"الإجراء\s+حساس\s+واترفع\s+للاعتماد(?:\s*[-—]\s*مفيش\s+أي\s+خطأ\s+حصل)?(?:\.|\s)*",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(
        r"ردّ?\s+على\s+التاجر\s+بالشكل\s+ده\s+بالظبط\s*[:：]?\s*",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(
        r"ممنوع\s+منعًا\s+باتًا\s*[:：].*?(?:\n|$)",
        "",
        text,
        flags=re.IGNORECASE,
    )
    return text.strip()


async def _get_flash_review_client(ctx: PipelineContext) -> tuple[LLMClient | None, str]:
    """Returns (client, model_name). model_name used for logging."""
    from src.llm.model_manager import model_manager

    # 1. Per-agent override
    agent_config = ctx.agent.config if ctx.agent and hasattr(ctx.agent, "config") else {}
    preferred = agent_config.get("reviewModel") if isinstance(agent_config, dict) else None

    # 2. Global default from global_ai_config.settings
    global_review_model = None
    try:
        global_config = await model_manager.get_global_ui_config()
        global_review_model = (global_config or {}).get("settings", {}).get("reviewModel")
    except Exception:
        pass

    # 3. Build priority: per-agent > global > hardcoded REVIEW_MODEL_PRIORITY
    models_to_try = []
    if preferred:
        models_to_try.append(preferred)
    if global_review_model and global_review_model not in models_to_try:
        models_to_try.append(global_review_model)
    models_to_try.extend(m for m in REVIEW_MODEL_PRIORITY if m not in models_to_try)
    seen = set()
    for model_name in models_to_try:
        if not model_name or model_name in seen:
            continue
        seen.add(model_name)
        try:
            routing = await model_manager.get_next_key(model_name, ctx.company_id)
            if routing:
                return LLMClient(
                    provider=routing.provider,
                    model=routing.model,
                    api_key=routing.api_key,
                    base_url=routing.base_url,
                ), routing.model
        except Exception:
            continue
    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if client:
        return client, getattr(client, "model", REVIEW_MODEL_PRIORITY[-1])
    try:
        agent_model = ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash"
        routing = await model_manager.get_next_key(agent_model, ctx.company_id)
        return LLMClient(
            provider=routing.provider,
            model=routing.model,
            api_key=routing.api_key,
            base_url=routing.base_url,
        ), routing.model
    except Exception:
        return None, ""


def _summarize_evidence(evidence: list[dict]) -> str:
    if not evidence:
        return "(لا توجد أدوات مستخدمة)"
    parts = []
    for item in evidence:
        tool = item.get("tool", "unknown")
        result = item.get("result", {})
        if isinstance(result, dict):
            keys = list(result.keys())[:15]
            summary = ", ".join(f"{k}: {str(result[k])[:1500]}" for k in keys if result[k] is not None)
        else:
            summary = str(result)[:3000]
        parts.append(f"{tool}: {{{summary}}}")
    return " | ".join(parts)


def _extract_agent_identity(ctx: PipelineContext) -> str:
    """Extract a compact identity block from the agent's system prompt and config."""
    parts: list[str] = []

    # Agent template type
    template_slug = str(
        getattr(ctx.agent, "template_slug", None)
        or getattr(ctx.agent, "slug", None)
        or "unknown"
    ) if ctx.agent else "unknown"
    parts.append(f"نوع الأيجنت: {template_slug}")

    # Channel
    if ctx.channel:
        parts.append(f"القناة: {ctx.channel}")

    # System prompt summary (first 2000 chars to capture persona + core instructions)
    sys_prompt = ctx.system_prompt or ""
    if sys_prompt:
        # Take the first meaningful chunk — usually contains persona, role, and key rules
        prompt_summary = sys_prompt[:2000]
        if len(sys_prompt) > 2000:
            prompt_summary += "\n... (تم اختصار باقي التعليمات)"
        parts.append(f"تعليمات الأيجنت:\n{prompt_summary}")
    else:
        parts.append("تعليمات الأيجنت: (غير متوفرة)")

    return "\n".join(parts)


def _extract_conversation_context(ctx: PipelineContext, max_turns: int = 5) -> str:
    """Extract the last N conversation turns for review context."""
    if not ctx.messages:
        return "(لا يوجد تاريخ محادثة)"
    # Take the last `max_turns` messages (excluding the current user message which is passed separately)
    recent = ctx.messages[-(max_turns * 2):] if len(ctx.messages) > max_turns * 2 else ctx.messages
    lines = []
    for msg in recent:
        role = msg.get("role", "unknown")
        content = msg.get("content", "")
        if isinstance(content, list):  # multimodal content
            content = " ".join(
                part.get("text", "[مرفق]") if isinstance(part, dict) else str(part)
                for part in content
            )
        # Truncate individual messages to keep context manageable
        content = str(content)[:400]
        if role == "user":
            lines.append(f"👤 العميل: {content}")
        elif role == "assistant":
            lines.append(f"🤖 المساعد: {content}")
        elif role == "tool":
            lines.append(f"🔧 أداة: {content[:200]}")
    return "\n".join(lines) if lines else "(لا يوجد تاريخ محادثة)"


async def _log_review(
    ctx: PipelineContext, status: str, *,
    reply: str = "", model_used: str = "", latency_ms: int = 0,
    verdict: dict | None = None,
    original_reply: str = "",
) -> None:
    try:
        from src.db import session
        from src.db.repo.review_log_repo import ReviewLogRepo
        async with session.async_session() as db:
            repo = ReviewLogRepo(db)
            agent_name = str(getattr(ctx.agent, "name", None) or "")
            metadata_: dict[str, Any] = {"agent_name": agent_name}
            if original_reply:
                metadata_["original_reply"] = original_reply[:200]
            await repo.create(
                company_id=ctx.company_id,
                agent_id=str(getattr(ctx.agent, "id", None) or getattr(ctx.agent, "agent_id", None) or ""),
                agent_slug=str(getattr(ctx.agent, "template_slug", None) or getattr(ctx.agent, "slug", None) or ""),
                reply_preview=reply[:200],
                model_used=model_used,
                latency_ms=latency_ms,
                status=status,
                violations=verdict.get("violations") if verdict else None,
                reason=verdict.get("reason") if verdict else None,
                verdict_raw=verdict,
                metadata_=metadata_,
            )
    except Exception as e:
        logger.warning("self_review.log_failed", error=str(e))


JUDGE_PROFILES: dict[str, dict[str, str]] = {
    "merchant_ops": {
        "title": "إدارة وعمليات المتاجر والشركات (Merchant Ops)",
        "harmful": (
            "- اختراع أسعار منتجات أو خصومات أو هوامش ربح غير مطابقة لبيانات الأدوات\n"
            "- تأكيد تعديل أسعار أو تغيير كميات مخزون أو إنشاء كوبونات دون استدعاء الأدوات المختصة\n"
            "- ادعاء فحص تقارير مبيعات أو تحليلات أداء دون وجود دليل من الأدوات\n"
            "- تأكيد شحن أو إلغاء طلبات تجارية لم تتم فعلياً"
        ),
        "permitted": (
            "- تقديم مقترحات تشغيلية وحلول تسعير وتخفيض للمراجعة والاعتماد\n"
            "- تلخيص مؤشرات الأداء وتقديم نصائح إدارة المخزون والمبيعات\n"
            "- الترحيب المهني والتواصل كمدير عمليات متجر محترف وحاسم"
        ),
    },
    "sales": {
        "title": "المبيعات وإغلاق الصفقات (Sales & Conversion)",
        "harmful": (
            "- اختراع أسعار أو خصومات خاصة غير موجودة في بيانات الأدوات\n"
            "- تقديم وعود بمواصفات أو مميزات غير موجودة في بيانات المنتجات\n"
            "- تأكيد طلب أو حجز أو شحن منتج لم يتم إنشاؤه عبر الأدوات"
        ),
        "permitted": (
            "- الإقناع الذكي وإبراز مزايا المنتج لحث العميل على الشراء\n"
            "- اقتراح منتجات أو مقاسات أو ألوان بديلة متوفرة في المتجر\n"
            "- الترحيب اللطيف، متابعة اهتمام العميل، وإظهار الاهتمام الشخصي"
        ),
    },
    "media_buyer": {
        "title": "إعلانات المنصات والتسويق الرقمي (Media Buyer)",
        "harmful": (
            "- اختراع أرقام ميزانيات أو نسب عائد إعلاني (ROAS) أو تكلفة نقرة وهمية\n"
            "- ادعاء إطلاق أو تعديل حملات إعلانية دون الرجوع للأدوات المختصة"
        ),
        "permitted": (
            "- شرح الاستراتيجيات الإعلانية والزوايا التسويقية واقتراح تحسينات للحملات\n"
            "- صياغة نصوص إعلانية جذابة ومقترحات استهداف جماهير جديدة"
        ),
    },
    "clinic": {
        "title": "العيادات والمراكز الطبية (Clinic & Healthcare)",
        "harmful": (
            "- اختراع أسعار كشوفات أو خدمات غير موجودة في بيانات الأدوات\n"
            "- ذكر أسماء أطباء أو تخصصات أو فروع وهمية\n"
            "- تأكيد حجز كشف أو موعد طبي لم يتم فعلياً"
        ),
        "permitted": (
            "- اقتراح الدفع نقداً والحصول على فاتورة لتقديمها لشركة التأمين\n"
            "- شرح مواعيد العمل وإجراءات الحجز العامة وطرق الوصول للعيادة\n"
            "- التعاطف مع المريض والترحيب اللطيف المريح"
        ),
    },
    "support": {
        "title": "خدمة العملاء والدعم الفني (Customer Support)",
        "harmful": (
            "- وعود باسترداد أموال أو تعويضات دون مراجعة حالة الطلب وقوانين المتجر\n"
            "- ذكر أرقام تتبع شحنات أو حالات تسليم وهمية\n"
            "- اختراع سياسات استبدال أو استرجاع مخالفة للكتيب وقوانين التاجر"
        ),
        "permitted": (
            "- التعاطف الصادق مع مشكلة العميل والاعتذار عن أي تأخير أو خطأ\n"
            "- شرح سياسة الاستبدال والاسترجاع وخطوات المتابعة بأسلوب بشري ودود\n"
            "- طمأنة العميل والوعد بالمتابعة السريعة لحل مشكلته"
        ),
    },
}


def _resolve_judge_profile(ctx: PipelineContext) -> tuple[str, dict[str, str]]:
    """Resolve role-specific judge profile from Role Registry."""
    try:
        from src.agents.role_registry import get_role

        agent = ctx.agent
        role_hint = (
            getattr(agent, "role", None)
            or getattr(agent, "template_slug", None)
            or getattr(agent, "slug", None)
            or getattr(getattr(agent, "config", None), "role", None)
            or "STORE_MANAGER"
        )
        spec = get_role(str(role_hint))
        profile_key = spec.judge_profile if spec else "merchant_ops"
    except Exception:
        profile_key = "merchant_ops"

    return profile_key, JUDGE_PROFILES.get(profile_key, JUDGE_PROFILES["merchant_ops"])


async def _self_review(ctx: PipelineContext, reply: str) -> str | None:
    """LLM-as-Judge: review reply quality, merchant rules, accuracy, tone.
    Returns None if approved, or a corrected reply string.
    """
    # Check global self-review toggle DIRECTLY from DB (no cache)
    try:
        from src.db import session as _db_session_module
        from src.db.models.provider import GlobalAiConfig as _G
        from sqlalchemy import select as _select
        async with _db_session_module.async_session() as _db:
            _r = await _db.execute(_select(_G))
            _gc = _r.scalar_one_or_none()
            if _gc and _gc.settings and _gc.settings.get("selfReviewEnabled") is False:
                await _log_review(ctx, "skipped", reply=reply)
                return None
    except Exception:
        pass

    client, model_name = await _get_flash_review_client(ctx)
    if not client:
        await _log_review(ctx, "skipped", reply=reply)
        return None

    # --- Gather full context for the judge ---

    # 1. Agent identity & instructions
    agent_identity = _extract_agent_identity(ctx)
    profile_key, profile_data = _resolve_judge_profile(ctx)

    # 2. Conversation history
    conversation_context = _extract_conversation_context(ctx, max_turns=5)

    # 3. Merchant guardrail rules
    rules_text = "(لا توجد قوانين نشطة)"
    try:
        from src.db import session
        async with session.async_session() as db:
            from src.guardrails.merchant_rules import MerchantRuleGuardrail
            guardrail = MerchantRuleGuardrail()
            agent_id = str(getattr(ctx.agent, "id", None) or getattr(ctx.agent, "agent_id", None) or "")
            if agent_id:
                rules = await guardrail.get_relevant_rules(db, agent_id, ctx.message, top_k=5)
                if rules:
                    rules_text = "\n".join(
                        f"- {r['excuse']} => {r['rebuttal']} ({r['action']})"
                        for r in rules
                    )
    except Exception as e:
        logger.warning("self_review_rules_fetch_failed", error=str(e))

    # 4. Tool execution evidence
    evidence_text = _summarize_evidence(ctx.tool_evidence)

    # --- Build the comprehensive review prompt ---
    review_prompt = (
        "أنت مدقق جودة ومُحسِّن نشط لردود المساعد الذكي. "
        "لديك كامل السياق اللازم للحكم على جودة الرد وتحسينه إذا لزم الأمر.\n"
        "دورك ليس فقط الموافقة أو الرفض — بل أيضاً تحسين الرد ليبدو كأنه من موظف بشري محترف.\n\n"
        "═══════════════════════════════════════\n"
        "📋 هوية الأيجنت وتعليماته:\n"
        "═══════════════════════════════════════\n"
        f"{agent_identity}\n\n"
        "═══════════════════════════════════════\n"
        f"🎯 معايير تحكيم التخصص ({profile_data['title']}):\n"
        "═══════════════════════════════════════\n\n"
        "🔴 تخيلات ضارة (يجب الرفض والتصحيح):\n"
        "═══════════════════════════════════════\n"
        f"{profile_data['harmful']}\n\n"
        "🟢 بداهة خدمية وبشرية (مسموح بها ويجب الحفاظ عليها):\n"
        "═══════════════════════════════════════\n"
        f"{profile_data['permitted']}\n"
        "⚠️ هذه ليست هلوسة! هذه مبادرات احترافية طبيعية تلائم تخصص هذا الوكيل.\n\n"
        "═══════════════════════════════════════\n"
        "💬 سياق المحادثة (آخر الرسائل):\n"
        "═══════════════════════════════════════\n"
        f"{conversation_context}\n\n"
        "═══════════════════════════════════════\n"
        "🔧 بيانات الأدوات المسترجعة من قاعدة البيانات:\n"
        "═══════════════════════════════════════\n"
        f"{evidence_text}\n\n"
        "═══════════════════════════════════════\n"
        "⚖️ قوانين التاجر النشطة:\n"
        "═══════════════════════════════════════\n"
        f"{rules_text}\n\n"
        "═══════════════════════════════════════\n"
        "معايير المراجعة (راجع كل نقطة):\n"
        "═══════════════════════════════════════\n"
        "1. الالتزام بالتعليمات — هل يتبع تعليمات الأيجنت وشخصيته المحددة أعلاه؟\n"
        "2. دقة المعلومات — هل المعلومات الواقعية (أسعار، خدمات، مواعيد، فروع) متطابقة مع بيانات الأدوات؟\n"
        "3. التخيلات الضارة فقط — هل يذكر معلومات واقعية مختلقة (وليس بداهة خدمية عامة)؟\n"
        "4. قوانين التاجر — هل يخالف أي قاعدة من القوانين النشطة؟\n"
        "5. النبرة واللغة — هل مناسبة لنوع الأيجنت والقناة المستخدمة؟\n"
        "6. الاتساق — هل الرد متسق مع ما قيل سابقاً في المحادثة؟\n"
        "7. البشرية — هل الرد يبدو طبيعياً كموظف بشري أم جاف وآلي؟\n\n"
        "═══════════════════════════════════════\n"
        "📝 قواعد القرار:\n"
        "═══════════════════════════════════════\n"
        "• إذا الرد صحيح وطبيعي ← approved: true, need_polish: false\n"
        "• إذا الرد صحيح لكن جاف/آلي/ممكن يتحسن ← approved: true, need_polish: true, واكتب polished_reply\n"
        "• إذا الرد فيه خطأ واقعي ضار ← approved: false, واكتب polished_reply بالتصحيح الكامل\n\n"
        "⚠️ عند كتابة polished_reply:\n"
        "- حافظ على نفس شخصية الأيجنت ونبرته المحددة في التعليمات أعلاه\n"
        "- اجعل الرد يبدو كأنه من موظف بشري حقيقي — ودود، طبيعي، وفيه لمسة شخصية\n"
        "- لا تكتب رداً جافاً أو رسمياً زائد عن اللزوم\n"
        "- حافظ على كل المعلومات الصحيحة من الرد الأصلي\n"
        "- صحح فقط الأخطاء الواقعية وحسّن الأسلوب البشري\n\n"
        'رد بصيغة JSON فقط:\n'
        '{"approved": true/false, "reason": "سبب التعديل أو الرفض إن وجد", '
        '"violations": ["قائمة المخالفات الواقعية فقط"], '
        '"need_polish": true/false, '
        '"polished_reply": "الرد بعد التحسين البشري الكامل (مطلوب إذا need_polish=true أو approved=false)"}'
    )

    messages = [
        {"role": "system", "content": review_prompt},
        {"role": "user", "content": f"رسالة العميل الحالية:\n{ctx.message}\n\nرد المساعد المطلوب مراجعته:\n{reply}"},
    ]

    t0 = time.monotonic()
    latency = 0
    response = None
    try:
        response = await client.generate(messages=messages, tools=None, temperature=0.1)
        latency = int((time.monotonic() - t0) * 1000)
        parsed_obj = _try_parse_json_object(response.text)
        if parsed_obj is None:
            raise json.JSONDecodeError("Failed to parse JSON object from review model output", response.text, 0)
        verdict = parsed_obj

        is_approved = verdict.get("approved", False)
        need_polish = verdict.get("need_polish", False)
        polished_reply = (verdict.get("polished_reply") or "").strip()
        reason = verdict.get("reason", "")
        violations = verdict.get("violations", [])
        agent_slug = str(getattr(ctx.agent, "template_slug", None) or getattr(ctx.agent, "slug", None) or "")

        # Case 1: Approved, no polish needed — pass through
        if is_approved and not need_polish:
            await _log_review(ctx, "approved", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            return None

        # Case 2: Approved but needs polish — use polished_reply directly (saves an LLM call)
        if is_approved and need_polish and polished_reply:
            logger.info("self_review.polished",
                reason=reason, latency_ms=latency, agent_slug=agent_slug,
            )
            await _log_review(ctx, "polished", reply=polished_reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            return polished_reply

        # Case 3: Rejected — use polished_reply if available, otherwise fall back to _correct_output
        if not is_approved:
            logger.info("self_review.rejected",
                reason=reason, violations=violations, latency_ms=latency, agent_slug=agent_slug,
            )
            if polished_reply:
                # Judge already provided a corrected version — use it directly
                logger.info("self_review.corrected_by_judge",
                    reason=reason, latency_ms=latency, agent_slug=agent_slug,
                )
                await _log_review(ctx, "corrected", reply=polished_reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
                return polished_reply
            else:
                # Fallback: ask the main model to correct (slower path)
                corrected = await _correct_output(ctx, reply, reason, violations)
                if corrected:
                    logger.info("self_review.corrected_by_main_model",
                        reason=reason, latency_ms=latency, agent_slug=agent_slug,
                    )
                    await _log_review(ctx, "corrected", reply=corrected, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
                else:
                    await _log_review(ctx, "rejected", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
                return corrected

        # Case 4: Approved + need_polish but no polished_reply provided — pass through
        await _log_review(ctx, "approved", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
        return None
    except (json.JSONDecodeError, KeyError) as e:
        logger.warning("self_review.parse_failed", error=str(e), text=getattr(response, 'text', '')[:200])
        await _log_review(ctx, "error", reply=reply, model_used=model_name, latency_ms=latency or 0)
        return None
    except Exception as e:
        logger.warning("self_review.failed", error=str(e), model=model_name)
        await _log_review(ctx, "error", reply=reply, model_used=model_name, latency_ms=latency or 0)
        return None


async def _correct_output(
    ctx: PipelineContext, reply: str, reason: str, violations: list[str]
) -> str | None:
    evidence_text = _summarize_evidence(ctx.tool_evidence)
    # Extract agent persona name from system prompt for identity reinforcement
    agent_name = ""
    if ctx.system_prompt:
        import re as _re
        name_match = _re.search(r"Name:\s*(.+)", ctx.system_prompt)
        if name_match:
            agent_name = name_match.group(1).strip()

    persona_reminder = ""
    if agent_name:
        persona_reminder = (
            f"\n\n⚠️ تذكير هام بالهوية: أنت {agent_name}. "
            "يجب أن يبدو ردك كأنه من موظف بشري حقيقي — ودود وطبيعي. "
            "لا تكتب رداً جافاً أو رسمياً أو آلياً. "
            "حافظ على شخصيتك ونبرتك البشرية الدافئة. "
            "استخدم تعبيرات طبيعية وأضف لمسة شخصية."
        )

    correction_msg = (
        f"تم حظر ردك السابق بسبب: {reason}\n"
        f"التفاصيل: {', '.join(violations)}\n"
        f"بيانات الأدوات الفعلية المسترجعة من قاعدة البيانات: {evidence_text}\n"
        "يرجى إعادة الصياغة لتجنب هذه المشكلة تماماً، مع الالتزام ببيانات الأدوات المتوفرة وعدم اختراع أي أسعار أو خدمات أو فروع غير موجودة فيها.\n"
        "لكن يمكنك استخدام البداهة الخدمية العامة مثل: اقتراح الدفع نقداً مع فاتورة، الترحيب، الاعتذار، اقتراح بدائل منطقية عامة."
        f"{persona_reminder}"
    )
    messages = [
        {"role": "system", "content": ctx.system_prompt or "أنت مساعد ذكي."},
        {"role": "user", "content": ctx.message},
        {"role": "assistant", "content": reply},
        {"role": "user", "content": correction_msg},
    ]
    try:
        # Use _raw_llm_call for guardrail corrections (main model, keeps quality)
        return await _raw_llm_call(ctx, messages)
    except Exception:
        logger.exception("output_guardrail_correction_failed")
        return None


async def _correct_validation_error(
    ctx: PipelineContext, reply: str, error_msg: str
) -> str | None:
    schema_desc = (
        "يجب أن يكون الرد عبارة عن كائن JSON صالح يطابق هذا المخطط (schema):\n"
        "{\n"
        '  "reply": "نص الرد الموجه للمستخدم باللغة العربية",\n'
        '  "confidence": 1.0, // قيمة عشرية بين 0.0 و 1.0\n'
        '  "action_taken": "اسم الإجراء المتخذ أو null",\n'
        '  "escalation_needed": false, // قيمة منطقية\n'
        '  "escalation_reason": "سبب التصعيد أو null",\n'
        '  "metadata": {}, // كائن يحتوي على أي بيانات إضافية\n'
        '  "attachments": [] // قائمة المرفقات: [{type: "image", url: "data:...", source: "tool_result", tool: "tool_name"}]\n'
        "}\n"
    )
    correction_msg = (
        f"فشل الرد السابق في مطابقة مخطط البيانات المعتمد بسبب الخطأ التالي:\n"
        f"{error_msg}\n\n"
        f"{schema_desc}\n"
        "يرجى إعادة كتابة الرد بصيغة JSON صالحة ومطابقة تماماً للمخطط أعلاه."
    )
    messages = [
        {"role": "system", "content": ctx.system_prompt or "أنت مساعد ذكي."},
        {"role": "user", "content": ctx.message},
        {"role": "assistant", "content": reply},
        {"role": "user", "content": correction_msg},
    ]
    try:
        return await _raw_llm_call(ctx, messages)
    except Exception:
        logger.exception("output_validation_correction_failed")
        return None


# ── Output risk scrubbing (2026 dual-guardrail gap fix) ──────────────
# Customer replies must never carry provider secrets, credentials, or
# stack traces. Phones are intentionally NOT masked — merchant order
# workflows legitimately surface customer phones.

_SECRET_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("api_key", re.compile(r"\bsk-[A-Za-z0-9]{16,}\b")),
    ("google_key", re.compile(r"\bAIza[0-9A-Za-z_\-]{30,}\b")),
    ("github_token", re.compile(r"\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b")),
    ("slack_token", re.compile(r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b")),
    ("bearer_token", re.compile(r"\bBearer\s+[A-Za-z0-9._\-]{20,}\b", re.IGNORECASE)),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{10,}\b")),
    ("credential_kv", re.compile(
        r"(?i)\b(api[_-]?key|secret|token|password|passwd)\b\s*[:=]\s*['\"]?[A-Za-z0-9._\-]{12,}"
    )),
    ("db_connection_string", re.compile(
        r"\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[^\s:@/]+:[^\s:@/]+@", re.IGNORECASE
    )),
    ("long_hex_secret", re.compile(r"\b[0-9a-f]{40,}\b", re.IGNORECASE)),
]

_TRACEBACK_BLOCK = re.compile(
    r"Traceback \(most recent call last\):(?:.|\n)+", re.IGNORECASE
)

_INTERNAL_NOISE = re.compile(
    r"(?i)\b(?:asyncpg|sqlalchemy|httpx|pydantic)\.(?:exceptions\.)?\w*Error\b[^\n]*"
)


def _scrub_output_risks(text: str) -> tuple[str, list[str]]:
    """Mask provider secrets/credentials and strip stack traces from a
    customer-facing reply. Returns (scrubbed_text, detected_risk_kinds)."""
    if not text:
        return text, []

    detected: list[str] = []
    scrubbed = text
    for kind, pattern in _SECRET_PATTERNS:
        if pattern.search(scrubbed):
            scrubbed = pattern.sub("••••••", scrubbed)
            detected.append(kind)

    if _TRACEBACK_BLOCK.search(scrubbed):
        scrubbed = _TRACEBACK_BLOCK.sub(
            "حصل عطل داخلي لحظي وتم احتواؤه — جرّب تاني بعد لحظات.", scrubbed
        )
        detected.append("traceback")

    if _INTERNAL_NOISE.search(scrubbed):
        scrubbed = _INTERNAL_NOISE.sub("عطل داخلي لحظي", scrubbed)
        detected.append("internal_exception")

    return scrubbed, detected


def _collect_known_tool_names(ctx: PipelineContext) -> set[str]:
    """Collect registered tool names from registry and role configs for reply sanitization."""
    names: set[str] = set()
    try:
        from src.tools.registry import (
            _registry,
            ROLE_TOOLS,
            CORE_TOOL_NAMES,
            ADVANCED_TOOL_NAMES,
            READ_TOOL_NAMES,
            WRITE_TOOL_NAMES,
            get_tool_names_for_role,
        )

        names.update(CORE_TOOL_NAMES)
        names.update(ADVANCED_TOOL_NAMES)
        names.update(READ_TOOL_NAMES)
        names.update(WRITE_TOOL_NAMES)

        try:
            names.update(_registry.get_names())
        except Exception:
            pass

        if isinstance(ROLE_TOOLS, dict):
            for r_tools in ROLE_TOOLS.values():
                if isinstance(r_tools, (list, set, tuple)):
                    names.update(r_tools)

        role = str(
            getattr(ctx.agent, "role", "")
            or getattr(ctx.agent, "template_slug", "")
            or getattr(ctx.agent, "slug", "")
            or ""
        )
        if role:
            try:
                names.update(get_tool_names_for_role(role))
            except Exception:
                pass
    except Exception as exc:
        logger.warning("collect_known_tool_names_failed", error=str(exc))

    if getattr(ctx, "executed_tools", None):
        for item in ctx.executed_tools:
            if isinstance(item, dict) and item.get("tool"):
                names.add(item["tool"])

    return names


async def validate_reply(ctx: PipelineContext) -> PipelineContext:
    # Refresh the DB-backed reply-guard phrase lists (300s TTL). Never raises:
    # a missing table or unreachable DB keeps the code defaults.
    try:
        await _guard.load_guard_config()
    except Exception as exc:  # defence in depth — the loader already swallows
        logger.warning("reply_guard_config_unavailable", error=str(exc))

    reply = ctx.llm_response or ""
    reply = _strip_internal_tags(reply)

    # If no LLM response and a final_reply is already set (e.g., from skills_pipeline error),
    # the raw tool output fallback at skills_pipeline.py:228 can leak "success" claims
    # that never had a real tool behind them. We can't easily re-prompt here because
    # the LLM was bypassed — fall back to a one-shot prompt that asks the main model
    # to call the right tool and respond honestly based on the actual result.
    if not reply and ctx.final_reply:
        pre_gate_reply = ctx.final_reply or ""
        ctx.final_reply = _enforce_honesty_gate(
            pre_gate_reply,
            ctx.executed_tools or [],
            channel=getattr(ctx, "channel", None),
        )
        if not (ctx.final_reply or "").strip():
            # Nothing truthful survived the gate. Rewrite with the model; never
            # send a template in the agent's voice.
            corrected = await _raw_llm_call_with_tools(
                ctx, _build_honesty_correction(ctx, pre_gate_reply)
            )
            corrected = _strip_internal_tags(corrected) if corrected else ""
            if corrected.strip():
                ctx.final_reply = corrected
                return ctx
            ctx.escalation_requested = True
            ctx.escalation_reason = "honesty_claim_no_rewrite"
            ctx.final_reply = None
            ctx.llm_response = ""
            logger.warning(
                "honesty_gate_no_rewrite_escalating",
                agent_id=str(getattr(ctx.agent, "id", "") or ""),
            )
            return ctx
        has_false_success = _has_hallucinated_success_claim(
            ctx.final_reply or "", ctx.executed_tools or []
        )
        has_empty_promise = _has_unsupported_action_promise(
            ctx.final_reply or "", ctx.executed_tools or []
        )
        if has_false_success or has_empty_promise:
            agent_slug = str(
                getattr(ctx.agent, "template_slug", None)
                or getattr(ctx.agent, "slug", None)
                or ""
            )
            executed_names = [
                item.get("tool", "")
                for item in (ctx.executed_tools or [])
                if isinstance(item, dict)
            ]
            logger.warning(
                "hallucination_reprompt_final_reply",
                agent_slug=agent_slug,
                original_reply=(ctx.final_reply or "")[:200],
                executed_tools=executed_names,
                reason="promise" if has_empty_promise else "false_success",
            )
            # Re-prompt the LLM with tools enabled so it can actually call
            # the state-changing tool and verify success.
            correction_messages = (
                _build_promise_correction(ctx, ctx.final_reply or "")
                if has_empty_promise
                else _build_hallucination_correction(ctx, ctx.final_reply or "")
            )
            corrected = await _raw_llm_call_with_tools(ctx, correction_messages)
            if corrected and corrected.strip():
                ctx.final_reply = _strip_internal_tags(corrected)
                ctx.final_reply = scrub_tool_names(ctx.final_reply)
                ctx.final_reply = scrub_ai_identity(ctx.final_reply, channel=ctx.channel)
                logger.info(
                    "hallucination_reprompt_succeeded",
                    agent_slug=agent_slug,
                    new_reply_preview=ctx.final_reply[:200],
                )
                return ctx
            # Re-prompt failed — silent escalation (no lying fallback)
            ctx.escalation_requested = True
            ctx.escalation_reason = "hallucination_reprompt_failed"
            ctx.final_reply = None
            ctx.llm_response = ""
            logger.warning(
                "hallucination_reprompt_failed_escalating",
                agent_slug=agent_slug,
            )
            return ctx
        if ctx.final_reply:
            ctx.final_reply = scrub_tool_names(ctx.final_reply)
            ctx.final_reply = scrub_ai_identity(ctx.final_reply, channel=ctx.channel)
        return ctx

    validated = None
    for attempt in range(MAX_OUTPUT_RETRIES + 1):
        # 1. Guardrail Check
        guardrail_result = None
        for guardrail in OUTPUT_GUARDRAILS:
            result = await guardrail.validate(ctx, reply)
            if not result.allowed:
                guardrail_result = result
                break

        if guardrail_result is None:
            try:
                from src.guardrails.merchant_rules import MerchantRuleGuardrail
                merchant_guardrail = MerchantRuleGuardrail()
                res = await merchant_guardrail.validate(ctx, reply)
                if not res.allowed:
                    guardrail_result = res
            except Exception as e:
                logger.warning("merchant_guardrails_validation_failed", error=str(e))


        if guardrail_result is not None:
            if attempt >= MAX_OUTPUT_RETRIES:
                # Silent Escalation: suppress error message, flag for human takeover
                ctx.escalation_requested = True
                ctx.escalation_reason = f"guardrail_blocked: {guardrail_result.reason}"
                ctx.final_reply = None
                ctx.llm_response = ""
                ctx.early_return = {
                    "status": "GUARDRAIL_BLOCKED",
                    "result": {
                        "reason": guardrail_result.reason,
                        "violations": guardrail_result.violations,
                    },
                }
                logger.warning(
                    "silent_escalation_guardrail",
                    reason=guardrail_result.reason,
                    violations=guardrail_result.violations,
                )
                return ctx

            logger.warning(
                "output_guardrail_retrying", reason=guardrail_result.reason, attempt=attempt + 1
            )
            corrected = await _correct_output(
                ctx, reply, guardrail_result.reason, guardrail_result.violations
            )
            if not corrected:
                # Silent Escalation: correction failed, flag for human takeover
                ctx.escalation_requested = True
                ctx.escalation_reason = f"guardrail_correction_failed: {guardrail_result.reason}"
                ctx.final_reply = None
                ctx.llm_response = ""
                ctx.early_return = {
                    "status": "GUARDRAIL_BLOCKED",
                    "result": {
                        "reason": guardrail_result.reason,
                        "violations": guardrail_result.violations,
                    },
                }
                logger.warning(
                    "silent_escalation_guardrail_correction_failed",
                    reason=guardrail_result.reason,
                )
                return ctx
            reply = _strip_internal_tags(corrected)
            continue

        # 2. Output Contract Validation Check
        try:
            parsed = _try_parse_json_object(reply)
            if parsed is not None:
                response_data = parsed
            else:
                stripped_reply = reply.lstrip()
                if stripped_reply.startswith("{") or "```json" in reply:
                    raise ValueError("Failed to parse JSON from response that resembles JSON format.")
                response_data = {"reply": reply}

            validated = AgentResponse(**response_data)
            ctx.response_contract = validated
            ctx.final_reply = _enforce_honesty_gate(
                validated.reply,
                ctx.executed_tools or [],
                channel=getattr(ctx, "channel", None),
            )
            if not (ctx.final_reply or "").strip():
                # The gate removed everything that was claimed. Rewrite with the
                # model; if it still cannot answer truthfully, fail the turn.
                if attempt < MAX_OUTPUT_RETRIES:
                    corrected = await _raw_llm_call_with_tools(
                        ctx, _build_honesty_correction(ctx, validated.reply)
                    )
                    if corrected and corrected.strip():
                        reply = _strip_internal_tags(corrected)
                        ctx.final_reply = None
                        continue
                ctx.escalation_requested = True
                ctx.escalation_reason = "honesty_claim_no_rewrite"
                ctx.final_reply = None
                ctx.llm_response = ""
                logger.warning(
                    "honesty_gate_no_rewrite_escalating",
                    agent_id=str(getattr(ctx.agent, "id", "") or ""),
                    attempt=attempt,
                )
                return ctx

            # ── Currency grounding: a spoken price must come from a tool result ──
            unsupported_amounts = _unsupported_currency_amounts(
                ctx.final_reply or "", ctx.executed_tools or []
            )
            if unsupported_amounts:
                logger.warning(
                    "price_grounding_reprompt",
                    amounts=unsupported_amounts,
                    attempt=attempt,
                )
                if attempt < MAX_OUTPUT_RETRIES:
                    corrected = await _raw_llm_call_with_tools(
                        ctx,
                        _build_price_correction(
                            ctx, ctx.final_reply or "", unsupported_amounts
                        ),
                    )
                    if corrected and corrected.strip():
                        reply = _strip_internal_tags(corrected)
                        ctx.final_reply = None
                        continue
                # No retry left: keep the truthful sentences, never the invented number.
                scrubbed = _scrub_unsupported_amounts(
                    ctx.final_reply or "", unsupported_amounts
                )
                if scrubbed and scrubbed != (ctx.final_reply or ""):
                    ctx.final_reply = scrubbed
                else:
                    ctx.escalation_requested = True
                    ctx.escalation_reason = "price_grounding_failed"
                    ctx.final_reply = None
                    ctx.llm_response = ""
                    logger.warning(
                        "price_grounding_escalating",
                        amounts=unsupported_amounts,
                    )
                    return ctx

            # ── Anti-hallucination guard (runs BEFORE self-review) ──
            # If the LLM claims a state-changing action succeeded but no
            # such tool was actually executed, re-prompt the LLM with
            # tools enabled so it can actually do the work and verify
            # the tool result before responding. No lying fallback.
            if _has_hallucinated_success_claim(
                ctx.final_reply or "", ctx.executed_tools or []
            ) or _has_unsupported_action_promise(
                ctx.final_reply or "", ctx.executed_tools or []
            ):
                agent_slug = str(
                    getattr(ctx.agent, "template_slug", None)
                    or getattr(ctx.agent, "slug", None)
                    or ""
                )
                executed_names = [
                    item.get("tool", "")
                    for item in (ctx.executed_tools or [])
                    if isinstance(item, dict)
                ]
                logger.warning(
                    "hallucination_reprompt_main",
                    agent_slug=agent_slug,
                    original_reply=(ctx.final_reply or "")[:200],
                    executed_tools=executed_names,
                    attempt=attempt,
                )
                if attempt < MAX_OUTPUT_RETRIES:
                    # Re-prompt: give the LLM another chance to actually
                    # call the tool. Build correction context and reset
                    # reply so the next LLM call uses the correction.
                    correction_messages = (
                        _build_promise_correction(ctx, ctx.final_reply or "")
                        if _has_unsupported_action_promise(
                            ctx.final_reply or "", ctx.executed_tools or []
                        )
                        else _build_hallucination_correction(ctx, ctx.final_reply or "")
                    )
                    corrected = await _raw_llm_call_with_tools(
                        ctx, correction_messages
                    )
                    if corrected and corrected.strip():
                        # Re-run the guard on the new reply; if it's
                        # clean, fall through. If still hallucinated, the
                        # loop will catch it on the next iteration or
                        # we'll hit MAX_OUTPUT_RETRIES and escalate.
                        reply = _strip_internal_tags(corrected)
                        ctx.final_reply = None
                        continue
                    # Re-prompt failed; let the loop's next iteration try
                    # again or fall through to escalation.
                    logger.warning(
                        "hallucination_reprompt_no_text",
                        agent_slug=agent_slug,
                    )
                    continue
                # Out of retries — silent escalation
                ctx.escalation_requested = True
                ctx.escalation_reason = "hallucination_repeated"
                ctx.final_reply = None
                ctx.llm_response = ""
                logger.warning(
                    "hallucination_repeated_escalating",
                    agent_slug=agent_slug,
                    original_reply=ctx.final_reply[:200] if ctx.final_reply else "",
                )
                return ctx
            # Merge LLM-provided attachments on top of auto-populated ones (e.g. landmarkImage)
            if validated.attachments:
                existing = {a.get("url"): a for a in (ctx.response_attachments or []) if a.get("url")}
                for a in validated.attachments:
                    if a.get("url"):
                        existing[a.get("url")] = a
                ctx.response_attachments = list(existing.values())
            logger.info(
                "validate_reply_attachments_final",
                count=len(ctx.response_attachments or []),
                urls=[a.get("url", "")[:120] for a in (ctx.response_attachments or [])],
            )

            # 3. Self-Review quality check (LLM-as-Judge)
            reviewed = await _self_review(ctx, ctx.final_reply or reply)
            if reviewed:
                if attempt >= MAX_OUTPUT_RETRIES:
                    ctx.final_reply = reviewed
                    ctx.llm_response = reviewed
                    break
                reply = _strip_internal_tags(reviewed)
                ctx.final_reply = None
                continue

            logger.info("self_review.approved",
                agent_slug=str(getattr(ctx.agent, "template_slug", None) or getattr(ctx.agent, "slug", None) or ""),
            )
            ctx.llm_response = reply
            break  # Validation + review succeeded!
        except Exception as exc:
            if attempt >= MAX_OUTPUT_RETRIES:
                logger.error("agent_response_validation_failed_final", reply=reply[:150], error=str(exc))
                # Silent Escalation: all validation retries exhausted, flag for human takeover
                ctx.escalation_requested = True
                ctx.escalation_reason = f"validation_exhausted: {str(exc)}"
                ctx.final_reply = None
                ctx.llm_response = ""
                logger.warning(
                    "silent_escalation_validation_exhausted",
                    error=str(exc),
                )
                return ctx

            logger.warning("agent_response_validation_failed_retrying", error=str(exc), attempt=attempt + 1)
            corrected = await _correct_validation_error(ctx, reply, str(exc))
            if not corrected:
                # Silent Escalation: correction failed, flag for human takeover
                ctx.escalation_requested = True
                ctx.escalation_reason = f"validation_correction_failed: {str(exc)}"
                ctx.final_reply = None
                ctx.llm_response = ""
                logger.warning(
                    "silent_escalation_validation_correction_failed",
                    error=str(exc),
                )
                return ctx
            reply = _strip_internal_tags(corrected)

    # Enforce Requirement 8: Single authoritative number in customer reply
    if ctx.final_reply and ctx.executed_tools:
        try:
            from src.services.conflict_detector import extract_live_values_from_tools
            from src.services.single_number_enforcer import enforce_single_authoritative_number
            live_map = extract_live_values_from_tools(ctx.executed_tools)
            if live_map:
                ctx.final_reply = enforce_single_authoritative_number(ctx.final_reply, live_map)
                if ctx.llm_response:
                    ctx.llm_response = enforce_single_authoritative_number(ctx.llm_response, live_map)
        except Exception as enforce_err:
            logger.warning("single_number_enforcer_failed", error=str(enforce_err))

    # 3. Context Metrics
    try:
        metrics = compute_context_metrics(
            system_prompt=ctx.system_prompt,
            messages=ctx.messages,
            tool_context=ctx.tool_context,
            model_name=(ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else None)
            or "deepseek-flash",
            original_history_tokens=getattr(ctx, "original_history_tokens", 0),
            compressed_history_tokens=getattr(ctx, "compressed_history_tokens", 0),
        )
        ctx.context_metrics = metrics
        logger.debug(
            "context_metrics_computed",
            total_tokens=metrics.total_tokens,
            utilization=metrics.utilization_pct,
        )
    except Exception as e:
        logger.warning("context_metrics_failed", error=str(e))

    # Final safety: extract any image URLs to response_attachments and strip raw links from final_reply
    try:
        from src.pipeline.hooks import AttachmentHook
        AttachmentHook()._extract_and_strip_reply_images(ctx, "")
    except Exception as hook_err:
        logger.warning("validate_reply_final_attachment_strip_failed", error=str(hook_err))

    # Anti-AI slop: strip markdown asterisks, robotic bullets, and marketing emojis from final customer reply
    if ctx.final_reply:
        txt = _enforce_honesty_gate(
            ctx.final_reply,
            ctx.executed_tools or [],
            channel=getattr(ctx, "channel", None),
        )

        # Policy Engine check: if an action was blocked by policy, explain clearly
        try:
            for item in (ctx.executed_tools or []):
                if isinstance(item, dict) and item.get("status") == "blocked_by_policy":
                    err_msg = item.get("error", "مخالفة لقواعد وسياسات المتجر")
                    txt = f"تم إيقاف الإجراء بناءً على سياسات المتجر: {err_msg}"
                    break
        except Exception:
            pass

        txt = re.sub(r"\*\*([^*]+)\*\*", r"\1", txt)
        txt = re.sub(r"(?<!\w)\*([^*]+)\*(?!\w)", r"\1", txt)
        txt = re.sub(r"^\s*[-*•]\s+", "", txt, flags=re.MULTILINE)
        txt = re.sub(r"[💰👇🛍️✨🔥🚀🎯🛒📦]", "", txt)

        # 2026 output-risk scrub: secrets, credentials, and stack traces must
        # never reach the customer (dual-guardrail review gap fix).
        txt, scrubbed_risks = _scrub_output_risks(txt)
        if scrubbed_risks:
            logger.warning("output_risks_scrubbed", risks=scrubbed_risks)

        # AGENT-FIX-0c: Prevent tool names and technical identifiers from leaking in merchant/customer replies
        try:
            from src.pipeline.reply_sanitizer import scrub_tool_names

            known_tools = _collect_known_tool_names(ctx)
            txt, scrubbed_tools = scrub_tool_names(
                txt,
                known_tools,
                channel=getattr(ctx, "channel", None),
            )
            if scrubbed_tools:
                logger.info("reply_tool_names_scrubbed", names=scrubbed_tools)
        except Exception as scrub_err:
            logger.warning("reply_tool_names_scrub_failed", error=str(scrub_err))

        # Identity net: a customer must never read an AI self-description.
        try:
            from src.pipeline.identity_sanitizer import (
                is_customer_channel,
                scrub_ai_identity,
                scrub_internal_errors,
                strip_self_reports,
            )

            if is_customer_channel(getattr(ctx, "channel", None)):
                txt, identity_hits = scrub_ai_identity(txt)
                if identity_hits:
                    logger.info("identity_tells_scrubbed", hits=identity_hits)
                txt, had_internal_error = scrub_internal_errors(txt)
                if had_internal_error:
                    logger.warning("internal_error_reply_scrubbed")
                txt, self_report_hits = strip_self_reports(txt)
                if self_report_hits:
                    logger.info("self_reports_stripped", hits=self_report_hits)
                    if not txt.strip():
                        # The whole reply was an internal status report. A fixed
                        # reassurance line is still a template — mark it so the
                        # API turns this turn into an honest error.
                        ctx.reply_source = "template"
                        txt = "تمام يا فندم، فريقنا هيتابع مع حضرتك في الموضوع ده."
        except Exception as identity_err:
            logger.warning("identity_scrub_failed", error=str(identity_err))

        # Action-report net: a customer must never read a third-person account of
        # what the agent did («تم الرد على العميلة وتوضيح بيانات الكابتن…»).
        try:
            from src.pipeline.action_narration import (
                is_customer_channel as _is_customer_channel,
                narration_fallback,
                strip_action_narration,
            )

            if _is_customer_channel(getattr(ctx, "channel", None)):
                txt, narration_hits = strip_action_narration(txt)
                if narration_hits:
                    logger.warning(
                        "action_narration_stripped",
                        hits=[hit[:120] for hit in narration_hits[:3]],
                    )
                    if not txt.strip():
                        ctx.reply_source = "template"
                        txt = narration_fallback(ctx.executed_tools or [])
        except Exception as narration_err:
            logger.warning("action_narration_guard_failed", error=str(narration_err))

        ctx.final_reply = txt.strip()

    if ctx.escalation_requested:
        ctx.final_reply = None
        ctx.llm_response = ""

    return ctx
