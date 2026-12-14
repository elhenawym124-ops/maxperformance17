from __future__ import annotations

import asyncio
import functools
import json
import re
import time
from pathlib import Path
from typing import Any

import structlog
import yaml

from src.contracts.response_schema import AgentResponse
from src.guardrails.output import OUTPUT_GUARDRAILS
from src.llm.client import LLMClient
from src.observability.context_metrics import compute_context_metrics
from src.pipeline.context import PipelineContext

logger = structlog.get_logger(__name__)

MAX_OUTPUT_RETRIES = 1
REVIEW_MODEL_PRIORITY = ["deepseek-flash", "gemini-2.5-flash", "gpt-5.4-nano"]
_JUDGE_PROFILES_PATH = Path(__file__).resolve().parents[2] / "agents" / "judge_profiles.yaml"

# Protocol-level tag and markdown cleanup (Deterministic Perimeter).
_THOUGHT_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"<thought\b[^>]*>.*?</thought>", re.IGNORECASE | re.DOTALL),
    re.compile(r"</?thought\b[^>]*>", re.IGNORECASE),
    re.compile(r"<think\b[^>]*>.*?</think>", re.IGNORECASE | re.DOTALL),
    re.compile(r"</?think\b[^>]*>", re.IGNORECASE),
    re.compile(r"<antThinking\b[^>]*>.*?</antThinking>", re.IGNORECASE | re.DOTALL),
    re.compile(r"</?antThinking\b[^>]*>", re.IGNORECASE),
    re.compile(r"<function\b[^>]*>.*?</function>", re.IGNORECASE | re.DOTALL),
    re.compile(r"</?function\b[^>]*>", re.IGNORECASE),
)

# Security Perimeter: secrets, credentials, and stack traces must never reach customers.
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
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
_TRACEBACK_BLOCK = re.compile(r"Traceback \(most recent call last\):(?:.|\n)+", re.IGNORECASE)
_INTERNAL_NOISE = re.compile(
    r"(?i)\b(?:asyncpg|sqlalchemy|httpx|pydantic)\.(?:exceptions\.)?\w*Error\b[^\n]*"
)
_BOLD_MD_RE = re.compile(r"\*\*([^*]+)\*\*")
_ITALIC_MD_RE = re.compile(r"(?<!\w)\*([^*]+)\*(?!\w)")
_BULLET_MD_RE = re.compile(r"^\s*[-*•]\s+", re.MULTILINE)
_SLOP_EMOJI_RE = re.compile(r"[💰👇🛍️✨🔥🚀🎯🛒📦]")


@functools.lru_cache(maxsize=1)
def _load_judge_profiles() -> dict[str, dict[str, str]]:
    """Load declarative domain judge profiles from YAML."""
    if _JUDGE_PROFILES_PATH.exists():
        try:
            with open(_JUDGE_PROFILES_PATH, encoding="utf-8") as fh:
                parsed = yaml.safe_load(fh) or {}
            profiles = parsed.get("profiles") or {}
            if isinstance(profiles, dict) and profiles:
                return profiles
        except Exception as exc:
            logger.warning("judge_profiles_yaml_load_failed", error=str(exc))
    return {
        "merchant_ops": {
            "title": "General Operations",
            "harmful": "- Claiming actions succeeded without matching tool success in Tool Execution Ledger.",
            "permitted": "- Helpful, grounded, natural communication following agent instructions.",
        }
    }


JUDGE_PROFILES: dict[str, dict[str, str]] = _load_judge_profiles()


def _try_parse_json_object(text: str) -> dict[str, Any] | None:
    """Extract a JSON object from raw text or a fenced JSON block."""
    if not text:
        return None
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except (json.JSONDecodeError, TypeError, ValueError):
        pass
    stripped = text.strip()
    if "```" in stripped:
        parts = stripped.split("```")
        for chunk in parts[1::2]:
            candidate = chunk.strip()
            if candidate.lower().startswith("json"):
                candidate = candidate[4:].strip()
            try:
                obj = json.loads(candidate)
                if isinstance(obj, dict):
                    return obj
            except (json.JSONDecodeError, TypeError, ValueError):
                continue
    start = stripped.find("{")
    end = stripped.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            obj = json.loads(stripped[start : end + 1])
            return obj if isinstance(obj, dict) else None
        except (json.JSONDecodeError, TypeError, ValueError):
            pass
    return None


def _unwrap_llm_client(client: Any) -> Any:
    if hasattr(client, "_llm_client") and getattr(client, "_llm_client", None) is not None:
        return client._llm_client
    return client


