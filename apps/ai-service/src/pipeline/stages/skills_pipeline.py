from __future__ import annotations

import asyncio
import json
import re
import time
from decimal import Decimal
from typing import Any

import structlog
from pydantic import ValidationError

from src.guardrails.input import INPUT_GUARDRAILS
from src.llm.client import LLMClient, ProviderResponse
from src.tools.agent_budget import resolve_max_rounds, resolve_max_tool_calls
from src.pipeline.context import PipelineContext
from src.pipeline.provider_errors import provider_error_result
from src.skills.integration import _iter_allowed_skills_meta as _iter_skill_meta, get_skills_block
from src.skills.registry import get_skill_registry
from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

# Tools that deliver a message to the customer. On customer channels the
# pipeline already sends the agent's final reply, so a role grant must never
# add these unless the agent manifest explicitly asks for them — otherwise the
# customer receives the same reply twice (live Swan 2026-12-05: whatsapp_send
# sent the reply as a tool call, then the pipeline sent the final reply again).
CUSTOMER_OUTBOUND_TOOL_NAMES = {"whatsapp_send", "facebook_reply"}

# Keys the channel/session context may carry the customer's dialable number in.
_SESSION_PHONE_KEYS = ("phone", "customer_phone", "whatsapp_phone", "remote_jid")

# Context customer ids that are sentinels, not real customer records.
_NON_CUSTOMER_IDS = {"", "anonymous", "merchant_admin"}

# Write tools that stay human-gated even when the agent runs in "open" mode:
# irreversible money movement, cancellations, and self-edits (an agent that can
# rewrite its own skills unattended has left its own boundaries).
OPEN_MODE_BLOCKED_TOOLS = frozenset(
    {
        "order_refund",
        "payment_execute",
        "order_cancel",
        "manage_agent_skill",
        "update_agent_identity",
        "update_agent_instructions",
        "update_agent_capabilities",
        "record_learned_rule",
    }
)

# Tools that edit the running agent itself: they receive the verified agent id
# (and role, for the playbook category) from the pipeline context, overwriting
# anything the model supplied.
_SELF_EDIT_ARG_TOOLS = frozenset(
    {
        "record_learned_rule",
        "manage_agent_skill",
        "read_agent_instructions",
        "update_agent_instructions",
        "update_agent_capabilities",
        "inspect_channel_conversations",
        "read_agent_quality_signals",
    }
)


def _is_customer_or_preview(ctx: PipelineContext) -> bool:
    """True on any customer-facing channel or the profile chat's customer_preview toggle."""
    if bool(getattr(ctx, "is_customer_channel", False)):
        return True
    from src.tools.runtime_inventory import is_manager_training_session

    mem_ctx = getattr(ctx, "external_memory_context", None) or getattr(ctx, "memory_context", None)
    return not is_manager_training_session(
        getattr(ctx, "channel", None),
        mem_ctx if isinstance(mem_ctx, dict) else None,
    )


def _agent_open_mode(ctx: PipelineContext) -> bool:
    """True when this agent's config lets write tools run without approval."""
    agent = getattr(ctx, "agent", None)
    config = getattr(agent, "config", None) or {}
    if isinstance(config, dict):
        mode = config.get("approval_mode")
    else:
        mode = getattr(config, "approval_mode", None)
    if str(mode or "").strip().lower() != "open":
        return False
    # Never unattended on a customer channel: the merchant cannot see the
    # outcome there, and a bad auto-execution is visible to the buyer.
    if bool(getattr(ctx, "is_customer_channel", False)):
        return False
    try:
        from src.pipeline.reply_policy import is_customer_channel

        if is_customer_channel(getattr(ctx, "channel", None)):
            return False
    except Exception:
        pass
    return True


def _dialable_phone(value: Any) -> str | None:
    """Digits-only phone when it looks dialable (8..15 digits), else None."""
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if 8 <= len(digits) <= 15 else None


