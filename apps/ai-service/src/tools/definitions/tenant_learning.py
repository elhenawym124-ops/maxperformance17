from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Literal
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.pipeline.agent_scope import current_agent_id, current_agent_role
from src.services.agent_texts import TEXTS, texts_in_use, without_copies
from src.tools.runtime_inventory import agent_tools, barred_tools, change_tools, effective_chat_tools
from src.tools.tool_requests import LENT_HOURS, approval_note, lend, request_refusal
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


def _verified_agent_ref(explicit: str | None = None) -> str:
    """Target agent id: caller-supplied, else the verified agent of this task.

    The LLM never knows its own agent id, so the pipeline binds it in a context
    var (``src.pipeline.agent_scope``). Reading it here is what stops a skill /
    identity edit from landing on another agent of the same company.
    """
    return str(explicit or current_agent_id() or "").strip()


# Stands as the category on the approval card, so the owner reads who will see the fact.
COMPANY_FACT = "معلومة لكل الوكلاء، وبتظهر كمان في الرد على العملاء"
MAX_COMPANY_FACT_CHARS = 700
# A customer can talk an agent into repeating what it knows, so these never become a shared fact.
_INTERNAL_ONLY_RE = re.compile(
    r"act_\d+|ميزاني|هامش|صافي الربح|تكلفة (?:المنتج|الشراء|المحادثة|النتيجة)|استهداف|(?:ال)?حساب (?:ال)?إعلاني"
    r"|بكسل|بيكسل|توكن|كلمة (?:السر|المرور)|باسورد|\b(?:roas|cpa|cpc|cpm|pixel|token|password|budget)\b",
    re.IGNORECASE,
)


def company_fact_refusal(title: str, fact: str) -> str | None:
    """Why this may not be shared with every agent, or None."""
    if len(fact) > MAX_COMPANY_FACT_CHARS:
        return f"A shared fact holds up to {MAX_COMPANY_FACT_CHARS} characters. Save one fact per call."
    internal = _INTERNAL_ONLY_RE.search(f"{title} {fact}")
    if internal:
        return (
            f"«{internal.group(0)}» is internal, and agents answering customers would see it. "
            "Take that part out, or save it with company_wide=false."
        )
    return None


class RecordLearnedRuleInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    rule_category: str = Field(
        default="GENERAL",
        description="Category / Domain of the rule: e.g. 'CUSTOMER_SUPPORT', 'SALES', 'INVENTORY', 'MEDIA_BUYER', 'OPERATIONS', 'CLINIC', 'HOTEL', 'DENTAL_LAB', 'GENERAL'",
    )
    rule_title: str = Field(description="Brief headline/summary of the learned rule (e.g. 'معالجة اعتراض مصاريف الشحن', 'تنبيه نقص مقاسات الأحذية', 'إعادة طلب عاجل للمخزون')")
    rule_instructions: str = Field(description="Actionable operational instruction to remember and apply in future turns or tasks")
    company_wide: bool = Field(
        default=False,
        description=(
            "True when this is a fact about the company itself that the other agents need too: what it does, official prices, "
            "the current offer and its end date, official links, branches, working hours. All agents then see it, also the ones "
            f"answering customers. One short fact per call (up to {MAX_COMPANY_FACT_CHARS} characters). The title names the topic "
            "without the value (سعر الاشتراك السنوي): saving the same title again corrects the fact. Keep it False for how you do your own job, and for anything internal: budgets, costs, "
            "profit, targeting, ad account or payment details."
        ),
    )
    supporting_evidence: dict[str, Any] | None = Field(default=None, description="Optional metrics, customer dialogue snippet, or context that proved this rule works")
    trigger_keywords: str | None = Field(default=None, description="Optional comma-separated keywords that should trigger this rule")
    approved: bool = Field(default=False, description="Whether merchant approval was granted")
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")
    agent_role: str | None = Field(default=None, description="Target agent role (platform-injected; survives approval re-execution)")


async def _role_from_agent_id(agent_id: str, company_id: str) -> str:
    """Resolve the agent's own role from the DB when the task scope was lost.

    Approval re-execution and background tasks run outside the pipeline
    context var, and a lost scope used to fall back to the category the model
    guessed — which sent an education-center rule into the store's shipping
    playbook. The agent row is the only trustworthy source.
    """
    if not agent_id or not company_id:
        return ""
    try:
        import src.db.session as _db_mod
        from src.db.repo.agent_repo import AgentRepository

        sf = _db_mod.async_session
        if not sf:
            return ""
        async with sf() as session:
            agent = await AgentRepository(session).get_agent(agent_id, company_id)
            return str(getattr(agent, "role", "") or "").strip()
    except Exception as exc:  # never block a rule write on a lookup failure
        logger.warning("learned_rule_role_lookup_failed", agent_id=agent_id, error=str(exc))
        return ""


