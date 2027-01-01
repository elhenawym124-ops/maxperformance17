from __future__ import annotations

import asyncio
import json
import re
import time
import uuid
from decimal import Decimal
from typing import Any

import structlog
from pydantic import ValidationError

from src.guardrails.input import INPUT_GUARDRAILS
from src.llm.client import LLMClient, ProviderResponse
from src.pipeline.save_claim import claims_unsent_save, save_claim_followup
from src.pipeline.staff_execution import (
    CONTINUE_PAST_APPROVAL,
    STAFF_FOLLOWUP_DIRECTIVE,
    finish_followup,
    refused_after_check,
    serves_staff,
    stops_early,
)
from src.pipeline.stopped_tool import _auto_flag_unbacked_enabled, hand_over_if_promised
from src.pipeline.customer_reply_guards import hand_over_unbacked_followup_promise
from src.tools.facts import ToolNames
from src.tools.agent_budget import (
    STAFF_RUN_MIN_ROUNDS,
    STAFF_RUN_MIN_TOOL_CALLS,
    resolve_max_rounds,
    resolve_max_tool_calls,
)
from src.pipeline.context import PipelineContext
from src.pipeline.live_events import LiveReply, emit_live, live_listener
from src.pipeline.provider_errors import provider_error_result
from src.skills.integration import _iter_allowed_skills_meta as _iter_skill_meta, get_skills_block
from src.skills.registry import get_skill_registry
from src.tools.controls import (
    TOOL_BLOCKED_ERROR,
    TOOL_BLOCKED_MESSAGE,
    is_tool_blocked,
    refresh_controls,
    tool_description,
)
from src.tools import on_demand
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
OPEN_MODE_BLOCKED_TOOLS = ToolNames(lambda facts: facts.always_ask, "payment_execute")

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
        "report_platform_request",
        "save_owner_knowledge",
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


def _past_approval(ctx: PipelineContext) -> str:
    return CONTINUE_PAST_APPROVAL if serves_staff(ctx) else ""


def _should_finish(ctx: PipelineContext, reply: str | None, executed: list[dict[str, Any]]) -> bool:
    """Ask a staff run once per turn to go on, when its reply stops before the task is done."""
    if ctx.finish_checked or ctx.dry_run or not serves_staff(ctx) or not stops_early(reply, executed, ctx.message):
        return False
    ctx.finish_checked = True
    logger.info("staff_reply_stops_early", company_id=ctx.company_id, executed=len(executed))
    return True


def _is_customer_preview(ctx: PipelineContext) -> bool:
    """True only for the agent-profile customer_preview simulation toggle."""
    mem_ctx = getattr(ctx, "external_memory_context", None) or getattr(ctx, "memory_context", None)
    if not isinstance(mem_ctx, dict):
        return False
    return str(mem_ctx.get("chatMode") or mem_ctx.get("chat_mode") or "").strip().lower() == "customer_preview"


def _extract_channel_tool_profiles(agent: Any) -> dict[str, list[str]]:
    """Read optional channelToolProfiles from the runtime agent or its template fallback."""
    if not agent:
        return {}
    direct = getattr(agent, "channel_tool_profiles", None)
    if isinstance(direct, dict) and direct:
        return direct

    cfg = getattr(agent, "config", None)
    raw_cfg = getattr(cfg, "config", None) if cfg is not None and not isinstance(cfg, dict) else cfg
    if isinstance(raw_cfg, dict):
        from_cfg = raw_cfg.get("channelToolProfiles") or raw_cfg.get("channel_tool_profiles")
        if isinstance(from_cfg, dict) and from_cfg:
            return from_cfg

    policies = getattr(agent, "policies", None)
    if isinstance(policies, dict):
        from_pol = policies.get("channelToolProfiles") or policies.get("channel_tool_profiles")
        if isinstance(from_pol, dict) and from_pol:
            return from_pol

    slug = str(getattr(agent, "template_slug", None) or getattr(agent, "templateSlug", None) or "").strip()
    if slug:
        try:
            from src.prompts.template_registry import get_prompt_registry

            tpl = get_prompt_registry().get_template(slug)
            if tpl and isinstance(tpl.channel_tool_profiles, dict) and tpl.channel_tool_profiles:
                return tpl.channel_tool_profiles
        except Exception:
            pass
    return {}


# Skill progressive-disclosure meta-tools: never blocked by channelToolProfiles
# when the agent declares allowed_skills (load_skill / read_skill_resource).
_SKILL_LOADER_TOOLS = frozenset({"load_skill", "read_skill_resource"})


def _resolve_channel_tool_profile(ctx: PipelineContext) -> set[str] | None:
    """Return the canonical tool allowlist for the current channel profile, or None if unscoped."""
    agent = getattr(ctx, "agent", None)
    profiles = _extract_channel_tool_profiles(agent)
    if not profiles:
        return None

    normalized: dict[str, list[str]] = {
        str(k).strip().lower(): list(v)
        for k, v in profiles.items()
        if isinstance(v, (list, tuple, set)) and len(v) > 0
    }
    if not normalized:
        return None

    is_customer = _is_customer_or_preview(ctx)
    channel_key = str(getattr(ctx, "channel", None) or "").strip().lower()
    # In customer_preview on dashboard, always apply the customer profile (never merchant/dashboard).
    candidates: list[str] = []
    if is_customer:
        if channel_key and channel_key != "dashboard":
            candidates.append(channel_key)
        candidates.append("customer")
    else:
        if channel_key:
            candidates.append(channel_key)
        candidates.extend(["merchant", "dashboard"])

    for key in candidates:
        raw_list = normalized.get(key)
        if raw_list:
            return {canonical_tool_name(t).lower() for t in raw_list if str(t or "").strip()}
    return None


def _is_customer_run(ctx: PipelineContext) -> bool:
    """True when a customer, not a member of staff, is on the other side of this run."""
    if bool(getattr(ctx, "is_customer_channel", False)):
        return True
    try:
        from src.pipeline.reply_policy import is_customer_channel

        return is_customer_channel(getattr(ctx, "channel", None))
    except Exception:
        # Unknown audience: keep the tighter rules.
        return True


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
    return not _is_customer_run(ctx)


def _budget_notice(ctx: PipelineContext, reached: str) -> str:
    """What the model is told once the turn has no steps left."""
    if _is_customer_run(ctx):
        return (
            f"[Budget]: {reached} "
            "Do not call additional tools — summarize the verified results for the user immediately in their language."
        )
    return (
        f"[Budget]: {reached} Do not call tools. In the user's language: say briefly what was completed "
        "(verified results only), what is still left, and that replying «كمّل» continues from here."
    )


def _dialable_phone(value: Any) -> str | None:
    """Digits-only phone when it looks dialable (8..15 digits), else None."""
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if 8 <= len(digits) <= 15 else None


def _normalize_tool_args_sig(raw_args: Any) -> str:
    """Canonical signature for tool arguments so retry guard distinguishes fixed retries from loops."""
    try:
        if isinstance(raw_args, str):
            return json.dumps(json.loads(raw_args), sort_keys=True, ensure_ascii=False)
        return json.dumps(raw_args or {}, sort_keys=True, ensure_ascii=False, default=str)
    except Exception:
        return str(raw_args)


def _should_skip_failed_tool_call(
    executed: list[dict[str, Any]],
    func_name: str,
    raw_args: Any,
    *,
    max_failures_per_tool: int = 2,
) -> tuple[bool, str]:
    """Allow self-correcting retries with changed args up to `max_failures_per_tool`."""
    norm_args = _normalize_tool_args_sig(raw_args)
    prior_failures = [
        ex
        for ex in executed
        if ex.get("tool") == func_name
        and ex.get("status") not in ("success", "awaiting_approval")
    ]
    if not prior_failures:
        return False, norm_args
    if any(ex.get("_args_sig") == norm_args for ex in prior_failures):
        return True, norm_args
    if len(prior_failures) >= max_failures_per_tool:
        return True, norm_args
    return False, norm_args


