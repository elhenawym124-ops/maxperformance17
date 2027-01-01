"""A tool added to a template or to a role reaches every agent, on every path, whenever it was hired.

Nothing here names a real tool on purpose: the day one has to be listed somewhere for old agents, this fails.
"""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.api.admin import agents as agents_api
from src.tools import role_config
from src.tools.names import canonical_tool_set
from src.tools.runtime_inventory import (
    agent_tools,
    change_tools,
    effective_chat_tools,
    held_tools,
    removed_tools,
    save_tool_list,
)
from src.tools.tool_requests import lend

TEMPLATES = {
    data["slug"]: data
    for path in sorted((Path(__file__).resolve().parents[3] / "backend" / "agents").glob("*/agent.json"))
    for data in [json.loads(path.read_text(encoding="utf-8"))]
}


def _template(slug: str = "sales-rep-v2-agent", **over) -> SimpleNamespace:
    data = TEMPLATES[slug]
    return SimpleNamespace(**{
        "slug": slug, "role": data["role"], "name": data["name"], "version": data.get("version", "1.0.0"),
        "allowed_tools": data.get("allowedTools") or [], "forbidden_tools": data.get("forbiddenTools") or [],
        "allowed_skills": [], "channels": [], "guardrails": {}, "budget": {}, "config": {}, "model_policy": {},
        "persona_meta": {}, "human_approval": {}, "handoffs": [], "mcp_servers": [], "output_schema": None, "tool_choice": None,
        "instructions_soul": "", "instructions_agents": "", "instructions_tools": "", "instructions_persona": "", **over,
    })


def _agent(template: SimpleNamespace, **over) -> SimpleNamespace:
    """Hired long ago: all it saved is one tool."""
    return SimpleNamespace(**{
        "id": "a1", "name": "قديم", "role": template.role, "company_id": "c1", "template_slug": template.slug, "version": "0.1.0",
        "allowed_tools": ["tool_from_hiring_day"], "allowed_skills": [], "skills": None, "channels": ["whatsapp"], "status": "ACTIVE",
        "description": None, "icon": None, "soul": "", "rules": None, "parent_id": None, "model": "m", "model_policy": {},
        "persona": {}, "config": {}, "guardrails": {}, "budget": {}, "metadata_": {}, **over,
    })


async def _staff_chat(agent, template, monkeypatch, thread_id=None):
    rows = iter([SimpleNamespace(mappings=lambda: SimpleNamespace(one_or_none=lambda: None)),
                 SimpleNamespace(scalar_one_or_none=lambda: agent)])
    session = SimpleNamespace(execute=AsyncMock(side_effect=lambda *_a, **_k: next(rows)))
    monkeypatch.setattr(agents_api, "get_template", AsyncMock(return_value=template))
    build = AsyncMock(return_value=SimpleNamespace())
    monkeypatch.setattr(agents_api.BaseAgent, "from_template", build)
    body = agents_api.AgentChatRequest(company_id="c1", agent_id="a1", message="x", channel="dashboard", thread_id=thread_id)
    await agents_api._load_chat_agent(body, session)
    return build.await_args.kwargs["overrides"]


async def _customer_message(agent, template, _monkeypatch):
    from src.workflows.orchestration_flow import _build_runtime_agent_from_db

    built, _ = _build_runtime_agent_from_db(agent, template=template)
    return {"allowed_tools": built.allowed_tools, "forbidden_tools": built.forbidden_tools}


async def _scheduled_run(agent, template, monkeypatch):
    from src.agents.base import BaseAgent
    from src.workers import agent_worker

    class Session:
        __aenter__ = AsyncMock(return_value=SimpleNamespace())
        __aexit__ = AsyncMock(return_value=False)

    class Stop(Exception):
        pass

    monkeypatch.setattr(agent_worker, "async_session", lambda: Session())
    monkeypatch.setattr(agent_worker, "AgentRepository", lambda _: SimpleNamespace(get_agent=AsyncMock(return_value=agent)))
    monkeypatch.setattr("src.agents.loader.get_template", AsyncMock(return_value=template))
    build = AsyncMock(side_effect=Stop)
    monkeypatch.setattr(BaseAgent, "from_template", build)
    with pytest.raises(Stop):
        await agent_worker.handle_scheduled_agent_task(
            {"id": "j1", "payload": {"company_id": "c1", "agent_id": "a1", "type": "GENERAL", "context": {}}}
        )
    return build.await_args.kwargs["overrides"]


PATHS = {"staff chat": _staff_chat, "customer message": _customer_message, "scheduled run": _scheduled_run}


@pytest.mark.asyncio
@pytest.mark.parametrize("path", PATHS)
async def test_a_tool_shipped_after_hiring_reaches_the_agent(path, monkeypatch):
    template = _template()
    template.allowed_tools = [*template.allowed_tools, "shipped.to.template"]
    monkeypatch.setitem(
        role_config.load_role_tools(), template.role, [*role_config.get_tool_names_for_role(template.role), "shipped_to_role"]
    )
    held = canonical_tool_set((await PATHS[path](_agent(template), template, monkeypatch))["allowed_tools"])
    assert {"shipped_to_template", "shipped_to_role", "tool_from_hiring_day"} <= held