async def _raw_llm_call(ctx: PipelineContext, messages: list[dict[str, Any]]) -> str:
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


async def _raw_llm_call_with_tools(ctx: PipelineContext, messages: list[dict[str, Any]]) -> str:
    """LLM call with tools enabled for grounded re-prompting when tool execution is required."""
    from src.pipeline.stages.skills_pipeline import (
        _build_skill_tool_dicts,
        _execute_one_tool,
        _filter_skills_for_agent,
    )
    from src.skills.registry import get_skill_registry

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

    registry = get_skill_registry()
    skills = _filter_skills_for_agent(ctx, registry)
    tool_dicts = _build_skill_tool_dicts(skills, ctx) if skills else None

    response = await client.generate(messages=messages, tools=tool_dicts, temperature=0.2)
    if not response.tool_calls:
        return response.text or ""

    executed = list(await asyncio.gather(*[_execute_one_tool(ctx, registry, tc) for tc in response.tool_calls]))
    ctx.executed_tools = (ctx.executed_tools or []) + executed

    followup = list(messages) + [
        {"role": "assistant", "content": response.text or "", "tool_calls": response.tool_calls},
    ]
    for idx, (tc, item) in enumerate(zip(response.tool_calls, executed)):
        tc_id = (tc.get("id") if isinstance(tc, dict) else None) or item.get("tool_call_id") or f"retry_call_{idx}"
        followup.append(
            {
                "role": "tool",
                "tool_call_id": str(tc_id),
                "content": json.dumps(item.get("result", {}), ensure_ascii=False, default=str)[:2000],
            }
        )
    final = await client.generate(messages=followup, tools=None, temperature=0.2)
    return final.text or ""


def _strip_internal_tags(text: str) -> str:
    """Strip model reasoning/protocol tags (`<thought>`, `<think>`, `<antThinking>`, `<function>`)."""
    if not text:
        return ""
    cleaned = text
    for pat in _THOUGHT_PATTERNS:
        cleaned = pat.sub("", cleaned)
    return cleaned.strip()


async def _get_flash_review_client(ctx: PipelineContext) -> tuple[LLMClient | None, str]:
    from src.llm.model_manager import model_manager

    agent_config = ctx.agent.config if ctx.agent and hasattr(ctx.agent, "config") else {}
    preferred = agent_config.get("reviewModel") if isinstance(agent_config, dict) else None

    global_review_model = None
    try:
        global_config = await model_manager.get_global_ui_config()
        global_review_model = (global_config or {}).get("settings", {}).get("reviewModel")
    except Exception:
        pass

    models_to_try: list[str] = []
    for candidate in [preferred, global_review_model, *REVIEW_MODEL_PRIORITY]:
        if candidate and candidate not in models_to_try:
            models_to_try.append(candidate)

    for model_name in models_to_try:
        try:
            routing = await model_manager.get_next_key(model_name, ctx.company_id)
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
        except Exception:
            continue

    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if client:
        return client, getattr(client, "model", REVIEW_MODEL_PRIORITY[-1])

    try:
        agent_model = ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash"
        routing = await model_manager.get_next_key(agent_model, ctx.company_id)
        return (
            LLMClient(
                provider=routing.provider,
                model=routing.model,
                api_key=routing.api_key,
                base_url=routing.base_url,
            ),
            routing.model,
        )
    except Exception:
        return None, ""


def _summarize_tool_ledger(executed_tools: list[dict[str, Any]] | None) -> str:
    """Deterministic ledger of actually executed tools and their statuses."""
    if not executed_tools:
        return "(none — zero tools executed in this turn)"
    rows: list[dict[str, Any]] = []
    for item in executed_tools[:12]:
        if not isinstance(item, dict):
            continue
        entry: dict[str, Any] = {
            "tool": item.get("tool") or item.get("name") or "unknown",
            "status": item.get("status", "unknown"),
        }
        if item.get("error"):
            entry["error"] = str(item["error"])[:300]
        rows.append(entry)
    return json.dumps(rows, ensure_ascii=False) if rows else "(none)"


def _summarize_evidence(evidence: list[dict[str, Any]]) -> str:
    if not evidence:
        return "(no tool evidence)"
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
    parts: list[str] = []
    template_slug = (
        str(getattr(ctx.agent, "template_slug", None) or getattr(ctx.agent, "slug", None) or "unknown")
        if ctx.agent
        else "unknown"
    )
    parts.append(f"Agent slug: {template_slug}")
    if ctx.channel:
        parts.append(f"Channel: {ctx.channel}")
    sys_prompt = ctx.system_prompt or ""
    if sys_prompt:
        prompt_summary = sys_prompt[:2000]
        if len(sys_prompt) > 2000:
            prompt_summary += "\n... (truncated)"
        parts.append(f"Agent instructions:\n{prompt_summary}")
    else:
        parts.append("Agent instructions: (not provided)")
    return "\n".join(parts)


