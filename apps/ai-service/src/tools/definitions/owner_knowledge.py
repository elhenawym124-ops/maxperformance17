"""Saves business facts the company owner states on WhatsApp.

Found live 2026-12-25: an owner sent a new program's dates and prices to their
own number; the agent answered "I'll ask the management" and nothing was stored.
Only the owner channel may reach this tool — see `OWNER_WHATSAPP_TOOLS`.
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

logger = structlog.get_logger(__name__)

# knowledge_search returns the first 600 characters of an entry, so anything
# longer would be stored but never read back in full.
MAX_FACTS_CHARS = 540


class SaveOwnerKnowledgeInput(BaseModel):
    topic: str = Field(description="Short Arabic topic, e.g. 'الوينتر كامب: المواعيد والأسعار'.")
    facts: str = Field(
        description=(
            "The facts as the owner stated and confirmed them: one topic, self-contained, "
            f"every number, date, age and condition kept. Max {MAX_FACTS_CHARS} characters; "
            "call again for another topic."
        )
    )
    company_id: str | None = Field(default=None, description="Tenant ID (platform-injected)")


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
        "Save a business fact stated by the company owner/manager (prices, dates, offers, policies, new programs) "
        "so customers get it in later replies. Owner WhatsApp conversation only."
    ),
    func=save_owner_knowledge,
    input_model=SaveOwnerKnowledgeInput,
)

__all_tools__ = [save_owner_knowledge_tool]
