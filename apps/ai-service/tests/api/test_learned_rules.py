"""A company's rules can be listed and stopped, and a stopped rule stops reaching the agent."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.api.admin.auth import verify_admin_jwt
from src.api.admin.learned_rules import router
from src.db.session import get_session
from src.skills import integration


def _skill(skill_id: str = "sales_playbook", enabled: bool = True, **meta) -> SimpleNamespace:
    return SimpleNamespace(
        id=skill_id, company_id="c1", name="كتيب المبيعات", description="", instructions="- [الشحن] اذكر المصاريف",
        content=None, allowed_tools=[], trigger_phrases="", enabled=enabled, priority=1, app_slug=None,
        skill_metadata={"skill_type": "SALES", **meta}, updated_at=None,
    )


def _session(rows: list[SimpleNamespace]) -> AsyncMock:
    result = MagicMock()
    result.scalars.return_value.all.return_value = rows
    result.scalar_one_or_none.return_value = rows[0] if rows else None
    return AsyncMock(execute=AsyncMock(return_value=result))


def _client(rows: list[SimpleNamespace]) -> TestClient:
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_session] = lambda: _session(rows)
    app.dependency_overrides[verify_admin_jwt] = lambda: None
    return TestClient(app)


@pytest.fixture(autouse=True)
def _empty_caches():
    integration._tenant_skills_loaded_at.clear()
    integration.clear_skills_cache()
    yield
    integration._tenant_skills_loaded_at.clear()
    integration.clear_skills_cache()


def test_lists_what_is_followed_or_stopped_only():
    rows = [
        _skill("live", status="ACTIVE"),
        _skill("stopped", enabled=False, status="ACTIVE"),
        _skill("custom"),
        _skill("proposal", enabled=False, status="PENDING_APPROVAL"),
        _skill("rejected", enabled=False, status="REJECTED"),
        _skill("deleted", enabled=False, deleted_at="2026-12-01"),
    ]
    body = _client(rows).get("/learned-rules", params={"company_id": "c1"}).json()
    assert [(row["id"], row["enabled"]) for row in body] == [("live", True), ("stopped", False), ("custom", True)]


@pytest.mark.asyncio
async def test_a_stopped_rule_is_gone_from_the_next_message():
    rule = _skill(status="ACTIVE")
    integration._db_skills_cache[rule.id] = {"id": rule.id}
    await integration.hydrate_tenant_skills_from_db("c1", _session([rule]))
    assert "اذكر المصاريف" in "".join(integration.get_skills_block_parts(None, "c1", "SALES", "الشحن"))

    response = _client([rule]).patch(f"/learned-rules/{rule.id}", json={"company_id": "c1", "enabled": False})
    assert response.json() == {"id": rule.id, "enabled": False}

    await integration.hydrate_tenant_skills_from_db("c1", _session([rule]))
    assert "اذكر المصاريف" not in "".join(integration.get_skills_block_parts({rule.id}, "c1", "SALES", "الشحن"))
    assert integration._get_skill_meta(rule.id) is None


@pytest.mark.parametrize("rows", [[], [_skill(enabled=False, status="PENDING_APPROVAL")], [_skill(deleted_at="x")]])
def test_a_rule_that_is_not_kept_cannot_be_switched(rows):
    assert _client(rows).patch("/learned-rules/r1", json={"company_id": "c1", "enabled": True}).status_code == 404


@pytest.mark.asyncio
async def test_another_process_sees_the_stop_within_a_minute(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(integration.time, "monotonic", lambda: now[0])
    rule = _skill(status="ACTIVE")
    session = _session([rule])
    await integration.hydrate_tenant_skills_from_db("c1", session)
    rule.enabled = False
    now[0] += 59
    assert len(await integration.hydrate_tenant_skills_from_db("c1", session)) == 1
    assert session.execute.await_count == 1
    now[0] += 2
    assert await integration.hydrate_tenant_skills_from_db("c1", session) == []


@pytest.mark.asyncio
async def test_a_rule_saved_first_does_not_hide_the_others():
    integration.register_tenant_skill_in_cache("c1", {"id": "new"})
    loaded = await integration.hydrate_tenant_skills_from_db("c1", _session([_skill("new"), _skill("old")]))
    assert {row["id"] for row in loaded} == {"new", "old"}
