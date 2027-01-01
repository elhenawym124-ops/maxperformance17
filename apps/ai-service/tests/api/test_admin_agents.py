from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import get_settings
from src.db.models.agent import Agent, AgentTemplate
from src.db.session import get_session


def _create_test_app(mock_session: AsyncMock) -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="MaxP AI Service Admin Test", version=settings.version)

    from src.api.admin import router as admin_router
    from src.api.middleware import ServiceAuthMiddleware

    app.add_middleware(ServiceAuthMiddleware)
    app.include_router(admin_router, prefix="/admin")
    app.dependency_overrides[get_session] = lambda: mock_session
    return app


@pytest.fixture
def mock_session():
    session = AsyncMock(spec=AsyncSession)
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    session.close = AsyncMock()
    return session


@pytest.fixture
def app(mock_session):
    return _create_test_app(mock_session)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def valid_headers():
    return {
        "Authorization": "Bearer test-service-token",
    }


def _make_mock_agent(agent_id="agent_123", company_id="comp_123", role="SUPPORT"):
    agent = Agent(
        id=agent_id,
        company_id=company_id,
        name="Support Agent",
        role=role,
        template_slug="support-agent",
        status="ACTIVE",
        model="gpt-4o",
        persona={"soulInstructions": "You help customers."},
        allowed_tools=["get_product_details"],
        allowed_skills=[],
        guardrails={},
        budget={},
        parent_id=None,
        version="1.0.0",
        config={},
    )
    return agent


def _make_mock_template():
    return AgentTemplate(
        slug="support-agent",
        role="SUPPORT",
        name="Customer Support",
        version="1.0.0",
        model_policy={"default": "gpt-4o"},
        allowed_tools=["get_product_details"],
        allowed_skills=[],
        channels=["whatsapp"],
        guardrails={},
        persona_meta={},
        instructions_soul="Default soul",
        instructions_persona="Default persona",
        instructions_tools="Default tools",
        human_approval={},
        handoffs=[],
        mcp_servers=[],
        budget={},
        config={}
    )


def setup_execute_mock(mock_session, template_return=None, agent_return=None, list_agents_return=None):
    async def side_effect(query, *args, **kwargs):
        sql = str(query)
        mock_res = MagicMock()
        if "agent_templates" in sql:
            mock_res.scalar_one_or_none.return_value = template_return
        elif "agents" in sql:
            # We check if this is a list query by checking if list_agents_return is provided
            # or if order_by / limit exists in the query.
            if list_agents_return is not None and ("LIMIT" in sql or "ORDER BY" in sql or "agents" in sql):
                mock_res.scalars.return_value.all.return_value = list_agents_return
            else:
                mock_res.scalar_one_or_none.return_value = agent_return
        return mock_res
    mock_session.execute.side_effect = side_effect


