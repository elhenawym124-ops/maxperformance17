from __future__ import annotations

from typing import Any

import structlog
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.db.session import SessionDep
from src.services.channel_routing import (
    BindingValidationError,
    list_company_bindings,
    replace_company_bindings,
)

router = APIRouter(tags=["channel-bindings"])
logger = structlog.get_logger(__name__)


class ChannelBindingIn(BaseModel):
    channel: str
    account_id: str = "*"
    agent_id: str
    is_active: bool = True
    settings: dict[str, Any] = Field(default_factory=dict)


class ChannelBindingsReplace(BaseModel):
    company_id: str
    bindings: list[ChannelBindingIn] = Field(default_factory=list)
    updated_by: str | None = None


@router.get("/channel-bindings")
async def get_channel_bindings(
    session: SessionDep,
    company_id: str = Query(..., description="Company ID"),
) -> dict[str, Any]:
    if not company_id:
        raise HTTPException(status_code=400, detail="company_id is required")
    return {"success": True, "bindings": await list_company_bindings(session, company_id)}


@router.put("/channel-bindings")
async def put_channel_bindings(
    body: ChannelBindingsReplace,
    session: SessionDep,
) -> dict[str, Any]:
    try:
        result = await replace_company_bindings(
            session,
            company_id=body.company_id,
            entries=[binding.model_dump() for binding in body.bindings],
            actor_id=body.updated_by,
        )
    except BindingValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - defensive
        logger.error("channel_bindings_replace_failed", company_id=body.company_id, error=str(exc))
        raise HTTPException(status_code=500, detail="failed to save channel bindings") from exc
    return {"success": True, **result}
