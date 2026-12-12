from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.pipeline.agent_scope import current_agent_id, current_agent_role

logger = structlog.get_logger(__name__)


def _verified_agent_ref(explicit: str | None = None) -> str:
    """Target agent id: caller-supplied, else the verified agent of this task.

    The LLM never knows its own agent id, so the pipeline binds it in a context
    var (``src.pipeline.agent_scope``). Reading it here is what stops a skill /
    identity edit from landing on another agent of the same company.
    """
    return str(explicit or current_agent_id() or "").strip()


class RecordLearnedRuleInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    rule_category: str = Field(
        default="GENERAL",
        description="Category / Domain of the rule: e.g. 'CUSTOMER_SUPPORT', 'SALES', 'INVENTORY', 'MEDIA_BUYER', 'OPERATIONS', 'CLINIC', 'HOTEL', 'DENTAL_LAB', 'GENERAL'",
    )
    rule_title: str = Field(description="Brief headline/summary of the learned rule (e.g. 'معالجة اعتراض مصاريف الشحن', 'تنبيه نقص مقاسات الأحذية', 'إعادة طلب عاجل للمخزون')")
    rule_instructions: str = Field(description="Actionable operational instruction to remember and apply in future turns or tasks")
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
    effective_category = agent_role or input_data.rule_category
    if agent_role and str(input_data.rule_category or "").strip() not in {"", agent_role}:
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
    description="Record a newly learned operational rule or insight into the merchant's persistent playbook (Hermes self-learning for all agents: Sales, Support, Inventory, Ads, Operations).",
    func=record_learned_rule,
    input_model=RecordLearnedRuleInput,
    format_result=_format_record_learned_rule,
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


