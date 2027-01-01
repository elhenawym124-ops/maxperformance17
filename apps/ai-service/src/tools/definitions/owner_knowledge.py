"""Saves business facts the company owner states on WhatsApp.

Found live 2026-12-25: an owner sent a new program's dates and prices to their
own number; the agent answered "I'll ask the management" and nothing was stored.
Only the owner channel may reach this tool — see `OWNER_WHATSAPP_TOOLS`.
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

# knowledge_search returns the first 600 characters of an entry, so anything
# longer would be stored but never read back in full.
MAX_FACTS_CHARS = 540


class SaveOwnerKnowledgeInput(BaseModel):
    kind: Literal["fact", "reply_rule"] = Field(
        default="fact",
        description=(
            "'fact': information customers ask about (price, date, offer, policy). "
            "'reply_rule': how to talk to customers (tone, length, wording, what to ask, what to say after a step). "
            "A message with both needs one call for each."
        ),
    )
    topic: str = Field(
        description=(
            "Short specific Arabic topic, e.g. 'الوينتر كامب: المواعيد والأسعار'. "
            "To change an earlier reply_rule, repeat its exact title from your playbook; any other title adds a new rule."
        )
    )
    facts: str = Field(
        description=(
            "The facts as the owner stated and confirmed them: one topic, self-contained, "
            f"every number, date, age and condition kept. Max {MAX_FACTS_CHARS} characters; "
            "call again for another topic."
        )
    )
    company_id: str | None = Field(default=None, description="Tenant ID (platform-injected)")
    agent_role: str | None = Field(default=None, description="Agent role (platform-injected)")


async def _save_reply_rule(company_id: str, agent_role: str, topic: str, rule: str) -> dict[str, Any]:
    """Into the agent's own playbook, which is part of every customer conversation."""
    if not agent_role:
        return {"success": False, "error": "agent_role is required for a reply_rule"}

    from src.skills.learner import autonomous_skill_learner

    # One line per rule, and "]" closes the title in the playbook format.
    title = topic.replace("[", "(").replace("]", ")")
    result = await autonomous_skill_learner.record_universal_rule(
        company_id=company_id,
        rule_category=agent_role,
        rule_title=title,
        rule_instructions=" ".join(rule.split()),
        supporting_evidence={"source": "OWNER_WHATSAPP", "instructions": rule},
        exact_title=True,
    )
    if not result.get("success"):
        return {"success": False, "error": "The instruction was not saved"}
    if result.get("enabled") is False:
        # Stored in a playbook that is switched off, so no customer would see it applied.
        return {"success": False, "error": "The agent's playbook is switched off in the dashboard, so the instruction is not active"}
    logger.info("owner_reply_rule_saved", company=company_id, role=agent_role, topic=title[:80])
    return {"success": True, "kind": "reply_rule", "saved_topic": title, "saved_facts": rule}


async def save_owner_knowledge(input_data: SaveOwnerKnowledgeInput) -> dict[str, Any]:
    company_id = (input_data.company_id or "").strip()
    topic = " ".join((input_data.topic or "").split())[:200]
    facts = (input_data.facts or "").strip()
    if not company_id or not topic or not facts:
        return {"success": False, "error": "company_id, topic and facts are required"}
    if len(facts) > MAX_FACTS_CHARS:
        return {
            "success": False,
            "error": f"facts is longer than {MAX_FACTS_CHARS} characters — split it by topic and call once per topic",
        }

    if input_data.kind == "reply_rule":
        return await _save_reply_rule(company_id, (input_data.agent_role or "").strip(), topic, facts)

    import src.db.session as _db_mod
    from src.api.knowledge_questions import _upsert_faq_embedding

    if _db_mod.async_session is None:
        await _db_mod.init_db()

    # The date lets the agent prefer the newest entry: a later correction is a
    # new row, because overwriting by topic could erase an unrelated fact.
    stated_on = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    digest = hashlib.sha256(f"{company_id}|{topic}|{facts}".encode()).hexdigest()[:24]
    async with _db_mod.async_session() as sess:
        embedding_id = await _upsert_faq_embedding(
            sess,
            company_id,
            title=topic,
            content=f"{facts}\n(من إدارة الشركة بتاريخ {stated_on})",
            source_id=f"owner_{digest}",
        )
    if not embedding_id:
        return {"success": False, "error": "The knowledge base did not accept the entry — nothing was saved"}

    logger.info("owner_knowledge_saved", company=company_id, topic=topic[:80])
    return {"success": True, "saved_topic": topic, "saved_facts": facts}


save_owner_knowledge_tool = FunctionTool(
    name="save_owner_knowledge",
    description=(
        "Save what the company owner/manager states: a business fact (prices, dates, offers, policies, new programs) "
        "or an instruction on how to answer customers. Owner WhatsApp conversation only."
    ),
    func=save_owner_knowledge,
    input_model=SaveOwnerKnowledgeInput,
    # The owner is the one speaking.
    facts=ToolFacts("حفظ معلومة من المالك", "direct", only=("owner_chat",)),
)

__all_tools__ = [save_owner_knowledge_tool]