async def record_learned_rule(input_data: RecordLearnedRuleInput) -> dict[str, Any]:
    """Hermes Universal Learning tool for ANY agent role: record an operational rule into the merchant's persistent domain playbook."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    rule_title = str(input_data.rule_title or "").strip()
    rule_instructions = str(input_data.rule_instructions or "").strip()
    if not rule_title or not rule_instructions:
        # An empty body used to be written as «القاعدة ''» — a silent no-op rule
        # the agent then reported as "saved successfully".
        return {
            "success": False,
            "error": "rule_title and rule_instructions are required",
        }

    # After the approval only the category says it: that is the text the owner agreed to.
    company_wide = input_data.company_wide or input_data.rule_category == COMPANY_FACT
    refusal = company_fact_refusal(rule_title, rule_instructions) if company_wide else None
    if refusal:
        return {"success": False, "error": refusal}

    from src.tools.repositories.audit_repository import log_agent_audit_event

    # The playbook a rule lands in must be a domain the *learning* agent can read
    # back (skills are injected per domain), so the verified agent role wins over
    # the category the model guessed. Fallback keeps the legacy behaviour.
    agent_ref = _verified_agent_ref(input_data.agent_id)
    agent_role = str(
        input_data.agent_role or current_agent_role() or ""
    ).strip()
    if not agent_role and agent_ref:
        agent_role = await _role_from_agent_id(agent_ref, company_id)
    effective_category = COMPANY_FACT if company_wide else agent_role or input_data.rule_category
    if agent_role and not company_wide and str(input_data.rule_category or "").strip() not in {"", agent_role}:
        logger.info(
            "learned_rule_category_overridden",
            agent_id=agent_ref or None,
            agent_role=agent_role,
            model_category=input_data.rule_category,
        )
    rule_metadata = {
        "rule_title": rule_title,
        "category": effective_category,
        "instructions": rule_instructions,
        "agent_id": agent_ref or None,
        "agent_role": agent_role or None,
    }

    if not input_data.approved:
        if company_id:
            await log_agent_audit_event(
                company_id=company_id,
                action="LEARNED_RULE_REQUESTED",
                description=f"طلب تسجيل وتثبيت قاعدة تشغيلية في الذاكرة ينتظر موافقة التاجر: '{rule_title}' (فئة: {effective_category})",
                category="AI_AGENT",
                severity="LOW",
                metadata=rule_metadata,
            )
        return {
            "status": "awaiting_approval",
            "action_type": "record_learned_rule",
            "action_args": {
                "company_id": company_id,
                "rule_category": effective_category,
                "rule_title": rule_title,
                "rule_instructions": rule_instructions,
                "supporting_evidence": input_data.supporting_evidence,
                "trigger_keywords": input_data.trigger_keywords,
                # Extra keys are ignored by the input model; they keep the draft
                # attributable to one agent (chat approval cards filter on it).
                "agent_id": agent_ref or None,
                "agent_role": agent_role or None,
                "approved": True,
            },
            "company_id": company_id,
            "message": f"طلب حفظ وتثبيت القاعدة «{rule_title}» في كتيب استراتيجيات المتجر مستني اعتمادك. اضغط اعتماد لتطبيقها.",
        }

    from src.skills.learner import autonomous_skill_learner

    if company_wide:
        from src.services.company_knowledge import COMPANY_FACTS_CATEGORY, save_company_knowledge

        saved = await save_company_knowledge(
            "policy", company_id, rule_title, rule_instructions, COMPANY_FACTS_CATEGORY, correct=True
        )
        res = {**saved, "rule_title": rule_title, "skill_name": COMPANY_FACTS_CATEGORY}
    else:
        res = await autonomous_skill_learner.record_universal_rule(
            company_id=company_id,
            rule_category=effective_category,
            rule_title=rule_title,
            rule_instructions=rule_instructions,
            supporting_evidence=input_data.supporting_evidence,
            trigger_keywords=input_data.trigger_keywords,
        )

    if res.get("success"):
        await log_agent_audit_event(
            company_id=company_id,
            action="LEARNED_RULE_RECORDED",
            description=f"تم تسجيل وتثبيت قاعدة تشغيلية في الذاكرة: '{rule_title}' (فئة: {effective_category})",
            category="AI_AGENT",
            severity="INFO",
            metadata={**rule_metadata, "playbook_id": res.get("skill_id")},
        )

    return res


def _format_record_learned_rule(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب حفظ القاعدة بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر تسجيل القاعدة: {result.get('error', 'خطأ غير معروف')}"
    title = str(result.get("rule_title") or "").strip()
    playbook = str(result.get("skill_name") or "").strip()
    if title and playbook:
        return f"تم حفظ وتثبيت القاعدة «{title}» في «{playbook}» بنجاح."
    if title:
        return f"تم حفظ وتثبيت القاعدة «{title}» في كتيب استراتيجيات المتجر بنجاح."
    return f"تم حفظ وتثبيت القاعدة في «{playbook or 'كتيب استراتيجيات المتجر'}» بنجاح."


record_learned_rule_tool = FunctionTool(
    name="record_learned_rule",
    description="Record a newly learned operational rule or insight into the merchant's persistent playbook (Hermes self-learning for all agents: Sales, Support, Inventory, Ads, Operations). With company_wide=true it saves a fact about the company for all agents.",
    func=record_learned_rule,
    input_model=RecordLearnedRuleInput,
    format_result=_format_record_learned_rule,
    facts=ToolFacts("تثبيت قاعدة", "approval", only=("training",), always_ask=True),
)


class ManageAgentSkillInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    action: str = Field(
        default="create",
        description="Action: 'create' a new skill, 'update' an existing skill, 'delete' or 'revert' a skill, or 'get' skill details",
    )
    skill_id: str | None = Field(
        default=None,
        description="Unique skill ID slug (e.g. 'bundle_pricing_expert', 'black_friday_campaigns'). Auto-generated if omitted on create.",
    )
    name: str | None = Field(
        default=None,
        description="Human-readable display name of the skill (e.g. 'مهارة تسعير الباقات والعروض')",
    )
    description: str = Field(
        default="",
        description="Concise summary of what the skill does (Hermes style: max 60 chars ending with a period)",
    )
    instructions: str | None = Field(
        default=None,
        description="Detailed operational instructions, step-by-step workflow, and rules for this skill",
    )
    trigger_phrases: str | None = Field(
        default=None,
        description="Comma-separated trigger keywords or phrases that activate this skill",
    )
    allowed_tools: list[str] | None = Field(
        default=None,
        description="List of tool names permitted for this skill",
    )
    agent_id: str | None = Field(
        default=None,
        description="Optional agent ID to attach this skill to. If omitted, attaches to the active agent for this role/company.",
    )
    role: str | None = Field(
        default=None,
        description="Optional agent role (e.g. 'MEDIA_BUYER', 'CUSTOMER_SUPPORT') to locate the target agent.",
    )
    approved: bool = Field(default=False, description="Whether merchant approval was granted")


def _skill_needs_approval(tools: list[str] | None) -> bool:
    """Supervised only when one of the skill's own tools waits for approval."""
    from src.tools.names import canonical_tool_name
    from src.tools.registry import WRITE_TOOL_NAMES

    return any(canonical_tool_name(tool) in WRITE_TOOL_NAMES for tool in tools or [])


