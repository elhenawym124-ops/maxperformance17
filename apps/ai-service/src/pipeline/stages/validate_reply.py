from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import structlog

from src.contracts.response_schema import AgentResponse
from src.guardrails.base import GuardrailResult
from src.guardrails.output import OUTPUT_GUARDRAILS
from src.llm.client import LLMClient
from src.observability.context_metrics import compute_context_metrics
from src.pipeline.context import PipelineContext

logger = structlog.get_logger(__name__)

MAX_OUTPUT_RETRIES = 1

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
# Structural scratchpad prefix: leading warning marker + horizontal rule divider (language-agnostic).
_SCRATCHPAD_WARNING_PREFIX_RE = re.compile(
    r"^\s*⚠\ufe0f?.*?(?:(?:\r?\n|\s)---+(?:\r?\n|\s))+",
    re.DOTALL,
)
_QUOTED_REVISION_LINE_RE = re.compile(r"^[^\n:]{0,60}:\s*(?:>|&gt;)\s*", re.DOTALL)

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
            company_id=ctx.company_id,
            key_id=routing.key_id,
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
            company_id=ctx.company_id,
            key_id=routing.key_id,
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


_CJK_RE = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+")
_ARABIC_RE = re.compile(r"[\u0621-\u064a]")
# Corrupted glued Latin+Arabic tokens emitted by some models (e.g. "Bكسل", "Aleksية", "تAleksية"),
# deliberately excluding valid Arabic prefixes (و/ب/ل/ف/ك) before Latin acronyms/brands like "وGPS" or "وYouTube".
_GARBLED_MIX_RE = re.compile(
    r"(?<![A-Za-z0-9_/:.-])(?:[A-Za-z]{1,2}[\u0621-\u064a]{2,}|[A-Za-z]{2,}[\u0621-\u064a]{1,}|[\u0621-\u064a]{1,}[A-Za-z]{2,}[\u0621-\u064a]+)"
)
_CODE_OR_URL_RE = re.compile(r"`[^`]*`|https?://\S+")


def _line_has_garbled_arabic(line: str, known: str) -> bool:
    if "\ufffd" in line:
        return True
    scrubbed = _CODE_OR_URL_RE.sub(" ", line)
    for word in _CJK_RE.findall(scrubbed):
        if word not in known:
            return True
    for tok in _GARBLED_MIX_RE.findall(scrubbed):
        if tok not in known:
            return True
    return False


async def _replace_stray_cjk(ctx: PipelineContext, reply: str) -> str:
    """Some models drop CJK words, U+FFFD replacement chars, or glued Latin+Arabic glitches into Arabic lines. Rewrite only those lines."""
    if not _ARABIC_RE.search(reply):
        return reply
    has_candidate = (
        "\ufffd" in reply
        or bool(_CJK_RE.search(reply))
        or bool(_GARBLED_MIX_RE.search(_CODE_OR_URL_RE.sub(" ", reply)))
    )
    if not has_candidate:
        return reply
    known = f"{ctx.message}{json.dumps(ctx.tool_evidence, ensure_ascii=False, default=str)}"

    lines = reply.split("\n")
    stray = [i for i, line in enumerate(lines) if _line_has_garbled_arabic(line, known)]
    if not stray:
        return reply
    fixed: list[str] = []
    try:
        fixed = (await _raw_llm_call(ctx, [
            {"role": "system", "content": (
                "Each line below contains corrupted characters, stray Chinese/Japanese words, or garbled Latin letters "
                "glued inside an Arabic word by mistake. Return the same lines, in the same order and language, "
                "fixing only those garbled words to clean Arabic. Change nothing else and add nothing."
            )},
            {"role": "user", "content": "\n".join(lines[i] for i in stray)},
        ])).strip().split("\n")
    except Exception as exc:
        logger.warning("stray_cjk_rewrite_failed", error=str(exc)[:200])
    if len(fixed) != len(stray) or any(_line_has_garbled_arabic(line, known) for line in fixed):
        fixed = [
            re.sub(r" {2,}", " ", _CJK_RE.sub("", lines[i]).replace("\ufffd", ""))
            for i in stray
        ]
    for i, line in zip(stray, fixed):
        lines[i] = line
    return "\n".join(lines)


def _strip_internal_tags(text: str) -> str:
    """Strip model reasoning/protocol tags (`<thought>`, `<think>`, `<antThinking>`, `<function>`) and stray U+FFFD chars."""
    if not text:
        return ""
    cleaned = text.replace("\ufffd", "")
    for pat in _THOUGHT_PATTERNS:
        cleaned = pat.sub("", cleaned)
    # Strip warning-prefixed internal scratchpad separated by `---` (language-agnostic).
    if _SCRATCHPAD_WARNING_PREFIX_RE.match(cleaned):
        cleaned = _SCRATCHPAD_WARNING_PREFIX_RE.sub("", cleaned, count=1)
        cleaned = _QUOTED_REVISION_LINE_RE.sub("", cleaned, count=1)
    return cleaned.strip()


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


