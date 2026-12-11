"""App-scope gating: capabilities, skills and load_skill follow active apps.

These tests pin the three guarantees added for the app-bound capability plan:
1. one tenant app-activation cache, fail-closed on lookup failure;
2. app-bound skills disappear from the prompt when their app is inactive;
3. `load_skill` cannot read a skill outside the agent's task scope.
"""

from __future__ import annotations

import pytest

from src.skills import integration as skills_integration
from src.tools import app_scope


@pytest.fixture(autouse=True)
def _reset_app_cache():
    app_scope.invalidate_company_apps()
    yield
    app_scope.invalidate_company_apps()


def _my_apps(*slugs: str) -> list[dict]:
    return [
        {"app": {"slug": slug, "name": slug}, "status": "ACTIVE"}
        for slug in slugs
    ]


@pytest.mark.asyncio
async def test_company_app_slugs_cached_and_invalidated(monkeypatch):
    calls = {"n": 0}

    class _Client:
        async def list_company_apps(self, company_id):
            calls["n"] += 1
            return _my_apps("education-app")

    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client", lambda: _Client()
    )

    assert await app_scope.get_company_app_slugs("c1") == {"education-app"}
    assert await app_scope.get_company_app_slugs("c1") == {"education-app"}
    assert calls["n"] == 1

    app_scope.invalidate_company_apps("c1")
    assert await app_scope.get_company_app_slugs("c1") == {"education-app"}
    assert calls["n"] == 2


@pytest.mark.asyncio
async def test_app_lookup_failure_is_fail_closed(monkeypatch):
    class _Client:
        async def list_company_apps(self, company_id):
            raise RuntimeError("backend down")

    monkeypatch.setattr(
        "src.tools.backend_client.get_backend_client", lambda: _Client()
    )

    assert await app_scope.get_company_app_slugs("c1") is None
    assert await app_scope.is_app_active("c1", "education-app") is False
    # Core tools (no app) stay allowed.
    assert await app_scope.is_app_active("c1", None) is True


@pytest.mark.asyncio
async def test_gateway_blocks_app_bound_tool_when_app_inactive(monkeypatch):
    from src.tools.gateway import ToolGateway, ToolResultStatus

    async def _inactive(company_id, app_slug):
        return False

    monkeypatch.setattr("src.tools.app_scope.is_app_active", _inactive)

    result = await ToolGateway().execute(
        "education_info",
        "c1",
        agent_role="EDUCATION_CENTER",
        allowed_tools=["education_info"],
        input_data={},
    )

    assert result["status"] == ToolResultStatus.FORBIDDEN
    assert "education-app" in result["error"]


def test_get_skills_block_hides_app_skill_when_app_inactive(tmp_path, monkeypatch):
    skill_dir = tmp_path / "education-center-info"
    skill_dir.mkdir()
    (skill_dir / "skill.json").write_text(
        '{"id": "education-center-info", "displayName": "Education Center Info",'
        ' "description": "Info.", "appSlug": "education-app", "allowedTools": []}',
        encoding="utf-8",
    )
    (skill_dir / "SKILL.md").write_text("# Education", encoding="utf-8")

    skills_integration.clear_skills_cache()
    monkeypatch.setattr(skills_integration, "_SKILLS_ROOT", tmp_path)

    hidden = skills_integration.get_skills_block(
        {"education-center-info"}, active_app_slugs=set()
    )
    visible = skills_integration.get_skills_block(
        {"education-center-info"}, active_app_slugs={"education-app"}
    )

    assert "education-center-info" not in hidden
    assert "education-center-info" in visible
    skills_integration.clear_skills_cache()


def test_app_skills_are_discoverable_but_not_granted(tmp_path, monkeypatch):
    app_skill = tmp_path / "education-center-info"
    app_skill.mkdir()
    (app_skill / "skill.json").write_text(
        '{"id": "education-center-info", "displayName": "Education Center Info",'
        ' "description": "Info.", "appSlug": "education-app", "allowedTools": []}',
        encoding="utf-8",
    )
    (app_skill / "SKILL.md").write_text("# Education", encoding="utf-8")

    core_skill = tmp_path / "sales-co-pilot"
    core_skill.mkdir()
    (core_skill / "skill.json").write_text(
        '{"id": "sales-co-pilot", "displayName": "Sales Co-pilot",'
        ' "description": "Core.", "allowedTools": []}',
        encoding="utf-8",
    )
    (core_skill / "SKILL.md").write_text("# Sales", encoding="utf-8")

    skills_integration.clear_skills_cache()
    monkeypatch.setattr(skills_integration, "_SKILLS_ROOT", tmp_path)

    enabled_app = skills_integration.get_skills_block(
        {"some-other-skill"}, active_app_slugs={"education-app"}
    )
    disabled_app = skills_integration.get_skills_block(
        {"some-other-skill"}, active_app_slugs=set()
    )

    assert "<available_app_skills>" in enabled_app
    assert "education-center-info" in enabled_app
    assert "Not enabled for this agent" in enabled_app
    assert "education-center-info" not in disabled_app
    assert "sales-co-pilot" not in enabled_app
    skills_integration.clear_skills_cache()


@pytest.mark.asyncio
async def test_load_skill_rejects_id_outside_task_scope():
    from src.skills.integration import _load_skill_handler
    from src.skills.scope import skill_scope

    with skill_scope("c1", {"education-center-info"}):
        denied = await _load_skill_handler("sales-co-pilot")

    assert "not available" in denied


@pytest.mark.asyncio
async def test_app_bound_capability_refuses_service_identity(monkeypatch):
    """Strict mode: no AI_BRIDGE session -> error, never the god-mode token."""
    from src.tools.backend_client import (
        BackendAPIError,
        BackendClient,
        strict_capability_identity,
    )

    client = object.__new__(BackendClient)
    client._bridge_sessions = {}

    async def _no_session(company_id):
        return None

    monkeypatch.setattr(client, "_get_bridge_session", _no_session)

    with strict_capability_identity():
        with pytest.raises(BackendAPIError) as exc:
            await client.request_capability(
                "GET", "/api/v1/returns/requests", params={"companyId": "c1"}
            )

    assert exc.value.error_code == "CAPABILITY_IDENTITY_UNAVAILABLE"


def test_manage_agent_skill_is_scoped_to_config_roles():
    from src.tools.registry import get_tool_names_for_role, get_tools_for_role

    assert "manage_agent_skill" not in get_tool_names_for_role("EDUCATION_CENTER")
    assert "manage_agent_skill" not in get_tool_names_for_role("SUPPORT")
    assert "manage_agent_skill" in get_tool_names_for_role("STORE_MANAGER")

    education_tools = {t.name for t in get_tools_for_role("EDUCATION_CENTER")}
    assert "manage_agent_skill" not in education_tools
    assert "record_learned_rule" in education_tools
