from __future__ import annotations

from typing import Annotated, Any

import structlog
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.admin.auth import verify_admin_jwt
from src.db.models.skill import Skill
from src.db.session import get_session
from src.skills.integration import clear_skills_cache

logger = structlog.get_logger(__name__)
router = APIRouter()

SessionDep = Annotated[AsyncSession, Depends(get_session)]


class LearnedRuleUpdate(BaseModel):
    company_id: str
    enabled: bool


def _is_kept(skill: Skill) -> bool:
    """Proposals, rejected rules and deleted skills are not followed, so there is nothing to stop."""
    meta = skill.skill_metadata or {}
    return not meta.get("deleted_at") and (meta.get("status") or "ACTIVE") == "ACTIVE"


@router.get("/learned-rules")
async def list_learned_rules(
    company_id: str,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> list[dict[str, Any]]:
    """The rules and playbooks a company's agents follow, with the ones it stopped."""
    rows = (await session.execute(
        select(Skill).where(Skill.company_id == company_id).order_by(Skill.name)
    )).scalars().all()
    return [
        {
            "id": row.id,
            "name": row.name,
            "instructions": row.instructions or row.content or "",
            "enabled": row.enabled,
            "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        }
        for row in rows
        if _is_kept(row)
    ]


@router.patch("/learned-rules/{rule_id}")
async def set_learned_rule_enabled(
    rule_id: str,
    body: LearnedRuleUpdate,
    session: SessionDep,
    admin: dict | None = Depends(verify_admin_jwt),
) -> dict[str, Any]:
    skill = (await session.execute(
        select(Skill).where(Skill.id == rule_id, Skill.company_id == body.company_id)
    )).scalar_one_or_none()
    if skill is None or not _is_kept(skill):
        raise HTTPException(status_code=404, detail="هذه القاعدة لم تعد موجودة")
    skill.enabled = body.enabled
    await session.commit()
    # The next message reads the company's rules again.
    clear_skills_cache(company_id=body.company_id)
    logger.info("learned_rule_switched", company_id=body.company_id, rule_id=rule_id, enabled=body.enabled)
    return {"id": rule_id, "enabled": body.enabled}
