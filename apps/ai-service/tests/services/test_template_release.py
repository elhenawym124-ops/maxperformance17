"""A changed template text goes to the test companies, then a quarter of the companies, then everybody, and comes back."""
from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from src.agents import loader
from src.agents._internals import _TemplateAdapter
from src.agents.base import BaseAgent
from src.api.admin import agents as api
from src.db import session as db_session_module
from src.db.models.agent import AgentTemplate
from src.prompts.template_registry import PromptTemplate, PromptTemplateRegistry
from src.services import template_release as release
from src.services.agent_manager_service import AgentManagerService
from src.services.agent_registry import AgentRegistry
from src.services.agent_texts import is_copy, texts_in_use, without_copies

SOFY = "cmvgsn2wg01mfjux20yv27uqv"
OLD, NEW, NEWER = "# Soul\n- قديم", "# Soul\n- جديد", "# Soul\n- أجدد"


def _template(**over):
    return AgentTemplate(**{
        "slug": "sales-rep-v2-agent", "role": "SALES", "name": "Sales", "version": "1", "admin_fields": [], "persona_meta": {},
        "model_policy": {}, "instructions_soul": OLD, "instructions_agents": "rules", "instructions_tools": None, "instructions_persona": None,
        **over,
    })


def _changed(**over):
    template = _template(**over)
    loader.apply_admin_edits(template, {"instructions_soul": NEW})
    return template


def _soul(template, company):
    return texts_in_use({}, template, company)["soul"]


def _wait(template, hours):
    template.text_release = {**template.text_release, "since": (datetime.now(UTC) - timedelta(hours=hours)).isoformat()}


async def _tick(template, companies=()):
    session = AsyncMock()
    session.execute.side_effect = [MagicMock(scalars=lambda: [template]), MagicMock(scalars=lambda: list(companies))]
    return await release.advance_releases(session)


def test_a_template_nobody_changed_is_read_as_it_is():
    assert _template().text_release is None
    assert _soul(_template(), "c1") == OLD
    assert release.release_view(_template()) is None


@pytest.mark.parametrize("write", [
    lambda t: loader.apply_admin_edits(t, {"instructions_soul": NEW}),
    lambda t: loader._apply_file(t, {**{f: getattr(t, f) for f in loader._FILE_FIELDS}, "instructions_soul": NEW}),
])
def test_a_change_reaches_only_the_test_companies_at_first(write):
    template = _template()
    write(template)
    assert (_soul(template, SOFY), _soul(template, "c1"), _soul(template, None)) == (NEW, OLD, OLD)
    assert release.release_view(template)["changed"] == ["instructions_soul"]


def test_scheduled_runs_and_new_agents_read_the_same_text_as_the_chat():
    template = _changed()
    assert _TemplateAdapter.from_db_or_proxy(template, template.slug, "c1").instructions_soul == OLD
    assert _TemplateAdapter.from_db_or_proxy(template, template.slug, SOFY).instructions_soul == NEW


def test_a_start_of_the_service_or_another_setting_does_not_restart_the_waves():
    template = _changed()
    release.set_stage(template, "back")
    before = template.text_release
    loader.apply_admin_edits(template, {"name": "اسم", "allowed_tools": ["x"]})
    loader._apply_file(template, {**{f: getattr(template, f) for f in loader._FILE_FIELDS}, "instructions_soul": NEW + "\r\n"})
    assert template.text_release == before


@pytest.mark.asyncio
async def test_the_waves_follow_each_other():
    template = _changed()
    assert await _tick(template) == []  # the first hour is not over
    _wait(template, 1.1)
    assert await _tick(template, ["c1", SOFY, "c2", "c3", "c4", "c5"]) == [template.slug]
    assert template.text_release["companies"] == ["c1", "c2"]  # a quarter, rounded up, without the test companies
    assert [_soul(template, c) for c in (SOFY, "c1", "c2", "c3")] == [NEW, NEW, NEW, OLD]
    assert await _tick(template) == []
    _wait(template, 24.1)
    await _tick(template)
    assert (template.text_stage, _soul(template, "c3")) == ("all", NEW)
    assert await _tick(_template_without_others := _done(_changed())) == [_template_without_others.slug]
    assert _template_without_others.text_stage == "all"  # nobody real uses it: no second wave