async def manage_agent_skill(input_data: ManageAgentSkillInput) -> dict[str, Any]:
    """Hermes Dynamic Skill Management: create, update, delete, or revert a custom, persistent skill for the merchant."""
    company_id = input_data.company_id or ""
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    from src.db.session import async_session
    from src.db.models.skill import Skill
    from src.skills.integration import register_tenant_skill_in_cache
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
                    },
                )

            return {
                "status": "awaiting_approval",
                "action_type": "manage_agent_skill",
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
                    f"طلب {action_label} لمهارة «{display_title}» مستني اعتمادك. اضغط اعتماد لتطبيق التغيير."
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
                requires_human_approval=True,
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
MAX_ALLOWED_TOOLS = 60
MAX_ALLOWED_SKILLS = 30

# Capabilities an agent may never hand itself, even with owner approval: they
# either create other agents or reopen the skill/tool escalation the role gate
# closed (OWASP ASI03). The owner can still grant them from the profile UI.
SELF_GRANT_DENYLIST: frozenset[str] = frozenset({"agent_spawn", "manage_agent_skill"})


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


class UpdateAgentInstructionsInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    target: str = Field(description="Instruction file to edit: 'SOUL', 'AGENTS', 'TOOLS', or 'PERSONA'")
    mode: str = Field(default="append", description="'append' adds a section to the file, 'replace' rewrites it")
    content: str = Field(description="Markdown content to add or write into the instruction file")
    rationale: str | None = Field(default=None, description="Why the instruction is changing (shown on the approval card)")
    approved: bool = Field(default=False, description="Whether owner approval was granted")
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")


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
    if mode not in ("append", "replace"):
        return {"success": False, "error": "mode must be 'append' or 'replace'"}
    if not content:
        return {"success": False, "error": "content is required"}
    if len(content) > MAX_INSTRUCTION_CHARS:
        return {"success": False, "error": f"content is too long (max {MAX_INSTRUCTION_CHARS} chars)"}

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
        previous = str(
            persona.get(persona_key)
            or (agent.soul if target == "SOUL" else "")
            or ""
        )

        if not input_data.approved:
            await log_agent_audit_event(
                company_id=company_id,
                action="AGENT_INSTRUCTIONS_UPDATE_REQUESTED",
                description=(
                    f"طلب {'إضافة إلى' if mode == 'append' else 'استبدال'} ملف التعليمات «{target}» "
                    f"({len(content)} حرف) ينتظر موافقة المالك"
                ),
                category="AI_AGENT",
                severity="MEDIUM",
                metadata={
                    "agent_id": agent.id,
                    "agent_role": agent.role,
                    "target": target,
                    "mode": mode,
                    "chars": len(content),
                    "rationale": input_data.rationale,
                },
            )
            return {
                "status": "awaiting_approval",
                "action_type": "update_agent_instructions",
                "action_args": {
                    "company_id": company_id,
                    "agent_id": agent.id,
                    "target": target,
                    "mode": mode,
                    "content": content,
                    "rationale": input_data.rationale,
                    # Excerpt only: the approval row is a snapshot, not a backup.
                    "previous_excerpt": previous[-1200:],
                    "approved": True,
                },
                "company_id": company_id,
                "message": (
                    f"طلب {'إضافة إلى' if mode == 'append' else 'استبدال'} ملف «{target}» "
                    f"({len(content)} حرف) مستني اعتمادك. اضغط اعتماد لتطبيقه."
                ),
            }

        next_text = (
            f"{previous.rstrip()}\n\n{content}"
            if mode == "append" and previous.strip()
            else content
        )
        if len(next_text) > MAX_INSTRUCTION_TOTAL_CHARS:
            return {
                "success": False,
                "error": f"الملف الناتج كبير جداً (max {MAX_INSTRUCTION_TOTAL_CHARS} chars)",
            }

        persona[persona_key] = next_text
        agent.persona = persona
        if target == "SOUL":
            # Keep the legacy snapshot aligned; the runtime still prefers persona.
            agent.soul = next_text
        session.add(agent)
        await session.commit()

    _evict_agent_runtime(company_id, agent_ref)
    await log_agent_audit_event(
        company_id=company_id,
        action="AGENT_INSTRUCTIONS_UPDATED",
        description=f"تم تعديل ملف التعليمات «{target}» ({mode}) للوكيل {agent_ref}",
        category="AI_AGENT",
        severity="MEDIUM",
        metadata={
            "agent_id": agent_ref,
            "target": target,
            "mode": mode,
            "chars": len(next_text),
            "rationale": input_data.rationale,
        },
    )
    logger.info(
        "agent_instructions_updated",
        company_id=company_id,
        agent_id=agent_ref,
        target=target,
        mode=mode,
        chars=len(next_text),
    )
    return {
        "success": True,
        "agent_id": agent_ref,
        "target": target,
        "mode": mode,
        "chars": len(next_text),
        "message": f"تم تحديث ملف «{target}» بنجاح — هيتطبق من أول رد بعد كده.",
    }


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
    approved: bool = Field(default=False, description="Whether owner approval was granted")
    agent_id: str | None = Field(default=None, description="Target agent id (platform-injected; the running agent)")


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
    if len(tools) > MAX_ALLOWED_TOOLS or len(skills) > MAX_ALLOWED_SKILLS:
        return {"success": False, "error": "too many items in one request"}
    if action == "add":
        # Only registered tools can be granted: manager-only tools (agent_spawn,
        # agent.update_profile) are intentionally absent from the registry so a
        # specialist can never hand itself manager powers.
        unknown = [name for name in tools if get_tool(name) is None]
        if unknown:
            return {
                "success": False,
                "error": f"أدوات غير معروفة: {', '.join(unknown[:5])}",
            }
        blocked = [name for name in tools if name in SELF_GRANT_DENYLIST]
        if blocked:
            return {
                "success": False,
                "error": (
                    "الأدوات دي مش مسموح الوكيل يمنحها لنفسه — المالك يمنحها من لوحة الصلاحيات: "
                    + ", ".join(blocked[:5])
                ),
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
            next_tools = current_tools + [name for name in tools if name not in current_tools]
            next_skills = current_skills + [name for name in skills if name not in current_skills]
        else:
            drop_tools = set(tools)
            drop_skills = set(skills)
            next_tools = [name for name in current_tools if name not in drop_tools]
            next_skills = [name for name in current_skills if name not in drop_skills]

        if len(next_tools) > MAX_ALLOWED_TOOLS or len(next_skills) > MAX_ALLOWED_SKILLS:
            return {"success": False, "error": "قائمة القدرات هتتعدى الحد المسموح"}

        added_tools = [name for name in next_tools if name not in current_tools]
        removed_tools = [name for name in current_tools if name not in next_tools]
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
                    "previous_state": {
                        "tools": current_tools,
                        "skills": current_skills,
                    },
                    "approved": True,
                },
                "company_id": company_id,
                "message": f"طلب تعديل قدراتك ({summary}) مستني اعتمادك. اضغط اعتماد لتطبيقه.",
            }

        agent.allowed_tools = next_tools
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
        "message": f"تم تحديث قدراتي ({summary}) — هتظهر في أول رد بعد كده.",
    }


def _format_update_agent_capabilities(result: dict) -> str:
    if result.get("status") == "awaiting_approval":
        return result.get("message", "طلب تعديل القدرات بانتظار الاعتماد.")
    if not result.get("success"):
        return f"تعذر تعديل القدرات: {result.get('error', 'خطأ غير معروف')}"
    return result.get("message", "تم تحديث القدرات.")


update_agent_instructions_tool = FunctionTool(
    name="update_agent_instructions",
    description=(
        "Edit one of your own instruction files (SOUL / AGENTS / TOOLS / PERSONA) when your manager asks you "
        "to add or change how you work. Writes the runtime persona and waits for owner approval."
    ),
    func=update_agent_instructions,
    input_model=UpdateAgentInstructionsInput,
    format_result=_format_update_agent_instructions,
)

update_agent_capabilities_tool = FunctionTool(
    name="update_agent_capabilities",
    description=(
        "Add or remove tools and skills on your own capability list when your manager asks you to gain a "
        "capability (e.g. 'خد أداة المتابعة'). Validates tool names and waits for owner approval."
    ),
    func=update_agent_capabilities,
    input_model=UpdateAgentCapabilitiesInput,
    format_result=_format_update_agent_capabilities,
)


__all_tools__ = [
    record_learned_rule_tool,
    manage_agent_skill_tool,
    update_agent_identity_tool,
    update_agent_instructions_tool,
    update_agent_capabilities_tool,
]