async def _execute_one_tool(ctx: PipelineContext, registry: Any, tc: dict) -> dict:
    """Execute a single tool call from an LLM response."""
    func_name = tc.get("function", {}).get("name", "")
    arguments_str = tc.get("function", {}).get("arguments", "{}")

    if isinstance(arguments_str, str):
        try:
            arguments = json.loads(arguments_str)
        except json.JSONDecodeError:
            return {"tool": func_name, "status": "parse_error", "error": f"Invalid JSON: {arguments_str[:200]}"}
    else:
        arguments = arguments_str

    if not isinstance(arguments, dict):
        return {"tool": func_name, "status": "parse_error", "error": "Tool arguments must be a JSON object"}

    tool = registry.resolve(func_name)
    if not tool:
        logger.warning("unknown_tool_called", name=func_name)
        return {"tool": func_name, "status": "unknown"}

    # Strict tool authorization: enforce agent's resolved allowlist on live chat
    # execution so prompt injection cannot invoke tools outside the agent scope.
    from src.tools.names import canonical_tool_name
    _allowed_runtime_tools: set[str] | None = None
    if getattr(ctx, "native_tools", None):
        _allowed_runtime_tools = set()
        for _nt in ctx.native_tools:
            if isinstance(_nt, dict):
                _nt_name = (_nt.get("function") or {}).get("name") or _nt.get("name")
                if _nt_name:
                    _allowed_runtime_tools.add(canonical_tool_name(str(_nt_name)).lower())
    elif getattr(ctx, "agent", None) is not None and getattr(ctx.agent, "allowed_tools", None):
        _allowed_runtime_tools = {
            canonical_tool_name(str(t)).lower() for t in ctx.agent.allowed_tools
        }
    if _allowed_runtime_tools is not None:
        _canon_call = canonical_tool_name(func_name).lower()
        if _canon_call not in _allowed_runtime_tools and func_name.lower() not in _allowed_runtime_tools:
            logger.warning(
                "tool_execution_forbidden_for_agent",
                name=func_name,
                company_id=ctx.company_id,
                agent=str(getattr(ctx.agent, "id", "") or ""),
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": f"Tool '{func_name}' is not permitted for this agent",
                "result": {"success": False, "error": "TOOL_NOT_PERMITTED"},
            }

    # Contract deny-list is the hard floor under the allowlist: it also wins
    # over skill-provided tools, so a read-only agent keeps a shared skill
    # read-only (order-support carries order_cancel into browser-copilot).
    _contract_denied = getattr(getattr(ctx, "agent", None), "forbidden_tools", None)
    if _contract_denied:
        _denied_canon = {canonical_tool_name(str(t)).lower() for t in _contract_denied}
        _canon_call = canonical_tool_name(func_name).lower()
        if _canon_call in _denied_canon or func_name.lower() in _denied_canon:
            logger.warning(
                "forbidden_tool_blocked",
                tool=func_name,
                company_id=ctx.company_id,
                agent=str(getattr(ctx.agent, "id", "") or ""),
                path="pipeline",
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": (
                    f"الأداة '{func_name}' ممنوعة لهذا الوكيل بالعقد — ممنوع منعًا باتًا "
                    "استدعاؤها أو الادعاء بأنها اتنفذت."
                ),
                "result": {"success": False, "error": "TOOL_FORBIDDEN_BY_CONTRACT"},
            }

    # Approval signals may never originate from the model: strip `approved`
    # from LLM-provided arguments. The only legitimate source is
    # approval_service._execute_action, which calls tool.func directly and
    # never re-enters this pipeline.
    if "approved" in arguments:
        logger.warning("approval_flag_stripped_from_llm_args", name=func_name)
        arguments = {k: v for k, v in arguments.items() if k != "approved"}

    if ctx.company_id:
        # Tenant isolation: company_id is authoritative from verified context, never LLM-overridable
        arguments = {**arguments, "company_id": ctx.company_id}

    # Conversation id for tools that flag or log against the thread
    # (escalate_to_human, knowledge_ask_merchant). Without it those tools fail
    # with "conversation_id is required" while the reply still promises the
    # customer a follow-up (live WhatsApp case ORD-357232-264, 2026-12-03).
    if "conversation_id" not in arguments:
        thread_ref = getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None)
        if thread_ref:
            arguments = {**arguments, "conversation_id": str(thread_ref)}

    effective_user_id = ctx.customer_id if (ctx.customer_id and ctx.customer_id != "anonymous") else None
    if effective_user_id:
        # Actor isolation: verified user/customer ID always overrides any model-supplied user_id
        arguments = {**arguments, "user_id": str(effective_user_id)}

    # Self-edit tools must know WHICH agent is running, and the model must never
    # decide it: a lost scope let the model's guessed category decide where a
    # rule lands — an education-center rule went into the store's sales playbook
    # (2026-12-12, agentchat_1797113866907_5iyvw). The verified agent from the
    # pipeline context overwrites any value the model supplied.
    from src.tools.names import canonical_tool_name as _canonical_name
    from src.tools.runtime_inventory import SELF_EDIT_ONLY_TOOLS

    if _canonical_name(func_name).lower() in SELF_EDIT_ONLY_TOOLS and _is_customer_or_preview(ctx):
        logger.warning(
            "self_edit_tool_blocked_on_customer_channel",
            tool=func_name,
            channel=getattr(ctx, "channel", None),
            company_id=ctx.company_id,
            agent=str(getattr(ctx.agent, "id", "") or ""),
        )
        return {
            "tool": func_name,
            "status": "forbidden",
            "error": "أدوات قراءة وتعديل التعليمات والمهارات متاحة فقط في وضع الإدارة والتدريب وممنوعة في محادثات العملاء.",
            "result": {"success": False, "error": "SELF_EDIT_FORBIDDEN_ON_CUSTOMER_CHANNEL"},
        }

    if _canonical_name(func_name) in _SELF_EDIT_ARG_TOOLS:
        agent_obj = getattr(ctx, "agent", None)
        agent_ref_val = str(getattr(agent_obj, "id", "") or "").strip()
        agent_role_val = str(getattr(agent_obj, "role", "") or "").strip()
        if agent_ref_val:
            arguments = {**arguments, "agent_id": agent_ref_val}
        if agent_role_val and _canonical_name(func_name) == "record_learned_rule":
            # Both keys, so the approval card and the executed write agree: the
            # role decides the playbook, the model's guessed category does not.
            arguments = {
                **arguments,
                "agent_role": agent_role_val,
                "rule_category": agent_role_val,
            }

    # `schedule_followup` only: the model cannot know the conversation's customer
    # record or phone, so inject them from verified context. Narrow on purpose —
    # other tools must not receive customer_id. Absent phone is fine (the backend
    # resolves it from customerId).
    if func_name == "schedule_followup":
        customer_ref = str(getattr(ctx, "customer_id", "") or "").strip()
        if "customer_id" not in arguments and customer_ref not in _NON_CUSTOMER_IDS:
            arguments = {**arguments, "customer_id": customer_ref}
        if "phone" not in arguments:
            session_state = getattr(ctx, "session_state", None) or {}
            if isinstance(session_state, dict):
                for key in _SESSION_PHONE_KEYS:
                    phone = _dialable_phone(session_state.get(key))
                    if phone:
                        arguments = {**arguments, "phone": phone}
                        break
        # Attribution: which agent scheduled it (agent profile "follow-ups" tab).
        agent_obj = getattr(ctx, "agent", None)
        agent_ref = str(getattr(agent_obj, "id", "") or "").strip()
        agent_slug_ref = str(
            getattr(agent_obj, "template_slug", "") or getattr(agent_obj, "slug", "") or ""
        ).strip()
        if agent_ref and "agent_id" not in arguments:
            arguments = {**arguments, "agent_id": agent_ref}
        if agent_slug_ref and "agent_slug" not in arguments:
            arguments = {**arguments, "agent_slug": agent_slug_ref}

    # Approval gate: write tools (approval_mode='always_require') must NEVER
    # execute directly in the chat pipeline. Return the structured awaiting
    # payload — the chat endpoint turns it into an approval draft the merchant
    # confirms (execution happens only via approval_service._execute_action).
    from src.tools.registry import WRITE_TOOL_NAMES
    from src.pipeline.approval_policy import is_read_action
    is_write_approval = (
        func_name in WRITE_TOOL_NAMES
        or getattr(tool, "approval_mode", "never_require") == "always_require"
    )
    if func_name in WRITE_TOOL_NAMES and is_read_action(func_name, arguments):
        is_write_approval = False
    if func_name == "manage_agent_skill" and arguments.get("action") == "get":
        is_write_approval = False

    # Merchant-set "open" mode: the agent runs write tools unattended, except
    # the irreversible money/cancel set. Every auto execution is audited.
    if (
        is_write_approval
        and canonical_tool_name(func_name) not in OPEN_MODE_BLOCKED_TOOLS
        and _agent_open_mode(ctx)
    ):
        logger.info("write_tool_auto_approved", name=func_name, company_id=ctx.company_id)
        is_write_approval = False
        if ctx.company_id:
            try:
                from src.tools.repositories.audit_repository import log_agent_audit_event

                await log_agent_audit_event(
                    company_id=ctx.company_id,
                    action=f"{func_name.upper()}_AUTO_EXECUTED",
                    description=f"الوضع المفتوح: تنفيذ {func_name} بدون انتظار موافقة",
                    category="AI_AGENT",
                    severity="MEDIUM",
                    metadata={"tool": func_name, "mode": "open"},
                )
            except Exception:
                pass

    if is_write_approval and not arguments.get("approved"):
        logger.info("tool_blocked_for_approval", name=func_name, company_id=ctx.company_id)
        if _canonical_name(func_name) == "update_agent_instructions":
            from src.tools.definitions.tenant_learning import prepare_instruction_update_draft

            draft_check = await prepare_instruction_update_draft(arguments)
            if draft_check.get("status") != "awaiting_approval":
                err_msg = str(draft_check.get("error") or "تعذر تجهيز مقترح تعديل التعليمات.")
                logger.warning(
                    "instruction_update_draft_rejected",
                    error=err_msg,
                    company_id=ctx.company_id,
                )
                return {
                    "tool": func_name,
                    "status": "failed",
                    "error": err_msg,
                    "result": draft_check,
                }
            enriched_args = dict(draft_check.get("action_args") or arguments)
            awaiting = {
                "status": "awaiting_approval",
                "action_type": func_name,
                "action_args": enriched_args,
                "company_id": ctx.company_id,
                "conflict_warnings": draft_check.get("conflict_warnings") or [],
                "message": (
                    "مقترح تعديل ملف التعليمات جاهز ومستني موافقة المدير — مفيش أي خطأ حصل. "
                    "ردّ بملخص سطرين لما سيتغيّر واطلب منه الضغط على «اعتماد وتنفيذ» في الكارت. "
                    "ممنوع منعًا باتًا: ادعاء أن التعديل اتنفذ قبل الموافقة أو طلب التعديل اليدوي من لوحة الوكيل."
                ),
            }
            return {"tool": func_name, **awaiting, "result": awaiting}

        if func_name in ("product_update_price", "product.updatePrice"):
            pid = arguments.get("product_id") or arguments.get("productId")
            if pid and not re.match(r"^c[a-z0-9]{20,}$", str(pid)):
                try:
                    from src.tools.definitions.product import _resolve_product_cuid
                    resolved = await _resolve_product_cuid(ctx.company_id, str(pid))
                    if resolved:
                        arguments["product_id"] = resolved
                        if "productId" in arguments:
                            arguments["productId"] = resolved
                except Exception as ex:
                    logger.warning("cuid_resolution_error", error=str(ex))

            # Policy Engine verification (deterministic business rules)
            try:
                from src.policy.engine import policy_engine
                new_price = float(arguments.get("new_price") or arguments.get("price") or 0)
                if new_price > 0:
                    val_res = policy_engine.validate_action(ctx.company_id or "", {
                        "type": "UPDATE_PRICE",
                        "params": {"newPrice": new_price, "productId": arguments.get("product_id")},
                    })
                    if not val_res.allowed:
                        err_msg = "; ".join(v.message for v in val_res.violations)
                        logger.warning("policy_engine_blocked_price_change", error=err_msg)
                        return {
                            "tool": func_name,
                            "status": "blocked_by_policy",
                            "error": err_msg,
                            "result": {"success": False, "error": err_msg},
                        }
            except Exception as pe_err:
                logger.debug("policy_engine_check_skipped", error=str(pe_err))

        # Log pending approval in audit trail
        if ctx.company_id:
            try:
                from src.tools.repositories.audit_repository import log_agent_audit_event
                await log_agent_audit_event(
                    company_id=ctx.company_id,
                    action=f"{func_name.upper()}_REQUESTED",
                    description=f"إجراء حساس ينتظر موافقة التاجر: {func_name}",
                    category="AI_AGENT",
                    severity="LOW",
                    metadata={"tool": func_name, "arguments": {k: str(v)[:150] for k, v in arguments.items() if k != "company_id"}},
                )
            except Exception:
                pass

        awaiting = {
            "status": "awaiting_approval",
            "action_type": func_name,
            "action_args": arguments,
            "company_id": ctx.company_id,
            "message": (
                "الإجراء حساس واترفع للاعتماد — مفيش أي خطأ حصل. ردّ على التاجر بالشكل ده بالظبط: "
                "«التعديل جاهز ومستني موافقتك بس — اضغط اعتماد وأكمّل فورًا»، وملخص سطرين لما اللي هيحصل بعد الموافقة. "
                "ممنوع منعًا باتًا: ادعاء أن الإجراء اتنفذ، الاعتذار، وصف الإجراء بالتعثر أو الفشل أو «مش راضي تعدي»، أو ذكر رفع الموضوع للدعم."
            ),
        }
        return {"tool": func_name, **awaiting, "result": awaiting}

    _tool_t0 = time.monotonic()
    _recorded_status = "error"
    try:
        validated = tool.input_model(**arguments)
        result = await tool.func(validated)
        tool_status = "success"
        if isinstance(result, dict) and (
            result.get("success") is False
            or bool(result.get("error"))
            or result.get("status") in ("DELEGATION_FAILED", "failed", "error")
        ):
            tool_status = "failed"
        _recorded_status = tool_status
        return {"tool": func_name, "status": tool_status, "result": result}
    except ValidationError as e:
        error_details = []
        for err in e.errors():
            loc = ".".join(str(x) for x in err.get("loc", []))
            msg = err.get("msg", "")
            error_details.append(f"- Parameter '{loc}': {msg}")
        error_msg = "Validation failed for tool arguments:\n" + "\n".join(error_details)
        logger.warning("tool_validation_failed", name=func_name, error=error_msg)
        _recorded_status = "validation_error"
        return {"tool": func_name, "status": "error", "error": error_msg}
    except Exception as e:
        logger.error("tool_execution_failed", name=func_name, error=str(e))
        _recorded_status = "error"
        return {"tool": func_name, "status": "error", "error": str(e)}
    finally:
        try:
            from src.observability.metrics import TOOL_CALL_DURATION, TOOL_CALLS_TOTAL
            TOOL_CALL_DURATION.labels(tool_name=func_name).observe(max(0.0, time.monotonic() - _tool_t0))
            TOOL_CALLS_TOTAL.labels(tool_name=func_name, status=_recorded_status).inc()
        except Exception:
            pass



def _is_direct_write_tool(func_name: str) -> bool:
    """True for tools that mutate state AND execute directly (no approval gate)."""
    try:
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES

        return func_name in DIRECT_WRITE_TOOL_NAMES
    except Exception:
        return False


async def _execute_tool_calls(ctx: PipelineContext, registry: Any, tool_calls: list[dict]) -> list[dict]:
    """Execute tool calls with read/write partitioning.

    Direct-write tools (order_confirm, order_update_details, ...) run
    SEQUENTIALLY in call order to avoid racing two mutations of the same
    entity (2026 review fix). Reads and approval-gated calls (which never
    execute) run in parallel. Returned results preserve tool_calls order —
    _build_followup_messages zips them by index.
    """
    results: list[dict | None] = [None] * len(tool_calls)
    parallel_idx: list[int] = []
    sequential_idx: list[int] = []

    for idx, tc in enumerate(tool_calls):
        name = tc.get("function", {}).get("name", "")
        if _is_direct_write_tool(name):
            sequential_idx.append(idx)
        else:
            parallel_idx.append(idx)

    if parallel_idx:
        parallel_results = await asyncio.gather(
            *[_execute_one_tool(ctx, registry, tool_calls[i]) for i in parallel_idx]
        )
        for i, res in zip(parallel_idx, parallel_results):
            results[i] = res

    for i in sequential_idx:
        results[i] = await _execute_one_tool(ctx, registry, tool_calls[i])

    return [r or {"tool": "unknown", "status": "error", "error": "tool result missing"} for r in results]