def _extract_conversation_context(ctx: PipelineContext, max_turns: int = 5) -> str:
    if not ctx.messages:
        return "(no prior conversation history)"
    recent = ctx.messages[-(max_turns * 2) :] if len(ctx.messages) > max_turns * 2 else ctx.messages
    lines = []
    for msg in recent:
        role = msg.get("role", "unknown")
        content = msg.get("content", "")
        if isinstance(content, list):
            content = " ".join(
                part.get("text", "[attachment]") if isinstance(part, dict) else str(part)
                for part in content
            )
        content = str(content)[:400]
        if role == "user":
            lines.append(f"User: {content}")
        elif role == "assistant":
            lines.append(f"Assistant: {content}")
        elif role == "tool":
            lines.append(f"Tool: {content[:200]}")
    return "\n".join(lines) if lines else "(no prior conversation history)"


async def _log_review(
    ctx: PipelineContext,
    status: str,
    *,
    reply: str = "",
    model_used: str = "",
    latency_ms: int = 0,
    verdict: dict[str, Any] | None = None,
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


def _resolve_judge_profile(ctx: PipelineContext) -> tuple[str, dict[str, str]]:
    """Resolve role-specific declarative judge profile from Role Registry + YAML."""
    profiles = _load_judge_profiles()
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

    fallback = profiles.get("merchant_ops") or next(iter(profiles.values()))
    return profile_key, profiles.get(profile_key, fallback)


async def _self_review(ctx: PipelineContext, reply: str) -> str | None:
    """Domain- and language-agnostic LLM-as-Judge backed by the deterministic Tool Execution Ledger."""
    try:
        from sqlalchemy import select as _select
        from src.db import session as _db_session_module
        from src.db.models.provider import GlobalAiConfig as _G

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

    agent_identity = _extract_agent_identity(ctx)
    _profile_key, profile_data = _resolve_judge_profile(ctx)
    conversation_context = _extract_conversation_context(ctx, max_turns=5)

    rules_text = "(no active merchant rules)"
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

    ledger_text = _summarize_tool_ledger(ctx.executed_tools)
    evidence_text = _summarize_evidence(ctx.tool_evidence)

    review_prompt = (
        "You are a domain-agnostic quality, honesty, and grounding judge for an AI assistant.\n"
        "Evaluate the candidate reply against the Agent Instructions, the Deterministic Tool Execution Ledger, "
        "Tool Evidence, and Active Rules.\n\n"
        f"## Agent Identity & Instructions\n{agent_identity}\n\n"
        f"## Domain Judging Profile ({profile_data.get('title', 'General')})\n"
        f"Harmful hallucinations (MUST reject & correct):\n{profile_data.get('harmful', '')}\n"
        f"Permitted helpful behavior (keep natural):\n{profile_data.get('permitted', '')}\n\n"
        f"## Deterministic Tool Execution Ledger (Source of Truth for Actions)\n{ledger_text}\n\n"
        f"## Tool Evidence (Source of Truth for Facts/Prices/Rates)\n{evidence_text}\n\n"
        f"## Active Merchant/Tenant Rules\n{rules_text}\n\n"
        f"## Recent Conversation Context\n{conversation_context}\n\n"
        "## Universal Grounding & Honesty Checks\n"
        "1. Action Honesty: Reject any claim that an order/booking/HR request/schedule/new tool/audit/escalation "
        "succeeded unless a matching tool with `status: \"success\"` appears in the Tool Execution Ledger. "
        "If a tool has `status: \"awaiting_approval\"`, the reply must state it is pending approval (never executed, never failed).\n"
        "2. No Empty Escalation Promises: Reject promises to notify management/team unless an escalation/handoff tool ran.\n"
        "3. Authoritative Single Truth: When Tool Evidence provides live numbers (prices, shipping, rates), "
        "reject contradictory or dual numbers.\n"
        "4. Persona, Identity & Direct Address: On customer channels, never self-describe as an AI/chatbot/language model, "
        "never narrate the interaction in the third person (e.g. 'The customer was replied to'), and match the customer's "
        "language, dialect, and persona from Agent Instructions.\n"
        "5. Merchant Rules: Never violate Active Merchant/Tenant Rules.\n\n"
        "Return ONLY valid JSON:\n"
        '{"approved": true/false, "reason": "short reason", "violations": ["..."], '
        '"need_polish": true/false, '
        '"polished_reply": "complete corrected reply in the customer\'s language/dialect (required if approved=false or need_polish=true)"}'
    )

    messages = [
        {"role": "system", "content": review_prompt},
        {
            "role": "user",
            "content": f"Current user message:\n{ctx.message}\n\nCandidate assistant reply:\n{reply}",
        },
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

        if is_approved and not need_polish:
            await _log_review(ctx, "approved", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            return None

        if is_approved and need_polish and polished_reply:
            logger.info("self_review.polished", reason=reason, latency_ms=latency, agent_slug=agent_slug)
            await _log_review(ctx, "polished", reply=polished_reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            return polished_reply

        if not is_approved:
            logger.info("self_review.rejected", reason=reason, violations=violations, latency_ms=latency, agent_slug=agent_slug)
            if polished_reply:
                await _log_review(ctx, "corrected", reply=polished_reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
                return polished_reply
            corrected = await _correct_output(ctx, reply, reason, violations)
            if corrected:
                await _log_review(ctx, "corrected", reply=corrected, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            else:
                await _log_review(ctx, "rejected", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
            return corrected

        await _log_review(ctx, "approved", reply=reply, original_reply=reply, model_used=model_name, latency_ms=latency, verdict=verdict)
        return None
    except (json.JSONDecodeError, KeyError) as e:
        logger.warning("self_review.parse_failed", error=str(e), text=getattr(response, "text", "")[:200])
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
    ledger_text = _summarize_tool_ledger(ctx.executed_tools)
    correction_msg = (
        f"Your previous reply was blocked: {reason}\n"
        f"Violations: {', '.join(str(v) for v in violations)}\n"
        f"Executed Tool Ledger: {ledger_text}\n"
        f"Verified Tool Evidence: {evidence_text}\n"
        "Rewrite the reply in the user's language and dialect following your agent persona, "
        "grounded strictly in the verified ledger and evidence without inventing facts or unexecuted actions."
    )
    messages = [
        {"role": "system", "content": ctx.system_prompt or "You are a helpful business assistant."},
        {"role": "user", "content": ctx.message},
        {"role": "assistant", "content": reply},
        {"role": "user", "content": correction_msg},
    ]
    try:
        return await _raw_llm_call(ctx, messages)
    except Exception:
        logger.exception("output_guardrail_correction_failed")
        return None


async def _correct_validation_error(
    ctx: PipelineContext, reply: str, error_msg: str
) -> str | None:
    correction_msg = (
        f"Your previous response failed schema validation: {error_msg}\n\n"
        "Return a valid JSON object matching:\n"
        '{"reply": "<reply in user language>", "confidence": 1.0, "action_taken": null, '
        '"escalation_needed": false, "escalation_reason": null, "metadata": {}, "attachments": []}'
    )
    messages = [
        {"role": "system", "content": ctx.system_prompt or "You are a helpful business assistant."},
        {"role": "user", "content": ctx.message},
        {"role": "assistant", "content": reply},
        {"role": "user", "content": correction_msg},
    ]
    try:
        return await _raw_llm_call(ctx, messages)
    except Exception:
        logger.exception("output_validation_correction_failed")
        return None


def _scrub_output_risks(text: str) -> tuple[str, list[str]]:
    """Security Perimeter: mask provider secrets/credentials and strip stack traces."""
    if not text:
        return text, []

    detected: list[str] = []
    scrubbed = text
    for kind, pattern in _SECRET_PATTERNS:
        if pattern.search(scrubbed):
            scrubbed = pattern.sub("••••••", scrubbed)
            detected.append(kind)

    if _TRACEBACK_BLOCK.search(scrubbed):
        scrubbed = _TRACEBACK_BLOCK.sub("[temporary internal error]", scrubbed)
        detected.append("traceback")

    if _INTERNAL_NOISE.search(scrubbed):
        scrubbed = _INTERNAL_NOISE.sub("[temporary internal error]", scrubbed)
        detected.append("internal_exception")

    return scrubbed, detected


def _collect_known_tool_names(ctx: PipelineContext) -> set[str]:
    """Collect registered tool names for protocol-level identifier scrubbing."""
    names: set[str] = set()
    try:
        from src.tools.registry import (
            ADVANCED_TOOL_NAMES,
            CORE_TOOL_NAMES,
            READ_TOOL_NAMES,
            ROLE_TOOLS,
            WRITE_TOOL_NAMES,
            _registry,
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


def _sanitize_final_text(ctx: PipelineContext, raw_text: str) -> str:
    """Apply protocol formatting cleanup, secret scrubbing, and tool-name sanitization."""
    txt = _strip_internal_tags(raw_text)
    txt = _BOLD_MD_RE.sub(r"\1", txt)
    txt = _ITALIC_MD_RE.sub(r"\1", txt)
    txt = _BULLET_MD_RE.sub("", txt)
    txt = _SLOP_EMOJI_RE.sub("", txt)

    txt, scrubbed_risks = _scrub_output_risks(txt)
    if scrubbed_risks:
        logger.warning("output_risks_scrubbed", risks=scrubbed_risks)

    try:
        from src.pipeline.reply_sanitizer import scrub_tool_names

        known_tools = _collect_known_tool_names(ctx)
        txt, scrubbed_tools = scrub_tool_names(txt, known_tools)
        if scrubbed_tools:
            logger.info("reply_tool_names_scrubbed", names=scrubbed_tools)
    except Exception as scrub_err:
        logger.warning("reply_tool_names_scrub_failed", error=str(scrub_err))

    return txt.strip()


async def validate_reply(ctx: PipelineContext) -> PipelineContext:
    reply = _strip_internal_tags(ctx.llm_response or "")

    if not reply and ctx.final_reply:
        ctx.final_reply = _sanitize_final_text(ctx, ctx.final_reply)
        if ctx.escalation_requested:
            ctx.final_reply = None
            ctx.llm_response = ""
        return ctx

    for attempt in range(MAX_OUTPUT_RETRIES + 1):
        # 1. Output Guardrail Check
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

            logger.warning("output_guardrail_retrying", reason=guardrail_result.reason, attempt=attempt + 1)
            corrected = await _correct_output(ctx, reply, guardrail_result.reason, guardrail_result.violations)
            if not corrected:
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
                return ctx
            reply = _strip_internal_tags(corrected)
            continue

        # 2. Output Contract Validation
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
            ctx.final_reply = validated.reply

            if validated.attachments:
                existing = {a.get("url"): a for a in (ctx.response_attachments or []) if a.get("url")}
                for a in validated.attachments:
                    if a.get("url"):
                        existing[a.get("url")] = a
                ctx.response_attachments = list(existing.values())

            # 3. Tool-Ledger-Grounded Self-Review (LLM-as-Judge)
            reviewed = await _self_review(ctx, ctx.final_reply or reply)
            if reviewed:
                if attempt >= MAX_OUTPUT_RETRIES:
                    ctx.final_reply = reviewed
                    ctx.llm_response = reviewed
                    break
                reply = _strip_internal_tags(reviewed)
                ctx.final_reply = None
                continue

            logger.info(
                "self_review.approved",
                agent_slug=str(getattr(ctx.agent, "template_slug", None) or getattr(ctx.agent, "slug", None) or ""),
            )
            ctx.llm_response = reply
            break
        except Exception as exc:
            if attempt >= MAX_OUTPUT_RETRIES:
                logger.error("agent_response_validation_failed_final", reply=reply[:150], error=str(exc))
                ctx.escalation_requested = True
                ctx.escalation_reason = f"validation_exhausted: {str(exc)}"
                ctx.final_reply = None
                ctx.llm_response = ""
                return ctx

            logger.warning("agent_response_validation_failed_retrying", error=str(exc), attempt=attempt + 1)
            corrected = await _correct_validation_error(ctx, reply, str(exc))
            if not corrected:
                ctx.escalation_requested = True
                ctx.escalation_reason = f"validation_correction_failed: {str(exc)}"
                ctx.final_reply = None
                ctx.llm_response = ""
                return ctx
            reply = _strip_internal_tags(corrected)

    # Context Metrics
    try:
        metrics = compute_context_metrics(
            system_prompt=ctx.system_prompt,
            messages=ctx.messages,
            tool_context=ctx.tool_context,
            model_name=(ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else None) or "deepseek-flash",
            original_history_tokens=getattr(ctx, "original_history_tokens", 0),
            compressed_history_tokens=getattr(ctx, "compressed_history_tokens", 0),
        )
        ctx.context_metrics = metrics
    except Exception as e:
        logger.warning("context_metrics_failed", error=str(e))

    # Protocol-level image URL extraction & stripping
    try:
        from src.pipeline.hooks import AttachmentHook

        AttachmentHook()._extract_and_strip_reply_images(ctx, "")
    except Exception as hook_err:
        logger.warning("validate_reply_final_attachment_strip_failed", error=str(hook_err))

    if ctx.final_reply:
        ctx.final_reply = _sanitize_final_text(ctx, ctx.final_reply)

    if ctx.escalation_requested:
        ctx.final_reply = None
        ctx.llm_response = ""

    return ctx
