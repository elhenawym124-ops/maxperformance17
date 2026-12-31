from __future__ import annotations

from typing import Annotated, Any, Literal

import structlog
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.admin.auth import verify_admin_jwt
from src.db.session import get_session
from src.memory.episodic_memory import episodic_memory_service
from src.memory.memory_hygiene import (
    DEFAULT_MEMORY_CHAR_LIMIT,
    DEFAULT_USER_CHAR_LIMIT,
    build_frozen_memory_snapshot,
)

logger = structlog.get_logger(__name__)
router = APIRouter(prefix="/memory", tags=["admin-memory"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]


class MemoryFactCreate(BaseModel):
    company_id: str
    content: str = Field(min_length=1, max_length=1200)
    scope: Literal["AGENT_NOTE", "USER_PROFILE", "EPISODIC"] = "AGENT_NOTE"
    agent_id: str | None = None
    customer_id: str | None = None
    importance: int = Field(default=3, ge=1, le=5)


class MemoryFactUpdate(BaseModel):
    company_id: str
    content: str = Field(min_length=1, max_length=1200)
    old_text: str | None = None


@router.get("/facts")
async def list_memory_facts(
    company_id: str,
    session: SessionDep,
    q: str | None = None,
    scope: str | None = None,
    limit: int = 80,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, Any]:
    """List durable company/agent/user memories with bounded bucket capacity stats."""
    all_facts = await episodic_memory_service.list_company_facts(
        session=session,
        company_id=company_id,
        fact_type=scope if scope in {"AGENT_NOTE", "USER_PROFILE", "EPISODIC"} else None,
        query=q,
        limit=limit,
    )
    notes = [f["content"] for f in all_facts if f.get("type") == "AGENT_NOTE"]
    profile = [f["content"] for f in all_facts if f.get("type") == "USER_PROFILE"]
    snapshot = build_frozen_memory_snapshot(notes, profile)
    return {
        "facts": all_facts,
        "capacity": {
            "agentNotesChars": snapshot.agent_notes_chars,
            "userProfileChars": snapshot.user_profile_chars,
            "memoryCharLimit": DEFAULT_MEMORY_CHAR_LIMIT,
            "userCharLimit": DEFAULT_USER_CHAR_LIMIT,
            "totalFacts": len(all_facts),
        },
    }


@router.post("/facts")
async def create_memory_fact(
    body: MemoryFactCreate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, Any]:
    """Create a curated memory entry after secret redaction and prompt-injection screening."""
    entity_id = (body.customer_id or "").strip() or (
        f"agent_{body.agent_id}" if body.agent_id else f"merchant_{body.company_id}"
    )
    saved = await episodic_memory_service.store_episode(
        session=session,
        company_id=body.company_id,
        customer_id=entity_id,
        content=body.content,
        metadata={
            "source": "DESKTOP_CURATED",
            "agentId": body.agent_id,
            "scope": body.scope,
            "importance": body.importance,
        },
        fact_type=body.scope,
    )
    if saved.get("blocked"):
        raise HTTPException(
            status_code=400,
            detail="تم رفض الحفظ لأن النص يحتوي على محتوى محظور أو غير صالح للذاكرة",
        )
    logger.info("memory_fact_created", company_id=body.company_id, scope=body.scope, fact_id=saved.get("id"))
    return {"success": True, "fact": saved}


@router.patch("/facts/{fact_id}")
async def update_memory_fact(
    fact_id: str,
    body: MemoryFactUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, Any]:
    """Patch or replace an existing memory entry (returns before/after for diff display)."""
    updated = await episodic_memory_service.update_fact(
        session=session,
        company_id=body.company_id,
        fact_id=fact_id,
        new_content=body.content,
        old_text=body.old_text,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="هذه الذكرى غير موجودة")
    if updated.get("blocked") or updated.get("error"):
        raise HTTPException(status_code=400, detail=str(updated.get("error") or "تعذر تعديل الذكرى"))
    return {"success": True, "fact": updated}


@router.delete("/facts/{fact_id}")
async def delete_memory_fact(
    fact_id: str,
    company_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, Any]:
    """Forget/delete a single memory fact scoped strictly to the company."""
    deleted = await episodic_memory_service.delete_fact(
        session=session,
        company_id=company_id,
        fact_id=fact_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="هذه الذكرى غير موجودة")
    logger.info("memory_fact_deleted", company_id=company_id, fact_id=fact_id)
    return {"success": True, "id": fact_id}