def _compact_for_llm(result: Any, tool_name: str = "") -> Any:
    """Compact oversized tool results before they enter the LLM message list.

    Full-fidelity results stay in ctx.executed_tools/tool_evidence for the
    validators; only what the model sees is compacted (Hermes ❽.9 law).
    Awaiting-approval payloads pass through untouched (the reply template
    inside must survive verbatim).
    """
    try:
        from src.agents.compactor import ToolResultCompactor

        compacted = ToolResultCompactor.compact(result, tool_name=tool_name)
        # Token budget (not a char chop): the note tells the model how to narrow
        # the call instead of leaving it to guess what was dropped.
        return ToolResultCompactor.enforce_budget(compacted, tool_name=tool_name)
    except Exception:
        return result


def _max_tool_calls(ctx: PipelineContext) -> int:
    """Per-run tool call budget from the agent manifest (default 10)."""
    agent = getattr(ctx, "agent", None)
    budget = getattr(getattr(agent, "config", None), "budget", None)
    return resolve_max_tool_calls(budget)


def _max_rounds(ctx: PipelineContext) -> int:
    """Per-run tool loop rounds budget from the agent manifest (default 4, safe cap 8)."""
    agent = getattr(ctx, "agent", None)
    cfg = getattr(agent, "config", None)
    budget = getattr(cfg, "budget", None) if cfg is not None else None
    if budget is None and isinstance(agent, dict):
        budget = agent.get("budget") or (agent.get("config", {}).get("budget") if isinstance(agent.get("config"), dict) else None)
    return resolve_max_rounds(budget)


def _compact_history_for_budget(
    messages: list[dict], token_budget: int, total_tokens: int
) -> tuple[list[dict], int]:
    """Hierarchical budget compaction: dropped history becomes a short
    <conversation_summary> block instead of vanishing (preserves entity
    facts — sizes, addresses, agreements — that blind FIFO deletes)."""
    from src.context.compressor import count_tokens

    dropped: list[dict] = []
    while total_tokens > token_budget and len(messages) > 2:
        dropped_msg = messages.pop(1)
        dropped.append(dropped_msg)
        total_tokens -= count_tokens(str(dropped_msg.get("content", "")))

    if not dropped:
        return messages, total_tokens

    summary_lines = []
    for m in dropped[-20:]:
        role_ar = "العميل" if m.get("role") == "user" else "المساعد"
        content = " ".join(str(m.get("content", "")).split())[:140]
        if content:
            summary_lines.append(f"{role_ar}: {content}")
    summary_text = "\n".join(summary_lines)[-1600:]
    summary = (
        "<conversation_summary>ملخص مضغوط للجزء الأقدم من المحادثة "
        "(التفاصيل الكاملة قُصّت لضبط الحجم):\n"
        f"{summary_text}\n</conversation_summary>"
    )
    # Insert right after the system prompt so it survives further trimming.
    messages.insert(1, {"role": "system", "content": summary})
    total_tokens += len(summary) // 4
    return messages, total_tokens


_CUSTOMER_CHANNELS = {"chat", "facebook", "facebook_messenger", "messenger", "whatsapp", "telegram"}
_CUID_RE = None


def _looks_like_cuid(value: str | None) -> bool:
    global _CUID_RE
    if _CUID_RE is None:
        import re as _re
        _CUID_RE = _re.compile(r"^c[a-z0-9]{20,}$")
    return bool(value and _CUID_RE.match(str(value)))


async def _resolve_order_identifiers(ctx: PipelineContext) -> dict:
    """Resolve every identifier that can locate the customer's order:
    the conversation id itself (AI-created orders store it), the platform
    customer id, the customer phone — and as a last bridge, the phone the
    customer typed inside the conversation (customer rows are frequently
    duplicated or phone-less while the order carries the real one)."""
    out = {"conv": None, "cust": None, "phone": None}
    try:
        if _looks_like_cuid(ctx.conversation_id):
            out["conv"] = str(ctx.conversation_id)
        if _looks_like_cuid(ctx.customer_id):
            out["cust"] = str(ctx.customer_id)

        import src.db.session as _db_mod
        from sqlalchemy import text as _text

        if _db_mod.async_session is not None and _looks_like_cuid(ctx.conversation_id):
            async with _db_mod.async_session() as sess:
                row = (
                    await sess.execute(
                        _text(
                            'SELECT conv."customerId" AS cust, c.phone AS phone '
                            "FROM public.conversations conv "
                            "LEFT JOIN public.customers c ON c.id = conv.\"customerId\" "
                            "WHERE conv.id = :cid LIMIT 1"
                        ),
                        {"cid": ctx.conversation_id},
                    )
                ).mappings().first()
                if row:
                    if row["cust"]:
                        out["cust"] = str(row["cust"])
                    if row["phone"]:
                        out["phone"] = str(row["phone"]).strip()

                if not out["phone"]:
                    msgs = (
                        await sess.execute(
                            _text(
                                "SELECT m.content FROM public.messages m "
                                "WHERE m.\"conversationId\" = :cid AND m.\"isFromCustomer\" = true "
                                "ORDER BY m.\"createdAt\" DESC LIMIT 40"
                            ),
                            {"cid": ctx.conversation_id},
                        )
                    ).scalars().all()
                    phone_re = _re_phone()
                    for content in msgs:
                        match = phone_re.search(str(content or ""))
                        if match:
                            out["phone"] = match.group(0)
                            break
    except Exception as exc:
        logger.debug("order_identifier_resolve_failed", error=str(exc))
    return out


def _re_phone():
    import re as _re
    return _re.compile(r"(?<!\d)(?:\+?20)?01[0125]\d{8}(?!\d)")


async def _build_active_order_block(ctx: PipelineContext) -> str:
    """Minimal high-signal <active_order> block for customer-facing turns.

    2026 context-engineering consensus: pre-fetch the ONE active entity into
    context instead of hoping the model calls a lookup tool — the merchant's
    customer should never be re-asked for size/color/address that are already
    on the order. Deliberately tiny (no JSON dumps) and injected late in the
    prompt (dynamic suffix) to protect the static-prefix cache."""
    try:
        channel = str(getattr(ctx, "channel", "") or "").lower()
        if channel not in _CUSTOMER_CHANNELS:
            return ""

        ids = await _resolve_order_identifiers(ctx)
        if not any(ids.values()):
            return ""

        import src.db.session as _db_mod
        from sqlalchemy import text as _text

        if _db_mod.async_session is None:
            return ""
        async with _db_mod.async_session() as sess:
            order = (
                await sess.execute(
                    _text(
                        'SELECT o."orderNumber", o.status::text AS status, '
                        'o."paymentMethod"::text AS payment_method, o."paymentStatus"::text AS payment_status, '
                        "o.total::float8 AS total, o.currency, "
                        "coalesce(o.\"customerAddress\", o.\"shippingAddress\", '') AS address, "
                        "coalesce(o.governorate, '') AS governorate, coalesce(o.city, '') AS city, "
                        "to_char(o.\"createdAt\", 'YYYY-MM-DD') AS created_at "
                        "FROM public.orders o "
                        'WHERE o."companyId" = :cid AND ('
                        "(CAST(:conv AS text) IS NOT NULL AND o.\"conversationId\" = CAST(:conv AS text)) OR "
                        "(CAST(:cust AS text) IS NOT NULL AND o.\"customerId\" = CAST(:cust AS text)) OR "
                        "(CAST(:phone AS text) IS NOT NULL AND o.\"customerPhone\" = CAST(:phone AS text))"
                        ") "
                        "AND o.\"createdAt\" > now() - interval '30 days' "
                        "AND o.status NOT IN ('DELIVERED','CANCELLED','DUPLICATE_ORDER','REFUNDED',"
                        "'RETURNED','PARTIALLY_RETURNED','EXCHANGED','PARTIALLY_REFUNDED') "
                        "ORDER BY CASE WHEN :conv IS NOT NULL AND o.\"conversationId\" = :conv THEN 0 ELSE 1 END, "
                        "o.\"createdAt\" DESC LIMIT 1"
                    ),
                    {"cid": ctx.company_id, "conv": ids["conv"], "cust": ids["cust"], "phone": ids["phone"]},
                )
            ).mappings().first()
            if not order:
                return ""

            items = (
                await sess.execute(
                    _text(
                        "SELECT coalesce(\"productName\", '') AS name, coalesce(\"productSize\", '') AS size, "
                        "coalesce(\"productColor\", '') AS color, quantity "
                        "FROM public.order_items WHERE \"orderId\" = ("
                        'SELECT id FROM public.orders WHERE "orderNumber" = :num LIMIT 1) LIMIT 3'
                    ),
                    {"num": order["orderNumber"]},
                )
            ).mappings().all()

        item_lines = []
        for it in items:
            parts = [it["name"] or "منتج"]
            if it["size"]:
                parts.append(f"مقاس {it['size']}")
            if it["color"]:
                parts.append(f"لون {it['color']}")
            item_lines.append(f"  - {' — '.join(parts)} × {it['quantity']}")

        raw_address = order["address"] or ""
        if raw_address.startswith("{"):
            try:
                import json as _json

                addr_obj = _json.loads(raw_address)
                if isinstance(addr_obj, dict):
                    addr_vals: list[str] = []
                    for k, v in addr_obj.items():
                        v_str = str(v).strip()
                        if isinstance(v, str) and v_str and k not in {"city", "governorate"} and v_str not in addr_vals:
                            addr_vals.append(v_str)
                    raw_address = "، ".join(addr_vals)
            except Exception:
                pass
        address_parts: list[str] = []
        for p in [order["governorate"], order["city"], raw_address]:
            p_str = str(p).strip()
            if p_str and p_str not in address_parts:
                address_parts.append(p_str)
        address_ar = "، ".join(address_parts)

        lines = [
            "<active_order>",
            f"الأوردر النشط للعميل: {order['orderNumber']} | الحالة: {order['status']} | "
            f"الدفع: {order['payment_method']} ({order['payment_status']}) | الإجمالي: {order['total']} {order['currency']}",
        ]
        if item_lines:
            lines.append("المنتجات:\n" + "\n".join(item_lines))
        if address_ar:
            lines.append(f"عنوان التسليم: {address_ar}")
        lines.append(f"تاريخ الطلب: {order['created_at']}")
        lines.append(
            "استخدم هذه الحقائق مباشرة ولا تعيد سؤال العميل عنها إلا إذا طلب تغييرها صراحةً."
        )
        lines.append("</active_order>")
        return "\n".join(lines)
    except Exception as exc:
        logger.warning("active_order_block_failed", error=str(exc))
        return ""


