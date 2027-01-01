from __future__ import annotations

import signal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.session import get_session
from src.services.platform_escalation_service import (
    get_escalation_by_id,
    iter_escalation_events,
    list_escalations,
    list_grouped_escalations,
    triage_existing_escalation,
    update_escalation_decision,
)

router = APIRouter()


class PlatformEscalationDecisionBody(BaseModel):
    status: Literal["submitted", "triaging", "answered", "confirmed_for_devs", "shipped", "rejected"] | None = None
    platform_reply: str | None = Field(default=None, max_length=4000)
    resolved_by: str | None = Field(default=None, max_length=140)


@router.get("/platform-escalations")
async def get_platform_escalations(
    status: str | None = Query(default=None),
    category: str | None = Query(default=None),
    verdict: str | None = Query(default=None),
    company_id: str | None = Query(default=None),
    search: str | None = Query(default=None),
    grouped: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),  # noqa: B008
):
    data = await list_escalations(
        session,
        status=status,
        category=category,
        verdict=verdict,
        company_id=company_id,
        search=search,
        limit=limit,
        offset=offset,
    )
    if grouped:
        data["grouped"] = await list_grouped_escalations(session, limit=limit)
    return data


def _service_is_stopping() -> bool:
    """uvicorn answers SIGTERM itself: it stops once every open request has ended."""
    server = getattr(signal.getsignal(signal.SIGTERM), "__self__", None)
    return bool(getattr(server, "should_exit", False))


@router.get("/platform-escalations/stream")
async def stream_platform_escalations(request: Request):
    # This stream never ends by itself, so a restart would wait for it while customers wait too.
    async def is_over() -> bool:
        return _service_is_stopping() or await request.is_disconnected()

    return StreamingResponse(
        iter_escalation_events(is_over),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/platform-escalations/{escalation_id}")
async def get_platform_escalation(
    escalation_id: str,
    session: AsyncSession = Depends(get_session),  # noqa: B008
):
    item = await get_escalation_by_id(session, escalation_id)
    if not item:
        raise HTTPException(status_code=404, detail="Platform escalation not found")
    return {"item": item}


@router.post("/platform-escalations/{escalation_id}/triage")
async def run_platform_escalation_triage(
    escalation_id: str,
    session: AsyncSession = Depends(get_session),  # noqa: B008
):
    updated = await triage_existing_escalation(session, escalation_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Platform escalation not found")
    return {"item": updated}


@router.patch("/platform-escalations/{escalation_id}")
async def patch_platform_escalation(
    escalation_id: str,
    body: PlatformEscalationDecisionBody,
    session: AsyncSession = Depends(get_session),  # noqa: B008
):
    try:
        updated = await update_escalation_decision(
            session,
            escalation_id,
            status=body.status,
            platform_reply=body.platform_reply,
            resolved_by=body.resolved_by or "super_admin",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not updated:
        raise HTTPException(status_code=404, detail="Platform escalation not found")
    return {"item": updated}