async def _execute_one_tool(ctx: PipelineContext, registry: Any, tc: dict) -> dict:
    """Execute a single tool call from an LLM response."""
    func_name = tc.get("function", {}).get("name", "")
    arguments_str = tc.get("function", {}).get("arguments", "{}")
    args_sig = _normalize_tool_args_sig(arguments_str)

    if isinstance(arguments_str, str):
        try:
            arguments = json.loads(arguments_str)
        except json.JSONDecodeError:
            return {"tool": func_name, "status": "parse_error", "_args_sig": args_sig, "error": f"Invalid JSON: {arguments_str[:200]}"}
    else:
        arguments = arguments_str

    if not isinstance(arguments, dict):
        return {"tool": func_name, "status": "parse_error", "_args_sig": args_sig, "error": "Tool arguments must be a JSON object"}

    tool = registry.resolve(func_name)
    if not tool:
        logger.warning("unknown_tool_called", name=func_name)
        return {"tool": func_name, "status": "unknown"}

    if getattr(ctx, "finish_checked", False) and refused_after_check(func_name, tool, arguments):
        logger.info("unasked_write_refused", tool=func_name, company_id=ctx.company_id)
        return {
            "tool": func_name,
            "status": "forbidden",
            "_args_sig": args_sig,
            "error": "The person did not ask for this action yet. Say in one short line what you would do and let them decide.",
            "result": {"success": False, "error": "NEEDS_THE_PERSONS_WORD"},
        }

    if await is_tool_blocked(ctx.company_id, func_name):
        logger.warning("tool_blocked_by_platform_switch", tool=func_name, company_id=ctx.company_id)
        return {
            "tool": func_name,
            "status": "forbidden",
            "error": TOOL_BLOCKED_MESSAGE,
            "result": {"success": False, "error": TOOL_BLOCKED_ERROR},
        }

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
        if getattr(ctx.agent, "allowed_skills", None):
            _allowed_runtime_tools.update(_SKILL_LOADER_TOOLS)

    from src.pipeline.agent_scope import asking_user_scope
    from src.tools.runtime_inventory import OWNER_WHATSAPP_TOOLS, SIGNED_IN_USER_TOOLS, is_owner_whatsapp, signed_in_user

    # Whatever agent answers on that number, a linked owner may ask it about all their companies.
    _asker = None if _is_customer_or_preview(ctx) else signed_in_user(ctx)
    _is_linked_owner_tool = bool(
        _asker and is_owner_whatsapp(ctx.channel) and canonical_tool_name(func_name).lower() in SIGNED_IN_USER_TOOLS
    )

    _is_owner_tool = canonical_tool_name(func_name).lower() in OWNER_WHATSAPP_TOOLS
    if _is_owner_tool:
        if not is_owner_whatsapp(getattr(ctx, "channel", None)) or _is_customer_or_preview(ctx):
            logger.warning(
                "owner_tool_blocked_outside_owner_whatsapp",
                tool=func_name,
                channel=getattr(ctx, "channel", None),
                company_id=ctx.company_id,
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": f"Tool '{func_name}' works only in the owner's own WhatsApp conversation",
                "result": {"success": False, "error": "OWNER_WHATSAPP_ONLY"},
            }
        # A voice note reaches us as a transcript, and a misheard price would be
        # quoted to every customer: the owner confirms the numbers first.
        _memory = getattr(ctx, "external_memory_context", None)
        if isinstance(_memory, dict) and _memory.get("isVoiceInput") and re.search(r"\d", str(ctx.message or "")):
            return {
                "tool": func_name,
                "status": "error",
                "error": (
                    "NOT SAVED YET: these numbers came from a voice transcript. Restate every number and date "
                    "to the owner, ask them to confirm, and call the tool again after they confirm."
                ),
                "result": {"success": False, "error": "CONFIRM_VOICE_NUMBERS_FIRST"},
            }
        if _allowed_runtime_tools is not None:
            _allowed_runtime_tools |= OWNER_WHATSAPP_TOOLS
    if _is_linked_owner_tool and _allowed_runtime_tools is not None:
        _allowed_runtime_tools |= SIGNED_IN_USER_TOOLS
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
                    f"Tool '{func_name}' is forbidden for this agent by contract — "
                    "do not call it or claim it was executed."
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
    # A blank value counts as absent: the model sees the field in the schema
    # and sometimes echoes it back as null / "".
    thread_ref = getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None)
    if thread_ref and not str(arguments.get("conversation_id") or "").strip():
        arguments = {**arguments, "conversation_id": str(thread_ref)}

    effective_user_id = ctx.customer_id if (ctx.customer_id and ctx.customer_id != "anonymous") else None
    if effective_user_id:
        # Actor isolation: verified user/customer ID always overrides any model-supplied user_id
        arguments = {**arguments, "user_id": str(effective_user_id)}
    elif func_name.startswith("desktop_") and "user_id" in arguments:
        # A desktop command runs on the asking person's computer. With nobody behind
        # the run, the model may not name a person to aim it at.
        arguments = {k: v for k, v in arguments.items() if k != "user_id"}

    # Self-edit tools must know WHICH agent is running, and the model must never
    # decide it: a lost scope let the model's guessed category decide where a
    # rule lands — an education-center rule went into the store's sales playbook
    # (2026-12-12, agentchat_1797113866907_5iyvw). The verified agent from the
    # pipeline context overwrites any value the model supplied.
    from src.tools.names import canonical_tool_name as _canonical_name
    from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, SELF_EDIT_ONLY_TOOLS

    _canonical_lower = _canonical_name(func_name).lower()
    if _canonical_lower in (SELF_EDIT_ONLY_TOOLS | MERCHANT_OPS_ONLY_TOOLS) and _is_customer_or_preview(ctx):
        is_ops_block = _canonical_lower in MERCHANT_OPS_ONLY_TOOLS
        logger.warning(
            "merchant_ops_tool_blocked_on_customer_channel" if is_ops_block else "self_edit_tool_blocked_on_customer_channel",
            tool=func_name,
            channel=getattr(ctx, "channel", None),
            company_id=ctx.company_id,
            agent=str(getattr(ctx.agent, "id", "") or ""),
        )
        return {
            "tool": func_name,
            "status": "forbidden",
            "error": (
                "Store-wide shipping rate and bulk operations configuration tools are restricted to merchant/dashboard sessions."
                if is_ops_block
                else "Instruction and skill inspection/editing tools are restricted to admin/training channels and forbidden on customer channels."
            ),
            "result": {
                "success": False,
                "error": "MERCHANT_OPS_FORBIDDEN_ON_CUSTOMER_CHANNEL" if is_ops_block else "SELF_EDIT_FORBIDDEN_ON_CUSTOMER_CHANNEL",
            },
        }

    if _canonical_lower.startswith("desktop_") and _is_customer_or_preview(ctx):
        # A desktop command runs on the computer of the staff member who asks for it. On a
        # customer conversation the "asker" is whatever id the customer's side sent.
        logger.warning(
            "desktop_tool_blocked_on_customer_channel",
            tool=func_name,
            channel=getattr(ctx, "channel", None),
            company_id=ctx.company_id,
        )
        return {
            "tool": func_name,
            "status": "forbidden",
            "error": "Desktop browser and local server tools run only in a staff member's own chat with the agent, never on customer conversations or previews.",
            "result": {"success": False, "error": "DESKTOP_FORBIDDEN_ON_CUSTOMER_CHANNEL"},
        }

    if _is_customer_preview(ctx):
        from src.pipeline.approval_policy import is_read_action
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

        _is_mutating = _canonical_lower in DIRECT_WRITE_TOOL_NAMES or (
            _canonical_lower in WRITE_TOOL_NAMES and not is_read_action(func_name, arguments)
        )
        if _is_mutating:
            logger.warning(
                "preview_write_tool_blocked",
                tool=func_name,
                channel=getattr(ctx, "channel", None),
                company_id=ctx.company_id,
                agent=str(getattr(getattr(ctx, "agent", None), "id", "") or ""),
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": "customer_preview is read-only: mutating and externally-visible tools are never executed in preview mode.",
                "result": {"success": False, "error": "CUSTOMER_PREVIEW_READ_ONLY"},
            }

    _channel_profile = _resolve_channel_tool_profile(ctx)
    if (
        _channel_profile is not None
        and not _is_owner_tool
        and not _is_linked_owner_tool
        and _canonical_lower not in _channel_profile
        and not (
            _canonical_lower in _SKILL_LOADER_TOOLS
            and bool(getattr(getattr(ctx, "agent", None), "allowed_skills", None))
        )
    ):
        logger.warning(
            "tool_blocked_by_channel_profile",
            tool=func_name,
            channel=getattr(ctx, "channel", None),
            is_customer=_is_customer_or_preview(ctx),
            company_id=ctx.company_id,
            agent=str(getattr(getattr(ctx, "agent", None), "id", "") or ""),
        )
        return {
            "tool": func_name,
            "status": "forbidden",
            "error": (
                f"Tool '{func_name}' is outside this agent's channel tool profile for the current channel — "
                "do not call it or claim it was executed."
            ),
            "result": {"success": False, "error": "TOOL_OUTSIDE_CHANNEL_PROFILE"},
        }

    _active_carrier_caps = getattr(ctx, "active_carrier_capabilities", None)
    if _active_carrier_caps is not None:
        from src.tools.carrier_scope import required_carrier_capability

        _req_carrier_cap = required_carrier_capability(_canonical_lower)
        if _req_carrier_cap and _req_carrier_cap not in _active_carrier_caps:
            logger.warning(
                "tool_blocked_by_carrier_capability",
                tool=func_name,
                required_capability=_req_carrier_cap,
                company_id=ctx.company_id,
                agent=str(getattr(getattr(ctx, "agent", None), "id", "") or ""),
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": (
                    f"Tool '{func_name}' requires carrier capability '{_req_carrier_cap}' "
                    "which is not supported by this store's active shipping carriers — escalate to human instead."
                ),
                "result": {"success": False, "error": "CARRIER_CAPABILITY_UNSUPPORTED"},
            }

    _active_app_slugs = getattr(ctx, "active_app_slugs", None)
    if _active_app_slugs is not None:
        from src.tools.app_bindings import app_slug_for_tool
        from src.tools.app_scope import APP_INACTIVE_MESSAGE

        _req_app_slug = app_slug_for_tool(_canonical_lower)
        if _req_app_slug and _req_app_slug not in _active_app_slugs:
            logger.warning(
                "tool_blocked_by_app_scope",
                tool=func_name,
                required_app=_req_app_slug,
                company_id=ctx.company_id,
                agent=str(getattr(getattr(ctx, "agent", None), "id", "") or ""),
            )
            return {
                "tool": func_name,
                "status": "forbidden",
                "error": APP_INACTIVE_MESSAGE,
                "result": {
                    "success": False,
                    "error": "APP_NOT_ACTIVE",
                    "app_slug": _req_app_slug,
                    "suggested_action": (
                        f"يمكنك فحص حالة التطبيق '{_req_app_slug}' عبر workspace_apps_list "
                        "أو اقتراح تفعيله/تجديده بموافقة التاجر عبر workspace_app_manage."
                    ),
                },
            }

    if _canonical_name(func_name) == "search_tools":
        arguments = {
            **arguments,
            "agent_role": str(getattr(getattr(ctx, "agent", None), "role", "") or "") or None,
            "held_tools": [spec["function"]["name"] for spec in getattr(ctx, "tool_specs", None) or []],
        }
    if _canonical_name(func_name) == "manage_todo":
        arguments = {**arguments, "conversation_id": str(ctx.conversation_id or ctx.thread_id or "")}
    if _canonical_name(func_name) == "update_agent_capabilities":
        # How long the agent keeps a tool is the owner's choice, and which conversation it is lent to is a fact.
        arguments = {k: v for k, v in arguments.items() if k not in ("duration", "thread_id")}
        chat_thread_id = getattr(getattr(ctx, "agent", None), "chat_thread_id", None)
        if chat_thread_id:
            arguments["thread_id"] = chat_thread_id

    if _canonical_name(func_name) in _SELF_EDIT_ARG_TOOLS:
        agent_obj = getattr(ctx, "agent", None)
        agent_ref_val = str(getattr(agent_obj, "id", "") or "").strip()
        agent_role_val = str(getattr(agent_obj, "role", "") or "").strip()
        if agent_ref_val:
            arguments = {**arguments, "agent_id": agent_ref_val}
        if agent_role_val and _canonical_name(func_name) in ("record_learned_rule", "save_owner_knowledge"):
            # Both keys, so the approval card and the executed write agree: the
            # role decides the playbook, the model's guessed category does not.
            arguments = {
                **arguments,
                "agent_role": agent_role_val,
                "rule_category": agent_role_val,
            }
        if _canonical_name(func_name) == "report_platform_request":
            agent_name_val = str(getattr(agent_obj, "name", "") or "").strip()
            req_thread = str(getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None) or "").strip()
            arguments = {
                **arguments,
                **({"agent_role": agent_role_val} if agent_role_val else {}),
                **({"agent_name": agent_name_val} if agent_name_val else {}),
                **({"thread_id": req_thread} if req_thread else {}),
                **({"requested_by": str(effective_user_id)} if effective_user_id else {}),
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

    # `order_create_pending` only: the order's audit row must name the agent
    # that registered it. The task scope (agent_scope) is not visible inside the
    # workflow executor, so take the verified agent from the pipeline context
    # and overwrite anything the model sent (found live 2026-12-14: «الوكيل None»).
    if _canonical_name(func_name) == "order_create_pending":
        agent_obj = getattr(ctx, "agent", None)
        agent_ref = str(getattr(agent_obj, "id", "") or "").strip()
        if agent_ref:
            arguments = {**arguments, "agent_id": agent_ref}
        agent_display = str(getattr(agent_obj, "name", "") or "").strip()
        if agent_display:
            arguments = {**arguments, "agent_name": agent_display}

    # Desktop commands only: the person sees, on their own computer, which agent
    # did what there. The name comes from the verified agent of this run; one the
    # model sent is dropped.
    if _canonical_name(func_name).startswith("desktop_"):
        agent_display = str(getattr(getattr(ctx, "agent", None), "name", "") or "").strip()
        arguments = {k: v for k, v in arguments.items() if k != "agent_name"}
        if agent_display:
            arguments = {**arguments, "agent_name": agent_display}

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

    # Agency per-action approval policy (`HUMAN` / `AUTO` / `AUTO_WITH_LIMITS`)
    # overrides the coarse agent-level mode when explicitly configured for an
    # agency action on a non-customer channel.
    agency_policy_configured = False
    agency_limit_exceeded = False
    agency_fallback_reason: str | None = None
    canonical_name = canonical_tool_name(func_name)
    if (
        is_write_approval
        and not arguments.get("approved")
        and canonical_name not in OPEN_MODE_BLOCKED_TOOLS
        and not _is_customer_or_preview(ctx)
    ):
        from src.pipeline.agency_approval_policy import (
            AGENCY_APPROVAL_ACTIONS,
            resolve_agency_approval_decision,
        )

        if canonical_name in AGENCY_APPROVAL_ACTIONS:
            agency_decision = await resolve_agency_approval_decision(
                company_id=ctx.company_id,
                tool_name=canonical_name,
                arguments=arguments,
                session=getattr(ctx, "session", None),
            )
            agency_policy_configured = bool(agency_decision.get("configured"))
            agency_limit_exceeded = (
                agency_policy_configured
                and str(agency_decision.get("mode") or "").upper() == "AUTO_WITH_LIMITS"
                and not agency_decision.get("auto_execute")
            )
            agency_fallback_reason = agency_decision.get("fallback_reason")
            if agency_decision.get("auto_execute"):
                logger.info(
                    "agency_action_auto_approved",
                    name=canonical_name,
                    mode=agency_decision.get("mode"),
                    company_id=ctx.company_id,
                )
                is_write_approval = False
                if ctx.company_id:
                    try:
                        from src.tools.repositories.audit_repository import log_agent_audit_event

                        await log_agent_audit_event(
                            company_id=ctx.company_id,
                            action="AGENCY_APPROVAL_AUTO_EXECUTED",
                            description=f"Agency approval mode ({agency_decision.get('mode')}): auto-executed {canonical_name}",
                            category="AI_AGENT",
                            severity="MEDIUM",
                            metadata={
                                "tool": canonical_name,
                                "mode": agency_decision.get("mode"),
                                "amount": agency_decision.get("amount"),
                                "daily_count": agency_decision.get("daily_count"),
                            },
                        )
                    except Exception:
                        pass

    # Merchant-set "open" mode: the agent runs write tools unattended, except
    # the irreversible money/cancel set or agency actions governed by an explicit
    # per-action policy (`HUMAN` / `AUTO_WITH_LIMITS` cap exceeded).
    if (
        is_write_approval
        and not agency_policy_configured
        and canonical_name not in OPEN_MODE_BLOCKED_TOOLS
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
                    description=f"Open mode: auto-executed {func_name} without approval wait",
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
                err_msg = str(draft_check.get("error") or "Failed to prepare instruction update draft.")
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
            policy_run = await _run_under_trust_policy(ctx, func_name, enriched_args, _asker, args_sig)
            if policy_run is not None:
                return policy_run
            awaiting = {
                "status": "awaiting_approval",
                "action_type": func_name,
                "action_args": enriched_args,
                "company_id": ctx.company_id,
                "conflict_warnings": draft_check.get("conflict_warnings") or [],
                "message": (
                    "INSTRUCTION_UPDATE_PENDING_APPROVAL: No error occurred. Summarize the proposed change "
                    "in two concise lines in the user's language and ask them to approve and execute it via "
                    "the approval card. Never claim the update already applied or ask for manual editing."
                )
                + _past_approval(ctx),
            }
            return {"tool": func_name, **awaiting, "result": awaiting}

        if _canonical_name(func_name) == "update_agent_capabilities":
            from src.tools.definitions.tenant_learning import prepare_capabilities_draft

            draft_check = await prepare_capabilities_draft(arguments)
            # Ready at once if it was its own all along, or as soon as the owner approves.
            on_demand.load(ctx, arguments.get("tools") or [])
            if draft_check.get("status") != "awaiting_approval":
                err_msg = str(draft_check.get("error") or "Failed to prepare the tool request.")
                return {"tool": func_name, "status": "failed", "error": err_msg, "result": draft_check}
            cap_args = dict(draft_check["action_args"])
            policy_run = await _run_under_trust_policy(ctx, func_name, cap_args, _asker, args_sig)
            if policy_run is not None:
                return policy_run
            awaiting = {
                "status": "awaiting_approval",
                "action_type": func_name,
                "action_args": cap_args,
                "company_id": ctx.company_id,
                "message": (
                    "TOOL_REQUEST_PENDING_APPROVAL: No error occurred. Tell the user in one or two lines, in their language, what you "
                    "need and why, and that you continue once they approve the card. You do not have it yet: never claim you used it."
                )
                + _past_approval(ctx),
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

        if canonical_tool_name(func_name) == "email_send":
            from src.tools.definitions.connections import mailbox_missing

            missing = await mailbox_missing(ctx.company_id)
            if missing:
                return {"tool": func_name, "status": "failed", "error": missing["message"], "result": missing}

        # Validate schema before emitting an approval card so malformed arguments fail immediately.
        if func_name in (
            "competitor_save",
            "education_subject_create",
            "education_package_create",
            "education_package_update",
            "education_demo_lead_assign",
            "store_design_publish",
            "store_design_restore",
            "channel_listing_publish",
            "desktop_browser_act",
        ):
            try:
                validated_input = tool.input_model(**arguments)
                if (
                    canonical_tool_name(func_name) == "desktop_browser_act"
                    and getattr(validated_input, "action", None) == "batch"
                    and not getattr(validated_input, "steps", None)
                ):
                    raise ValueError("steps is required when action='batch'")
            except ValueError as invalid:
                return {
                    "tool": func_name,
                    "status": "failed",
                    "error": str(invalid)[:500],
                    "result": {"success": False, "error": str(invalid)[:500]},
                }

        if canonical_tool_name(func_name) == "facebook_ad_bulk_action":
            from src.tools.definitions.facebook_ads import plan_bulk_action

            try:
                plan = await plan_bulk_action(arguments)
            except ValueError as invalid:
                plan = {"success": False, "error": str(invalid)[:500]}
            if not plan["success"]:
                return {"tool": func_name, "status": "failed", "error": plan["error"], "result": plan}
            # The card shows this text: the merchant approves names and an account, not a list of numbers.
            arguments = {**arguments, "summary": plan["summary"]}

        lead_plan_summary = None
        if canonical_tool_name(func_name) == "education_demo_lead_assign":
            from src.tools.education_tools import apply_demo_lead_plan, plan_demo_lead_assign

            if not _asker:
                refusal = {
                    "success": False,
                    "error": "SIGN_IN_REQUIRED",
                    "message": "توزيع الليدز متاح للمشرف من حسابه بس.",
                }
                return {"tool": func_name, "status": "failed", "error": refusal["error"], "result": refusal}
            plan = await plan_demo_lead_assign(
                ctx.company_id,
                _asker,
                from_employee=arguments.get("from_employee") or "",
                to_employees=arguments.get("to_employees") or [],
                lead_ids=arguments.get("lead_ids") or [],
                count=arguments.get("count"),
            )
            if not plan.get("success"):
                return {
                    "tool": func_name,
                    "status": "failed",
                    "error": str(plan.get("error") or "تعذر تجهيز توزيع الليدز"),
                    "result": plan,
                }
            # On WhatsApp the injected user_id is a customer row; the approved run needs the person.
            arguments = {**apply_demo_lead_plan(arguments, plan), "user_id": _asker}
            lead_plan_summary = plan.get("summary")

        workspace_app_summary = None
        if canonical_tool_name(func_name) == "workspace_app_manage":
            from src.tools.definitions.workspace_apps import prepare_workspace_app_approval

            plan = await prepare_workspace_app_approval({**arguments, "company_id": ctx.company_id})
            if not plan.get("success"):
                return {
                    "tool": func_name,
                    "status": "failed",
                    "error": str(plan.get("error") or plan.get("message") or "تعذر تجهيز طلب إدارة التطبيق"),
                    "result": plan,
                }
            arguments = dict(plan["action_args"])
            workspace_app_summary = plan.get("summary")

        hr_status_summary = None
        if canonical_tool_name(func_name) == "hr_employee_status_update":
            from src.tools.definitions.hr import prepare_hr_employee_status_update

            plan = await prepare_hr_employee_status_update(
                {**arguments, "company_id": ctx.company_id},
                asker_user_id=_asker,
            )
            if not plan.get("success"):
                return {
                    "tool": func_name,
                    "status": "failed",
                    "error": str(plan.get("error") or "تعذر تجهيز طلب تعديل حالة الموظف"),
                    "result": plan,
                }
            arguments = dict(plan["action_args"])
            hr_status_summary = plan.get("summary")

        hire_summary = None
        if canonical_tool_name(func_name) == "agent_spawn":
            from src.tools.definitions.agents import plan_agent_hire

            plan = await plan_agent_hire({**arguments, "company_id": ctx.company_id}, _asker)
            if not plan["success"]:
                return {"tool": func_name, "status": "failed", "error": plan["error"], "result": plan}
            arguments = plan["action_args"]
            hire_summary = plan["summary"]

        # Checked and prepared exactly as for an approval card. If an owner's trust policy
        # (per-tool or full-permissions) covers it, it runs now and the task goes on;
        # otherwise it waits for a person. An explicit agency AUTO_WITH_LIMITS cap breach
        # still wins over a trust policy, whereas the default agency HUMAN mode does not
        # silence an explicit owner trust policy.
        if not agency_limit_exceeded:
            policy_run = await _run_under_trust_policy(ctx, func_name, arguments, _asker, args_sig)
            if policy_run is not None:
                return policy_run

        # Log pending approval in audit trail
        if ctx.company_id:
            try:
                from src.tools.repositories.audit_repository import log_agent_audit_event
                await log_agent_audit_event(
                    company_id=ctx.company_id,
                    action=f"{func_name.upper()}_REQUESTED",
                    description=f"Sensitive action awaiting merchant approval: {func_name}",
                    category="AI_AGENT",
                    severity="LOW",
                    metadata={"tool": func_name, "arguments": {k: str(v)[:150] for k, v in arguments.items() if k != "company_id"}},
                )
            except Exception:
                pass

        plan_summary = lead_plan_summary or workspace_app_summary or hr_status_summary or hire_summary
        prefix_parts = [p for p in (agency_fallback_reason, workspace_app_summary, hr_status_summary, hire_summary) if p]
        prefix_text = f"{' — '.join(prefix_parts)} — " if prefix_parts else ""
        awaiting = {
            "status": "awaiting_approval",
            "action_type": func_name,
            "action_args": arguments,
            "company_id": ctx.company_id,
            **({"summary": plan_summary} if plan_summary else {}),
            **({"reason": agency_fallback_reason} if agency_fallback_reason else {}),
            "message": (
                prefix_text
                + "ACTION_PENDING_APPROVAL: No error occurred. Inform the user in their language/dialect "
                "that the action is prepared and awaiting their approval, with a concise summary of what "
                "will happen once approved. Never claim the action already executed, never apologize for "
                "a failure, and never tell the user to contact support."
                + _past_approval(ctx)
            ),
        }
        return {"tool": func_name, **awaiting, "result": awaiting}

    _tool_t0 = time.monotonic()
    _recorded_status = "error"
    _recorded_output: Any = None
    _recorded_error: str | None = None
    try:
        validated = tool.input_model(**arguments)
        with asking_user_scope(_asker, ctx.company_id):
            result = await tool.func(validated)
        tool_status = "success"
        if isinstance(result, dict) and (
            result.get("success") is False
            or bool(result.get("error"))
            or result.get("status") in ("DELEGATION_FAILED", "failed", "error")
        ):
            tool_status = "failed"
            _recorded_error = str(result.get("error") or result.get("message") or "")[:500] or None
        _recorded_status = tool_status
        _recorded_output = result
        return {"tool": func_name, "status": tool_status, "_args_sig": args_sig, "result": result}
    except ValidationError as e:
        error_details = []
        for err in e.errors():
            loc = ".".join(str(x) for x in err.get("loc", []))
            msg = err.get("msg", "")
            error_details.append(f"- Parameter '{loc}': {msg}")
        error_msg = "Validation failed for tool arguments:\n" + "\n".join(error_details)
        logger.warning("tool_validation_failed", name=func_name, error=error_msg)
        _recorded_status = "validation_error"
        _recorded_error = error_msg[:500]
        return {"tool": func_name, "status": "error", "_args_sig": args_sig, "error": error_msg}
    except Exception as e:
        logger.error("tool_execution_failed", name=func_name, error=str(e))
        _recorded_status = "error"
        _recorded_error = str(e)[:500]
        return {"tool": func_name, "status": "error", "_args_sig": args_sig, "error": str(e)}
    finally:
        _elapsed_s = max(0.0, time.monotonic() - _tool_t0)
        try:
            from src.observability.metrics import TOOL_CALL_DURATION, TOOL_CALLS_TOTAL
            TOOL_CALL_DURATION.labels(tool_name=func_name).observe(_elapsed_s)
            TOOL_CALLS_TOTAL.labels(tool_name=func_name, status=_recorded_status).inc()
        except Exception:
            pass
        await _record_tool_call_telemetry(
            ctx=ctx,
            tool_name=func_name,
            arguments=arguments,
            output=_recorded_output,
            status=_recorded_status,
            error_message=_recorded_error,
            latency_ms=int(_elapsed_s * 1000),
        )


async def _run_under_trust_policy(
    ctx: PipelineContext,
    func_name: str,
    arguments: dict[str, Any],
    asker: str | None,
    args_sig: str,
) -> dict[str, Any] | None:
    """Run a gated action that an owner's trust policy covers, the way an approved draft runs.

    None when nothing covers it: the action then waits for a person, as before. The backend
    owns the policies and counts each use; here it is only asked.
    """
    canonical = canonical_tool_name(func_name)
    # A preview never writes, and MCP actions cannot run through approvals at all.
    if _is_customer_preview(ctx) or getattr(ctx, "dry_run", False) or canonical.startswith("mcp_"):
        return None
    # A customer who wants another size or colour has come through as a cancellation, so an order is
    # cancelled unattended only when a signed-in member of staff asked. The backend refuses it too, but
    # a deploy restarts this service minutes before the backend.
    if canonical == "order_cancel" and not asker:
        return None

    from src.pipeline.trust_policy import evaluate_trust_policy

    mem_ctx = getattr(ctx, "external_memory_context", None) or getattr(ctx, "memory_context", None)
    actor_role: str | None = None
    if isinstance(mem_ctx, dict):
        mgr_ctx = mem_ctx.get("managerContext")
        raw_role = (
            mem_ctx.get("userRole")
            or mem_ctx.get("user_role")
            or mem_ctx.get("role")
            or (mgr_ctx.get("role") if isinstance(mgr_ctx, dict) else None)
        )
        if isinstance(raw_role, str) and raw_role.strip():
            actor_role = raw_role.strip().upper()
    ch = str(getattr(ctx, "channel", "") or "").strip().lower()
    if _is_customer_run(ctx):
        channel_type = "customer"
    elif ch in {"scheduler", "cron", "event", "webhook", "background"}:
        channel_type = "scheduled"
    else:
        channel_type = "owner_studio"

    raw_customer = str(getattr(ctx, "customer_id", "") or "").strip()
    actor_user_id = asker or (raw_customer if channel_type != "customer" and raw_customer not in _NON_CUSTOMER_IDS else None)

    policy_id = await evaluate_trust_policy(
        company_id=str(ctx.company_id or ""),
        action_type=canonical,
        action_args=arguments,
        # The verified agent of this run, never one the model named.
        agent_id=str(getattr(getattr(ctx, "agent", None), "id", "") or "").strip() or None,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        channel_type=channel_type,
    )
    if not policy_id:
        return None

    from src.pipeline.agent_scope import asking_user_scope
    from src.tools.gateway import ToolResultStatus, gateway

    logger.info("write_tool_policy_approved", name=func_name, policy_id=policy_id, company_id=ctx.company_id)
    started = time.monotonic()
    result: Any = None
    error: str | None = None
    try:
        # Through the gateway, like an approved draft: it checks the app is active and
        # sets `approved` for the tools that ask for it.
        with asking_user_scope(asker, ctx.company_id):
            outcome = await gateway.execute(
                canonical,
                ctx.company_id,
                input_data=dict(arguments),
                approval_granted=True,
            )
        result = outcome.get("result")
        if outcome.get("status") != ToolResultStatus.SUCCESS:
            error = str(outcome.get("error") or outcome.get("message") or "Execution failed.")[:500]
        elif isinstance(result, dict) and (result.get("success") is False or result.get("error")):
            error = str(result.get("error") or result.get("message") or "Execution failed.")[:500]
    except Exception as exc:
        error = str(exc)[:500]

    await _record_tool_call_telemetry(
        ctx=ctx,
        tool_name=func_name,
        arguments=arguments,
        output=result,
        status="failed" if error else "success",
        error_message=error,
        latency_ms=int(max(0.0, time.monotonic() - started) * 1000),
    )
    if error:
        logger.warning("write_tool_policy_run_failed", name=func_name, policy_id=policy_id, error=error)
        return {
            "tool": func_name,
            "status": "failed",
            "_args_sig": args_sig,
            "error": error,
            "result": result if isinstance(result, dict) else {"success": False, "error": error},
        }
    return {"tool": func_name, "status": "success", "_args_sig": args_sig, "result": result}


async def _record_tool_call_telemetry(
    *,
    ctx: PipelineContext,
    tool_name: str,
    arguments: dict[str, Any],
    output: Any,
    status: str,
    error_message: str | None,
    latency_ms: int,
) -> None:
    """Persist structured tool trajectory row into `ai.tool_calls` (FK-safe, non-fatal)."""
    try:
        import uuid as _uuid

        raw_tid = getattr(ctx, "thread_id", None)
        company_id = getattr(ctx, "company_id", None) or ""
        if not raw_tid or not company_id:
            return
        try:
            thread_uuid = _uuid.UUID(str(raw_tid))
        except (ValueError, TypeError, AttributeError):
            return

        import src.db.session as _db_mod
        from sqlalchemy import text as _text

        if _db_mod.async_session is None:
            return

        safe_input = {
            k: (v if isinstance(v, (int, float, bool, type(None))) else str(v)[:300])
            for k, v in (arguments or {}).items()
            if k not in ("api_key", "token", "secret", "password")
        }
        safe_output: dict[str, Any] | None = None
        if output is not None:
            try:
                serialized = json.dumps(output, ensure_ascii=False, default=str)
                if len(serialized) <= 4000 and isinstance(output, dict):
                    safe_output = json.loads(serialized)
                else:
                    safe_output = {"preview": serialized[:1500], "truncated": len(serialized) > 1500}
            except Exception:
                safe_output = {"preview": str(output)[:1000]}

        async with _db_mod.async_session() as sess:
            await sess.execute(
                _text(
                    "INSERT INTO ai.tool_calls "
                    "(id, thread_id, company_id, agent_id, tool_name, input, output, status, error_message, latency_ms, created_at) "
                    "SELECT :id, :tid, :cid, :agent_id, :tool_name, CAST(:input AS jsonb), CAST(:output AS jsonb), "
                    ":status, :error_message, :latency_ms, NOW() "
                    "WHERE EXISTS (SELECT 1 FROM ai.threads WHERE id = :tid)"
                ),
                {
                    "id": _uuid.uuid4(),
                    "tid": thread_uuid,
                    "cid": company_id,
                    "agent_id": str(getattr(getattr(ctx, "agent", None), "id", None) or "")[:128] or None,
                    "tool_name": str(tool_name)[:120],
                    "input": json.dumps(safe_input, ensure_ascii=False, default=str),
                    "output": json.dumps(safe_output, ensure_ascii=False, default=str) if safe_output is not None else None,
                    "status": str(status)[:40],
                    "error_message": error_message[:500] if error_message else None,
                    "latency_ms": max(0, int(latency_ms)),
                },
            )
            await sess.commit()
    except Exception as exc:
        logger.debug("tool_call_telemetry_skipped", tool=tool_name, error=str(exc)[:160])



def _is_direct_write_tool(func_name: str) -> bool:
    """True for tools that mutate state AND execute directly (no approval gate)."""
    try:
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES

        return func_name in DIRECT_WRITE_TOOL_NAMES
    except Exception:
        return False


async def _execute_tool_live(ctx: PipelineContext, registry: Any, tc: dict) -> dict:
    """Execute one tool call, reporting its start and end to whoever is watching."""
    step = {"tool": tc.get("function", {}).get("name", ""), "call_id": uuid.uuid4().hex[:8]}
    emit_live("tool_call_start", **step)
    with live_listener(None):
        call = asyncio.ensure_future(_execute_one_tool(ctx, registry, tc))
    if not _is_direct_write_tool(step["tool"]):
        result = await call
    else:
        try:
            result = await asyncio.shield(call)
        except asyncio.CancelledError:
            # Stopped after the change was sent: it cannot be taken back, so let
            # it finish and report it instead of claiming it never happened.
            result = await call
            emit_live("tool_call_end", **step, status=result.get("status", "error"))
            raise
    extra_live: dict[str, Any] = {}
    tool_canon = canonical_tool_name(step["tool"])
    if tool_canon == "manage_todo":
        raw_res = result.get("result")
        if isinstance(raw_res, dict) and "plan" in raw_res:
            extra_live["todo_plan"] = raw_res.get("plan")
    elif tool_canon == "ask_clarify_batch":
        raw_res = result.get("result")
        if isinstance(raw_res, dict) and isinstance(raw_res.get("clarify_batch"), dict):
            extra_live["clarify_batch"] = raw_res["clarify_batch"]
    emit_live("tool_call_end", **step, status=result.get("status", "error"), **extra_live)
    return result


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
            *[_execute_tool_live(ctx, registry, tool_calls[i]) for i in parallel_idx]
        )
        for i, res in zip(parallel_idx, parallel_results):
            results[i] = res

    for i in sequential_idx:
        results[i] = await _execute_tool_live(ctx, registry, tool_calls[i])

    called = [str(tc.get("function", {}).get("name") or "") for tc in tool_calls]
    found = [
        tool["name"]
        for res in results
        if res and res.get("tool") == "search_tools" and res.get("status") == "success"
        for tool in (res.get("result") or {}).get("tools") or []
        if tool.get("yours")
    ]
    on_demand.load(ctx, [*called, *found])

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
    """Per-run tool call budget from the agent manifest (default 10; 48 for SUPER_ORCHESTRATOR)."""
    agent = getattr(ctx, "agent", None)
    cfg = getattr(agent, "config", None)
    budget = getattr(cfg, "budget", None) if cfg is not None else None
    if budget is None and isinstance(agent, dict):
        budget = agent.get("budget") or (agent.get("config", {}).get("budget") if isinstance(agent.get("config"), dict) else None)
    role = getattr(agent, "role", None) or getattr(cfg, "role", None) or (agent.get("role") if isinstance(agent, dict) else None)
    if isinstance(budget, dict):
        source: Any = {**budget, "role": role} if role else budget
    else:
        source = agent if agent is not None else budget
    calls = resolve_max_tool_calls(source)
    return calls if _is_customer_run(ctx) else max(calls, STAFF_RUN_MIN_TOOL_CALLS)


def _max_rounds(ctx: PipelineContext) -> int:
    """Per-run tool loop rounds budget from the agent manifest (default 4; 24 for SUPER_ORCHESTRATOR)."""
    agent = getattr(ctx, "agent", None)
    cfg = getattr(agent, "config", None)
    budget = getattr(cfg, "budget", None) if cfg is not None else None
    if budget is None and isinstance(agent, dict):
        budget = agent.get("budget") or (agent.get("config", {}).get("budget") if isinstance(agent.get("config"), dict) else None)
    policies = getattr(cfg, "policies", None)
    if budget is None and isinstance(policies, dict) and policies.get("max_rounds"):
        budget = {"maxRounds": policies["max_rounds"]}  # agent.json budget.maxRounds
    role = getattr(agent, "role", None) or getattr(cfg, "role", None) or (agent.get("role") if isinstance(agent, dict) else None)
    if isinstance(budget, dict):
        source: Any = {**budget, "role": role} if role else budget
    else:
        source = agent if agent is not None else budget
    rounds = resolve_max_rounds(source)
    return rounds if _is_customer_run(ctx) else max(rounds, STAFF_RUN_MIN_ROUNDS)


def _history_message_tokens(message: dict) -> int:
    """Token estimate for a history message, including multimodal content parts."""
    from src.context.compressor import count_tokens

    content = message.get("content", "")
    if isinstance(content, list):
        return sum(
            count_tokens(str(part.get("text") or ""))
            if isinstance(part, dict) and part.get("type") == "text"
            else 85
            for part in content
        )
    return count_tokens(content if isinstance(content, str) else str(content or ""))


def _history_message_text(content: Any) -> str:
    if isinstance(content, list):
        return " ".join(
            str(part.get("text") or "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        ).strip()
    return str(content or "")


def _history_message_has_image(message: dict) -> bool:
    content = message.get("content")
    return isinstance(content, list) and any(
        isinstance(part, dict) and part.get("type") == "image_url" for part in content
    )


def _compact_history_for_budget(
    messages: list[dict], token_budget: int, total_tokens: int
) -> tuple[list[dict], int]:
    """Hierarchical budget compaction: dropped history becomes a short
    <conversation_summary> block instead of vanishing (preserves entity
    facts — sizes, addresses, agreements — that blind FIFO deletes)."""
    dropped: list[dict] = []
    # Keep the latest image turn (and its reply) while older turns fold into the
    # summary: a follow-up like "what was in the image?" refers to that image.
    protected: set[int] = set()
    for i in range(len(messages) - 2, 0, -1):
        if messages[i].get("role") == "user" and _history_message_has_image(messages[i]):
            protected.add(id(messages[i]))
            if i + 1 < len(messages) - 1 and messages[i + 1].get("role") == "assistant":
                protected.add(id(messages[i + 1]))
            break
    while total_tokens > token_budget and len(messages) > 2:
        drop_index = next(
            (i for i in range(1, len(messages) - 1) if id(messages[i]) not in protected),
            None,
        )
        if drop_index is None:
            break
        dropped_msg = messages.pop(drop_index)
        dropped.append(dropped_msg)
        total_tokens -= _history_message_tokens(dropped_msg)

    if not dropped:
        return messages, total_tokens

    summary_lines = []
    for m in dropped[-20:]:
        role_label = "User" if m.get("role") == "user" else "Assistant"
        content = " ".join(_history_message_text(m.get("content")).split())[:140]
        if content:
            summary_lines.append(f"{role_label}: {content}")
    summary_text = "\n".join(summary_lines)[-1600:]
    summary = (
        "<conversation_summary>Compact summary of earlier conversation turns "
        "(truncated for token budget):\n"
        f"{summary_text}\n</conversation_summary>"
    )
    # Insert right after the system prompt so it survives further trimming.
    messages.insert(1, {"role": "system", "content": summary})
    total_tokens += len(summary) // 4
    return messages, total_tokens


from src.context.providers.active_order import (
    CUSTOMER_CHANNELS as _CUSTOMER_CHANNELS,
    build_active_order_block as _provider_build_active_order_block,
    looks_like_cuid as _looks_like_cuid,
    resolve_order_identifiers as _provider_resolve_order_identifiers,
)


async def _resolve_order_identifiers(ctx: PipelineContext) -> dict:
    return await _provider_resolve_order_identifiers(ctx)


def _agent_enables_context_provider(ctx: PipelineContext, provider_name: str) -> bool:
    """Check declaratively via RoleSpec whether the active agent enables a context provider."""
    agent = getattr(ctx, "agent", None)
    if agent is None:
        return True
    role = getattr(agent, "role", None) or getattr(agent, "template_slug", None)
    if not role and isinstance(agent, dict):
        role = agent.get("role") or agent.get("template_slug")
    if not role:
        return True
    try:
        from src.agents.role_registry import get_role

        spec = get_role(str(role))
        return provider_name in spec.context_providers
    except Exception:
        return False


async def _build_active_order_block(ctx: PipelineContext) -> str:
    """Pluggable active-order context block, gated declaratively by role context_providers."""
    if not _agent_enables_context_provider(ctx, "active_order"):
        return ""
    return await _provider_build_active_order_block(
        ctx,
        identifier_resolver=_resolve_order_identifiers,
    )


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
        question = _history_message_text(last.get("content"))
    elif str(last.get("role") or "").lower() == "user":
        # fetch_message_history may still include the current customer turn;
        # look at the assistant turn right before it.
        question = next(
            (
                _history_message_text(m.get("content"))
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
        f"Last assistant question: \"{question[:200]}\"\n"
        "The user already answered this question. Do NOT repeat or rephrase the same question.\n"
        "Respond with verified information, a tool action, or escalation.\n"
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
        # Never inject a hardcoded Arabic template; keep the model reply if nothing informative remained.
        return ctx
    ctx.final_reply = cleaned
    logger.warning(
        "answered_question_stripped",
        original=reply[:200],
        cleaned=cleaned[:200],
    )
    return ctx


_PARTNER_ADS_PREFIXES = (
    "facebook_ad_",
    "tiktok_ads_",
    "google_ads_",
    "ads_",
    "competitor_",
    "content_",
)
_PARTNER_ADS_EXACT = frozenset({"storefront_pixel_inspect", "orders_campaign_attribution_report"})

_PARTNER_COMMERCE_PREFIXES = (
    "order_",
    "orders_",
    "product_",
    "inventory_",
    "sales_",
    "shipping_",
    "shipment_",
    "return_",
    "conversion_tool",
    "offers_list_",
    "affiliate",
)
_PARTNER_COMMERCE_EXACT = frozenset({
    "delayed_orders_check",
    "abandoned_carts",
    "store_profit_analytics",
    "coupon_validate",
    "category_list",
    "payment_settings_read",
    "company_snapshot",
    "pipeline_overview",
    "followup_suggestions",
    "lead_score",
    "deal_params",
    "purchase_prediction",
    "customer_info",
})

_PARTNER_INBOX_PREFIXES = ("whatsapp_", "facebook_pages_")
_PARTNER_INBOX_EXACT = frozenset({
    "inspect_channel_conversations",
    "unanswered_conversations_check",
    "unified_inbox_manage",
    "customer_chat_history",
})

_PARTNER_HR_PREFIXES = ("hr_", "team_", "employee_")


def _filter_tools_by_partner_modules(
    allowed_names: set[str], partner_modules: dict[str, str]
) -> set[str]:
    """Restrict a partner agent's tools to modules approved in the active agency partnership."""
    def _is_enabled(mod_key: str) -> bool:
        return str(partner_modules.get(mod_key) or "NONE").upper() != "NONE"

    ads_ok = _is_enabled("ads")
    commerce_ok = _is_enabled("orders_inventory")
    inbox_ok = _is_enabled("inbox")
    hr_ok = _is_enabled("hr")

    filtered: set[str] = set()
    for name in allowed_names:
        low = name.lower()
        if low.startswith("agency_"):
            continue
        if not ads_ok and (low.startswith(_PARTNER_ADS_PREFIXES) or low in _PARTNER_ADS_EXACT):
            continue
        if not commerce_ok and (low.startswith(_PARTNER_COMMERCE_PREFIXES) or low in _PARTNER_COMMERCE_EXACT):
            continue
        if not inbox_ok and (low.startswith(_PARTNER_INBOX_PREFIXES) or low in _PARTNER_INBOX_EXACT):
            continue
        if not hr_ok and low.startswith(_PARTNER_HR_PREFIXES):
            continue
        filtered.add(name)
    return filtered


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

        inactive_tool_apps: set[str] = set()
        for name in list(allowed_names):
            app_slug = app_slug_for_tool(name)
            if app_slug and app_slug not in active_apps:
                allowed_names.discard(name)
                inactive_tool_apps.add(app_slug)
        if inactive_tool_apps:
            meta = getattr(ctx, "metadata", None)
            if isinstance(meta, dict):
                meta["inactive_tool_apps"] = sorted(inactive_tool_apps)

    # Carrier capability gating: drop carrier-specific tools (e.g. Turbo tickets/chat/areas)
    # when the tenant's active shipping carriers do not support that capability.
    active_carrier_caps = getattr(ctx, "active_carrier_capabilities", None)
    if active_carrier_caps is not None and allowed_names:
        from src.tools.carrier_scope import required_carrier_capability

        for name in list(allowed_names):
            req_cap = required_carrier_capability(name)
            if req_cap and req_cap not in active_carrier_caps:
                allowed_names.discard(name)

    # Hard block self-edit and store-wide merchant ops tools on customer channels and customer_preview mode
    if _is_customer_or_preview(ctx):
        from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, SELF_EDIT_ONLY_TOOLS

        allowed_names -= set(SELF_EDIT_ONLY_TOOLS)
        allowed_names -= set(MERCHANT_OPS_ONLY_TOOLS)
    elif allowed_names:
        # Uniform platform-support capability: EVERY agent in owner/training chat
        # gets `report_platform_request`, regardless of role or template.
        allowed_names.add("report_platform_request")

    # Channel-scoped tool profile (e.g. keep customer-facing channels <= 15 focused tools
    # while preserving full operational/admin tools on dashboard & autonomous runs).
    channel_profile = _resolve_channel_tool_profile(ctx)
    if channel_profile is not None and allowed_names:
        keep_loaders = _SKILL_LOADER_TOOLS if getattr(ctx.agent, "allowed_skills", None) else frozenset()
        allowed_names &= (channel_profile | keep_loaders)

    # Every agent the owner writes to on WhatsApp can store what they say,
    # whatever its role; no other conversation is even offered the tool.
    from src.tools.runtime_inventory import (
        ASKER_ONLY_TOOLS,
        OWNER_WHATSAPP_TOOLS,
        SIGNED_IN_USER_TOOLS,
        is_owner_whatsapp,
        signed_in_user,
    )

    if not _is_customer_or_preview(ctx) and signed_in_user(ctx):
        if allowed_names and is_owner_whatsapp(ctx.channel):
            allowed_names |= SIGNED_IN_USER_TOOLS
    else:
        _needs_asker = SIGNED_IN_USER_TOOLS | ASKER_ONLY_TOOLS
        allowed_names -= _needs_asker
        all_available = [s for s in all_available if s.name.lower() not in _needs_asker]

    if is_owner_whatsapp(getattr(ctx, "channel", None)) and not _is_customer_or_preview(ctx):
        if allowed_names:
            allowed_names |= OWNER_WHATSAPP_TOOLS
    else:
        allowed_names -= OWNER_WHATSAPP_TOOLS
        all_available = [s for s in all_available if s.name.lower() not in OWNER_WHATSAPP_TOOLS]

    # customer_preview is a simulation: never offer tools that can mutate real data.
    if _is_customer_preview(ctx):
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

        allowed_names -= set(DIRECT_WRITE_TOOL_NAMES) | set(WRITE_TOOL_NAMES)

    # Cross-company partner queries (agency -> partnered client agent) are strictly
    # read-only and scoped to the partnership's approvedModules.
    if getattr(ctx, "partner_read_only", False) or str(getattr(ctx, "channel", "")).lower() == "agency_partner_a2a":
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

        allowed_names -= set(DIRECT_WRITE_TOOL_NAMES) | set(WRITE_TOOL_NAMES)
        allowed_names -= {
            "delegate_task",
            "handoff_to_agent",
            "agency_partner_agent_ask",
            "agency_partner_agents_list",
            "my_companies_read",
            "report_platform_request",
        }
        all_available = [s for s in all_available if s.name.lower() in allowed_names]

    partner_modules = getattr(ctx, "partner_approved_modules", None)
    if isinstance(partner_modules, dict) and allowed_names:
        allowed_names = _filter_tools_by_partner_modules(allowed_names, partner_modules)
        all_available = [s for s in all_available if s.name.lower() in allowed_names]

    # Refused when called, so never shown either, whatever brought it: a skill, a role grant, the lines above.
    barred = getattr(ctx.agent, "forbidden_tools", None)
    if isinstance(barred, set | frozenset | list | tuple) and barred:
        barred = {str(name).lower() for name in barred}
        allowed_names -= barred
        all_available = [s for s in all_available if s.name.lower() not in barred]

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
        from src.tools.carrier_scope import get_company_carrier_capabilities

        _apps = await get_company_app_slugs(ctx.company_id)
        ctx.active_app_slugs = _apps if _apps is not None else set()
        if ctx.active_carrier_capabilities is None:
            ctx.active_carrier_capabilities = await get_company_carrier_capabilities(ctx.company_id)
    else:
        ctx.active_app_slugs = set()
    await refresh_controls()

    registry = get_skill_registry()
    skills = _filter_skills_for_agent(ctx, registry)
    if not skills:
        logger.warning("no_skills_available_using_allowed_tools_fallback")

    # 3. Build system prompt with agent instructions (soul/persona from DB agent)
    agent_instructions = get_agent_instructions(ctx.agent) if ctx.agent else ""
    base_prompt = agent_instructions or ctx.system_prompt or _generic_system_prompt()
    ctx.system_prompt = base_prompt

    system_prompt = f"{base_prompt}\n\n{_technical_formatting_constraints()}"
    inactive_apps = (getattr(ctx, "metadata", None) or {}).get("inactive_tool_apps") or []
    if inactive_apps and not _is_customer_or_preview(ctx):
        system_prompt += (
            f"\n\n[ملاحظة تشغيلية: التطبيقات التالية غير مفعّلة أو منتهية على هذه الشركة حالياً: "
            f"{', '.join(inactive_apps)} — لذلك أُخفيت أدواتها مؤقتاً. عند طلب المدير استخدامها، "
            "افحص الحالة عبر workspace_apps_list وأبلغه باسم التطبيق الذي يحتاج تفعيل/تجديد من متجر التطبيقات.]"
        )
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
        allow_model_fallback: bool = True
        if ctx.agent is not None:
            policies = getattr(ctx.agent, "policies", None) or {}
            mp = policies.get("model_policy") or getattr(ctx.agent, "model_policy", None) or {}
            if isinstance(mp, dict):
                raw_fallbacks = mp.get("fallback") or []
                raw_allow = mp.get("allowModelFallback")
                if raw_allow is None:
                    raw_allow = mp.get("allow_model_fallback")
                if raw_allow is False:
                    allow_model_fallback = False
        if isinstance(raw_fallbacks, (str, dict)):
            raw_fallbacks = [raw_fallbacks]
        elif not isinstance(raw_fallbacks, list):
            raw_fallbacks = []
        # 2026-11-13: gemini first; gpt-oss REMOVED — its Arabic is machine-translation-flavored
        # and reached real customers twice (CodeTreps incidents). deepseek-chat as last resort.
        # Always keep these as a platform safety-net tail even when an agent specifies a custom
        # fallback (e.g. gemma-4-31b-it or groq/* whose keys may be unconfigured or exhausted).
        platform_safety_fallbacks = ["gemini-2.5-flash", "deepseek-chat"]

        # First retry the primary model once so ModelManager can rotate to another healthy key
        # (e.g. OpenCode Go #1 hits 429 -> immediately pick OpenCode Go #3/#4 before downgrading models).
        unwrapped_primary = _unwrap_llm_client(ctx.llm_client) if ctx.llm_client else None
        primary_model = (
            getattr(unwrapped_primary, "model", None)
            if unwrapped_primary
            else None
        ) or (ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else None)
        primary_key_id = getattr(unwrapped_primary, "_key_id", None) if unwrapped_primary else None

        def _extract_model_name(entry: Any) -> str:
            if isinstance(entry, dict):
                return str(entry.get("model") or "").strip()
            raw = str(entry or "").strip()
            return raw.split("/", 1)[-1].strip() if "/" in raw else raw

        retry_candidates: list[str] = []
        seen_fallback_models: set[str] = set()
        for entry in [*raw_fallbacks, *platform_safety_fallbacks]:
            m_name = _extract_model_name(entry)
            if not m_name:
                continue
            m_low = m_name.lower()
            if m_low in seen_fallback_models:
                continue
            if primary_model and m_low == str(primary_model).strip().lower():
                continue
            seen_fallback_models.add(m_low)
            retry_candidates.append(m_name)

        tried_targets: set[tuple[str | None, str]] = set()
        if primary_model:
            tried_targets.add((primary_key_id, str(primary_model).strip().lower()))

        recovered = False
        from src.llm.model_manager import model_manager

        # Phase 1: exhaust all remaining healthy keys for the primary model before falling back to another model.
        if primary_model:
            primary_model_str = str(primary_model).strip()
            tried_primary_keys: set[str] = {primary_key_id} if primary_key_id else set()
            for _ in range(12):
                try:
                    try:
                        routing = await model_manager.get_next_key(
                            primary_model_str,
                            ctx.company_id,
                            exclude_key_ids=tried_primary_keys,
                            allow_cooled_fallback=False,
                        )
                    except TypeError:
                        # Compatibility with test mocks accepting only (model_name, company_id)
                        routing = await model_manager.get_next_key(primary_model_str, ctx.company_id)
                except Exception as key_err:
                    logger.info(
                        "skills_pipeline_primary_model_keys_exhausted",
                        model=primary_model_str,
                        tried_keys=len(tried_primary_keys),
                        error=str(key_err)[:160],
                    )
                    break

                target_sig = (routing.key_id, str(routing.model or primary_model_str).strip().lower())
                if target_sig in tried_targets:
                    logger.info(
                        "skills_pipeline_llm_fallback_skipped_already_tried",
                        model=routing.model,
                        key_id=routing.key_id,
                    )
                    break
                tried_targets.add(target_sig)
                if routing.key_id:
                    tried_primary_keys.add(routing.key_id)
                ctx.llm_client = LLMClient(
                    provider=routing.provider,
                    model=routing.model,
                    api_key=routing.api_key,
                    base_url=routing.base_url,
                    company_id=ctx.company_id,
                    key_id=routing.key_id,
                )
                logger.info(
                    "skills_pipeline_same_model_key_rotated",
                    model=routing.model,
                    provider=routing.provider,
                    key_id=routing.key_id,
                    attempt=len(tried_primary_keys),
                )
                try:
                    provider_response = await _llm_call(ctx, system_prompt, skills)
                    ctx.model_selection = {
                        "provider": routing.provider,
                        "model": routing.model,
                        "source": "same_model_key_rotation",
                    }
                    recovered = True
                    break
                except Exception as key_call_err:
                    logger.warning(
                        "skills_pipeline_same_model_key_failed",
                        model=routing.model,
                        key_id=routing.key_id,
                        error=str(key_call_err)[:200],
                    )

        # Phase 2: only after all healthy keys for the primary model are exhausted,
        # and only when model_policy permits cross-model fallback.
        if not recovered and not allow_model_fallback:
            logger.warning(
                "skills_pipeline_cross_model_fallback_disabled",
                primary_model=primary_model,
                agent_id=str(getattr(ctx.agent, "id", "") or ""),
            )
        elif not recovered:
            for fb_model in retry_candidates:
                try:
                    routing = await model_manager.get_next_key(fb_model, ctx.company_id)
                    target_sig = (routing.key_id, str(routing.model or fb_model).strip().lower())
                    if target_sig in tried_targets:
                        logger.info(
                            "skills_pipeline_llm_fallback_skipped_already_tried",
                            model=routing.model,
                            key_id=routing.key_id,
                        )
                        continue
                    tried_targets.add(target_sig)
                    ctx.llm_client = LLMClient(
                        provider=routing.provider,
                        model=routing.model,
                        api_key=routing.api_key,
                        base_url=routing.base_url,
                        company_id=ctx.company_id,
                        key_id=routing.key_id,
                    )
                    logger.info(
                        "skills_pipeline_llm_fallback_activated",
                        model=routing.model,
                        provider=routing.provider,
                        requested_fallback=fb_model,
                    )
                    provider_response = await _llm_call(ctx, system_prompt, skills)
                    ctx.model_selection = {
                        "provider": routing.provider,
                        "model": routing.model,
                        "source": "skills_pipeline_fallback",
                    }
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

    # 4b. Retry once on empty response when prompt-size & streak guard permits
    if not provider_response.text and not provider_response.tool_calls:
        from src.agents.response_guards import should_retry_empty_response

        est_prompt_tokens = int(getattr(ctx, "compressed_history_tokens", 0) or 0) + (len(system_prompt) // 3)
        if should_retry_empty_response(prior_empty_attempts=0, prompt_tokens=est_prompt_tokens, same_provider_streak=1):
            logger.warning("skills_pipeline_empty_response_retrying", est_prompt_tokens=est_prompt_tokens)
            provider_response = await _llm_call(ctx, system_prompt, skills)
        else:
            logger.warning("skills_pipeline_empty_retry_skipped_by_guard", est_prompt_tokens=est_prompt_tokens)

    if not provider_response.tool_calls:
        tool_dicts = _build_skill_tool_dicts(skills, ctx)
        if claims_unsent_save(provider_response.text, [], tool_dicts):
            messages = await _build_followup_messages(ctx, provider_response, [])
            messages[-1:] = save_claim_followup(provider_response.text, tools=tool_dicts)
            provider_response = await _raw_llm_call(ctx, messages, tools=tool_dicts, tool_choice="auto")
        elif tool_dicts and _should_finish(ctx, provider_response.text, []):
            messages = await _build_followup_messages(ctx, provider_response, [])
            messages[-1:] = finish_followup(provider_response.text, [])
            try:
                again = await _raw_llm_call(ctx, messages, tools=tool_dicts, tool_choice="auto")
                if (again.text or "").strip() or again.tool_calls:
                    provider_response = again
            except Exception as check_err:
                # The reply was good enough to send before the check, so it still is.
                logger.warning("finish_check_call_failed", error=str(check_err)[:200])

    # 5. Handle tool calls
    executed: list[dict] = []
    checked_reply, checked_at = "", 0  # the reply the finish check questioned, and how many tools had run by then
    if provider_response.tool_calls:
        logger.info(
            "skills_pipeline_tool_calls",
            count=len(provider_response.tool_calls),
            skills=[tc.get("function", {}).get("name", "") for tc in provider_response.tool_calls],
        )

        # Identify and set the active skill context via fail-safe resolve_skill_context
        planned_names = {
            tc.get("function", {}).get("name", "")
            for tc in provider_response.tool_calls
            if tc.get("function", {}).get("name")
        }
        agent_allowed_skills = getattr(ctx.agent, "allowed_skills", None) or set()
        if planned_names and agent_allowed_skills:
            from src.skills.integration import resolve_skill_context
            resolved_skill = resolve_skill_context(planned_names, set(agent_allowed_skills))
            if resolved_skill:
                ctx.active_skill_context = {
                    "skillId": resolved_skill["skill_id"],
                    "requiresHumanApproval": resolved_skill["requires_human_approval"],
                    "maxToolCount": resolved_skill["max_tool_count"],
                }
        if not getattr(ctx, "active_skill_context", None):
            for tc in provider_response.tool_calls:
                func_name = tc.get("function", {}).get("name", "")
                skill = registry.get(func_name)
                if skill:
                    ctx.active_skill_context = {
                        "skillId": skill.name,
                        "requiresHumanApproval": getattr(skill, "approval_mode", "never_require") == "always_require",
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
            save_checked = False
            call_cap = _max_tool_calls(ctx)
            while current_round < max_rounds:
                current_round += 1
                ctx.rounds = current_round
                if len(executed) >= call_cap:
                    logger.warning("tool_call_budget_exhausted", executed=len(executed), cap=call_cap)
                    followup_messages.append({
                        "role": "system",
                        "content": _budget_notice(ctx, f"Tool call limit reached for this turn ({call_cap})."),
                    })
                    final_response = await _raw_llm_call(ctx, followup_messages, tools=[], tool_choice="none")
                    break
                tool_dicts = _offered_tools(ctx) if ctx.tool_specs else tool_dicts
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

                        skip_failed, _ = _should_skip_failed_tool_call(executed, f_name, f_args)
                        if skip_failed:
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
                        # Hermes Duplicate Result Stubbing & Oversized Tool-Result Spill to Disk
                        tc_name = tc.get("function", {}).get("name", "")
                        tc_args = tc.get("function", {}).get("arguments", {})
                        result_content = loop_guard.stub_if_duplicate(tc_name, tc_args, result_content)
                        if status == "success":
                            result_content = _compact_for_llm(result_content, tool_name=tc_name)
                            from src.tools.output_spill import spill_large_tool_output

                            result_content = spill_large_tool_output(tc_name, result_content)

                        followup_messages.append({
                            "role": "tool",
                            "tool_call_id": tc.get("id", f"call_{current_round}_{idx}"),
                            "content": json.dumps(result_content, ensure_ascii=False, cls=DecimalEncoder, default=str),
                        })
                elif not save_checked and claims_unsent_save(final_response.text, executed, tool_dicts):
                    save_checked = True
                    max_rounds += 2  # the save call, then the reply about it
                    followup_messages += save_claim_followup(final_response.text, tools=tool_dicts)
                elif current_round < max_rounds and len(executed) < call_cap and _should_finish(ctx, final_response.text, executed):
                    checked_reply, checked_at = final_response.text, len(executed)
                    followup_messages += finish_followup(final_response.text, executed)
                else:
                    break
            else:
                # Rounds ran out. The last reply was written before its tools ran, so it can
                # promise a step whose result the model never saw: let it read the results
                # and say where the task stands.
                if final_response.tool_calls:
                    logger.warning("tool_round_budget_exhausted", rounds=current_round, executed=len(executed))
                    followup_messages.append({
                        "role": "system",
                        "content": _budget_notice(ctx, f"Step limit reached for this turn ({current_round} rounds)."),
                    })
                    final_response = await _raw_llm_call(ctx, followup_messages, tools=[], tool_choice="none")

            if checked_reply and len(executed) == checked_at and not (final_response.text or "").strip():
                final_response = ProviderResponse(text=checked_reply)
            if not final_response.text:
                logger.warning("skills_pipeline_followup_empty_retrying")
                text_messages = _strip_tool_messages(followup_messages, executed)
                final_response = await _raw_llm_call(ctx, text_messages, tools=[], tool_choice="none")

            if not save_checked and claims_unsent_save(final_response.text, executed, tool_dicts):
                followup_messages += save_claim_followup(final_response.text, can_call=False, tools=tool_dicts)
                final_response = await _raw_llm_call(ctx, followup_messages, tools=[], tool_choice="none")

            ctx.final_reply = final_response.text or await _synthesize_fallback_reply(ctx, executed)
            ctx.llm_response = final_response.text or ""
        except Exception as e:
            logger.error("skills_pipeline_followup_failed", error=str(e), exc_info=True)
            keep = checked_reply if len(executed) == checked_at else ""
            ctx.final_reply = keep or await _synthesize_fallback_reply(ctx, executed)
    elif provider_response.text:
        from src.agents.response_guards import should_auto_continue_intent_ack

        # Intent-Ack Auto-Continue: if on a staff/manager turn the model said "هفحص حالاً" with 0 tools called
        # and did NOT ask the user a question, nudge once to execute immediately.
        reply_text = provider_response.text
        channel_low = str(getattr(ctx, "channel", "") or "").lower()
        offered_now = _offered_tools(ctx) if getattr(ctx, "tool_specs", None) else []
        if channel_low in ("dashboard", "merchant") and should_auto_continue_intent_ack(
            reply_text,
            executed_tool_count=len(executed),
            has_available_tools=bool(offered_now),
        ):
            try:
                logger.info("skills_pipeline_intent_ack_auto_continue_nudging")
                nudge_msgs = [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": str(ctx.message or "")},
                    {"role": "assistant", "content": reply_text},
                    {"role": "user", "content": "نفّذ الفحص الآن مباشرة باستخدام الأدوات المتاحة دون انتظار."},
                ]
                nudged = await _raw_llm_call(ctx, nudge_msgs, tools=offered_now, tool_choice="auto")
                if nudged.text and not nudged.tool_calls:
                    reply_text = nudged.text
            except Exception as nudge_err:
                logger.warning("skills_pipeline_intent_ack_nudge_failed", error=str(nudge_err)[:160])
        ctx.final_reply = reply_text
        ctx.llm_response = reply_text
    else:
        logger.warning("skills_pipeline_empty_reply_no_tools")
        ctx.final_reply = ""
        ctx.llm_response = ""

    # Repetition Guard: trim runaway verbatim loops before reply persistence/delivery.
    if ctx.final_reply:
        from src.agents.response_guards import sanitize_repetitive_reply

        guarded_reply, tripped_rep = sanitize_repetitive_reply(ctx.final_reply)
        if tripped_rep:
            logger.warning("skills_pipeline_repetition_guard_tripped", original_chars=len(ctx.final_reply))
            ctx.final_reply = guarded_reply
            ctx.llm_response = guarded_reply

    # Agent hooks: before_reply (attachments, post-processing)
    from src.pipeline.hooks import AttachmentHook
    hooks_to_run = list(getattr(ctx.agent, "hooks", None) or [])
    if not any(isinstance(h, AttachmentHook) for h in hooks_to_run):
        hooks_to_run.append(AttachmentHook())
    for hook in hooks_to_run:
        await hook.before_reply(ctx, executed)
    flagged_for_stopped = await hand_over_if_promised(ctx, executed)
    if not flagged_for_stopped and _auto_flag_unbacked_enabled(ctx):
        await hand_over_unbacked_followup_promise(ctx, executed)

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


def _parse_bool_option(val: Any) -> bool | None:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes", "on"):
            return True
        if low in ("false", "0", "no", "off"):
            return False
    return None


def _normalize_effort_value(raw: Any) -> str | None:
    if raw is None:
        return None
    s = str(raw).strip().lower()
    if not s:
        return None
    if s == "adaptive":
        return "adaptive"
    if s in ("fast", "none", "off", "0", "disabled"):
        return "none"
    if s in ("minimal", "min"):
        return "minimal"
    if s in ("balanced", "low"):
        return "low"
    if s in ("medium", "med"):
        return "medium"
    if s in ("deep", "high", "thinking"):
        return "high"
    if s in ("xhigh", "extra-high", "extra_high"):
        return "xhigh"
    if s in ("max", "maximum"):
        return "max"
    return None


def _iter_agent_config_sources(ctx: PipelineContext | None) -> list[dict[str, Any]]:
    """Yield config dicts in precedence order: instance config -> model_policy -> default_options."""
    if not ctx or not ctx.agent:
        return []
    sources: list[dict[str, Any]] = []
    config = getattr(ctx.agent, "config", None)
    if isinstance(config, dict):
        sources.append(config)
    elif config is not None:
        nested = getattr(config, "config", None)
        if isinstance(nested, dict):
            sources.append(nested)
    policies = getattr(ctx.agent, "policies", None) or {}
    mp = policies.get("model_policy") if isinstance(policies, dict) else None
    if not isinstance(mp, dict):
        mp = getattr(ctx.agent, "model_policy", None)
    if isinstance(mp, dict):
        sources.append(mp)
    default_opts = getattr(ctx.agent, "default_options", None)
    if isinstance(default_opts, dict):
        sources.append(default_opts)
    return sources


def _read_agent_option(ctx: PipelineContext | None, *keys: str) -> Any:
    for src in _iter_agent_config_sources(ctx):
        for key in keys:
            val = src.get(key)
            if val is not None and val != "":
                return val
    return None


def _record_llm_telemetry(ctx: PipelineContext, client: Any, response: Any) -> None:
    """Capture actual model, provider, accumulated usage, and reasoning trace for manager telemetry."""
    if ctx is None:
        return
    model = getattr(response, "model", None) or getattr(client, "model", None)
    provider = getattr(response, "provider", None) or getattr(client, "provider", None)
    if model:
        ctx.actual_model = str(model)
    if provider:
        ctx.actual_provider = str(provider)

    reasoning = getattr(response, "reasoning_content", None)
    if isinstance(reasoning, str) and reasoning.strip():
        existing = (getattr(ctx, "reasoning_content", None) or "").strip()
        if not existing:
            ctx.reasoning_content = reasoning.strip()
        elif reasoning.strip() not in existing:
            ctx.reasoning_content = f"{existing}\n---\n{reasoning.strip()}"

    usage = getattr(response, "usage", None)
    if not isinstance(usage, dict):
        return
    prompt_tokens = int(usage.get("prompt_tokens") or usage.get("input_tokens") or 0)
    completion_tokens = int(usage.get("completion_tokens") or usage.get("output_tokens") or 0)
    details = usage.get("prompt_tokens_details")
    cached_tokens = int(
        usage.get("prompt_cache_hit_tokens")
        or (details.get("cached_tokens") if isinstance(details, dict) else 0)
        or usage.get("cachedContentTokenCount")
        or usage.get("cached_tokens")
        or usage.get("cache_read_input_tokens")
        or 0
    )
    prev = ctx.llm_usage if isinstance(getattr(ctx, "llm_usage", None), dict) else {}
    ctx.llm_usage = {
        "prompt_tokens": int(prev.get("prompt_tokens") or 0) + prompt_tokens,
        "completion_tokens": int(prev.get("completion_tokens") or 0) + completion_tokens,
        "cached_tokens": int(prev.get("cached_tokens") or 0) + cached_tokens,
    }


def _resolve_reasoning_effort(ctx: PipelineContext) -> str | None:
    """Resolve reasoning_effort from context, channel-split agent config, or template policy."""
    if not ctx:
        return None
    # 1. Direct override on context or options if passed
    if getattr(ctx, "reasoning_effort", None):
        return _normalize_effort_value(getattr(ctx, "reasoning_effort")) or str(getattr(ctx, "reasoning_effort")).lower()
    if hasattr(ctx, "options") and isinstance(getattr(ctx, "options", None), dict) and ctx.options.get("reasoning_effort"):
        val = ctx.options.get("reasoning_effort")
        return _normalize_effort_value(val) or str(val).lower()

    is_customer = _is_customer_run(ctx) or _is_customer_preview(ctx)
    channel_keys = (
        ("customer_reasoning_effort", "customerReasoningEffort")
        if is_customer
        else ("manager_reasoning_effort", "managerReasoningEffort")
    )

    # 2. Check each source in precedence order (instance config -> model_policy -> default_options).
    # Within a source, channel-specific key wins over generic reasoning_effort/thinking.
    if ctx.agent:
        config = getattr(ctx.agent, "config", None)
        if config is not None and not isinstance(config, dict):
            for k in (*channel_keys, "reasoning_effort", "reasoningEffort"):
                direct_attr = getattr(config, k, None)
                norm = _normalize_effort_value(direct_attr)
                if norm:
                    return norm

        for src in _iter_agent_config_sources(ctx):
            for key in (*channel_keys, "reasoning_effort", "reasoningEffort", "thinking"):
                norm = _normalize_effort_value(src.get(key))
                if norm:
                    return norm

    return None


_COMPLEX_CUSTOMER_THINKING_MARKERS: tuple[str, ...] = (
    "استبدال", "تبديل", "استرجاع", "مرتجع", "رجع", "ارجاع", "فلوس", "استرداد",
    "الغي", "الغاء", "إلغاء", "كنسل", "مشكلة", "شكوى", "متأخر", "اتأخر", "مكلمنيش",
    "المندوب", "الكابتن", "كذب", "مغلق", "مقاس غلط", "عيب", "تالف", "تغيير العنوان",
    "غير العنوان", "عدل العنوان", "تأجيل", "أجل", "ميعاد", "تذكرة", "حماية المستهلك",
    "نصب", "محامي", "محفظة", "كاش باك", "كوبون", "exchange", "refund", "return",
    "cancel", "complaint", "courier", "damaged",
)

_DEEP_OPS_THINKING_MARKERS: tuple[str, ...] = (
    "افحص", "تلاعب", "مراجعة المرتجع", "تدقيق", "تقرير", "قارن", "حلل", "audit",
    "discrepancy", "fraud", "analyze", "report",
)

_DEEPSEEK_V4_FLASH_MODELS: frozenset[str] = frozenset({
    "deepseek-v4.1-flash",
    "deepseek-v4-flash",
    "deepseek-flash",
    "deepseek-v4.1-flash-free",
})


def _is_deepseek_v4_flash(client: Any) -> bool:
    model_lower = str(getattr(client, "model", "") or "").strip().lower()
    return model_lower in _DEEPSEEK_V4_FLASH_MODELS


def _resolve_adaptive_reasoning_effort(ctx: PipelineContext) -> str:
    """Adaptive thinking tier for DeepSeek V4.1 Flash (1017/1214).

    - Staff/dashboard runs get 'low' by default and 'medium' for multi-source audits.
    - Customer runs stay 'none' on simple/fast messages (zero latency/cost overhead)
      and automatically step up to 'low' on complaints, returns, cancellations,
      address/order edits, multi-step follow-up rounds, or long detailed messages.
    """
    msg = str(getattr(ctx, "message", "") or "").strip().lower()
    if not _is_customer_run(ctx):
        if any(m in msg for m in _DEEP_OPS_THINKING_MARKERS) or int(getattr(ctx, "rounds", 0) or 0) >= 2:
            return "medium"
        return "low"

    if int(getattr(ctx, "rounds", 0) or 0) >= 1:
        return "low"
    if len(msg) >= 90 or any(m in msg for m in _COMPLEX_CUSTOMER_THINKING_MARKERS):
        return "low"
    return "none"


def _resolve_effective_reasoning_effort(ctx: PipelineContext, client: Any) -> str | None:
    """Resolve explicit or channel-aware adaptive reasoning effort for DeepSeek V4.1 Flash.

    Single source of truth: explicit ``config.customer_reasoning_effort`` /
    ``config.manager_reasoning_effort`` / ``config.reasoning_effort`` or
    ``model_policy.thinking`` always wins. When ``'adaptive'`` or unspecified on
    DeepSeek V4.1 Flash, defaults uniformly to adaptive channel-aware thinking.
    """
    explicit = _resolve_reasoning_effort(ctx)
    if explicit == "adaptive":
        if _is_deepseek_v4_flash(client):
            return _resolve_adaptive_reasoning_effort(ctx)
        return None
    if explicit is not None:
        return explicit
    if not _is_deepseek_v4_flash(client):
        return None
    return _resolve_adaptive_reasoning_effort(ctx)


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


async def _generate(ctx: PipelineContext, client: Any, gen_kwargs: dict[str, Any]) -> ProviderResponse:
    """Run one model call, showing its text as it is written when someone is watching."""
    live = LiveReply.start(ctx)
    if live is None:
        return await client.generate(**gen_kwargs)
    response = await client.generate(**gen_kwargs, on_text=live.feed)
    live.finish(response)
    return response


def _known_customer_facts_block(ctx: PipelineContext, limit: int = 10) -> str:
    """Stored customer facts, repeated next to the customer's latest message.

    The same facts sit in the system prompt, but there the company's own script
    usually wins and the agent asks again for a size or an age it already has.
    """
    if not getattr(ctx, "is_customer_channel", False):
        return ""
    facts = [
        str(m.get("content") or "").strip()
        for m in (getattr(ctx, "episodic_memories", None) or [])
        if isinstance(m, dict) and (m.get("metadata") or {}).get("source") == "customer_facts"
    ]
    facts = [f for f in facts if f][:limit]
    if not facts:
        return ""
    lines = "\n".join(f"- {f}" for f in facts)
    return (
        "[Already known about this customer from earlier chats; count it as given, "
        "confirm it instead of asking for it again:]\n" + lines
    )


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
    if ctx.attachments and ctx.company_id and not _is_customer_or_preview(ctx):
        try:
            from src.tools.backend_client import get_backend_client
            _bc = get_backend_client()
            for _att in ctx.attachments:
                if not isinstance(_att, dict) or _att.get("persisted_url"):
                    continue
                _raw_url = str(_att.get("url") or "").strip()
                if _raw_url and not _raw_url.startswith("data:image/"):
                    continue
                _kind = str(_att.get("type") or _att.get("kind") or "").lower()
                _mime = str(_att.get("mime_type") or _att.get("mimeType") or "").lower()
                if _kind not in {"image", "photo", "picture"} and not _mime.startswith("image/"):
                    continue
                _du = str(_att.get("data_url") or _att.get("dataUrl") or (_raw_url if _raw_url.startswith("data:image/") else "")).strip()
                _b64 = str(_att.get("base64_data") or _att.get("base64Data") or "").strip()
                if _du.startswith("data:image/") or _b64:
                    _up = await _bc.upload_product_image(
                        ctx.company_id,
                        data_url=_du if _du.startswith("data:image/") else None,
                        base64_data=_b64 if not _du.startswith("data:image/") else None,
                        mime_type=_mime or None,
                    )
                    if isinstance(_up, dict) and _up.get("url"):
                        _att["persisted_url"] = str(_up["url"])
        except Exception as _up_err:
            logger.debug("chat_attachment_persist_skipped", error=str(_up_err))
    user_content = build_user_content(ctx.message, ctx.attachments)
    from datetime import datetime as _dt_now
    _now = _dt_now.now()
    time_ctx = f"[Time: {_now.strftime('%H:%M')} UTC]"
    active_order_ctx = getattr(ctx, "active_order_block", "") or ""
    if active_order_ctx:
        time_ctx = f"{time_ctx}\n\n{active_order_ctx}"
    known_facts_ctx = _known_customer_facts_block(ctx)
    if known_facts_ctx:
        time_ctx = f"{time_ctx}\n\n{known_facts_ctx}"
    pending_platform_updates = getattr(ctx, "pending_platform_updates", None) or []
    if pending_platform_updates:
        try:
            from src.services.platform_escalation_service import build_merchant_updates_prompt_block

            updates_turn_block = build_merchant_updates_prompt_block(pending_platform_updates)
            if updates_turn_block:
                time_ctx = f"{time_ctx}\n\n{updates_turn_block}"
        except Exception:
            pass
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

    # Get or create LLM client from context first so the active model can guide
    # context budgeting (e.g. 120K active budget for 1M-window DeepSeek Flash).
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
                company_id=ctx.company_id,
                key_id=routing.key_id,
            )
        except Exception as e:
            logger.error("no_llm_client_available", error=str(e))
            raise

    from src.pipeline.context import TOKEN_BUDGET_DEFAULT, resolve_token_budget_for_model

    effective_budget = ctx.token_budget
    raw_cfg_budget = _read_agent_option(ctx, "token_budget", "tokenBudget")
    if raw_cfg_budget is not None:
        try:
            parsed_budget = int(raw_cfg_budget)
            if parsed_budget >= 4_000:
                effective_budget = parsed_budget
                ctx.token_budget = effective_budget
        except (TypeError, ValueError):
            pass
    if effective_budget == TOKEN_BUDGET_DEFAULT:
        effective_budget = resolve_token_budget_for_model(getattr(client, "model", None))
        ctx.token_budget = effective_budget

    # Token budget: bilingual estimate; multimodal parts count as a flat image cost.
    total_tokens = sum(_history_message_tokens(m) for m in messages)
    if total_tokens > effective_budget:
        before_count = len(messages)
        logger.warning("token_budget_exceeded", total=total_tokens, budget=effective_budget)
        messages, total_tokens = _compact_history_for_budget(messages, effective_budget, total_tokens)
        dropped_count = max(0, before_count - len(messages) + (1 if len(messages) > 1 and messages[1].get("role") == "system" else 0))
        if dropped_count > 0:
            ctx.history_compacted = True
            ctx.history_dropped_count = dropped_count
        logger.info("token_budget_compacted", remaining=len(messages), final_tokens=total_tokens)

    # Pin the exact prefix (system + history + user) so follow-up tool rounds stay
    # byte-identical for DeepSeek automatic KV prefix caching even if compaction ran.
    ctx._turn_prefix_messages = list(messages)

    tool_dicts = _build_skill_tool_dicts(skills, ctx)
    ctx.offered_tool_count = len(tool_dicts or [])

    tool_choice = ctx.agent.config.tool_choice if ctx.agent and hasattr(ctx.agent, "config") else None

    provider = (getattr(client, "provider", None) or "").upper()
    temperature = 1.0 if provider == "OLLAMA" else 0.3

    # Persist assembled messages for downstream stages (self-review judge context)
    ctx.messages = list(messages)

    reasoning_effort = _resolve_effective_reasoning_effort(ctx, client)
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
    parallel_opt = _parse_bool_option(_read_agent_option(ctx, "parallel_tool_calls", "parallelToolCalls"))
    if parallel_opt is not None:
        gen_kwargs["parallel_tool_calls"] = parallel_opt
    elif tool_dicts and _is_deepseek_v4_flash(client):
        gen_kwargs["parallel_tool_calls"] = True
    if cached_content_name:
        gen_kwargs["cached_content"] = cached_content_name
    if reasoning_effort:
        gen_kwargs["reasoning_effort"] = reasoning_effort

    response = await _generate(ctx, client, gen_kwargs)
    _record_llm_telemetry(ctx, client, response)
    return response


async def _raw_llm_call(ctx: PipelineContext, messages: list[dict], tools: list | None = None, tool_choice: str | None = None) -> ProviderResponse:
    """Make a follow-up LLM call (with or without tools)."""
    from src.agents.response_guards import evict_stale_images_in_batch

    messages, evicted_imgs = evict_stale_images_in_batch(messages)
    if evicted_imgs > 0:
        logger.info("skills_pipeline_batch_images_evicted", evicted_count=evicted_imgs)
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
            company_id=ctx.company_id,
            key_id=routing.key_id,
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
                    company_id=ctx.company_id,
                    key_id=routing.key_id,
                )
                logger.info("followup_vision_fallback_switched", original_model=client_model, new_model=vision_model)
            except Exception as e:
                logger.warning("followup_vision_fallback_unavailable", error=str(e))

    if tool_choice is None and ctx.agent and hasattr(ctx.agent, "config"):
        effective_tool_choice = ctx.agent.config.tool_choice or effective_tool_choice

    provider = (getattr(client, "provider", None) or "").upper()
    temperature = 1.0 if provider == "OLLAMA" else 0.3

    reasoning_effort = _resolve_effective_reasoning_effort(ctx, client)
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
    parallel_opt = _parse_bool_option(_read_agent_option(ctx, "parallel_tool_calls", "parallelToolCalls"))
    if parallel_opt is not None:
        gen_kwargs["parallel_tool_calls"] = parallel_opt
    elif tool_dicts and effective_tool_choice != "none" and _is_deepseek_v4_flash(client):
        gen_kwargs["parallel_tool_calls"] = True
    if cached_content_name:
        gen_kwargs["cached_content"] = cached_content_name
    if reasoning_effort:
        gen_kwargs["reasoning_effort"] = reasoning_effort

    active_client = client
    try:
        response = await _generate(ctx, client, gen_kwargs)
    except Exception as raw_exc:
        err_low = str(raw_exc).lower()
        status_code = getattr(raw_exc, "status_code", None)
        non_retryable = status_code in (400, 404, 422) or any(
            tok in err_low
            for tok in (
                "invalid_request",
                "bad request",
                "context_length",
                "maximum context",
                "token limit",
                "invalid schema",
                "tool schema",
                "error code: 400",
            )
        )
        if non_retryable:
            raise

        from src.llm.client import LLMClient
        from src.llm.model_manager import model_manager

        retry_model = (
            getattr(client, "model", None)
            or (ctx.agent.model if ctx.agent and hasattr(ctx.agent, "model") else "deepseek-flash")
        )
        try:
            routing = await model_manager.get_next_key(retry_model, ctx.company_id)
            retry_client = LLMClient(
                provider=routing.provider,
                model=routing.model,
                api_key=routing.api_key,
                base_url=routing.base_url,
                company_id=ctx.company_id,
                key_id=routing.key_id,
            )
            if (routing.provider or "").upper() != "GOOGLE":
                gen_kwargs.pop("cached_content", None)
            if (routing.provider or "").upper() == "OLLAMA":
                gen_kwargs["temperature"] = 1.0
            logger.warning(
                "skills_pipeline_followup_failover_retry",
                failed_error=str(raw_exc)[:140],
                next_provider=routing.provider,
                next_key=routing.key_name,
            )
            response = await _generate(ctx, retry_client, gen_kwargs)
            ctx.llm_client = retry_client
            active_client = retry_client
        except Exception as retry_exc:
            logger.warning(
                "skills_pipeline_followup_failover_failed",
                failed_error=str(raw_exc)[:140],
                retry_error=str(retry_exc)[:140],
            )
            raise raw_exc

    _record_llm_telemetry(ctx, active_client, response)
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
    channel_profile = _resolve_channel_tool_profile(ctx)
    active_app_slugs = getattr(ctx, "active_app_slugs", None)
    active_carrier_caps = getattr(ctx, "active_carrier_capabilities", None)
    block_self_edit = _is_customer_or_preview(ctx)
    _blocked_self_edit = frozenset()
    if block_self_edit:
        from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, SELF_EDIT_ONLY_TOOLS

        _blocked_self_edit = SELF_EDIT_ONLY_TOOLS | MERCHANT_OPS_ONLY_TOOLS
        if _is_customer_preview(ctx):
            from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

            _blocked_self_edit = _blocked_self_edit | frozenset(DIRECT_WRITE_TOOL_NAMES) | frozenset(WRITE_TOOL_NAMES)

    registry = get_skill_registry()
    for tool_name in allowed:
        tname = str(tool_name).lower().replace(".", "_")
        if block_self_edit and tname in _blocked_self_edit:
            continue
        if (
            channel_profile is not None
            and tname not in channel_profile
            and not (tname in _SKILL_LOADER_TOOLS and bool(getattr(ctx.agent, "allowed_skills", None)))
        ):
            continue
        if active_app_slugs is not None:
            from src.tools.app_bindings import app_slug_for_tool

            req_app = app_slug_for_tool(tname)
            if req_app and req_app not in active_app_slugs:
                continue
        if active_carrier_caps is not None:
            from src.tools.carrier_scope import required_carrier_capability

            req_cap = required_carrier_capability(tname)
            if req_cap and req_cap not in active_carrier_caps:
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

    # Deterministic sort by tool name so DeepSeek / OpenAI KV cache prefix stays identical
    tool_dicts.sort(key=lambda t: str((t.get("function") or t).get("name") or "").lower())
    ctx.tool_specs = [_with_platform_wording(spec) for spec in tool_dicts]
    tool_dicts = _offered_tools(ctx)

    # Tool-schema budget: tool specs ride along on EVERY call and follow-up
    # round but were never counted against ctx.token_budget — with hundreds
    # of catalog tools they could silently crowd out the conversation.
    import json as _json

    tools_chars = len(_json.dumps(tool_dicts, ensure_ascii=False))
    tools_tokens = tools_chars // 4
    ctx.tools_budget_tokens = tools_tokens  # exposed for logging/metrics
    _role_upper = str(getattr(ctx.agent, "role", "") or "").strip().upper() if ctx and ctx.agent else ""
    if _is_customer_run(ctx) and (len(tool_dicts) > 28 or tools_tokens > 10_500):
        logger.warning(
            "customer_tool_schema_budget_exceeded",
            role=_role_upper,
            tools=len(tool_dicts),
            approx_tokens=tools_tokens,
            recommended_max_tools=28,
            hint="keep customer-facing DeepSeek V4.1 Flash agents <= 28 focused tools to preserve tool-call precision",
        )
    elif tools_tokens > 12_000:
        logger.warning(
            "tool_schema_budget_exceeded",
            tools=len(tool_dicts),
            approx_tokens=tools_tokens,
            hint="reduce role tool grants or rely on on_demand search_tools progressive loading",
        )

    return tool_dicts


def _offered_tools(ctx: PipelineContext) -> list[dict]:
    """Of the tools this run may call, the ones the model is shown now."""
    staff_run = not _is_customer_or_preview(ctx)
    return on_demand.offered(
        ctx,
        ctx.tool_specs,
        on_demand.starting_tools(ctx, staff_run=staff_run, total_tools=len(ctx.tool_specs)),
    )


def _with_platform_wording(spec: dict) -> dict:
    function = spec.get("function")
    if not isinstance(function, dict):
        return spec
    current = function.get("description") or ""
    wording = tool_description(function.get("name"), current)
    return spec if wording == current else {**spec, "function": {**function, "description": wording}}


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
            lines.append(f"- {tool}: (awaiting_approval — not executed yet)")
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
    return "\n".join(lines) or "(no tools executed)"


async def _synthesize_fallback_reply(ctx: PipelineContext, executed: list[dict]) -> str:
    """Degraded-mode reply synthesis (2026 law: replies are LLM-generated from
    structured context — never hardcoded templates)."""
    agent = getattr(ctx, "agent", None)
    agent_name = (getattr(agent, "name", "") or "").strip()
    identity = f"Agent name: {agent_name}. " if agent_name else ""

    system_prompt = (
        "You are synthesizing a concise reply grounded strictly in executed tool evidence. "
        f"{identity}"
        "Reply naturally in the user's language and dialect based solely on the verified tool results. "
        "If any tool failed or is awaiting_approval, state that honestly. "
        "Do not invent facts not present in the evidence, and do not use emojis."
    )
    messages = [
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": f"User message: {ctx.message}\n\nExecuted tool evidence:\n{_build_evidence_digest(executed)}",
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
    followup_directive = _get_followup_directive(ctx.agent, staff=serves_staff(ctx))

    pinned_prefix = getattr(ctx, "_turn_prefix_messages", None)
    if isinstance(pinned_prefix, list) and pinned_prefix:
        messages = [dict(m) for m in pinned_prefix]
    else:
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
        if ctx.attachments and ctx.company_id and not _is_customer_or_preview(ctx):
            try:
                from src.tools.backend_client import get_backend_client
                _bc = get_backend_client()
                for _att in ctx.attachments:
                    if not isinstance(_att, dict) or _att.get("persisted_url") or _att.get("url"):
                        continue
                    _kind = str(_att.get("type") or _att.get("kind") or "").lower()
                    _mime = str(_att.get("mime_type") or _att.get("mimeType") or "").lower()
                    if _kind not in {"image", "photo", "picture"} and not _mime.startswith("image/"):
                        continue
                    _du = str(_att.get("data_url") or _att.get("dataUrl") or "").strip()
                    _b64 = str(_att.get("base64_data") or _att.get("base64Data") or "").strip()
                    if _du.startswith("data:image/") or _b64:
                        _up = await _bc.upload_product_image(
                            ctx.company_id,
                            data_url=_du if _du.startswith("data:image/") else None,
                            base64_data=_b64 if not _du.startswith("data:image/") else None,
                            mime_type=_mime or None,
                        )
                        if isinstance(_up, dict) and _up.get("url"):
                            _att["persisted_url"] = str(_up["url"])
            except Exception as _up_err:
                logger.debug("chat_attachment_persist_skipped", error=str(_up_err))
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
                if isinstance(result, dict) and result:
                    err_dict = _compact_for_llm(result, tool_name=item.get("tool", ""))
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
            tool_summaries.append(f"[{tool_name}: {'success' if status == 'success' else 'error'}]")

    if tool_summaries:
        summary = "Tool execution results:\n" + "\n".join(tool_summaries)
        summary += (
            "\n\n[Directive]: Based strictly on the tool results above, write a direct, natural reply "
            "in the user's language and the tone/rules defined in your agent instructions. "
            "Do not output raw XML, DSML, or tool-call code blocks."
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
    return """Tool-calling protocol rules (mandatory):
1. Invoke tools exclusively via the official API `tool_calls` field.
2. Never emit raw XML or DSML tags (such as `<|DSML|tool_calls>`) inside plain text replies.
3. Never write JSON code blocks in plain text to simulate a tool call.
4. When invoking a tool, keep the assistant text empty and use only the `tool_calls` payload."""


def _generic_system_prompt() -> str:
    return """You are a helpful AI assistant for a business platform.

Guidelines:
1. Use available tools when the user asks for specific information or actions.
2. If the user asks something outside the available tools, answer from general knowledge.
3. Be polite, concise, and professional.
4. Do not invent information not present in tool results.
5. Follow the language and tone set in your agent instructions."""


def _get_followup_directive(agent: Any, *, staff: bool = False) -> str:
    """Return a domain-agnostic follow-up synthesis directive.

    Domain-specific rules (e.g. commerce bundle pricing, hotel booking rules,
    clinic triage) belong in the agent's declarative contract (`AGENTS.md` or
    `config.followupDirective`), never hardcoded in the shared runtime.
    """
    if agent is not None:
        cfg = getattr(agent, "config", None)
        custom = (
            cfg.get("followupDirective")
            if isinstance(cfg, dict)
            else getattr(cfg, "followup_directive", None)
        )
        if custom and isinstance(custom, str) and custom.strip():
            return custom.strip()

    if staff:
        return STAFF_FOLLOWUP_DIRECTIVE
    return (
        "Write a natural reply grounded strictly in the tool results above, "
        "following the language, dialect, tone, and domain rules defined in your agent instructions. "
        "If the results do not contain all required information, share what is verified and ask concisely for the rest."
    )