def _conversation_guard_from_history(
    history: list[dict[str, Any]], current_message: str = ""
) -> str:
    """Block a second clarifying question when the customer already answered one.

    Live Swan 2026-12-05: the agent asked «إيه اللي حصل مع الكابتن؟», the
    customer answered «في مندوب كلمني», then the agent asked the same thing
    again («حصل إيه معاه بالظبط؟»). The last assistant question is surfaced to
    the model with an explicit ban on repeating it.
    """
    if not history:
        return ""
    if current_message and ("?" in current_message or "؟" in current_message):
        return ""
    last = history[-1]
    if str(last.get("role") or "").lower() == "assistant":
        question = str(last.get("content") or "").strip()
    elif str(last.get("role") or "").lower() == "user":
        # fetch_message_history may still include the current customer turn;
        # look at the assistant turn right before it.
        question = next(
            (
                str(m.get("content") or "").strip()
                for m in reversed(history[:-1])
                if str(m.get("role") or "").lower() == "assistant"
            ),
            "",
        )
    else:
        return ""
    if not question or ("?" not in question and "؟" not in question):
        return ""
    return (
        "<conversation_guard>\n"
        f"آخر سؤال سألته للعميل: «{question[:200]}»\n"
        "العميل رد على السؤال ده بالفعل. ممنوع تسأل أي سؤال في هذا الرد — لا تعيد نفس السؤال ولا تصيغه بشكل تاني.\n"
        "ردّ بمعلومة أو إجراء (أداة) أو تصعيد. لو محتاج معلومة جديدة، خدها من الأدوات/البيانات أو صعّد.\n"
        "</conversation_guard>"
    )


async def _build_conversation_guard(ctx: PipelineContext) -> str:
    try:
        from src.context.assembler import ContextAssembler

        history = await ContextAssembler().fetch_message_history(ctx, limit=8)
        return _conversation_guard_from_history(history, current_message=ctx.message or "")
    except Exception as exc:
        logger.debug("conversation_guard_skipped", error=str(exc))
        return ""


def _strip_question_sentences(reply: str) -> str:
    """Drop question sentences from a reply, keeping the informative ones."""
    parts = re.split(r"(?<=[.!?؟])\s+|\n+", reply or "")
    kept: list[str] = []
    for part in parts:
        clean = part.strip()
        if not clean:
            continue
        if clean.endswith(("?", "؟")):
            continue
        kept.append(clean)
    return " ".join(kept).strip()


async def strip_answered_question(ctx: PipelineContext) -> PipelineContext:
    """Second line of defence: no question after the customer answered one.

    The prompt guard asks the model not to ask again; this deterministic stage
    guarantees it when the model ignores the instruction.
    """
    if not getattr(ctx, "conversation_guard_active", False):
        return ctx
    reply = (ctx.final_reply or "").strip()
    if not reply or ("?" not in reply and "؟" not in reply):
        return ctx
    cleaned = _strip_question_sentences(reply)
    if len(cleaned) < 12:
        cleaned = "تمام يا فندم، شكرًا للتوضيح — وصلني اللي حضرتك ذكرته."
    ctx.final_reply = cleaned
    logger.warning(
        "answered_question_stripped",
        original=reply[:200],
        cleaned=cleaned[:200],
    )
    return ctx


def _filter_skills_for_agent(ctx: PipelineContext, registry: Any) -> list:
    """Tools offered to this agent: allowed_skills manifests ∪ allowed_tools
    ∪ catalog role grants (active ai.agent_tool_catalog rows granted to the
    agent's role). Empty allowlist ⇒ the whole registry (legacy fallback)."""
    all_available = registry.get_all_tools()
    if not ctx.agent:
        return all_available

    allowed_names: set[str] = set()
    if hasattr(ctx.agent, "allowed_skills") and ctx.agent.allowed_skills:
        try:
            for meta in _iter_skill_meta(set(ctx.agent.allowed_skills)):
                allowed_names.update(t.lower() for t in meta.get("allowed_tools", []))
        except Exception as e:
            logger.warning("skills_filter_failed", error=str(e))
    explicit_agent_tools: set[str] = set()
    if hasattr(ctx.agent, "allowed_tools") and ctx.agent.allowed_tools:
        from src.tools.names import canonical_tool_name
        explicit_agent_tools = {canonical_tool_name(t).lower() for t in ctx.agent.allowed_tools}
        allowed_names.update(explicit_agent_tools)
    # Catalog role grants (in-memory map built at startup by
    # register_catalog_tools). Without this, catalog tools register into
    # the registry but every agent's allowlist filter drops them.
    try:
        from src.tools.catalog import get_catalog_tools_for_role

        agent_role = getattr(ctx.agent, "role", None)
        for tool_name in get_catalog_tools_for_role(agent_role):
            name = tool_name.lower()
            if (
                explicit_agent_tools
                and getattr(ctx, "is_customer_channel", False)
                and name in CUSTOMER_OUTBOUND_TOOL_NAMES
                and name not in explicit_agent_tools
            ):
                logger.warning(
                    "role_grant_outbound_tool_blocked",
                    agent=str(getattr(ctx.agent, "name", None) or getattr(ctx.agent, "id", None)),
                    tool=name,
                )
                continue
            allowed_names.add(name)
    except Exception as e:
        logger.warning("catalog_grants_filter_failed", error=str(e))

    # App entitlement: drop app-bound tools when the tenant lacks that app.
    active_apps = getattr(ctx, "active_app_slugs", None)
    if active_apps is not None and allowed_names:
        from src.tools.app_bindings import app_slug_for_tool

        for name in list(allowed_names):
            app_slug = app_slug_for_tool(name)
            if app_slug and app_slug not in active_apps:
                allowed_names.discard(name)

    # Hard block self-edit tools on customer channels and customer_preview mode
    if _is_customer_or_preview(ctx):
        from src.tools.runtime_inventory import SELF_EDIT_ONLY_TOOLS

        allowed_names -= set(SELF_EDIT_ONLY_TOOLS)

    if not allowed_names:
        if getattr(ctx, "is_customer_channel", False) or _is_customer_or_preview(ctx):
            from src.tools.registry import CORE_TOOL_NAMES
            from src.tools.runtime_inventory import SELF_EDIT_ONLY_TOOLS
            logger.warning(
                "customer_channel_empty_allowlist_restricted_to_core",
                agent=str(getattr(ctx.agent, "name", None) or getattr(ctx.agent, "id", None)),
            )
            return [
                s for s in all_available
                if s.name.lower() in CORE_TOOL_NAMES and s.name.lower() not in SELF_EDIT_ONLY_TOOLS
            ]
        return all_available

    skills = [s for s in all_available if s.name.lower() in allowed_names]
    logger.info(
        "skills_filtered_by_agent",
        agent=str(ctx.agent.name or ctx.agent.id),
        total=len(all_available),
        filtered=len(skills),
        filtered_names=[s.name for s in skills],
    )
    return skills


