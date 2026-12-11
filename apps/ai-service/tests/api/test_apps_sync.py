"""App lifecycle sync endpoint tests (no DB / no backend)."""

from __future__ import annotations

import pytest
from fastapi import BackgroundTasks, HTTPException

from src.api.apps_sync import AppSyncRequest, require_service_token, sync_app
from src.config import get_settings
from src.tools import app_scope


def test_sync_requires_the_service_token():
    token = get_settings().maxp_service_token

    with pytest.raises(HTTPException) as exc:
        require_service_token("Bearer wrong-token")
    assert exc.value.status_code == 401

    require_service_token(f"Bearer {token}")


@pytest.mark.asyncio
async def test_uninstall_invalidates_tenant_cache():
    app_scope._cache["c1"] = ({"education-app"}, 9e18)

    response = await sync_app(
        AppSyncRequest(company_id="c1", action="uninstall"), BackgroundTasks()
    )

    assert response["catalog_refresh"] == "skipped"
    assert "c1" not in app_scope._cache


@pytest.mark.asyncio
async def test_install_schedules_background_catalog_refresh(monkeypatch):
    called: list[bool] = []

    async def _fake_refresh():
        called.append(True)

    monkeypatch.setattr("src.api.apps_sync._refresh_catalog_bg", _fake_refresh)

    background = BackgroundTasks()
    response = await sync_app(
        AppSyncRequest(company_id="c2", action="install"), background
    )

    assert response["catalog_refresh"] == "scheduled"
    await background()
    assert called == [True]
