"""The super admin's template edits must outlive the seeding that runs on every start."""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest

from src.agents import loader
from src.api.admin.agents import _template_changes, create_agent_template
from src.db.models.agent import AgentTemplate


def _file(**changes):
    data = {
        "slug": "sales-agent", "role": "SALES", "name": "Sales", "version": "1.0.0",
        "model_policy": {"default": "deepseek-flash"}, "allowed_tools": ["product.search", "order.lookup"],
        "forbidden_tools": [], "allowed_skills": [], "channels": ["whatsapp"], "guardrails": {}, "persona_meta": {},
        "human_approval": {}, "handoffs": [], "mcp_servers": [], "budget": {}, "output_schema": None, "config": {},
        "tool_choice": None, "is_active": True, "instructions_agents": "rules v1", "instructions_soul": "soul v1",
        "instructions_tools": None, "instructions_persona": None,
    }
    return {**data, **changes}


def _template(**changes):
    return AgentTemplate(**{**_file(), "admin_fields": [], **changes})


async def _start(monkeypatch, template, **file_changes):
    """What one service start does to a stored template."""
    monkeypatch.setattr(loader, "_discover_templates", lambda *_: [_file(**file_changes)])
    session = AsyncMock()
    session.add = MagicMock()
    found = MagicMock()
    found.scalar_one_or_none.return_value = template
    session.execute.return_value = found
    await loader.seed_templates(session)


async def test_edited_column_survives_a_start_and_the_rest_follows_the_file(monkeypatch):
    template = _template()
    loader.apply_admin_edits(template, {"instructions_soul": "written by the admin"})

    await _start(monkeypatch, template, instructions_soul="soul v2", instructions_agents="rules v2", version="1.1.0")

    assert template.admin_fields == ["instructions_soul"]
    assert template.instructions_soul == "written by the admin"
    assert template.instructions_agents == "rules v2"
    assert template.version == "1.1.0"


async def test_saving_the_whole_form_unchanged_owns_nothing(monkeypatch):
    template = _template(instructions_soul="line 1\r\nline 2\r\n")
    loader.apply_admin_edits(template, {
        "name": "Sales",
        "instructions_soul": "line 1\nline 2",
        "instructions_tools": "",
        "allowed_tools": ["order.lookup", "product.search"],
        "guardrails": {},
        "is_active": True,
    })
    assert template.admin_fields == []

    await _start(monkeypatch, template, allowed_tools=["product.search"])
    assert template.allowed_tools == ["product.search"]


async def test_switching_a_template_off_survives_without_owning_a_column(monkeypatch):
    template = _template()
    loader.apply_admin_edits(template, {"is_active": False})
    await _start(monkeypatch, template)
    assert template.is_active is False
    assert template.admin_fields == []


def test_reset_returns_to_the_file(monkeypatch):
    monkeypatch.setattr(loader, "_discover_templates", lambda *_: [_file()])
    template = _template()
    loader.apply_admin_edits(template, {"model_policy": {"default": "other"}, "name": "Renamed"})
    assert template.admin_fields == ["model_policy", "name"]

    assert loader.reset_to_file(template) is True
    assert (template.name, template.model_policy, template.admin_fields) == ("Sales", {"default": "deepseek-flash"}, [])
    assert loader.reset_to_file(_template(slug="made-by-admin")) is False


def test_every_file_column_is_discovered():
    """A column the seeder writes but the files loader does not return would break every start."""
    templates = loader._discover_templates()
    assert templates
    for data in templates:
        assert set(loader._FILE_FIELDS) <= set(data), data["slug"]
        assert all(data[field] is not None for field in ("model_policy", "allowed_tools", "channels", "guardrails"))


def test_both_spellings_reach_the_same_columns():
    assert _template_changes({"allowedTools": ["a"], "soulInstructions": "s"}) == {
        "allowed_tools": ["a"], "instructions_soul": "s",
    }
    assert _template_changes({"allowed_tools": ["a"], "guardrails": None, "instructions_soul": None}) == {
        "allowed_tools": ["a"], "instructions_soul": None,
    }


async def test_copying_a_template_keeps_its_contents():
    """The copy dialog posts the row as the API returned it, in snake_case."""
    session = AsyncMock()
    session.add = MagicMock()
    missing = MagicMock()
    missing.scalar_one_or_none.return_value = None
    session.execute.return_value = missing

    await create_agent_template(
        {**_file(slug="sales-agent-copy", name="Copy"), "created_at": "x", "admin_fields": ["name"]}, session
    )

    copy = session.add.call_args.args[0]
    assert (copy.slug, copy.name, copy.role) == ("sales-agent-copy", "Copy", "SALES")
    assert copy.allowed_tools == ["product.search", "order.lookup"]
    assert copy.instructions_agents == "rules v1"
    assert copy.model_policy == {"default": "deepseek-flash"}