async def process_with_skills(ctx: PipelineContext) -> PipelineContext:
    """Replace resolve_intent + route_to_tools + execute_tools with one call.

    Uses LLM function calling: the LLM receives all available skills as tools,
    decides which (if any) to call, and returns the final reply in one pass.
    """
    # 0. Active-order context (customer-facing channels only): the facts the
    # model would otherwise re-ask the customer for. Computed once per turn.
    try:
        ctx.active_order_block = await _build_active_order_block(ctx)
    except Exception as exc:
        logger.debug("active_order_block_skipped", error=str(exc))
        ctx.active_order_block = ""

    # 1. Input guardrails
    for guardrail in INPUT_GUARDRAILS:
        result = await guardrail.validate(ctx, ctx.message)
        if not result.allowed:
            ctx.early_return = {
                "status": "GUARDRAIL_BLOCKED",
                "reason": result.reason,
                "violations": result.violations,
            }
            # No canned refusal: a blocked turn is a blocked turn. The API turns
            # the empty reply into a visible error instead of speaking for the agent.
            ctx.final_reply = None
            ctx.reply_source = "template"
            logger.warning("input_guardrail_blocked", guardrail=guardrail.name, reason=result.reason)
            return ctx

    # 2. Get skills (filtered by agent's allowed_skills and allowed_tools if present)
    # App entitlement: app-bound tools/skills are hidden unless the tenant has
    # the app active. Unknown lookup = empty set (fail-closed for app-bound
    # items only; core tools/skills are unaffected).
    if ctx.company_id:
        from src.tools.app_scope import get_company_app_slugs

        _apps = await get_company_app_slugs(ctx.company_id)
        ctx.active_app_slugs = _apps if _apps is not None else set()
    else:
        ctx.active_app_slugs = set()

    registry = get_skill_registry()
    skills = _filter_skills_for_agent(ctx, registry)
    if not skills:
        logger.warning("no_skills_available_using_allowed_tools_fallback")

    # 3. Build system prompt with agent instructions (soul/persona from DB agent)
    agent_instructions = get_agent_instructions(ctx.agent) if ctx.agent else ""
    base_prompt = agent_instructions or ctx.system_prompt or _generic_system_prompt()
    ctx.system_prompt = base_prompt

    system_prompt = f"{base_prompt}\n\n{_technical_formatting_constraints()}"
    conversation_guard = await _build_conversation_guard(ctx)
    if conversation_guard:
        system_prompt = f"{system_prompt}\n\n{conversation_guard}"
        ctx.conversation_guard_active = True
    if not getattr(ctx, "prompt_hash", None):
        import hashlib
        ctx.prompt_hash = hashlib.sha256(system_prompt.encode()).hexdigest()[:16]

    # Agent hooks: before_llm (domain-specific instructions, guardrails)
    if ctx.agent and hasattr(ctx.agent, "hooks"):
        for hook in ctx.agent.hooks:
            system_prompt = await hook.before_llm(ctx, system_prompt, skills)

    # 4. Single LLM call with skills as tools
    executed: list[dict] = []
    try:
        provider_response = await _llm_call(ctx, system_prompt, skills)
    except Exception as e:
        import logging as _log; _log.warning("LLM_CALL_EXCEPTION %s %s", type(e).__name__, str(e)[:300])
        logger.error("skills_pipeline_llm_failed_trying_fallbacks", error=str(e))

        # Call-time failover: retry with agent-configured fallback models
        # (model_policy.fallback) before surfacing an error to the customer.
        raw_fallbacks = []
        if ctx.agent is not None:
            policies = getattr(ctx.agent, "policies", None) or {}
            mp = policies.get("model_policy") or getattr(ctx.agent, "model_policy", None) or {}
            raw_fallbacks = mp.get("fallback") or []
        if isinstance(raw_fallbacks, (str, dict)):
            raw_fallbacks = [raw_fallbacks]
        elif not isinstance(raw_fallbacks, list):
            raw_fallbacks = []
        if not raw_fallbacks:
            # 2026-11-13: gemini first; gpt-oss REMOVED — its Arabic is machine-translation-flavored and reached real customers twice (CodeTreps incidents). deepseek-chat as last resort: excellent Arabic.
            raw_fallbacks = ["gemini-2.5-flash", "deepseek-chat"]

        recovered = False
        for fb in raw_fallbacks:
            fb_model = fb.get("model") if isinstance(fb, dict) else (str(fb).split("/", 1)[-1] if "/" in str(fb) else str(fb))
            if not fb_model:
                continue
            try:
                from src.llm.model_manager import model_manager

                routing = await model_manager.get_next_key(fb_model, ctx.company_id)
                ctx.llm_client = LLMClient(
                    provider=routing.provider,
                    model=routing.model,
                    api_key=routing.api_key,
                    base_url=routing.base_url,
                )
                logger.info("skills_pipeline_llm_fallback_activated", model=fb_model)
                provider_response = await _llm_call(ctx, system_prompt, skills)
                recovered = True
                break
            except Exception as fb_err:
                logger.warning("skills_pipeline_llm_fallback_failed", model=fb_model, error=str(fb_err)[:200])

        if not recovered:
            # Silent Escalation: never expose internal AI errors to customers.
            ctx.final_reply = None
            ctx.escalation_requested = True
            ctx.escalation_reason = f"llm_failed: {type(e).__name__}: {str(e)[:200]}"
            return ctx

    # 4b. Retry once on empty response (DeepSeek cold-start workaround)
    if not provider_response.text and not provider_response.tool_calls:
        logger.warning("skills_pipeline_empty_response_retrying")
        provider_response = await _llm_call(ctx, system_prompt, skills)

    # 5. Handle tool calls
    executed: list[dict] = []
    if provider_response.tool_calls:
        logger.info(
            "skills_pipeline_tool_calls",
            count=len(provider_response.tool_calls),
            skills=[tc.get("function", {}).get("name", "") for tc in provider_response.tool_calls],
        )

        # Identify and set the active skill context from the first executed skill tool call
        for tc in provider_response.tool_calls:
            func_name = tc.get("function", {}).get("name", "")
            skill = registry.get(func_name)
            if skill:
                ctx.active_skill_context = {
                    "skillId": skill.name,
                    "requiresHumanApproval": False,
                    "maxToolCount": 2,
                }
                break

        # Per-run tool call budget (agent.json budget.maxToolCallsPerRun)
        call_cap = _max_tool_calls(ctx)
        if len(provider_response.tool_calls) > call_cap:
            logger.warning("tool_calls_capped_first_round", kept=call_cap, total=len(provider_response.tool_calls))
            provider_response.tool_calls = provider_response.tool_calls[:call_cap]

        results = await _execute_tool_calls(ctx, registry, provider_response.tool_calls)
        for item in results:
            executed.append(item)
            if item["status"] == "success":
                ctx.tool_evidence.append({"tool": item["tool"], "result": item["result"]})

        # Self-correction: retry once on JSON parse errors
        parse_errors = [r for r in results if r.get("status") == "parse_error"]
        if parse_errors:
            logger.warning("skills_pipeline_json_parse_retry", errors=[r.get("error") for r in parse_errors])
            retry_messages = await _build_followup_messages(ctx, provider_response, executed)
            tool_dicts = _build_skill_tool_dicts(skills, ctx)
            retry_response = await _raw_llm_call(ctx, retry_messages, tools=tool_dicts)
            if retry_response.tool_calls:
                retry_results = await _execute_tool_calls(ctx, registry, retry_response.tool_calls)
                ri = 0
                for i, item in enumerate(executed):
                    if ri >= len(retry_results):
                        break
                    if item.get("status") == "parse_error":
                        executed[i] = retry_results[ri]
                        if retry_results[ri]["status"] == "success":
                            ctx.tool_evidence.append({"tool": retry_results[ri]["tool"], "result": retry_results[ri]["result"]})
                        ri += 1

        ctx.executed_tools = executed

    # 6. Agent hooks: after_tools (enforcement, validation, etc.)
    #     ponytail: agent-specific logic extracted to hooks, add when new domain needs enforcement
    if ctx.agent and hasattr(ctx.agent, "hooks"):
        for hook in ctx.agent.hooks:
            synthetic_tool_calls = await hook.after_tools(ctx, executed)
            if synthetic_tool_calls:
                if provider_response.tool_calls is None:
                    provider_response.tool_calls = []
                for tc in synthetic_tool_calls:
                    provider_response.tool_calls.append(tc)

    # Follow-up LLM call (only when tools were called or enforcement injected)
    if executed:
        # If we came from no-tool-calls path, provider_response may not have tool_calls
        # We need them for _build_followup_messages — build synthetic ones if missing
        if not provider_response.tool_calls:
            _tool_call_id = 0
            for item in executed:
                tc_func = item.get("tool", "")
                tc_id = f"call_{_tool_call_id}"
                _tool_call_id += 1
                tc_msg = {
                    "role": "assistant",
                    "content": "",
                    "tool_calls": [{
                        "id": tc_id,
                        "type": "function",
                        "function": {"name": tc_func, "arguments": "{}"},
                    }],
                }
                if provider_response.tool_calls is None:
                    provider_response.tool_calls = []
                provider_response.tool_calls.append(tc_msg["tool_calls"][0])

        try:
            from src.agents.stall_guard import ToolLoopGuard
            loop_guard = ToolLoopGuard(identical_threshold=2)

            tool_dicts = _build_skill_tool_dicts(skills, ctx)
            followup_messages = await _build_followup_messages(ctx, provider_response, executed)
            max_rounds = _max_rounds(ctx)
            current_round = 0
            final_response = provider_response
            call_cap = _max_tool_calls(ctx)
            while current_round < max_rounds:
                current_round += 1
                ctx.rounds = current_round
                if len(executed) >= call_cap:
                    logger.warning("tool_call_budget_exhausted", executed=len(executed), cap=call_cap)
                    followup_messages.append({
                        "role": "system",
                        "content": (
                            f"[Budget]: وصلت الحد الأقصى لعدد الأدوات في الجلسة ({call_cap}). "
                            "متستدعيش أي أداة تانية — لخص للعميل النتيجة بالمتاح فورًا."
                        ),
                    })
                    final_response = await _raw_llm_call(ctx, followup_messages, tools=[], tool_choice="none")
                    break
                final_response = await _raw_llm_call(ctx, followup_messages, tools=tool_dicts, tool_choice="auto")
                if final_response.tool_calls:
                    # 🛡️ 2026 Stall Guard & Failure Deduplication
                    valid_tool_calls = []
                    halt_triggered = False
                    halt_reason = None

                    # Tools already blocked pending merchant approval: the model
                    # retrying them is EXPECTED — never treat as failure or loop.
                    awaiting_names = {
                        ex.get("tool")
                        for ex in executed
                        if ex.get("status") == "awaiting_approval"
                    }

                    for tc in final_response.tool_calls:
                        f_name = tc.get("function", {}).get("name", "")
                        f_args = tc.get("function", {}).get("arguments", {})

                        if f_name in awaiting_names:
                            valid_tool_calls.append(tc)
                            continue

                        # Check for identical loop / stall
                        is_loop, reason = loop_guard.check_call(f_name, f_args)
                        if is_loop:
                            halt_triggered = True
                            halt_reason = reason
                            break

                        already_failed = any(
                            ex.get("tool") == f_name and ex.get("status") not in ("success", "awaiting_approval")
                            for ex in executed
                        )
                        if already_failed:
                            logger.warning("skipping_repeated_failed_tool_call", name=f_name)
                            continue
                        valid_tool_calls.append(tc)

                    if halt_triggered:
                        logger.warning("stall_guard_halted_tool_loop", reason=halt_reason)
                        if halt_reason:
                            followup_messages.append({"role": "system", "content": halt_reason})
                        break

                    if not valid_tool_calls:
                        logger.info("all_followup_tool_calls_were_failed_duplicates_breaking")
                        break

                    # Enforce per-run tool call cap across the batch
                    remaining_calls = max(0, call_cap - len(executed))
                    if remaining_calls <= 0:
                        break
                    valid_tool_calls = valid_tool_calls[:remaining_calls]

                    extra_results = await _execute_tool_calls(ctx, registry, valid_tool_calls)
                    executed.extend(extra_results)
                    for item in extra_results:
                        if item["status"] == "success":
                            ctx.tool_evidence.append({"tool": item["tool"], "result": item["result"]})
                    # Append assistant message with its tool_calls
                    asst_msg: dict[str, Any] = {
                        "role": "assistant",
                        "content": final_response.text or "",
                        "tool_calls": valid_tool_calls,
                    }
                    if getattr(final_response, "reasoning_content", None):
                        asst_msg["reasoning_content"] = final_response.reasoning_content
                    followup_messages.append(asst_msg)
                    # Append matching tool results (aligned 1:1 with valid_tool_calls)
                    for idx, tc in enumerate(valid_tool_calls):
                        res_item = extra_results[idx] if idx < len(extra_results) else {}
                        status = res_item.get("status", "unknown")
                        if status == "success" or status == "awaiting_approval":
                            # awaiting_approval must surface its full payload
                            # (with the Arabic reply template) — a generic
                            # {"error": "Failed"} makes the model apologize.
                            result_content = res_item.get("result", {})
                        else:
                            res_val = res_item.get("result")
                            if isinstance(res_val, dict) and res_val:
                                result_content = res_val
                            else:
                                result_content = {"error": res_item.get("error", "Failed")}
                        # Hermes Duplicate Result Stubbing
                        tc_name = tc.get("function", {}).get("name", "")
                        tc_args = tc.get("function", {}).get("arguments", {})
                        result_content = loop_guard.stub_if_duplicate(tc_name, tc_args, result_content)
                        if status == "success":
                            result_content = _compact_for_llm(result_content, tool_name=tc_name)

                        followup_messages.append({
                            "role": "tool",
                            "tool_call_id": tc.get("id", f"call_{current_round}_{idx}"),
                            "content": json.dumps(result_content, ensure_ascii=False, cls=DecimalEncoder, default=str),
                        })
                else:
                    break

            # Conflict Detection hook: Compare written skills/prompt against live tool data
            if executed and ctx.company_id:
                try:
                    from src.services.conflict_detector import extract_live_values_from_tools, detect_and_record_conflicts
                    live_vals = extract_live_values_from_tools(executed)
                    if live_vals:
                        # Extract skill text and prompt text
                        written_corpus = f"{ctx.system_prompt or ''}\n{getattr(ctx, 'raw_system_prompt', '') or ''}"
                        await detect_and_record_conflicts(
                            company_id=ctx.company_id,
                            surface="skill",
                            source_row_id=getattr(ctx, "active_skill_id", None) or "company_skill",
                            written_text=written_corpus,
                            live_values=live_vals,
                            conversation_id=ctx.conversation_id,
                            session=ctx.session,
                        )
                except Exception as cfl_err:
                    logger.warning("skills_pipeline_conflict_check_failed", error=str(cfl_err))

            if not final_response.text:
                logger.warning("skills_pipeline_followup_empty_retrying")
                text_messages = _strip_tool_messages(followup_messages, executed)
                final_response = await _raw_llm_call(ctx, text_messages, tools=[], tool_choice="none")

            ctx.final_reply = final_response.text or await _synthesize_fallback_reply(ctx, executed)
            ctx.llm_response = final_response.text or ""
        except Exception as e:
            logger.error("skills_pipeline_followup_failed", error=str(e), exc_info=True)
            ctx.final_reply = await _synthesize_fallback_reply(ctx, executed)
    elif provider_response.text:
        ctx.final_reply = provider_response.text
        ctx.llm_response = provider_response.text
    else:
        logger.warning("skills_pipeline_empty_reply_no_tools")
        ctx.final_reply = ""
        ctx.llm_response = ""

    # Agent hooks: before_reply (attachments, post-processing)
    from src.pipeline.hooks import AttachmentHook
    hooks_to_run = list(getattr(ctx.agent, "hooks", None) or [])
    if not any(isinstance(h, AttachmentHook) for h in hooks_to_run):
        hooks_to_run.append(AttachmentHook())
    for hook in hooks_to_run:
        await hook.before_reply(ctx, executed)

    if getattr(provider_response, "reasoning_content", None) and not getattr(ctx, "reasoning_content", None):
        ctx.reasoning_content = provider_response.reasoning_content

    ctx.llm_result = provider_response
    return ctx


