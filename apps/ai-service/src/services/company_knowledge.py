"""Write to what every agent of a company reads: its policies and FAQ.

``rag.knowledge_evidence`` puts both into the prompt of all agents, also the ones answering customers,
and the merchant sees and edits them on the policies and FAQ pages.
"""
from __future__ import annotations

import asyncio
import uuid
from typing import Any

import structlog
from sqlalchemy import text

from src.db.session import fresh_session

logger = structlog.get_logger(__name__)

# Marks the entries an agent may correct. What the merchant wrote is never replaced.
COMPANY_FACTS_CATEGORY = "معلومات الشركة"

_TABLES = {"policy": ("policies", "title", "content"), "faq": ("faqs", "question", "answer")}
_indexing: set[asyncio.Task[None]] = set()


async def save_company_knowledge(
    kind: str, company_id: str, title: str, content: str, category: str | None = None, *, correct: bool = False
) -> dict[str, Any]:
    """Save one approved entry. With `correct`, the entry of the same title and category is replaced."""
    title, content, category = title.strip(), content.strip(), (category or "").strip() or "general"
    if not company_id or not title or not content:
        return {"success": False, "error": "company_id, title and content are required"}

    table, title_column, content_column = _TABLES[kind]
    values = {"cid": company_id, "title": title, "content": content, "category": category}
    async with fresh_session() as session:
        entry_id = None
        if correct:
            entry_id = (
                await session.execute(
                    text(
                        f'UPDATE public.{table} SET "{content_column}" = :content, version = version + 1, "updatedAt" = now() '
                        f'WHERE id = (SELECT id FROM public.{table} WHERE "companyId" = :cid AND "isActive" '
                        f'AND category = :category AND btrim("{title_column}") = :title ORDER BY "updatedAt" DESC LIMIT 1) '
                        "RETURNING id"
                    ),
                    values,
                )
            ).scalar()
        replaced = entry_id is not None
        if not replaced:
            entry_id = uuid.uuid4().hex
            await session.execute(
                text(
                    f'INSERT INTO public.{table} (id, "companyId", "{title_column}", "{content_column}", category, "updatedAt") '
                    "VALUES (:id, :cid, :title, :content, :category, now())"
                ),
                {**values, "id": entry_id},
            )
        await session.commit()

    # Only the search tool needs the index, and a busy provider can take minutes: the entry itself is saved.
    task = asyncio.create_task(_index(kind, entry_id, values))
    _indexing.add(task)
    task.add_done_callback(_indexing.discard)
    logger.info("company_knowledge_saved", company_id=company_id, kind=kind, entry_id=entry_id, replaced=replaced)
    return {"success": True, "id": entry_id, "title": title, "replaced": replaced}


async def _index(kind: str, entry_id: str, values: dict[str, str]) -> None:
    from src.api.admin.knowledge_embeddings import EmbedItemRequest, embed_knowledge_item

    try:
        await embed_knowledge_item(
            EmbedItemRequest(
                source_id=entry_id,
                source_type=kind,
                company_id=values["cid"],
                title=values["title"],
                content=values["content"],
                category=values["category"],
            )
        )
    except Exception as exc:
        logger.warning("company_knowledge_not_indexed", entry_id=entry_id, error=str(exc)[:200])