def _done(template):
    _wait(template, 2)
    return template


def test_taken_back_everyone_reads_the_old_text_also_after_the_last_wave():
    template = _changed()
    release.set_stage(template, "all")
    assert _soul(template, "c1") == NEW
    release.set_stage(template, "back")
    assert (_soul(template, SOFY), _soul(template, "c1")) == (OLD, OLD)


@pytest.mark.parametrize("stage", ["test", "some", "back"])
def test_a_second_change_keeps_the_last_text_everyone_had(stage):
    template = _changed()
    release.set_stage(template, stage, companies=["c1"])
    loader.apply_admin_edits(template, {"instructions_soul": NEWER, "instructions_agents": "rules 2"})
    assert (_soul(template, SOFY), _soul(template, "c1")) == (NEWER, OLD)
    assert release.release_view(template)["previous"] == {"instructions_soul": OLD, "instructions_agents": "rules"}


def test_after_the_last_wave_a_change_goes_back_to_the_text_before_it():
    template = _changed()
    release.set_stage(template, "all")
    loader.apply_admin_edits(template, {"instructions_soul": NEWER})
    assert (_soul(template, SOFY), _soul(template, "c1")) == (NEWER, NEW)


@pytest.mark.asyncio
async def test_a_text_taken_back_does_not_come_along_with_a_later_change(monkeypatch):
    template = _changed()  # the bad text
    release.set_stage(template, "back")
    loader.apply_admin_edits(template, {"instructions_agents": "rules 2"})
    assert (_soul(template, SOFY), _soul(template, "c1")) == (OLD, OLD)
    assert texts_in_use({}, template, SOFY)["agents"] == "rules 2"
    view = release.release_view(template)
    assert (view["changed"], view["held"]) == (["instructions_agents"], ["instructions_soul"])

    release.set_stage(template, "all")
    assert (_soul(template, "c1"), texts_in_use({}, template, "c1")["agents"]) == (OLD, "rules 2")
    loader.apply_admin_edits(template, {"instructions_agents": "rules 3"})
    assert (_soul(template, SOFY), texts_in_use({}, template, "c1")["agents"]) == (OLD, "rules 2")

    loader.apply_admin_edits(template, {"instructions_soul": NEWER})  # the corrected text
    assert (_soul(template, SOFY), _soul(template, "c1")) == (NEWER, OLD)


def test_undoing_the_later_change_keeps_the_earlier_one_taken_back():
    template = _changed()
    release.set_stage(template, "back")
    loader.apply_admin_edits(template, {"instructions_agents": "rules 2"})
    loader.apply_admin_edits(template, {"instructions_agents": "rules"})
    assert (template.text_stage, _soul(template, SOFY), _soul(template, "c1")) == ("back", OLD, OLD)
    assert release.release_view(template)["changed"] == ["instructions_soul"]


def test_a_text_that_was_empty_before_stays_empty_outside_the_wave():
    template = _template()
    loader.apply_admin_edits(template, {"instructions_persona": "ملف جديد"})
    override = texts_in_use({}, template, "c1")["persona"]
    assert override and not override.strip()  # given, so the prompt is not filled from the template's file
    assert texts_in_use({}, template, SOFY)["persona"] == "ملف جديد"
    assert without_copies({"personaInstructions": override}, template) == {"personaInstructions": ""}  # a screen sends it back

    registry = PromptTemplateRegistry()
    registry._templates, registry._loaded = {"x": PromptTemplate(slug="x", role="SALES", name="n", persona="ملف جديد")}, True
    assert "ملف جديد" in registry.build_prompt(slug="x", persona_override="").text
    assert "ملف جديد" not in registry.build_prompt(slug="x", persona_override=override).text


def test_a_copy_of_a_text_that_was_emptied_is_still_the_templates():
    template = _template()
    loader.apply_admin_edits(template, {"instructions_soul": ""})
    assert without_copies({"soulInstructions": OLD}, template) == {"soulInstructions": ""}