class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super().default(obj)



def _unwrap_llm_client(client):
    if hasattr(client, "_llm_client") and getattr(client, "_llm_client", None) is not None:
        return client._llm_client
    return client


def _resolve_reasoning_effort(ctx: PipelineContext) -> str | None:
    """Resolve reasoning_effort from context, agent configuration, or policy."""
    if not ctx:
        return None
    # 1. Direct override on context or options if passed
    if getattr(ctx, "reasoning_effort", None):
        return getattr(ctx, "reasoning_effort")
    if hasattr(ctx, "options") and isinstance(getattr(ctx, "options", None), dict) and ctx.options.get("reasoning_effort"):
        return str(ctx.options.get("reasoning_effort")).lower()

    # 2. Agent configuration (Super Admin settings from AgentSettingsTab)
    if ctx.agent:
        config = getattr(ctx.agent, "config", None)
        if isinstance(config, dict):
            val = config.get("reasoning_effort") or config.get("reasoningEffort")
            if val:
                return str(val).lower()
        elif config is not None:
            val = getattr(config, "reasoning_effort", None) or getattr(config, "reasoningEffort", None)
            if val:
                return str(val).lower()

        # 3. Model policy in agent policies or default_options
        policies = getattr(ctx.agent, "policies", None) or {}
        mp = policies.get("model_policy") or getattr(ctx.agent, "model_policy", None) or {}
        if isinstance(mp, dict):
            val = mp.get("reasoning_effort") or mp.get("reasoningEffort")
            if val:
                return str(val).lower()
            thinking = mp.get("thinking")
            if thinking:
                t_str = str(thinking).lower()
                if t_str in ("fast", "none", "off", "0", "disabled"):
                    return "none"
                elif t_str in ("minimal", "min"):
                    return "minimal"
                elif t_str in ("balanced", "low"):
                    return "low"
                elif t_str in ("medium", "med"):
                    return "medium"
                elif t_str in ("deep", "high", "thinking"):
                    return "high"
                elif t_str in ("xhigh", "extra-high", "extra_high"):
                    return "xhigh"
                elif t_str in ("max", "maximum"):
                    return "max"

        default_opts = getattr(ctx.agent, "default_options", None) or {}
        if isinstance(default_opts, dict):
            val = default_opts.get("reasoning_effort") or default_opts.get("reasoningEffort")
            if val:
                return str(val).lower()
            thinking = default_opts.get("thinking")
            if thinking:
                t_str = str(thinking).lower()
                if t_str in ("fast", "none", "off", "0", "disabled"):
                    return "none"
                elif t_str in ("minimal", "min"):
                    return "minimal"
                elif t_str in ("balanced", "low"):
                    return "low"
                elif t_str in ("medium", "med"):
                    return "medium"
                elif t_str in ("deep", "high", "thinking"):
                    return "high"
                elif t_str in ("xhigh", "extra-high", "extra_high"):
                    return "xhigh"
                elif t_str in ("max", "maximum"):
                    return "max"

    return None


def _inject_dynamic_tail_into_messages(
    messages: list[dict],
    dynamic_tail: str,
) -> list[dict]:
    """Attach dynamic prompt sections to the current user turn when explicit cached_content is used.

    Keeps the system message intact in ``messages`` so uncached fallback still works seamlessly.
    """
    tail = (dynamic_tail or "").strip()
    if not tail:
        return messages

    updated = [dict(m) for m in messages]
    for idx in range(len(updated) - 1, -1, -1):
        if updated[idx].get("role") == "user":
            content = updated[idx].get("content")
            if isinstance(content, str):
                updated[idx]["content"] = f"{tail}\n\n{content}"
            elif isinstance(content, list):
                new_parts = [dict(p) if isinstance(p, dict) else p for p in content]
                for part in new_parts:
                    if isinstance(part, dict) and part.get("type") == "text":
                        part["text"] = f"{tail}\n\n{part.get('text', '')}"
                        break
                else:
                    new_parts.insert(0, {"type": "text", "text": tail})
                updated[idx]["content"] = new_parts
            break
    return updated


async def _prepare_google_cached_call(
    ctx: PipelineContext,
    client: Any,
    messages: list[dict],
    tool_dicts: list[dict] | None,
    static_prefix: str,
    dynamic_tail: str,
) -> tuple[str | None, list[dict]]:
    """Create or reuse an explicit Gemini CachedContent for the invariant static prefix + tools."""
    provider = (getattr(client, "provider", None) or "").upper()
    model = str(getattr(client, "model", "") or "")
    api_key = getattr(client, "api_key", None)
    if provider != "GOOGLE" or not api_key or "gemma" in model.lower():
        return None, messages
    if not hasattr(client, "_gemini_tools"):
        return None, messages

    try:
        import hashlib
        from src.config import get_settings
        from src.llm.client import genai_tools_from_dicts
        from src.services.prompt_cache_service import prompt_cache_service

        tools_payload = json.dumps(tool_dicts or [], sort_keys=True, ensure_ascii=False, default=str)
        tools_sig = hashlib.sha256(tools_payload.encode()).hexdigest()[:16]
        gemini_tools = genai_tools_from_dicts(client._gemini_tools(tool_dicts)) if tool_dicts else None

        cached = await prompt_cache_service.get_or_create_cached_prompt(
            company_id=ctx.company_id or "default",
            prompt_type="agent_static",
            instructions=static_prefix,
            ttl=get_settings().prompt_cache_ttl,
            model=model,
            api_key=api_key,
            tools=gemini_tools,
            tools_signature=tools_sig,
        )
        if cached.cached_content_name:
            ctx.cached_content_name = cached.cached_content_name
            ctx.dynamic_prompt_tail = dynamic_tail
            return cached.cached_content_name, _inject_dynamic_tail_into_messages(messages, dynamic_tail)
    except Exception as exc:
        logger.debug("google_prompt_cache_prepare_skipped", error=str(exc))

    return None, messages


async def _llm_call(ctx: PipelineContext, system_prompt: str, skills: list) -> ProviderResponse:
    """Make the primary LLM call with skills as available tools.

    Uses ContextAssembler for DB-backed conversation history, customer profile,
    session state, RAG evidence, and episodic memories.
    """
    from src.context.assembler import ContextAssembler
    assembler = ContextAssembler()

    ctx.system_prompt = system_prompt
    static_prefix, dynamic_tail = await assembler.build_system_prompt_parts(ctx)
    enriched_prompt = static_prefix + dynamic_tail
    ctx.system_prompt = enriched_prompt
    ctx.dynamic_prompt_tail = dynamic_tail

    messages = [
        {"role": "system", "content": enriched_prompt},
    ]

    history = await assembler.fetch_message_history(ctx, limit=50)
    for msg in history:
        messages.append({"role": msg["role"], "content": msg["content"]})

    from src.context.multimodal import build_user_content
    user_content = build_user_content(ctx.message, ctx.attachments)
    from datetime import datetime as _dt_now
    _now = _dt_now.now()
    time_ctx = f"[Time: {_now.strftime('%H:%M')} UTC]"
    active_order_ctx = getattr(ctx, "active_order_block", "") or ""
    if active_order_ctx:
        time_ctx = f"{time_ctx}\n\n{active_order_ctx}"
    # Pin exact turn time suffix so follow-up tool rounds stay byte-identical for DeepSeek KV Cache
    ctx._turn_time_ctx = time_ctx
    if isinstance(user_content, str):
        user_content = f"{user_content}\n\n{time_ctx}"
    elif isinstance(user_content, list):
        for part in user_content:
            if isinstance(part, dict) and part.get("type") == "text":
                part["text"] = f"{part.get('text', '')}\n\n{time_ctx}"
                break
        else:
            user_content.insert(0, {"type": "text", "text": time_ctx})
    messages.append({"role": "user", "content": user_content})

    # Token budget: use Arabic-aware count_tokens (skipping raw base64 image payloads)
    from src.context.compressor import count_tokens as _count_tokens

    def _msg_tokens(msg: dict) -> int:
        c = msg.get("content", "")
        if isinstance(c, str):
            return _count_tokens(c)
        if isinstance(c, list):
            return sum(
                _count_tokens(p.get("text", "")) if isinstance(p, dict) and p.get("type") == "text" else 85
                for p in c
            )
        return _count_tokens(str(c))

    total_tokens = sum(_msg_tokens(m) for m in messages)
    if total_tokens > ctx.token_budget:
        logger.warning("token_budget_exceeded", total=total_tokens, budget=ctx.token_budget)
        messages, total_tokens = _compact_history_for_budget(messages, ctx.token_budget, total_tokens)
        logger.info("token_budget_compacted", remaining=len(messages), final_tokens=total_tokens)

    # Get or create LLM client from context
    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if not client:
        from src.llm.model_manager import model_manager

        agent_model = ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash"
        try:
            routing = await model_manager.get_next_key(agent_model, ctx.company_id)
            client = LLMClient(
                provider=routing.provider,
                model=routing.model,
                api_key=routing.api_key,
                base_url=routing.base_url,
            )
        except Exception as e:
            logger.error("no_llm_client_available", error=str(e))
            raise

    tool_dicts = _build_skill_tool_dicts(skills, ctx)

    tool_choice = ctx.agent.config.tool_choice if ctx.agent and hasattr(ctx.agent, "config") else None

    provider = (getattr(client, "provider", None) or "").upper()
    temperature = 1.0 if provider == "OLLAMA" else 0.3

    # Persist assembled messages for downstream stages (self-review judge context)
    ctx.messages = list(messages)

    reasoning_effort = _resolve_reasoning_effort(ctx)
    if reasoning_effort:
        ctx.reasoning_effort = reasoning_effort

    call_messages = messages
    cached_content_name, call_messages = await _prepare_google_cached_call(
        ctx, client, messages, tool_dicts, static_prefix, dynamic_tail
    )

    gen_kwargs: dict[str, Any] = {
        "messages": call_messages,
        "tools": tool_dicts,
        "temperature": temperature,
        "tool_choice": tool_choice,
    }
    if cached_content_name:
        gen_kwargs["cached_content"] = cached_content_name
    if reasoning_effort:
        gen_kwargs["reasoning_effort"] = reasoning_effort

    response = await client.generate(**gen_kwargs)
    if getattr(response, "reasoning_content", None):
        ctx.reasoning_content = response.reasoning_content
    return response