def _sanitize_final_text(ctx: PipelineContext, raw_text: str, *, log: bool = True) -> str:
    """Apply protocol formatting cleanup, secret scrubbing, and tool-name sanitization."""
    txt = _strip_internal_tags(raw_text)
    txt = _BOLD_MD_RE.sub(r"\1", txt)
    txt = _ITALIC_MD_RE.sub(r"\1", txt)
    txt = _BULLET_MD_RE.sub("", txt)
    txt = _SLOP_EMOJI_RE.sub("", txt)

    txt, scrubbed_risks = _scrub_output_risks(txt)
    if scrubbed_risks and log:
        logger.warning("output_risks_scrubbed", risks=scrubbed_risks)

    try:
        from src.pipeline.reply_sanitizer import scrub_tool_names

        known_tools = _collect_known_tool_names(ctx)
        txt, scrubbed_tools = scrub_tool_names(txt, known_tools)
        if scrubbed_tools and log:
            logger.info("reply_tool_names_scrubbed", names=scrubbed_tools)
    except Exception as scrub_err:
        logger.warning("reply_tool_names_scrub_failed", error=str(scrub_err))

    return txt.strip()


async def _finalize_platform_updates(ctx: PipelineContext) -> None:
    """Append guaranteed platform-support updates AFTER validation and only mark notified on delivery.

    Running this inside ``skills_pipeline`` caused ``validate_reply`` to
    overwrite ``ctx.final_reply`` from ``ctx.llm_response`` (silently erasing
    the appended footer while ``notified_merchant_at`` was already stamped).
    """
    update_ids = list(getattr(ctx, "pending_platform_update_ids", None) or [])
    if not update_ids or not (ctx.final_reply or "").strip() or getattr(ctx, "escalation_requested", False):
        return
    try:
        from src.services.platform_escalation_service import (
            ensure_updates_mentioned_in_reply,
            mark_updates_notified,
        )

        pending_updates = list(getattr(ctx, "pending_platform_updates", None) or [])
        if pending_updates:
            ctx.final_reply = ensure_updates_mentioned_in_reply(ctx.final_reply or "", pending_updates)
        await mark_updates_notified(ctx.session, update_ids)
        ctx.pending_platform_update_ids = []
        ctx.pending_platform_updates = []
    except Exception as notify_err:
        logger.warning("platform_updates_mark_notified_failed", error=str(notify_err))


async def validate_reply(ctx: PipelineContext) -> PipelineContext:
    """Fast, deterministic output validation & security perimeter.

    Quality auditing runs asynchronously out-of-band via
    `src.services.conversation_auditor` (zero inline LLM latency on live users).
    """
    reply = _strip_internal_tags(ctx.llm_response or "")

    if not reply and ctx.final_reply:
        ctx.final_reply = _sanitize_final_text(ctx, ctx.final_reply)
        if ctx.escalation_requested:
            ctx.final_reply = None
            ctx.llm_response = ""
        else:
            await _finalize_platform_updates(ctx)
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

        if guardrail_result is None and attempt < MAX_OUTPUT_RETRIES and ctx.is_customer_channel and not ctx.dry_run:
            try:
                from src.pipeline.customer_reply_guards import evaluate_customer_reply_guards

                guard_violations = evaluate_customer_reply_guards(ctx, reply)
                if guard_violations:
                    guardrail_result = GuardrailResult(
                        allowed=False,
                        reason="Customer reply quality guard triggered",
                        violations=guard_violations,
                    )
            except Exception as guard_err:
                logger.warning("customer_reply_guards_failed", error=str(guard_err))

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
        ctx.final_reply = _sanitize_final_text(ctx, await _replace_stray_cjk(ctx, ctx.final_reply))

        from src.tools.runtime_inventory import is_owner_whatsapp

        if is_owner_whatsapp(ctx.channel):
            from src.pipeline.save_claim import note_unsaved_owner_claim

            ctx.final_reply = note_unsaved_owner_claim(ctx.final_reply, ctx.executed_tools or [])

    if ctx.escalation_requested:
        ctx.final_reply = None
        ctx.llm_response = ""
    else:
        if ctx.final_reply and isinstance(getattr(ctx, "session_state", None), dict):
            ctx.session_state["last_assistant_reply"] = ctx.final_reply
        await _finalize_platform_updates(ctx)

    return ctx
