"""App lifecycle sync endpoint (backend -> ai-service).

Backend calls this after a successful install/uninstall:
- invalidate the tenant's app-activation cache immediately (no 60s wait);
- on install, refresh the capability catalog in a background task so the new
  app's tools are registered without an ai-service restart.

Auth: shared service token (same secret the backend already sends).
"""

from __future__ import annotations

import os
import secrets
from typing import Annotated, Literal

import structlog
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from src.config import get_settings

logger = structlog.get_logger(__name__)
router = APIRouter()


class AppSyncRequest(BaseModel):
    company_id: str = Field(min_length=1)
    app_slug: str | None = None
    action: Literal["install", "uninstall"] = "install"


def require_service_token(
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    provided = str(authorization or "").removeprefix("Bearer ").strip()
    # The backend prefers AI_SERVICE_TOKEN and falls back to MAXP_SERVICE_TOKEN;
    # the AI service knows the latter. Accept either deployment alias.
    candidates = {
        get_settings().maxp_service_token,
        os.environ.get("AI_SERVICE_TOKEN", ""),
    }
    if not provided or not any(
        token and secrets.compare_digest(provided, token) for token in candidates
    ):
        raise HTTPException(status_code=401, detail="Service token required")


async def _refresh_catalog_bg() -> None:
    from src.tools.catalog_refresh import refresh_catalog

    result = await refresh_catalog()
    logger.info("app_install_catalog_refreshed", **{k: result.get(k) for k in ("success", "error")})


@router.post("/apps/sync", dependencies=[Depends(require_service_token)])
async def sync_app(payload: AppSyncRequest, background: BackgroundTasks) -> dict:
    from src.tools.app_scope import invalidate_company_apps

    invalidate_company_apps(payload.company_id)
    scheduled = payload.action == "install"
    if scheduled:
        background.add_task(_refresh_catalog_bg)

    logger.info(
        "app_sync",
        company_id=payload.company_id,
        app_slug=payload.app_slug,
        action=payload.action,
        catalog_refresh=scheduled,
    )
    return {
        "success": True,
        "invalidated": True,
        "catalog_refresh": "scheduled" if scheduled else "skipped",
    }