async def manage_agent_skill(input_data: ManageAgentSkillInput) -> dict[str, Any]:
    """Hermes Dynamic Skill Management: create, update, delete, or revert a custom, persistent skill for the merchant."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.db.session import async_session
    from src.db.models.skill import Skill
    from src.skills.integration import clear_skills_cache, register_tenant_skill_in_cache
    from src.tools.repositories.audit_repository import log_agent_audit_event
    from sqlalchemy import select
    import hashlib
    import re

    action = (input_data.action or "create").strip().lower()
    agent_ref = _verified_agent_ref(input_data.agent_id)

    async with async_session() as session:
        target_id = input_data.skill_id
        skill_name = (input_data.name or "").strip()
        if not target_id:
            slug = re.sub(r'[^\w\-]+', '_', skill_name, flags=re.UNICODE).strip('_').lower()
            if not slug:
                hash_part = hashlib.md5((skill_name or "skill").encode()).hexdigest()[:8]
                slug = f"skill_{hash_part}"
            target_id = f"custom_{slug}_{company_id[:8]}"

        stmt = select(Skill).where(Skill.id == target_id, Skill.company_id == company_id)
        res = await session.execute(stmt)
        skill = res.scalar_one_or_none()

        if action == "get":
            if not skill:
                return {"success": False, "error": f"Skill '{target_id}' not found for this company"}
            return {
                "success": True,
                "skill": {
                    "id": skill.id,
                    "name": skill.name,
                    "description": skill.description,
                    "instructions": skill.instructions,
                    "trigger_phrases": skill.trigger_phrases,
                    "allowed_tools": skill.allowed_tools,
                    "enabled": skill.enabled,
                }
            }

        previous_state = None
        if skill:
            previous_state = {
                "name": skill.name,
                "description": skill.description,
                "instructions": skill.instructions,
                "allowed_tools": skill.allowed_tools,
                "enabled": skill.enabled,
            }

        # Hermes Skills Security Guard: block critical injection/exfil/destructive skills before approval or commit.
        security_report: dict[str, Any] | None = None
        if action in ("create", "update"):
            from src.tools.skills_guard import scan_skill_content

            guard_res = scan_skill_content(
                name=skill_name or (skill.name if skill else target_id),
                description=input_data.description or "",
                trigger_phrases=input_data.trigger_phrases or "",
                instructions=input_data.instructions or "",
            )
            security_report = guard_res.to_dict()
            if guard_res.verdict == "dangerous":
                if company_id:
                    await log_agent_audit_event(
                        company_id=company_id,
                        action="AGENT_SKILL_BLOCKED_BY_GUARD",
                        description=f"حظر مهارة '{skill_name or target_id}' بواسطة فحص الأمان: {guard_res.summary_ar}",
                        category="SECURITY",
                        severity="HIGH",
                        metadata={"skill_id": target_id, "security_report": security_report},
                    )
                return {
                    "success": False,
                    "blocked": True,
                    "securityReport": security_report,
                    "error": f"تم رفض المهارة أمنيًا: {guard_res.summary_ar}",
                }

        # Approval gate for state mutations (create, update, delete, revert)
        if not input_data.approved:
            action_labels = {
                "create": "إنشاء",
                "update": "تعديل",
                "delete": "حذف",
                "revert": "استرجاع",
            }
            action_label = action_labels.get(action, "إدارة")
            display_title = skill_name or (skill.name if skill else target_id)
            if company_id:
                await log_agent_audit_event(
                    company_id=company_id,
                    action=f"AGENT_SKILL_{action.upper()}_REQUESTED",
                    description=f"طلب {action_label} لمهارة '{display_title}' ينتظر موافقة التاجر (ID: {target_id})",
                    category="AI_AGENT",
                    severity="MEDIUM",
                    metadata={
                        "skill_id": target_id,
                        "name": display_title,
                        "action": action,
                        "agent_id": agent_ref or None,
                        "previous_state": previous_state,
                        "security_report": security_report,
                    },
                )

            caution_note = (
                f"\n⚠️ تنبيه أمني: {security_report['summaryAr']}"
                if security_report and security_report.get("verdict") == "caution"
                else ""
            )

            return {
                "status": "awaiting_approval",
                "action_type": "manage_agent_skill",
                "securityReport": security_report,
                "action_args": {
                    "company_id": company_id,
                    "action": action,
                    "skill_id": target_id,
                    "name": skill_name or (skill.name if skill else ""),
                    "description": input_data.description,
                    "instructions": input_data.instructions,
                    "trigger_phrases": input_data.trigger_phrases,
                    "allowed_tools": input_data.allowed_tools,
                    "agent_id": agent_ref or None,
                    "role": input_data.role,
                    "previous_state": previous_state,
                    "approved": True,
                },
                "company_id": company_id,
                "message": (
                    f"طلب {action_label} لمهارة «{display_title}» مستني اعتمادك. اضغط اعتماد لتطبيق التغيير.{caution_note}"
                ),
            }

        # Execution when approved
        if action == "delete":
            if not skill:
                return {"success": False, "error": f"Skill '{target_id}' not found to delete"}
            skill.enabled = False
            meta = dict(skill.skill_metadata or {})
            meta["deleted_at"] = datetime.now(timezone.utc).isoformat()
            skill.skill_metadata = meta
            await session.commit()
            # Without this the cached copy keeps being injected into prompts until a restart.
            clear_skills_cache(skill_id=target_id, company_id=company_id)
            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_SKILL_DELETED",
                description=f"تم تعطيل وحذف مهارة المتجر: '{skill.name}' (ID: {target_id})",
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={"skill_id": target_id, "previous_state": previous_state},
            )
            return {"success": True, "action": "delete", "message": f"تم تعطيل وحذف مهارة '{skill.name}' بنجاح."}

        if action == "revert":
            if not skill:
                return {"success": False, "error": f"Skill '{target_id}' not found to revert"}
            meta = dict(skill.skill_metadata or {})
            revisions = list(meta.get("revisions") or [])
            if not revisions:
                return {"success": False, "error": f"No previous revisions found for skill '{target_id}' to revert"}
            last_rev = revisions.pop()
            skill.name = last_rev.get("name", skill.name)
            skill.description = last_rev.get("description", skill.description)
            skill.instructions = last_rev.get("instructions", skill.instructions)
            skill.content = last_rev.get("instructions", skill.content)
            if "allowed_tools" in last_rev:
                skill.allowed_tools = last_rev["allowed_tools"]
            meta["revisions"] = revisions
            meta["last_reverted_at"] = datetime.now(timezone.utc).isoformat()
            skill.skill_metadata = meta
            await session.commit()
            # Dropped from the cache so the next prompt reloads the restored version from the database.
            clear_skills_cache(company_id=company_id)
            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_SKILL_REVERTED",
                description=f"تم استرجاع الإصدار السابق لمهارة المتجر: '{skill.name}' (ID: {target_id})",
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={"skill_id": target_id, "restored_revision": last_rev},
            )
            return {
                "success": True,
                "action": "revert",
                "skill": {
                    "id": skill.id,
                    "name": skill.name,
                    "message": f"تم استرجاع الإصدار السابق لمهارة '{skill.name}' بنجاح.",
                }
            }

        instructions_clean = (input_data.instructions or "").strip()
        if not skill_name or not instructions_clean:
            return {"success": False, "error": "Parameter 'name' and 'instructions' are required for create/update"}

        desc = input_data.description.strip() or skill_name
        if len(desc) > 59:
            desc = desc[:58]
        if not desc.endswith("."):
            desc = f"{desc}."

        triggers = input_data.trigger_phrases or "مهارة,خطة,استراتيجية,عرض"
        tools = input_data.allowed_tools or []

        if not skill:
            skill = Skill(
                id=target_id,
                company_id=company_id,
                name=skill_name,
                version="1.0.0",
                description=desc,
                trigger_phrases=triggers,
                instructions=instructions_clean,
                content=instructions_clean,
                allowed_tools=tools,
                channels=["facebook", "whatsapp", "dashboard"],
                priority=10,
                enabled=True,
                requires_human_approval=_skill_needs_approval(tools),
                skill_metadata={
                    "source": "AGENT_CREATED_SKILL",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "revisions": [],
                },
            )
            session.add(skill)
        else:
            meta = dict(skill.skill_metadata or {})
            revisions = list(meta.get("revisions") or [])
            revisions.append({
                "name": skill.name,
                "description": skill.description,
                "instructions": skill.instructions,
                "allowed_tools": skill.allowed_tools,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
            meta["revisions"] = revisions[-10:]
            meta["last_updated_at"] = datetime.now(timezone.utc).isoformat()
            skill.skill_metadata = meta
            skill.name = skill_name
            skill.description = desc
            skill.trigger_phrases = triggers
            skill.instructions = instructions_clean
            skill.content = instructions_clean
            if tools:
                skill.allowed_tools = tools
            if meta.get("source") == "AGENT_CREATED_SKILL":
                skill.requires_human_approval = _skill_needs_approval(skill.allowed_tools)

        await session.commit()

        await log_agent_audit_event(
            company_id=company_id,
            action=f"AGENT_SKILL_{action.upper()}_COMPLETED",
            description=f"تم حفظ وتفعيل مهارة مخصصة للمتجر: '{skill_name}' (ID: {target_id})",
            category="AI_AGENT",
            severity="MEDIUM",
            metadata={"skill_id": target_id, "name": skill_name, "action": action, "agent_id": agent_ref or None, "previous_state": previous_state},
        )

        # Also ensure skill is attached to the active agent in ai.agents if present.
        # The verified agent wins; the role/heuristic fallbacks only apply when the
        # pipeline did not bind an agent (e.g. a scheduled task without one).
        if target_id:
            try:
                from src.db.models.agent import Agent as AgentModel
                stmt_agent = select(AgentModel).where(
                    AgentModel.company_id == company_id,
                    AgentModel.status != "ARCHIVED",
                )
                if agent_ref:
                    stmt_agent = stmt_agent.where(AgentModel.id == agent_ref)
                elif input_data.role:
                    stmt_agent = stmt_agent.where(AgentModel.role == input_data.role.strip().upper())
                else:
                    stmt_agent = stmt_agent.order_by(
                        (AgentModel.role == "MEDIA_BUYER").desc(),
                        AgentModel.created_at.desc()
                    )
                agent_res = await session.execute(stmt_agent)
                target_agent = agent_res.scalars().first()
                if target_agent:
                    current_skills = list(target_agent.allowed_skills or [])
                    if target_id not in current_skills:
                        current_skills.append(target_id)
                        target_agent.allowed_skills = current_skills
                        session.add(target_agent)
                        await session.commit()
            except Exception:
                pass

        # Update Hermes in-memory cache
        register_tenant_skill_in_cache(company_id, {
            "id": skill.id,
            "name": skill.name,
            "description": skill.description,
            "instructions": skill.instructions,
            "content": skill.content,
            "enabled": skill.enabled,
            "priority": skill.priority,
            "skill_metadata": skill.skill_metadata,
            "trigger_phrases": skill.trigger_phrases,
            "allowed_tools": skill.allowed_tools,
        })

        return {
            "success": True,
            "action": action,
            "skill": {
                "id": skill.id,
                "name": skill.name,
                "description": skill.description,
                "triggers": skill.trigger_phrases,
                "message": f"تم حفظ وتفعيل المهارة '{skill.name}' بنجاح في نظام المتجر الدائم.",
            }
        }


def _format_manage_agent_skill(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب إدارة المهارة بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر حفظ المهارة: {result.get('error', 'خطأ غير معروف')}"
    skill = result.get("skill") or {}
    s_name = skill.get("name") or result.get("name") or "المهارة"
    act = result.get("action", "إنشاء وتفعيل")
    return f"تم {act} مهارة '{s_name}' بنجاح في نظام المتجر الدائم."


manage_agent_skill_tool = FunctionTool(
    name="manage_agent_skill",
    description="Create, update, delete, or retrieve a custom operational skill for the merchant (Hermes Dynamic Skill Creation).",
    func=manage_agent_skill,
    input_model=ManageAgentSkillInput,
    format_result=_format_manage_agent_skill,
    facts=ToolFacts("إدارة مهارة", "approval", only=("training",), always_ask=True),
)


class UpdateAgentIdentityInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    name: str = Field(description="New official name or display name for the agent (e.g. 'عباس', 'صقر', 'سارة')")
    agent_id: str | None = Field(default=None, description="Optional specific agent ID to update")
    role: str | None = Field(default=None, description="Agent role (e.g. 'MEDIA_BUYER', 'CUSTOMER_SUPPORT'). If agent_id is omitted, updates the active agent for this role.")
    title: str | None = Field(default=None, description="Optional professional title (e.g. 'خبير إعلانات فيسبوك', 'مدير خدمة العملاء')")
    description: str | None = Field(default=None, description="Optional updated description for the agent profile")
    action: str = Field(default="update", description="Action: 'update' to apply new identity, 'revert' to restore previous identity")
    approved: bool = Field(default=False, description="Whether merchant approval was granted")


async def update_agent_identity(input_data: UpdateAgentIdentityInput) -> dict[str, Any]:
    """Update an agent's official name, title, or identity in PostgreSQL (ai.agents) across all platform stores."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.db.session import async_session
    from src.db.models.agent import Agent as AgentModel
    from src.tools.repositories.audit_repository import log_agent_audit_event
    from sqlalchemy import select

    new_name = input_data.name.strip()
    if not new_name:
        return {"success": False, "error": "name cannot be empty"}

    full_display_name = new_name
    if input_data.title and input_data.title.strip() and "—" not in new_name and "-" not in new_name:
        full_display_name = f"{new_name} — {input_data.title.strip()}"

    action = (input_data.action or "update").strip().lower()
    agent_ref = _verified_agent_ref(input_data.agent_id)

    async with async_session() as session:
        target_agent = None
        if agent_ref:
            stmt = select(AgentModel).where(AgentModel.id == agent_ref, AgentModel.company_id == company_id)
            res = await session.execute(stmt)
            target_agent = res.scalar_one_or_none()

        if not target_agent and input_data.role:
            stmt = select(AgentModel).where(
                AgentModel.company_id == company_id,
                AgentModel.role == input_data.role.strip().upper(),
                AgentModel.status != "ARCHIVED"
            ).order_by(AgentModel.created_at.desc())
            res = await session.execute(stmt)
            target_agent = res.scalars().first()

        if not target_agent:
            stmt = select(AgentModel).where(
                AgentModel.company_id == company_id,
                AgentModel.status != "ARCHIVED"
            ).order_by(
                (AgentModel.role == "MEDIA_BUYER").desc(),
                AgentModel.created_at.desc()
            )
            res = await session.execute(stmt)
            target_agent = res.scalars().first()

        if not target_agent:
            return {"success": False, "error": f"No active agent found for company '{company_id}' to update"}

        old_name = target_agent.name
        old_desc = target_agent.description
        previous_state = {"name": old_name, "description": old_desc}

        # Approval gate for identity update/revert
        if not input_data.approved:
            if company_id:
                action_text = "استرجاع الهوية السابقة" if action == "revert" else f"تغيير اسم وهوية الوكيل من '{old_name}' إلى '{full_display_name}'"
                await log_agent_audit_event(
                    company_id=company_id,
                    action="AGENT_IDENTITY_UPDATE_REQUESTED",
                    description=f"طلب {action_text} ينتظر موافقة التاجر (الدور: {target_agent.role})",
                    category="AI_AGENT",
                    severity="MEDIUM",
                    metadata={
                        "agent_id": target_agent.id,
                        "old_name": old_name,
                        "new_name": full_display_name,
                        "role": target_agent.role,
                        "action": action,
                        "previous_state": previous_state,
                    },
                )

            return {
                "status": "awaiting_approval",
                "action_type": "update_agent_identity",
                "action_args": {
                    "company_id": company_id,
                    "agent_id": target_agent.id,
                    "name": new_name,
                    "title": input_data.title,
                    "description": input_data.description,
                    "role": target_agent.role,
                    "action": action,
                    "previous_name": old_name,
                    "previous_state": previous_state,
                    "approved": True,
                },
                "company_id": company_id,
                "message": (
                    f"طلب تغيير اسم وهوية المساعد إلى «{full_display_name}» مستني اعتمادك. اضغط اعتماد لتثبيت الهوية."
                ),
            }

        # Execution when approved.
        # `ai.agents` stores the identity history in the `persona` JSONB column
        # (`persona_meta` only exists on ai.agent_templates — reading it here was
        # an AttributeError that made every approved rename fail silently).
        persona_meta = dict(target_agent.persona or {})
        history = list(persona_meta.get("identity_history") or [])

        if action == "revert":
            if not history:
                return {"success": False, "error": f"No previous identity history found for agent '{target_agent.id}' to revert"}
            last_id = history.pop()
            restored_name = last_id.get("name", target_agent.name)
            target_agent.name = restored_name
            if "description" in last_id:
                target_agent.description = last_id["description"]
            persona_meta["identity_history"] = history
            persona_meta["agent_name"] = restored_name.split(" — ")[0]
            persona_meta["display_name"] = restored_name
            target_agent.persona = persona_meta
            session.add(target_agent)
            await session.commit()

            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_IDENTITY_REVERTED",
                description=f"تم التراجع واسترجاع اسم وهوية الوكيل السابقة: '{restored_name}' (الدور: {target_agent.role})",
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={"agent_id": target_agent.id, "restored_identity": last_id},
            )

            return {
                "success": True,
                "agent_id": target_agent.id,
                "name": restored_name,
                "role": target_agent.role,
                "message": f"تم التراجع واسترجاع اسم الوكيل إلى '{restored_name}' بنجاح.",
            }

        # Save previous identity in history for future reversibility
        history.append({
            "name": old_name,
            "description": old_desc,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
        persona_meta["identity_history"] = history[-10:]
        persona_meta["agent_name"] = new_name
        persona_meta["display_name"] = full_display_name
        target_agent.name = full_display_name
        if input_data.description:
            target_agent.description = input_data.description.strip()
        target_agent.persona = persona_meta

        session.add(target_agent)
        await session.commit()

        await log_agent_audit_event(
            company_id=company_id,
            action="AGENT_IDENTITY_UPDATED",
            description=f"تم تحديث هوية واسم الوكيل إلى: '{full_display_name}' (الدور: {target_agent.role})",
            category="AI_AGENT",
            severity="MEDIUM",
            metadata={
                "agent_id": target_agent.id,
                "old_name": old_name,
                "new_name": full_display_name,
                "role": target_agent.role,
                "previous_state": previous_state,
            },
        )

        logger.info("agent_identity_updated", company_id=company_id, agent_id=target_agent.id, old_name=old_name, new_name=full_display_name)

        return {
            "success": True,
            "agent_id": target_agent.id,
            "old_name": old_name,
            "name": full_display_name,
            "role": target_agent.role,
            "message": f"تم تحديث اسم الوكيل بنجاح إلى '{full_display_name}' في قاعدة البيانات والملف التعريفي.",
        }


def _format_update_agent_identity(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب تحديث هوية الوكيل بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر تحديث اسم الوكيل: {result.get('error', 'خطأ غير معروف')}"
    return f"تم تحديث وتثبيت اسمي الرسمي في النظام وقاعدة البيانات إلى '{result.get('name', '')}' بنجاح."


update_agent_identity_tool = FunctionTool(
    name="update_agent_identity",
    description="Update the agent's official name, title, or identity in the database and company profile when the merchant assigns a new name or renames the agent (e.g. when merchant says 'أنا هسميك عباس' or 'سميتك صقر').",
    func=update_agent_identity,
    input_model=UpdateAgentIdentityInput,
    format_result=_format_update_agent_identity,
    facts=ToolFacts("تعديل الهوية", "approval", only=("training",), always_ask=True),
)


# ---------------------------------------------------------------------------
# Self-edit: instruction files + capability grants
# ---------------------------------------------------------------------------
# The runtime reads instructions from `persona` JSONB (soulInstructions /
# agentInstructions / toolsInstructions / personaInstructions). The legacy
# `soul` column is a spawn-time snapshot that `_build_runtime_agent_from_db`
# only falls back to, so a write that touches the column alone changes nothing
# in production. Both tools below write `persona`, then evict the cached
# runtime so the next turn rebuilds its prompt and tool list.

INSTRUCTION_TARGETS: dict[str, str] = {
    "SOUL": "soulInstructions",
    "AGENTS": "agentInstructions",
    "TOOLS": "toolsInstructions",
    "PERSONA": "personaInstructions",
}
MAX_INSTRUCTION_CHARS = 20_000
MAX_INSTRUCTION_TOTAL_CHARS = 60_000
INSTRUCTION_HISTORY_LIMIT = 10
# Some templates already carry close to 100 tools, so the cap sits above them.
MAX_ALLOWED_TOOLS = 150
MAX_TOOLS_PER_REQUEST = 5
MAX_ALLOWED_SKILLS = 30


def _self_edit_target(agent_id: str | None) -> tuple[str, str]:
    """Resolve the agent to edit, refusing anything but the running agent.

    During a live turn `agent_scope` binds the verified agent, so a model that
    invents another id is rejected. Approval re-execution runs outside the
    pipeline scope: there the id comes from the approved draft, which was
    already validated when it was created.
    """
    bound = current_agent_id()
    requested = str(agent_id or "").strip()
    if bound and requested and requested != bound:
        return "", "التعديل الذاتي مسموح للوكيل الشغّال فقط — ممنوع تعديل وكيل تاني في نفس الشركة."
    resolved = requested or bound
    if not resolved:
        return "", "تعذر تحديد الوكيل الشغّال — افتح التعديل من محادثة الوكيل."
    return resolved, ""


def _evict_agent_runtime(company_id: str, agent_id: str) -> None:
    """Drop the cached runtime so the edit lands on the next turn, not in 5 min."""
    try:
        from src.services.agent_registry import get_agent_registry

        get_agent_registry().remove(company_id, agent_id)
    except Exception as exc:  # never fail a committed edit on cache eviction
        logger.warning("agent_runtime_evict_failed", agent_id=agent_id, error=str(exc)[:200])


def _check_instruction_injection(text: str) -> str | None:
    """Reject prompt-injection / guardrail-override patterns before drafting or saving."""
    if not text or not text.strip():
        return None
    try:
        from src.skills.background_review import hermes_background_review_worker

        if hermes_background_review_worker.scan_for_injection(text):
            return (
                "مرفوض أمنياً: النص المقترح يحتوي على نمط غير مسموح "
                "(محاولة تجاوز التعليمات أو القواعد الأساسية)."
            )
    except Exception:
        pass
    return None


async def _run_conflict_warnings(
    company_id: str,
    text_content: str,
    session: Any,
) -> list[dict[str, Any]]:
    """Best-effort live-data conflict scan against store DB (non-blocking)."""
    if not company_id or not text_content or session is None:
        return []
    try:
        from src.services.save_conflict_guard import check_save_conflicts

        warnings = await check_save_conflicts(company_id, text_content, session)
        return warnings if isinstance(warnings, list) else []
    except Exception:
        return []


def _get_instruction_text(agent: Any, target: str, template: Any) -> str:
    """The text the agent really runs on: its own, or its template's."""
    texts = texts_in_use(agent.persona, template, agent.company_id, agent.soul)
    return texts[TEXTS[INSTRUCTION_TARGETS[target]][0]]


def _compute_instruction_next_text(
    *,
    previous: str,
    mode: str,
    content: str,
    old_snippet: str | None,
    new_snippet: str | None,
    history: list[dict[str, Any]],
) -> tuple[str | None, dict[str, Any], str | None]:
    """Compute the post-edit instruction text and diff metadata without touching DB."""
    if mode == "append":
        next_text = f"{previous.rstrip()}\n\n{content}" if previous.strip() else content
        return next_text, {"added_chars": len(content)}, None

    if mode == "replace":
        return content, {"previous_chars": len(previous), "next_chars": len(content)}, None

    if mode == "patch":
        needle = str(old_snippet or "")
        if not needle.strip():
            return None, {}, "old_snippet مطلوب في وضع patch لتحديد النص المراد تعديله أو حذفه."
        replacement = new_snippet if new_snippet is not None else content
        replacement = str(replacement or "")

        haystack = previous
        used_needle = needle
        if used_needle not in haystack:
            norm_haystack = haystack.replace("\r\n", "\n")
            norm_needle = needle.replace("\r\n", "\n")
            if norm_needle in norm_haystack:
                haystack = norm_haystack
                used_needle = norm_needle
            elif norm_needle.strip() and norm_needle.strip() in norm_haystack:
                haystack = norm_haystack
                used_needle = norm_needle.strip()
            else:
                return (
                    None,
                    {},
                    "المقطع المحدد (old_snippet) غير موجود حرفياً في الملف — استدعِ read_agent_instructions لقراءة النص الحالي بدقة ثم أعد المحاولة.",
                )

        occurrences = haystack.count(used_needle)
        if occurrences > 1:
            return (
                None,
                {},
                f"المقطع المحدد مكرر {occurrences} مرات في الملف — وسّع old_snippet بسطر إضافي ليطابق موضعاً واحداً فقط.",
            )

        patched = haystack.replace(used_needle, replacement, 1)
        if not replacement.strip():
            import re as _re

            patched = _re.sub(r"\n{3,}", "\n\n", patched).strip()
        return (
            patched,
            {
                "old_snippet": used_needle,
                "new_snippet": replacement,
                "is_delete": not replacement.strip(),
            },
            None,
        )

    if mode == "revert":
        if not history:
            return None, {}, "لا توجد نسخة سابقة محفوظة لهذا الملف للاسترجاع."
        last_rev = history[-1]
        restored = str(last_rev.get("previous_text", ""))
        return (
            restored,
            {
                "restored_from": last_rev.get("timestamp"),
                "previous_mode": last_rev.get("mode"),
                "restored_preview": restored[:1200],
            },
            None,
        )

    return None, {}, "mode must be 'patch', 'append', 'replace', or 'revert'"


class ReadAgentInstructionsInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    target: str | None = Field(
        default=None,
        description="Optional file to read: 'SOUL', 'AGENTS', 'TOOLS', or 'PERSONA'. Omit to inspect all 4 files.",
    )
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")


async def read_agent_instructions(input_data: ReadAgentInstructionsInput) -> dict[str, Any]:
    """Read the running agent's own raw instruction files and revision history counts (manager training only)."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    target = (input_data.target or "").strip().upper()
    if target and target not in INSTRUCTION_TARGETS:
        return {"success": False, "error": "target must be one of SOUL, AGENTS, TOOLS, PERSONA"}

    agent_ref, scope_error = _self_edit_target(input_data.agent_id)
    if scope_error:
        return {"success": False, "error": scope_error}

    from sqlalchemy import select

    from src.db.models.agent import Agent as AgentModel
    from src.db.session import async_session

    async with async_session() as session:
        result = await session.execute(
            select(AgentModel).where(
                AgentModel.id == agent_ref,
                AgentModel.company_id == company_id,
            )
        )
        agent = result.scalar_one_or_none()
        if not agent:
            return {"success": False, "error": f"Agent not found: {agent_ref}"}

        persona = dict(agent.persona or {})
        template = await _agent_template(agent, session)
        history_map = dict(persona.get("instruction_history") or {})

        if target:
            text_val = _get_instruction_text(agent, target, template)
            revisions = list(history_map.get(target) or [])
            warnings = await _run_conflict_warnings(company_id, text_val, session)
            return {
                "success": True,
                "agent_id": agent.id,
                "target": target,
                "content": text_val,
                "chars": len(text_val),
                "revisions_available": len(revisions),
                "conflict_warnings": warnings,
            }

        files: dict[str, dict[str, Any]] = {}
        combined_for_scan: list[str] = []
        for key in INSTRUCTION_TARGETS:
            val = _get_instruction_text(agent, key, template)
            revs = list(history_map.get(key) or [])
            files[key] = {
                "content": val,
                "chars": len(val),
                "revisions_available": len(revs),
            }
            if val:
                combined_for_scan.append(val)

        warnings = await _run_conflict_warnings(company_id, "\n".join(combined_for_scan), session)
        return {
            "success": True,
            "agent_id": agent.id,
            "files": files,
            "conflict_warnings": warnings,
        }


def _format_read_agent_instructions(result: dict) -> str:
    if not result.get("success"):
        return f"تعذر قراءة ملفات التعليمات: {result.get('error', 'خطأ غير معروف')}"
    if result.get("target"):
        target = result["target"]
        chars = result.get("chars", 0)
        revs = result.get("revisions_available", 0)
        warnings = result.get("conflict_warnings") or []
        warn_note = f" · تنبيهات تعارض: {len(warnings)}" if warnings else ""
        return f"تمت قراءة ملف «{target}» ({chars} حرف · {revs} نسخة محفوظة{warn_note})."
    files = result.get("files") or {}
    summary = " · ".join(f"{k}: {v.get('chars', 0)} حرف" for k, v in files.items())
    return f"تمت قراءة ملفات التعليمات ({summary})."


class UpdateAgentInstructionsInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    target: str = Field(description="Instruction file to edit: 'SOUL', 'AGENTS', 'TOOLS', or 'PERSONA'")
    mode: str = Field(
        default="append",
        description=(
            "'patch' surgically replaces or deletes old_snippet with new_snippet (preferred for cleaning/fixing lines), "
            "'append' adds a section to the end, 'replace' rewrites the whole file, 'revert' restores the previous saved snapshot."
        ),
    )
    content: str = Field(
        default="",
        description="Markdown content for 'append' or 'replace' (optional for 'patch' when new_snippet is set; ignored for 'revert')",
    )
    old_snippet: str | None = Field(
        default=None,
        description="Exact existing text snippet in the file to replace or delete (required for mode='patch')",
    )
    new_snippet: str | None = Field(
        default=None,
        description="Replacement text for mode='patch'. Pass an empty string '' to cleanly delete old_snippet.",
    )
    rationale: str | None = Field(default=None, description="Why the instruction is changing (shown on the approval card)")
    approved: bool = Field(default=False, description="Whether owner approval was granted")
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")
    previous_excerpt: str | None = Field(default=None, description="Snapshot excerpt carried on approval drafts")
    conflict_warnings: list[dict[str, Any]] | None = Field(default=None, description="Live-data conflict warnings carried on approval drafts")


async def update_agent_instructions(input_data: UpdateAgentInstructionsInput) -> dict[str, Any]:
    """Edit one of the agent's own instruction files (SOUL / AGENTS / TOOLS / PERSONA) with owner approval."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    target = (input_data.target or "").strip().upper()
    mode = (input_data.mode or "append").strip().lower()
    content = (input_data.content or "").strip()
    persona_key = INSTRUCTION_TARGETS.get(target)
    if not persona_key:
        return {"success": False, "error": "target must be one of SOUL, AGENTS, TOOLS, PERSONA"}
    if mode not in ("append", "replace", "patch", "revert"):
        return {"success": False, "error": "mode must be 'patch', 'append', 'replace', or 'revert'"}

    if mode in ("append", "replace"):
        if not content:
            return {"success": False, "error": "content is required"}
        if len(content) > MAX_INSTRUCTION_CHARS:
            return {"success": False, "error": f"content is too long (max {MAX_INSTRUCTION_CHARS} chars)"}
        inj_err = _check_instruction_injection(content)
        if inj_err:
            return {"success": False, "blocked": True, "error": inj_err}
    elif mode == "patch":
        old_raw = str(input_data.old_snippet or "")
        rep_raw = input_data.new_snippet if input_data.new_snippet is not None else content
        if not old_raw.strip():
            return {"success": False, "error": "old_snippet is required for patch mode"}
        if len(old_raw) > MAX_INSTRUCTION_CHARS or len(str(rep_raw or "")) > MAX_INSTRUCTION_CHARS:
            return {"success": False, "error": f"patch snippet is too long (max {MAX_INSTRUCTION_CHARS} chars)"}
        inj_err = _check_instruction_injection(str(rep_raw or ""))
        if inj_err:
            return {"success": False, "blocked": True, "error": inj_err}

    agent_ref, scope_error = _self_edit_target(input_data.agent_id)
    if scope_error:
        return {"success": False, "error": scope_error}

    from sqlalchemy import select

    from src.db.models.agent import Agent as AgentModel
    from src.db.session import async_session
    from src.tools.repositories.audit_repository import log_agent_audit_event

    async with async_session() as session:
        result = await session.execute(
            select(AgentModel).where(
                AgentModel.id == agent_ref,
                AgentModel.company_id == company_id,
            )
        )
        agent = result.scalar_one_or_none()
        if not agent:
            return {"success": False, "error": f"Agent not found: {agent_ref}"}

        persona = dict(agent.persona or {})
        template = await _agent_template(agent, session)
        previous = _get_instruction_text(agent, target, template)
        history_map = dict(persona.get("instruction_history") or {})
        target_history = list(history_map.get(target) or [])

        next_text, diff_meta, compute_error = _compute_instruction_next_text(
            previous=previous,
            mode=mode,
            content=content,
            old_snippet=input_data.old_snippet,
            new_snippet=input_data.new_snippet,
            history=target_history,
        )
        if compute_error or next_text is None:
            return {"success": False, "error": compute_error or "تعذر حساب التعديل المطلوب."}

        if len(next_text) > MAX_INSTRUCTION_TOTAL_CHARS:
            return {
                "success": False,
                "error": f"الملف الناتج كبير جداً (max {MAX_INSTRUCTION_TOTAL_CHARS} chars)",
            }

        conflict_warnings = await _run_conflict_warnings(company_id, next_text, session)

        mode_label_map = {
            "append": "إضافة إلى",
            "replace": "استبدال",
            "patch": "حذف سطور من" if diff_meta.get("is_delete") else "تعديل جزئي في",
            "revert": "استرجاع النسخة السابقة من",
        }
        mode_label = mode_label_map.get(mode, "تعديل")

        if not input_data.approved:
            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_INSTRUCTIONS_UPDATE_REQUESTED",
                description=(
                    f"طلب {mode_label} ملف التعليمات «{target}» "
                    f"({len(next_text)} حرف) ينتظر موافقة المالك"
                ),
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={
                    "agent_id": agent.id,
                    "agent_role": agent.role,
                    "target": target,
                    "mode": mode,
                    "chars": len(content) if mode in ("append", "replace") else len(next_text),
                    "rationale": input_data.rationale,
                    "conflict_warnings_count": len(conflict_warnings),
                },
            )
            action_args: dict[str, Any] = {
                "company_id": company_id,
                "agent_id": agent.id,
                "target": target,
                "mode": mode,
                "content": content,
                "rationale": input_data.rationale,
                # Excerpt only: the approval row is a snapshot, not a backup.
                "previous_excerpt": previous[-1200:],
                "approved": True,
            }
            if mode == "patch":
                action_args["old_snippet"] = diff_meta.get("old_snippet", input_data.old_snippet)
                action_args["new_snippet"] = diff_meta.get("new_snippet", "")
            if mode == "revert":
                action_args["restored_from"] = diff_meta.get("restored_from")
                action_args["content"] = diff_meta.get("restored_preview", "")
            if conflict_warnings:
                action_args["conflict_warnings"] = conflict_warnings

            return {
                "status": "awaiting_approval",
                "action_type": "update_agent_instructions",
                "action_args": action_args,
                "company_id": company_id,
                "conflict_warnings": conflict_warnings,
                "message": (
                    f"طلب {mode_label} ملف «{target}» مستني اعتمادك. اضغط اعتماد لتطبيقه."
                ),
            }

        # Approved commit: persist reversible snapshot before mutating.
        if mode == "revert":
            target_history.pop()
        else:
            target_history.append({
                "previous_text": previous,
                "mode": mode,
                "rationale": input_data.rationale,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
            target_history = target_history[-INSTRUCTION_HISTORY_LIMIT:]
        history_map[target] = target_history
        persona["instruction_history"] = history_map

        persona[persona_key] = next_text
        # Undoing the only edit brings the template's text back: the agent follows it again.
        persona = without_copies(persona, template)
        agent.persona = persona
        if target == "SOUL":
            # Keep the legacy snapshot aligned; the runtime still prefers persona.
            agent.soul = persona[persona_key]
        session.add(agent)
        if mode != "revert" and target in ("SOUL", "AGENTS"):
            try:
                from src.services.conversation_auditor import resolve_open_findings_for_target

                await resolve_open_findings_for_target(
                    session,
                    company_id=company_id,
                    agent_id=agent_ref,
                    target="SOUL",
                    resolved_by="owner_instruction_update",
                    note=f"Resolved via approved {target} {mode}: {input_data.rationale[:180]}",
                )
            except Exception:
                pass
        await session.commit()

    _evict_agent_runtime(company_id, agent_ref)
    audit_action = "AGENT_INSTRUCTIONS_REVERTED" if mode == "revert" else "AGENT_INSTRUCTIONS_UPDATED"
    await log_agent_audit_event(
        company_id=company_id,
        action=audit_action,
        description=f"تم {mode_label} ملف التعليمات «{target}» للوكيل {agent_ref}",
        category="AI_AGENT",
        severity="MEDIUM",
        metadata={
            "agent_id": agent_ref,
            "source": "agent",
            "target": target,
            "mode": mode,
            "chars": len(next_text),
            "rationale": input_data.rationale,
            "revisions_available": len(target_history),
            "changes": [
                {
                    "field": f"{target}.md",
                    "before": previous[:4000],
                    "after": next_text[:4000],
                }
            ],
        },
    )
    logger.info(
        "agent_instructions_updated",
        company_id=company_id,
        agent_id=agent_ref,
        target=target,
        mode=mode,
        chars=len(next_text),
        revisions_available=len(target_history),
    )
    return {
        "success": True,
        "agent_id": agent_ref,
        "target": target,
        "mode": mode,
        "chars": len(next_text),
        "revisions_available": len(target_history),
        "conflict_warnings": conflict_warnings,
        "message": (
            f"تم استرجاع النسخة السابقة من ملف «{target}» بنجاح — هيتطبق من أول رد بعد كده."
            if mode == "revert"
            else f"تم تحديث ملف «{target}» بنجاح — هيتطبق من أول رد بعد كده."
        ),
    }


async def prepare_instruction_update_draft(arguments: dict[str, Any]) -> dict[str, Any]:
    """Validate and enrich an `update_agent_instructions` call BEFORE emitting an approval draft.

    Called by `skills_pipeline._execute_one_tool` so broken patches (missing/ambiguous
    old_snippet), empty revert histories, or prompt-injection payloads fail fast back to the
    model instead of producing a dead approval card for the merchant.
    """
    clean_args = {k: v for k, v in (arguments or {}).items() if k != "approved"}
    clean_args["approved"] = False
    try:
        validated = UpdateAgentInstructionsInput(**clean_args)
    except Exception as exc:
        return {"success": False, "error": f"Invalid instruction update arguments: {exc}"}
    return await update_agent_instructions(validated)


def _format_update_agent_instructions(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب تعديل التعليمات بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر تعديل التعليمات: {result.get('error', 'خطأ غير معروف')}"
    return result.get("message", "تم تحديث التعليمات.")


class UpdateAgentCapabilitiesInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    action: str = Field(default="add", description="'add' grants capabilities, 'remove' revokes them")
    tools: list[str] | None = Field(default=None, description="Tool names to add to (or remove from) this agent's allowed tools")
    skills: list[str] | None = Field(default=None, description="Skill ids to add to (or remove from) this agent's allowed skills")
    reason: str | None = Field(default=None, max_length=500, description="Why the task needs it, in one short sentence in the user's language")
    approved: bool = Field(default=False, description="Whether owner approval was granted")
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")
    thread_id: str | None = Field(default=None, description="Open conversation (platform-injected)")
    duration: Literal["task", "always"] | None = Field(default=None, description="Chosen by the owner on the approval card")


async def _agent_template(agent: Any, session: Any) -> Any:
    from src.agents.loader import get_template

    return await get_template(agent.template_slug, session) if agent.template_slug else None


def _serves_customers(agent: Any, template: Any) -> bool:
    """True when a tool added for good would also be offered in customer conversations."""
    from src.pipeline.reply_policy import is_customer_channel

    configs = [getattr(owner, "config", None) or {} for owner in (template, agent)]
    has_customer_list = any((config.get("channelToolProfiles") or {}).get("customer") for config in configs)
    return not has_customer_list and any(is_customer_channel(channel) for channel in agent.channels or [])


async def update_agent_capabilities(input_data: UpdateAgentCapabilitiesInput) -> dict[str, Any]:
    """Grant or revoke tools/skills on the agent's own profile — the capability list the manager chat reports."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    action = (input_data.action or "add").strip().lower()
    if action not in ("add", "remove"):
        return {"success": False, "error": "action must be 'add' or 'remove'"}

    from src.tools.names import canonical_tool_name
    from src.tools.registry import get_tool

    tools: list[str] = []
    for raw in input_data.tools or []:
        name = canonical_tool_name(str(raw))
        if name and name not in tools:
            tools.append(name)
    skills: list[str] = []
    for raw in input_data.skills or []:
        name = str(raw).strip()
        if name and name not in skills:
            skills.append(name)
    if not tools and not skills:
        return {"success": False, "error": "tools or skills is required"}
    if len(skills) > MAX_ALLOWED_SKILLS or (action == "add" and len(tools) > MAX_TOOLS_PER_REQUEST):
        return {"success": False, "error": "too many items in one request"}
    if action == "add":
        unknown = [name for name in tools if get_tool(name) is None]
        if unknown:
            return {
                "success": False,
                "error": f"أدوات غير معروفة: {', '.join(unknown[:5])}",
            }

    agent_ref, scope_error = _self_edit_target(input_data.agent_id)
    if scope_error:
        return {"success": False, "error": scope_error}

    from sqlalchemy import select

    from src.db.models.agent import Agent as AgentModel
    from src.db.session import async_session
    from src.tools.repositories.audit_repository import log_agent_audit_event

    async with async_session() as session:
        result = await session.execute(
            select(AgentModel).where(
                AgentModel.id == agent_ref,
                AgentModel.company_id == company_id,
            )
        )
        agent = result.scalar_one_or_none()
        if not agent:
            return {"success": False, "error": f"Agent not found: {agent_ref}"}

        template = await _agent_template(agent, session)
        holds = {canonical_tool_name(name).lower() for name in agent_tools(agent, template)}
        if action == "add":
            if tools and not input_data.approved:
                # What the chat gives it already, wherever that comes from: asking for it again would be a pointless card.
                held = {
                    canonical_tool_name(name).lower()
                    for name in effective_chat_tools(
                        agent_tools(agent, template),
                        agent.role,
                        agent.allowed_skills,
                        barred=barred_tools(template, agent.metadata_),
                    )
                }
                tools = [name for name in tools if name.lower() not in held]
                if not tools and not skills:
                    return {"success": False, "error": "الأداة عندك بالفعل — استخدمها مباشرة من غير طلب."}
            for name in tools:
                refusal = await request_refusal(company_id, name, agent.role, getattr(template, "forbidden_tools", None))
                if refusal:
                    return {"success": False, "error": f"{refusal}: {name}"}

        # Lent to the open conversation unless the owner picks "always". Without one there is nothing to lend it to.
        lending = action == "add" and bool(tools) and not skills and bool(input_data.thread_id)
        duration = (input_data.duration or "task") if lending else None

        current_tools = [
            canonical_tool_name(str(name))
            for name in (agent.allowed_tools or [])
            if str(name).strip()
        ]
        current_skills = [
            str(name).strip()
            for name in (agent.allowed_skills or [])
            if str(name).strip()
        ]

        if action == "add":
            next_tools = [name for name in tools if name not in current_tools] + current_tools
            next_skills = current_skills + [name for name in skills if name not in current_skills]
        else:
            drop_tools = set(tools)
            drop_skills = set(skills)
            next_tools = [name for name in current_tools if name not in drop_tools]
            next_skills = [name for name in current_skills if name not in drop_skills]

        if len(next_tools) > MAX_ALLOWED_TOOLS or len(next_skills) > MAX_ALLOWED_SKILLS:
            return {"success": False, "error": "قائمة القدرات هتتعدى الحد المسموح"}

        # Counted against everything it holds: most of its tools come from its template, not from its own list.
        added_tools = [name for name in tools if name not in holds] if action == "add" else []
        removed_tools = [name for name in tools if name in holds] if action == "remove" else []
        added_skills = [name for name in next_skills if name not in current_skills]
        removed_skills = [name for name in current_skills if name not in next_skills]
        summary_parts = []
        if added_tools or added_skills:
            summary_parts.append(f"+{len(added_tools)} أداة، +{len(added_skills)} مهارة")
        if removed_tools or removed_skills:
            summary_parts.append(f"−{len(removed_tools)} أداة، −{len(removed_skills)} مهارة")
        summary = " · ".join(summary_parts) or "بدون تغيير"

        if not input_data.approved:
            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_CAPABILITIES_UPDATE_REQUESTED",
                description=(
                    f"طلب {'إضافة' if action == 'add' else 'إزالة'} قدرات للوكيل {agent.name} "
                    f"({summary}) ينتظر موافقة المالك"
                ),
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={
                    "agent_id": agent.id,
                    "agent_role": agent.role,
                    "action": action,
                    "added_tools": added_tools,
                    "removed_tools": removed_tools,
                    "added_skills": added_skills,
                    "removed_skills": removed_skills,
                },
            )
            return {
                "status": "awaiting_approval",
                "action_type": "update_agent_capabilities",
                "action_args": {
                    "company_id": company_id,
                    "agent_id": agent.id,
                    "action": action,
                    "tools": tools,
                    "skills": skills,
                    "approved": True,
                    **({"reason": input_data.reason.strip()} if (input_data.reason or "").strip() else {}),
                    **(
                        {"note": approval_note(tools, serves_customers=_serves_customers(agent, template))}
                        if action == "add" and tools
                        else {}
                    ),
                    **({"duration": duration, "thread_id": input_data.thread_id} if lending else {}),
                },
                "company_id": company_id,
                "message": f"طلب تعديل قدراتك ({summary}) مستني اعتمادك. اضغط اعتماد لتطبيقه.",
            }

        if duration == "task":
            agent.metadata_ = lend(agent.metadata_, tools, str(input_data.thread_id))
            next_tools = current_tools
            summary = f"{len(tools)} أداة لمحادثة واحدة"
        else:
            change_tools(agent, template, **{action: tools})
            agent.allowed_skills = next_skills
        session.add(agent)
        await session.commit()

    _evict_agent_runtime(company_id, agent_ref)
    await log_agent_audit_event(
        company_id=company_id,
        action="AGENT_CAPABILITIES_UPDATED",
        description=f"تم تعديل قدرات الوكيل {agent_ref} ({summary})",
        category="AI_AGENT",
        severity="MEDIUM",
        metadata={
            "agent_id": agent_ref,
            "action": action,
            "added_tools": added_tools,
            "removed_tools": removed_tools,
            "added_skills": added_skills,
            "removed_skills": removed_skills,
            **({"duration": duration, "thread_id": input_data.thread_id} if duration else {}),
        },
    )
    logger.info(
        "agent_capabilities_updated",
        company_id=company_id,
        agent_id=agent_ref,
        action=action,
        added_tools=added_tools,
        removed_tools=removed_tools,
    )
    return {
        "success": True,
        "agent_id": agent_ref,
        "tools": next_tools,
        "skills": next_skills,
        "summary": summary,
        "message": (
            f"الأداة متاحة لي في المحادثة دي بس لمدة {LENT_HOURS} ساعة"
            if duration == "task"
            else "الأداة بقت من أدواتي دايمًا"
            if duration == "always"
            else f"تم تحديث قدراتي ({summary})"
        ),
    }


async def prepare_capabilities_draft(arguments: dict[str, Any]) -> dict[str, Any]:
    """Check a request BEFORE its approval card exists, so an impossible one goes back to the model, not to the owner."""
    try:
        validated = UpdateAgentCapabilitiesInput(**{**arguments, "approved": False})
    except Exception as exc:
        return {"success": False, "error": f"Invalid capability arguments: {exc}"}
    return await update_agent_capabilities(validated)


def _format_update_agent_capabilities(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب تعديل القدرات بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر تعديل القدرات: {result.get('error', 'خطأ غير معروف')}"
    return result.get("message", "تم تحديث القدرات.")


read_agent_instructions_tool = FunctionTool(
    name="read_agent_instructions",
    description=(
        "Read your own current instruction files (SOUL / AGENTS / TOOLS / PERSONA), revision counts, "
        "and any live-data conflicts. Always call this before using update_agent_instructions in 'patch' mode "
        "so your old_snippet matches the exact existing lines."
    ),
    func=read_agent_instructions,
    input_model=ReadAgentInstructionsInput,
    format_result=_format_read_agent_instructions,
    facts=ToolFacts("قراءة التعليمات", "read", only=("training",)),
)

update_agent_instructions_tool = FunctionTool(
    name="update_agent_instructions",
    description=(
        "Propose an edit to one of your own instruction files (SOUL / AGENTS / TOOLS / PERSONA) for 1-click owner approval. "
        "Prefer mode='patch' with exact old_snippet and new_snippet (pass new_snippet='' to delete outdated/conflicting lines) "
        "after inspecting the file with read_agent_instructions. Also supports mode='append', mode='replace', and mode='revert' "
        "(to restore the previous saved snapshot). Never tell the manager to go edit the file manually."
    ),
    func=update_agent_instructions,
    input_model=UpdateAgentInstructionsInput,
    format_result=_format_update_agent_instructions,
    facts=ToolFacts("تعديل التعليمات", "approval", only=("training",), always_ask=True),
)

update_agent_capabilities_tool = FunctionTool(
    name="update_agent_capabilities",
    description=(
        "Ask your manager for a tool you do not have, or drop one. Use it when the task needs a tool found with search_tools, or when "
        "your manager tells you to take one (e.g. 'خد أداة المتابعة'). Ask only for what this task needs and say why in reason. It raises "
        "an approval card: the tool is yours only after the manager approves."
    ),
    func=update_agent_capabilities,
    input_model=UpdateAgentCapabilitiesInput,
    format_result=_format_update_agent_capabilities,
    facts=ToolFacts("تعديل قدرات الوكيل", "approval", only=("training",), always_ask=True),
)


__all_tools__ = [
    record_learned_rule_tool,
    manage_agent_skill_tool,
    update_agent_identity_tool,
    read_agent_instructions_tool,
    update_agent_instructions_tool,
    update_agent_capabilities_tool,
]