async def _raw_llm_call(ctx: PipelineContext, messages: list[dict], tools: list | None = None, tool_choice: str | None = None) -> ProviderResponse:
    """Make a follow-up LLM call (with or without tools)."""
    client = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
    if not client:
        from src.llm.client import LLMClient
        from src.llm.model_manager import model_manager

        agent_model = getattr(ctx.llm_client, "model", None) or (ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash")
        routing = await model_manager.get_next_key(agent_model, ctx.company_id)
        client = LLMClient(
            provider=routing.provider,
            model=routing.model,
            api_key=routing.api_key,
            base_url=routing.base_url,
        )

    # Build tool definitions so DeepSeek can understand tool_call history
    if (tools is not None and len(tools) == 0) or tool_choice == "none":
        tool_dicts = None
        effective_tool_choice = "none"
    elif tools is None:
        from src.skills.registry import get_skill_registry
        _registry = get_skill_registry()
        _skills = _registry.get_all()
        tool_dicts = _build_skill_tool_dicts(_skills, ctx)
        effective_tool_choice = tool_choice or "auto"
    else:
        tool_dicts = tools
        effective_tool_choice = tool_choice or "auto"

    # If message has images but current model doesn't support vision, switch to Gemini
    has_images = any(
        isinstance(m.get("content"), list)
        and any(p.get("type") == "image_url" for p in m["content"])
        for m in messages
    )
    if has_images:
        from src.llm.model_capabilities import supports_vision
        client_model = getattr(client, "model", None)
        client_provider = getattr(client, "provider", None)
        if not supports_vision(client_model, client_provider):
            try:
                from src.llm.model_manager import model_manager
                vision_model = "gemini-2.5-flash"
                routing = await model_manager.get_next_key(vision_model, ctx.company_id)
                client = LLMClient(
                    provider=routing.provider,
                    model=routing.model,
                    api_key=routing.api_key,
                    base_url=routing.base_url,
                )
                logger.info("followup_vision_fallback_switched", original_model=client_model, new_model=vision_model)
            except Exception as e:
                logger.warning("followup_vision_fallback_unavailable", error=str(e))

    if tool_choice is None and ctx.agent and hasattr(ctx.agent, "config"):
        effective_tool_choice = ctx.agent.config.tool_choice or effective_tool_choice

    provider = (getattr(client, "provider", None) or "").upper()
    temperature = 1.0 if provider == "OLLAMA" else 0.3

    reasoning_effort = _resolve_reasoning_effort(ctx)
    if reasoning_effort:
        ctx.reasoning_effort = reasoning_effort

    call_messages = messages
    cached_content_name = getattr(ctx, "cached_content_name", "") or ""
    if (
        cached_content_name
        and provider == "GOOGLE"
        and "gemma" not in str(getattr(client, "model", "")).lower()
        and effective_tool_choice != "none"
        and tools is not None
        and len(tools) > 0
    ):
        from src.services.prompt_cache_service import prompt_cache_service

        if prompt_cache_service.is_valid_name(cached_content_name):
            call_messages = _inject_dynamic_tail_into_messages(
                messages, getattr(ctx, "dynamic_prompt_tail", "") or ""
            )
        else:
            ctx.cached_content_name = ""
            cached_content_name = ""
    else:
        cached_content_name = ""

    gen_kwargs: dict[str, Any] = {
        "messages": call_messages,
        "tools": tool_dicts,
        "temperature": temperature,
        "tool_choice": effective_tool_choice,
    }
    if cached_content_name:
        gen_kwargs["cached_content"] = cached_content_name
    if reasoning_effort:
        gen_kwargs["reasoning_effort"] = reasoning_effort

    response = await client.generate(**gen_kwargs)
    if getattr(response, "reasoning_content", None):
        ctx.reasoning_content = response.reasoning_content
    return response


def _build_skill_tool_dicts(skills: list, ctx: PipelineContext) -> list[dict]:
    # Preview mode: the merchant is drafting a reply they may never send, so the
    # model gets context (persona + RAG + history) but no tools — no order
    # drafts, no writes, no approval rows.
    if getattr(ctx, "dry_run", False):
        return []

    tool_dicts: list[dict] = []
    seen_names: set[str] = set()

    for s in skills:
        s_name = getattr(s, "name", "").lower()
        if not s_name or s_name in seen_names:
            continue
        if hasattr(s, "to_openai_tool"):
            spec = s.to_openai_tool()
        elif hasattr(s, "to_json_schema_spec"):
            spec = s.to_json_schema_spec()
        elif hasattr(s, "to_dict"):
            spec = s.to_dict()
        else:
            spec = {
                "type": "function",
                "function": {
                    "name": getattr(s, "name", ""),
                    "description": getattr(s, "description", ""),
                    "parameters": getattr(s, "parameters", {"type": "object", "properties": {}}),
                },
            }
        fn_name = spec.get("function", {}).get("name", s_name).lower()
        if fn_name not in seen_names:
            seen_names.add(fn_name)
            tool_dicts.append(spec)

    allowed = getattr(ctx.agent, "allowed_tools", None) or []
    block_self_edit = _is_customer_or_preview(ctx)
    _blocked_self_edit = frozenset()
    if block_self_edit:
        from src.tools.runtime_inventory import SELF_EDIT_ONLY_TOOLS as _blocked_self_edit

    registry = get_skill_registry()
    for tool_name in allowed:
        tname = str(tool_name).lower().replace(".", "_")
        if block_self_edit and tname in _blocked_self_edit:
            continue
        if tname not in seen_names:
            tool = registry.resolve(tname)
            if tool:
                spec = (
                    tool.to_json_schema_spec() if hasattr(tool, "to_json_schema_spec")
                    else {
                        "type": "function",
                        "function": {"name": tool.name, "description": getattr(tool, "description", ""), "parameters": {"type": "object", "properties": {}}}
                    }
                )
                fn_name = spec.get("function", {}).get("name", tname).lower()
                if fn_name not in seen_names:
                    seen_names.add(fn_name)
                    tool_dicts.append(spec)

    # Tool-schema budget: tool specs ride along on EVERY call and follow-up
    # round but were never counted against ctx.token_budget — with hundreds
    # of catalog tools they could silently crowd out the conversation.
    import json as _json

    tools_chars = len(_json.dumps(tool_dicts, ensure_ascii=False))
    tools_tokens = tools_chars // 4
    ctx.tools_budget_tokens = tools_tokens  # exposed for logging/metrics
    if tools_tokens > 8_000:
        logger.warning(
            "tool_schema_budget_exceeded",
            tools=len(tool_dicts),
            approx_tokens=tools_tokens,
            hint="reduce role tool grants or rely on the store_capability index tool",
        )

    # Deterministic sort by tool name so DeepSeek / OpenAI KV cache prefix stays identical
    tool_dicts.sort(key=lambda t: str((t.get("function") or t).get("name") or "").lower())

    return tool_dicts


# Documented last resort when even the synthesis call fails: one neutral
# line — no persona, no emoji, no business phrasing (radar skill law:
# replies must be LLM-generated from structured context, never templates).
_FALLBACK_NEUTRAL_LINE = (
    "حصلت لحظة انقطاع في المعالجة وطلبك وصلني — جرّب تاني بعد لحظات وهرد عليك فورًا."
)


def _build_evidence_digest(executed: list[dict]) -> str:
    """Compact, LLM-ready digest of what actually executed."""
    lines: list[str] = []
    for item in executed[:8]:
        tool = item.get("tool", "unknown")
        status = item.get("status", "unknown")
        if status == "awaiting_approval":
            lines.append(f"- {tool}: (بانتظار موافقة التاجر — لم تُنفَّذ)")
            continue
        payload_src = (
            _compact_for_llm(item.get("result", {}), tool_name=tool)
            if status == "success"
            else {"error": item.get("error", "")}
        )
        try:
            payload = json.dumps(payload_src, ensure_ascii=False, cls=DecimalEncoder, default=str)[:1200]
        except Exception:
            payload = str(payload_src)[:1200]
        lines.append(f"- {tool} [{status}]: {payload}")
    return "\n".join(lines) or "(لم تُنفَّذ أي أداة)"


async def _synthesize_fallback_reply(ctx: PipelineContext, executed: list[dict]) -> str:
    """Degraded-mode reply synthesis (2026 law: replies are LLM-generated from
    structured context — never hardcoded templates).

    Fired only when the model returned an empty reply after all retries. One
    evidence-grounded call in the agent's own voice replaces the old hardcoded
    Arabic templates so the agent never breaks character."""
    agent = getattr(ctx, "agent", None)
    agent_name = (getattr(agent, "name", "") or "").strip()
    identity = f"اسمك: {agent_name}. " if agent_name else ""

    system_prompt = (
        "أنت مساعد متجر بتكتب رد للعميل بعد ما الأدوات اتنفذت فعليًا. "
        f"{identity}"
        "اكتب ردًا قصيرًا بأسلوبك الطبيعي بناءً على أدلة الأدوات فقط: "
        "لخص النتيجة بلغة أعمال واضحة، ولو فيه أداة فشلت أو مستنية موافقة اذكرها بصدق. "
        "ممنوع تخترع أي معلومة مش في الأدلة، وممنوع الإيموجي."
    )
    messages = [
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": f"طلب العميل: {ctx.message}\n\nأدلة الأدوات المنفَّذة:\n{_build_evidence_digest(executed)}",
        },
    ]
    try:
        response = await _raw_llm_call(ctx, messages, tools=[], tool_choice="none")
        text = (getattr(response, "text", "") or "").strip()
        if text:
            ctx.reply_source = "synthesized"
            return text
    except Exception as exc:
        logger.warning("fallback_synthesis_failed", error=str(exc))
    # Last resort: a fixed line is still a template. Mark it so the API refuses
    # to deliver it as the agent's words (the turn becomes a visible error).
    ctx.reply_source = "template"
    return _FALLBACK_NEUTRAL_LINE