def test_list_agents(client, mock_session, valid_headers):
    agent1 = _make_mock_agent(agent_id="agent_1")
    agent2 = _make_mock_agent(agent_id="agent_2")

    setup_execute_mock(mock_session, list_agents_return=[agent1, agent2])

    resp = client.get("/admin/agents", headers=valid_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 2
    assert data[0]["id"] == "agent_1"
    assert data[1]["id"] == "agent_2"


def test_get_agent(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_123")
    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.get("/admin/agents/agent_123", headers=valid_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == "agent_123"
    assert data["name"] == "Support Agent"


def test_get_agent_not_found(client, mock_session, valid_headers):
    setup_execute_mock(mock_session, agent_return=None)

    resp = client.get("/admin/agents/nonexistent", headers=valid_headers)
    assert resp.status_code == 404


def test_spawn_agent_success(client, mock_session, valid_headers):
    template = _make_mock_template()
    setup_execute_mock(mock_session, template_return=template, agent_return=None)

    resp = client.post(
        "/admin/agents/spawn",
        json={
            "company_id": "comp_123",
            "name": "New Support",
            "role": "SUPPORT",
            "model": "gpt-4o",
            "description": "Handles mobile accessory customers",
            "icon": "phone-accessory",
            "persona": {"soulInstructions": "Be nice"},
            "allowed_tools": ["search"],
            "config": {"provider": "OPENAI", "keyId": "key_openai"},
        },
        headers=valid_headers
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["company_id"] == "comp_123"
    assert data["name"] == "New Support"
    assert data["role"] == "SUPPORT"
    assert data["model"] == "gpt-4o"
    assert data["description"] == "Handles mobile accessory customers"
    assert data["icon"] == "phone-accessory"
    assert data["persona"]["soulInstructions"] == "Be nice"
    assert data["allowed_tools"] == ["search"]
    assert data["config"] == {"provider": "OPENAI", "keyId": "key_openai"}


def test_spawn_agent_with_template(client, mock_session, valid_headers):
    template = _make_mock_template()
    setup_execute_mock(mock_session, template_return=template, agent_return=None)

    resp = client.post(
        "/admin/agents/spawn",
        json={
            "company_id": "comp_123",
            "template_slug": "support-agent",
        },
        headers=valid_headers
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["company_id"] == "comp_123"
    assert data["template_slug"] == "support-agent"
    assert data["model"] == "gpt-4o"
    assert data["allowed_tools"] == ["get_product_details"]


def test_hired_agent_keeps_no_second_copy_of_its_instructions(client, mock_session, valid_headers):
    template = _make_mock_template()
    template.instructions_agents = "# Support Agent Operating Rules\n- old"
    setup_execute_mock(mock_session, template_return=template, agent_return=None)

    resp = client.post(
        "/admin/agents/spawn", json={"company_id": "comp_123", "template_slug": "support-agent"}, headers=valid_headers
    )
    assert resp.status_code == 201
    hired = mock_session.add.call_args.args[0]
    assert (hired.rules, hired.soul, hired.persona) == (None, None, {})  # read from the template, live


@pytest.mark.parametrize(
    ("rules", "shown"),
    [("# Support Agent Operating Rules\n- old", None), ("ممنوع خصم أكتر من 20%", "ممنوع خصم أكتر من 20%")],
)
def test_agent_shows_only_the_rules_written_for_it(client, mock_session, valid_headers, rules, shown):
    agent = _make_mock_agent()
    agent.persona = {"agentInstructions": "# Support Agent Operating Rules\n- edited"}
    agent.rules = rules
    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.get("/admin/agents/agent_123?company_id=comp_123", headers=valid_headers)
    assert resp.status_code == 200
    assert resp.json()["rules"] == shown


def test_spawn_paused_agent_answers_nobody(client, mock_session, valid_headers):
    template = _make_mock_template()
    template.channels = ["whatsapp", "messenger"]
    setup_execute_mock(mock_session, template_return=template, agent_return=None)

    resp = client.post(
        "/admin/agents/spawn",
        json={
            "company_id": "comp_123",
            "template_slug": "support-agent",
            "allowed_channels": ["none"],
            "paused": True,
        },
        headers=valid_headers,
    )
    assert resp.status_code == 201
    assert resp.json()["status"] == "INACTIVE"
    assert resp.json()["allowed_channels"] == []


def test_spawn_paused_shipping_agent_never_returns_the_working_one(client, mock_session, valid_headers):
    template = _make_mock_template()
    template.role = "SHIPPING"
    existing = _make_mock_agent(agent_id="working_shipping_agent")
    setup_execute_mock(mock_session, template_return=template, agent_return=existing)

    resp = client.post(
        "/admin/agents/spawn",
        json={"company_id": "comp_123", "name": "Copy", "role": "SHIPPING", "template_slug": "shipping-agent", "paused": True},
        headers=valid_headers,
    )
    assert resp.status_code == 409


def test_spawn_agent_duplicate_conflict(client, mock_session, valid_headers):
    template = _make_mock_template()
    existing = _make_mock_agent(agent_id="existing_id")
    setup_execute_mock(mock_session, template_return=template, agent_return=existing)

    resp = client.post(
        "/admin/agents/spawn",
        json={
            "company_id": "comp_123",
            "name": "Support Agent",
            "role": "SUPPORT",
        },
        headers=valid_headers
    )
    assert resp.status_code == 409
    assert "already exists" in resp.json()["detail"]


def test_update_agent_success(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_123")
    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.put(
        "/admin/agents/agent_123",
        json={
            "name": "Updated Name",
            "description": "Updated customer-facing description",
            "icon": "updated-icon",
            "model": "claude-3-5-sonnet",
            "persona": {"soulInstructions": "Brand new soul"},
            "agentInstructions": "Follow the CRM workflow",
            "toolsInstructions": "Use product tools before recommending",
            "personaInstructions": "Speak in Egyptian Arabic",
            "allowed_tools": ["custom_tool"],
            "tools_chosen": True,
            "config": {"provider": "ANTHROPIC", "keyId": "key_claude"},
        },
        headers=valid_headers
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Updated Name"
    assert data["description"] == "Updated customer-facing description"
    assert data["icon"] == "updated-icon"
    assert data["model"] == "claude-3-5-sonnet"
    assert data["persona"]["soulInstructions"] == "Brand new soul"
    assert data["persona"]["agentInstructions"] == "Follow the CRM workflow"
    assert data["persona"]["toolsInstructions"] == "Use product tools before recommending"
    assert data["persona"]["personaInstructions"] == "Speak in Egyptian Arabic"
    assert data["allowed_tools"] == ["custom_tool"]
    assert data["config"] == {"provider": "ANTHROPIC", "keyId": "key_claude"}


@pytest.mark.parametrize(
    ("also_sent", "stays_off"),
    [
        ({}, True),
        ({"soulInstructions": "نص جديد"}, False),
        ({"allowed_skills": ["another"]}, False),
        ({"name": "اسم جديد"}, False),
        ({"soulInstructions": "نص جديد", "tools_chosen": True}, True),  # the super admin form saves everything at once
    ],
)
def test_only_the_tools_screen_switches_a_template_tool_off(client, mock_session, valid_headers, also_sent, stays_off):
    # The Studio app sends name, tools and skills with every save; the copy of the tools may be hours old.
    agent, template = _make_mock_agent(), _make_mock_template()
    template.allowed_tools = ["kept_tool", "missing_from_the_list"]
    setup_execute_mock(mock_session, agent_return=agent, template_return=template)

    resp = client.put(
        "/admin/agents/agent_123",
        json={"name": "Support Agent", "role": "SUPPORT", "allowed_tools": ["get_product_details", "kept_tool"], "allowed_skills": [], **also_sent},
        headers=valid_headers,
    )
    assert resp.status_code == 200
    held = resp.json()["held_tools"]
    assert "kept_tool" in held and "get_product_details" in held
    assert ("missing_from_the_list" not in held) is stays_off


def test_update_agent_channels_removes_channel_from_other_active_agents(
    client, mock_session, valid_headers
):
    target = _make_mock_agent(agent_id="agent_target", company_id="comp_123", role="SALES")
    target.channels = ["DASHBOARD"]
    other_one = _make_mock_agent(agent_id="agent_other_1", company_id="comp_123", role="SALES")
    other_one.channels = ["WHATSAPP", "DASHBOARD"]
    other_two = _make_mock_agent(agent_id="agent_other_2", company_id="comp_123", role="SUPPORT")
    other_two.channels = ["whatsapp", "MESSENGER"]

    get_result = MagicMock()
    get_result.scalar_one_or_none.return_value = target
    list_result = MagicMock()
    list_result.scalars.return_value.all.return_value = [other_one, other_two]
    mock_session.execute.side_effect = [get_result, list_result]

    resp = client.put(
        "/admin/agents/agent_target?company_id=comp_123",
        json={"allowed_channels": ["WHATSAPP", "DASHBOARD"]},
        headers=valid_headers,
    )

    assert resp.status_code == 200
    assert target.channels == ["WHATSAPP", "DASHBOARD"]
    assert other_one.channels == []
    assert other_two.channels == ["MESSENGER"]


def test_archive_agent(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_123", role="SUPPORT")
    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.delete("/admin/agents/agent_123", headers=valid_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ARCHIVED"


def test_archive_ceo_denied(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_ceo", role="CEO")
    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.delete("/admin/agents/agent_ceo", headers=valid_headers)
    assert resp.status_code == 400
    assert "Cannot archive the CEO agent" in resp.json()["detail"]


def test_reconcile_agent_success(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_123")
    agent.template_slug = "support-agent"
    template = _make_mock_template()
    template.allowed_tools = ["tool_1", "tool_2"]
    template.allowed_skills = ["skill_1"]
    template.version = "2.0.0"

    setup_execute_mock(mock_session, template_return=template, agent_return=agent)

    resp = client.post("/admin/agents/agent_123/reconcile", headers=valid_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["allowed_tools"] == ["tool_1", "tool_2"]
    assert data["allowed_skills"] == ["skill_1"]
    assert data["version"] == "2.0.0"


def test_reconcile_agent_no_template(client, mock_session, valid_headers):
    agent = _make_mock_agent(agent_id="agent_123")
    agent.template_slug = None

    setup_execute_mock(mock_session, agent_return=agent)

    resp = client.post("/admin/agents/agent_123/reconcile", headers=valid_headers)
    assert resp.status_code == 400
    assert "no template to reconcile with" in resp.json()["detail"]