@pytest.mark.asyncio
async def test_a_stand_in_specialist_reads_the_waves_and_is_built_again(monkeypatch):
    template = _changed(slug="shipping-agent", role="SHIPPING", allowed_tools=[], allowed_skills=[], guardrails={}, budget={}, config={}, handoffs=[])
    monkeypatch.setattr(loader, "get_template", AsyncMock(return_value=template))
    monkeypatch.setattr(db_session_module, "async_session", MagicMock(return_value=AsyncMock()))
    monkeypatch.setattr(BaseAgent, "ensure_client", AsyncMock())
    monkeypatch.setattr(BaseAgent, "process_task", AsyncMock(return_value={"result": {"reply": "تم"}}))
    service = AgentManagerService(registry=AgentRegistry())
    monkeypatch.setattr(service, "_load_company_agents_from_db", AsyncMock())

    first = await service.run_agent_task("c1", "x", role="SHIPPING")
    assert first["success"] and service.get_registry().get("c1", first["agent_id"])._instructions["soul"] == OLD
    release.set_stage(template, "all")
    for asked in ({"agent_id": first["agent_id"]}, {"role": "SHIPPING"}):  # by the id it was given, or by role
        again = await service.run_agent_task("c1", "x", **asked)
        assert service.get_registry().get("c1", again["agent_id"])._instructions["soul"] == NEW
    assert len(service.get_registry().list_agents("c1")) == 1


def test_a_change_undone_on_its_way_leaves_nothing_behind():
    template = _changed()
    loader.apply_admin_edits(template, {"instructions_soul": OLD})
    assert template.text_release is None


def test_both_texts_count_as_the_templates_own():
    template = _changed()
    assert is_copy("soulInstructions", OLD, template) and is_copy("soulInstructions", NEW, template)
    assert without_copies({"soulInstructions": OLD}, template) == {"soulInstructions": ""}


@pytest.mark.asyncio
async def test_the_super_admin_publishes_or_takes_back(monkeypatch):
    template = _changed()
    monkeypatch.setattr(api, "get_template", AsyncMock(return_value=template))
    session = AsyncMock()
    assert (await api.move_template_texts("x", session, "publish"))["stage"] == "all"
    assert _soul(template, "c1") == NEW
    assert (await api.move_template_texts("x", session, "take_back"))["stage"] == "back"
    assert _soul(template, SOFY) == OLD
    loader.apply_admin_edits(template, {"instructions_agents": "rules 2"})
    await api.move_template_texts("x", session, "publish")
    assert (_soul(template, "c1"), texts_in_use({}, template, "c1")["agents"]) == (OLD, "rules 2")  # still taken back
    await api.move_template_texts("x", session, "take_back")
    await api.move_template_texts("x", session, "publish")
    assert _soul(template, "c1") == NEW
    monkeypatch.setattr(api, "get_template", AsyncMock(return_value=_template()))
    with pytest.raises(HTTPException) as nothing:
        await api.move_template_texts("x", session, "take_back")
    assert nothing.value.status_code == 409


@pytest.mark.asyncio
async def test_each_company_shows_which_text_it_reads(monkeypatch):
    def agent(company, soul=""):
        return SimpleNamespace(
            id=f"a-{company}", company_id=company, name="n", role="SALES", status="ACTIVE", version="1", model=None, template_slug="sales-rep-agent",
            persona={"soulInstructions": soul}, rules=None, soul=None, allowed_tools=[], allowed_skills=[], skills=None, channels=[], guardrails={},
            budget={}, metadata_={}, created_at=None, updated_at=None,
        )

    template = _changed(allowed_tools=[], forbidden_tools=[], allowed_skills=[], channels=[], guardrails={}, budget={})
    monkeypatch.setattr(api, "get_template", AsyncMock(return_value=template))
    monkeypatch.setattr(api, "_agent_to_read", lambda a: SimpleNamespace(model_dump=dict))
    session = AsyncMock()
    rows = MagicMock()
    rows.scalars.return_value.all.return_value = [agent(SOFY), agent("c1"), agent("c2", "نصي أنا")]
    session.execute.side_effect = [rows, *[MagicMock(scalar=lambda: "co")] * 3]
    result = await api.get_template_companies("sales-rep-v2-agent", session)
    assert [c.text_version for c in result.companies] == ["newest", "previous", "own"]