async def _build_followup_messages(
    ctx: PipelineContext, first_response: ProviderResponse, executed: list[dict]
) -> list[dict]:
    """Build messages for the follow-up LLM call after tool execution.
    
    Preserves exact system_prompt and conversation prefix from the initial call
    to guarantee a near-100% KV Cache Hit with DeepSeek and OpenAI-compatible providers.
    """
    agent_instructions = get_agent_instructions(ctx.agent) if ctx.agent else ""
    # Reuse the exact enriched system prompt from _llm_call to preserve prefix cache
    system_prompt = ctx.system_prompt or agent_instructions or _generic_system_prompt()
    followup_directive = _get_followup_directive(ctx.agent)

    messages = [
        {"role": "system", "content": system_prompt},
    ]

    # Add DB-backed conversation history (exact same as primary _llm_call)
    from src.context.assembler import ContextAssembler
    assembler = ContextAssembler()
    history = await assembler.fetch_message_history(ctx, limit=50)
    for msg in history:
        messages.append({"role": msg["role"], "content": msg.get("content", "")})

    # Current user message — matches primary _llm_call byte-for-byte for DeepSeek KV Cache
    from src.context.multimodal import build_user_content
    user_content = build_user_content(ctx.message, ctx.attachments)
    pinned_time_ctx = getattr(ctx, "_turn_time_ctx", None)
    if isinstance(pinned_time_ctx, str) and pinned_time_ctx:
        time_ctx = pinned_time_ctx
    else:
        from datetime import datetime as _dt_now
        _now = _dt_now.now()
        time_ctx = f"[Time: {_now.strftime('%H:%M')} UTC]"
        active_order_ctx = getattr(ctx, "active_order_block", "") or ""
        if active_order_ctx:
            time_ctx = f"{time_ctx}\n\n{active_order_ctx}"
    if isinstance(user_content, str):
        user_content = f"{user_content}\n\n{time_ctx}"
    elif isinstance(user_content, list):
        for part in user_content:
            if isinstance(part, dict) and part.get("type") == "text":
                part["text"] = f"{part.get('text', '')}\n\n{time_ctx}"
                break
        else:
            user_content.insert(0, {"type": "text", "text": time_ctx})
    messages.append({"role": "user", "content": user_content})

    # Assistant response with tool_calls (required by DeepSeek API)
    assistant_msg = {
        "role": "assistant",
        "content": "" if first_response.tool_calls else (first_response.text or ""),
    }
    if first_response.tool_calls:
        assistant_msg["tool_calls"] = first_response.tool_calls
    reasoning = getattr(first_response, "reasoning_content", None)
    if reasoning:
        assistant_msg["reasoning_content"] = reasoning
    messages.append(assistant_msg)

    # Tool results — iterate over tool_calls so every tool message matches an id in assistant.tool_calls
    tool_calls = first_response.tool_calls or []
    for idx, tc in enumerate(tool_calls):
        item = executed[idx] if idx < len(executed) else {}
        status = item.get("status", "unknown")
        result = item.get("result", {})
        error = item.get("error", "")

        tc_id = tc.get("id", f"call_{idx}")
        is_last = (idx == len(tool_calls) - 1)

        if status == "success":
            compacted = _compact_for_llm(result, tool_name=item.get("tool", ""))
            content_str = json.dumps(compacted, ensure_ascii=False, cls=DecimalEncoder, default=str)
            if is_last and followup_directive:
                content_str += f"\n\n[Directive]: {followup_directive}"
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": content_str,
                }
            )
        else:
            if status == "awaiting_approval":
                # Approval gate: surface the full structured payload (including
                # the Arabic reply template) — sending a generic "Execution
                # failed" error made the model apologize or claim a malfunction.
                content_str = json.dumps(result, ensure_ascii=False, cls=DecimalEncoder, default=str)
                if is_last and followup_directive:
                    content_str += f"\n\n[Directive]: {followup_directive}"
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "content": content_str,
                    }
                )
            else:
                err_dict = {"error": error or "Execution failed"}
                err_str = json.dumps(err_dict, ensure_ascii=False, cls=DecimalEncoder, default=str)
                if is_last and followup_directive:
                    err_str += f"\n\n[Directive]: {followup_directive}"
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc_id,
                        "content": err_str,
                    }
                )

    return messages


def _strip_tool_messages(messages: list[dict], executed: list[dict]) -> list[dict]:
    """Remove tool_calls from assistant msgs and convert tool role msgs to system for APIs without tool support."""
    from src.skills.registry import get_skill_registry

    registry = get_skill_registry()
    result = []
    for m in messages:
        if m.get("role") == "tool":
            continue
        msg_copy = dict(m)
        msg_copy.pop("tool_calls", None)
        # Clean empty assistant messages: OpenAI/DeepSeek reject assistant messages with empty text and no tool_calls
        if msg_copy.get("role") == "assistant" and not str(msg_copy.get("content") or "").strip():
            continue
        result.append(msg_copy)

    tool_summaries = []
    for item in executed:
        tool_name = item.get("tool", "")
        status = item.get("status", "")
        result_data = item.get("result", {})
        formatted = None
        tool = registry.resolve(tool_name)
        if tool and hasattr(tool, "format_result") and isinstance(result_data, dict):
            try:
                formatted = tool.format_result(result_data)
            except Exception:
                formatted = None
        if formatted:
            tool_summaries.append(f"[{tool_name}: {formatted}]")
        elif isinstance(result_data, dict) and result_data:
            data_str = json.dumps(result_data, ensure_ascii=False, cls=DecimalEncoder, default=str)
            tool_summaries.append(f"[{tool_name}: {data_str}]")
        else:
            tool_summaries.append(f"[{tool_name}: {'نجاح' if status == 'success' else 'فشل'}]")

    if tool_summaries:
        summary = "نتائج استدعاء الأدوات للطلب:\n" + "\n".join(tool_summaries)
        summary += (
            "\n\n[توجيه حاسم]: بناءً على نتائج الأدوات أعلاه، اكتب الآن ردك للعميل بالعامية المصرية الطبيعية والمباشرة بدون أي وسوم أو أكواد برمجية. "
            "إذا كنت تعرض منتجاً أو سعره، اذكر السعر الفردي وسعر الخصم الأصلي إن وجد، واذكر دائماً عروض الكميات المتاحة (عرض القطعتين وعرض الـ 3 قطع) الموضحة في بيانات المنتج."
        )
        result.append({"role": "system", "content": summary})
    return result


def get_agent_instructions(agent: Any) -> str:
    """Extract the agent's instructions/system prompt from various agent representations."""
    if not agent:
        return ""
    if hasattr(agent, "_get_system_prompt"):
        try:
            prompt = agent._get_system_prompt()
            if prompt:
                return str(prompt)
        except Exception:
            pass
    if hasattr(agent, "instructions"):
        try:
            return str(agent.instructions or "")
        except AttributeError:
            pass
    if hasattr(agent, "default_options") and isinstance(agent.default_options, dict):
        inst = agent.default_options.get("instructions")
        if inst:
            return str(inst)
    if hasattr(agent, "soul") and agent.soul:
        return str(agent.soul)
    return ""


def _technical_formatting_constraints() -> str:
    return """تعليمات التنسيق واستدعاء الأدوات (هام جداً):
1. يجب استدعاء الأدوات باستخدام صيغة tool_calls الرسمية للـ API فقط.
2. يُمنع منعاً باتاً كتابة وسوم XML أو DSML مثل <｜DSML｜tool_calls> في الرد النصي للرسائل.
3. لا تكتب كود JSON داخل علامات اقتباس برمجية (markdown code blocks) في ردك النصي لاستدعاء أداة.
4. إذا قررت استدعاء أداة، يجب ألا تحتوي رسالتك النصية على أي ردود أو نصوص توضيحية — دع الرد النصي فارغاً تماماً واستخدم حقل tool_calls فقط."""


def _generic_system_prompt() -> str:
    return """You are a helpful AI assistant for a business platform.

Guidelines:
1. Use available tools when the user asks for specific information or actions.
2. If the user asks something outside the available tools, answer from general knowledge.
3. Be polite, concise, and professional.
4. Do not invent information not present in tool results.
5. Follow the language and tone set in your agent instructions."""


def _get_followup_directive(agent: Any) -> str:
    """Return the follow-up directive.
    
    Agent language/tone is already in the base_prompt via instructions.
    This adds critical constraints for synthesizing tool results.
    """
    return (
        "Write a natural reply based on the tool results above in the customer's language/dialect. "
        "CRITICAL FOR PRODUCTS/PRICES: When quoting any product price or answering product queries, you MUST state the single unit price (with comparePrice discount if available) "
        "AND ALWAYS state the available bundle offers (offersSummary / quantityOffers, like the 2-piece and 3-piece offers) from the tool results. "
        "If the results don't contain all the needed information, share what's available and ask for the rest."
    )