@pytest.mark.asyncio
@pytest.mark.parametrize("path", PATHS)
async def test_a_tool_the_company_took_away_stays_away(path, monkeypatch):
    template = _template(forbidden_tools=["never.this"])
    taken = template.allowed_tools[0]
    agent = _agent(template)
    change_tools(agent, template, remove=[taken])
    built = await PATHS[path](agent, template, monkeypatch)
    assert not canonical_tool_set([taken, "never.this"]) & canonical_tool_set(built["allowed_tools"])
    # A skill or a role grant can bring the same tool: it is refused when called as well.
    assert canonical_tool_set([taken, "never.this"]) <= canonical_tool_set(built["forbidden_tools"])

    change_tools(agent, template, add=[taken])
    assert canonical_tool_set([taken]) <= canonical_tool_set((await PATHS[path](agent, template, monkeypatch))["allowed_tools"])
    assert removed_tools(agent.metadata_) == []


@pytest.mark.parametrize("slug", TEMPLATES)
def test_every_template_gives_an_old_agent_what_a_new_one_gets(slug):
    template = _template(slug)
    old = canonical_tool_set(agent_tools(_agent(template), template)) - {"tool_from_hiring_day"}
    new = canonical_tool_set(agent_tools(_agent(template, allowed_tools=template.allowed_tools), template))
    if template.allowed_tools:
        assert old == new
    assert not old & canonical_tool_set(template.forbidden_tools)


def test_a_role_name_nobody_describes_falls_back_to_the_templates_role():
    template = _template()
    held = agent_tools(_agent(template, role="SALES_REPRESENTATIVE"), template)
    assert set(role_config.get_tool_names_for_role("SALES_REP")) <= canonical_tool_set(held)


def test_an_agent_built_from_scratch_gets_the_basics_only_until_it_is_given_tools():
    blank = _template("blank")
    assert "product_search" in held_tools([], "CUSTOM", blank)
    assert held_tools(["shipping_rates"], "CUSTOM", blank) == ["shipping_rates"]


@pytest.mark.asyncio
async def test_a_tool_lent_to_one_conversation_works_there_although_it_was_taken_away(monkeypatch):
    template = _template()
    taken = sorted(canonical_tool_set(template.allowed_tools))[0]
    agent = _agent(template)
    change_tools(agent, template, remove=[taken])
    agent.metadata_ = lend(agent.metadata_, [taken], "t1")
    lent = await _staff_chat(agent, template, monkeypatch, thread_id="t1")
    other = await _staff_chat(agent, template, monkeypatch, thread_id="t2")
    assert taken in lent["allowed_tools"] and taken not in lent["forbidden_tools"]
    assert taken not in other["allowed_tools"] and taken in other["forbidden_tools"]


def test_the_list_shown_to_the_owner_leaves_out_what_was_taken_away():
    shown = effective_chat_tools(["product_search", "order_lookup"], "SALES_REP", barred=["order.lookup"])
    assert "product_search" in shown and "order_lookup" not in shown


# ── What a save from an app means ──────────────────────────────────────────


def _from_screen(agent, template, wanted, screen=True):
    save_tool_list(agent, template, wanted, from_tools_screen=screen)
    return canonical_tool_set(agent_tools(agent, template))


def test_switching_a_template_tool_off_in_the_tools_screen_takes_it_away():
    template = _template()
    agent = _agent(template)
    shown = agent_tools(agent, template)
    off = template.allowed_tools[0]
    after = _from_screen(agent, template, [name for name in shown if name != off])
    assert after == canonical_tool_set(shown) - canonical_tool_set([off])
    assert agent.allowed_tools == ["tool_from_hiring_day"]  # the template's tools are not copied into its own list


def test_switching_off_the_only_tool_shipped_since_hiring_works_too():
    template = _template()
    agent = _agent(template, allowed_tools=agent_tools(_agent(template), template))
    template.allowed_tools = [*template.allowed_tools, "shipped_since"]
    shown = agent_tools(agent, template)
    assert "shipped_since" in shown
    assert "shipped_since" not in _from_screen(agent, template, [name for name in shown if name != "shipped_since"])


def test_an_old_copy_sent_with_the_instructions_changes_nothing():
    template = _template()
    agent = _agent(template)
    copy_from_this_morning = agent_tools(agent, template)
    template.allowed_tools = [*template.allowed_tools, "shipped_at_noon"]
    taken = template.allowed_tools[0]
    change_tools(agent, template, add=["given_at_noon"], remove=[taken])
    before = canonical_tool_set(agent_tools(agent, template))
    assert _from_screen(agent, template, copy_from_this_morning, screen=False) == before
    assert {"shipped_at_noon", "given_at_noon"} <= before


@pytest.mark.parametrize("channel", ["dashboard", "whatsapp", "whatsapp_admin"])
def test_a_barred_tool_is_never_shown_to_the_model_whatever_brings_it(channel):
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent
    from src.skills.registry import get_skill_registry

    away = ["report_platform_request", "save_owner_knowledge", "product_search"]
    agent = SimpleNamespace(
        id="a1", name="x", role="SALES_REP", allowed_tools={"product_search", "order_lookup"}, allowed_skills=set(),
        forbidden_tools=set(away), template_slug="", config={}, policies={},
    )
    ctx = PipelineContext(message="x", thread_id="t", company_id="c", customer_id="u", agent=agent, channel=channel)
    shown = {tool.name for tool in _filter_skills_for_agent(ctx, get_skill_registry())}
    assert "order_lookup" in shown and not shown & set(away)


def test_an_empty_list_is_a_screen_that_did_not_load():
    template = _template()
    agent = _agent(template)
    before = canonical_tool_set(agent_tools(agent, template))
    assert _from_screen(agent, template, []) == before
