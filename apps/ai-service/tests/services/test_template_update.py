"""An agent hired some time ago gets what its template gained and keeps what its company chose."""
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.services import template_update
from src.services.agent_registry import runtime_tool_names
from src.services.template_update import apply_update, pending_update, text_fingerprint
from src.tools.runtime_inventory import agent_tools
from src.workflows.orchestration_flow import _build_runtime_agent_from_db

OLD, NEW, OWN = "# قواعد قديمة\r\nسطر", "# قواعد جديدة", "# قواعد كتبها التاجر"


def _template(**over):
    return SimpleNamespace(**{
        "slug": "sales-rep-v2-agent", "version": "2.0.0", "allowed_tools": ["order.lookup", "shipment_track"],
        "forbidden_tools": ["order_refund"], "allowed_skills": ["s1", "s2"], "channels": ["whatsapp", "messenger"],
        "guardrails": {"singleQuestionPerTurn": True, "maxDiscountPercent": 0}, "budget": {"maxToolCallsPerRun": 12},
        "config": {"channelToolProfiles": {"customer": ["shipment_track"]}, "tone": "x"}, "model_policy": {"default": "m2"},
        "instructions_soul": NEW, "instructions_agents": NEW, "instructions_tools": NEW, "instructions_persona": NEW, **over,
    })


def _agent(**over):
    return SimpleNamespace(**{
        "id": "a1", "name": "ندى", "role": "SALES_REP", "company_id": "c1", "template_slug": "sales-rep-agent", "version": "1.0.0",
        "allowed_tools": ["order_lookup", "discount_create_draft", "order_refund"], "allowed_skills": ["s1", "custom_skill_9"],
        "channels": ["telegram"], "guardrails": {"maxDiscountPercent": 10}, "budget": {"maxToolCallsPerRun": 8},
        "config": {"tone": "mine"}, "model": "m1", "model_policy": {}, "skills": None, "soul": OLD, "rules": None,
        "persona": {"soulInstructions": OLD, "agentInstructions": OWN, "personaInstructions": "", "merchantRules": "ممنوع الآجل"},
        **over,
    })


@pytest.fixture(autouse=True)
def past_texts(monkeypatch):
    past = {"sales-rep-v2-agent": {key: [text_fingerprint(OLD)] for key in template_update._TEXTS}}
    monkeypatch.setattr(template_update, "_past_texts", lambda: past)


def test_the_notice_names_only_what_the_update_changes():
    diff = pending_update(_agent(), _template())
    assert diff["available"] is True
    assert "addedTools" not in diff  # tools follow the template by themselves
    assert diff["addedSkills"] == ["s2"]
    assert diff["outdatedTexts"] == ["soulInstructions"]


def test_the_update_keeps_what_the_company_chose():
    agent = _agent()
    apply_update(agent, _template())
    assert agent.channels == ["telegram"]
    assert agent.allowed_tools == ["order_lookup", "discount_create_draft", "order_refund"]
    assert agent.allowed_skills == ["s1", "custom_skill_9", "s2"]
    assert agent.guardrails == {"singleQuestionPerTurn": True, "maxDiscountPercent": 10}
    assert agent.budget == {"maxToolCallsPerRun": 12}
    assert agent.config == {"channelToolProfiles": {"customer": ["shipment_track"]}, "tone": "mine"}
    assert agent.model == "m1"
    assert agent.persona == {
        "soulInstructions": NEW, "agentInstructions": OWN, "personaInstructions": "", "merchantRules": "ممنوع الآجل",
    }
    assert agent.soul == NEW


def test_nothing_is_left_to_update_afterwards():
    agent = _agent()
    apply_update(agent, _template())
    assert pending_update(agent, _template())["available"] is False


def test_a_row_from_before_the_tool_column_keeps_its_tools():
    held = agent_tools(_agent(allowed_tools=[], skills='["discount_create_draft"]'), _template())
    assert held[:3] == ["discount_create_draft", "order_lookup", "shipment_track"]


def test_a_new_version_number_alone_is_not_an_update():
    agent = _agent(allowed_skills=["s1", "s2"], persona={})
    assert pending_update(agent, _template(version="9.0.0"))["available"] is False


def test_an_edited_text_alone_is_not_an_update():
    agent = _agent(persona={"soulInstructions": OWN})
    apply_update(agent, _template())
    assert pending_update(agent, _template(instructions_soul="# أحدث"))["available"] is False


def test_an_agent_built_from_scratch_never_has_an_update():
    assert pending_update(_agent(), _template(slug="blank"))["available"] is False


def test_the_shipped_list_knows_the_old_texts_of_the_removed_templates():
    template_update_file = template_update._PAST_TEXTS_FILE.read_text(encoding="utf-8")
    assert '"sales-rep-v2-agent"' in template_update_file and '"sales-rep-agent"' not in template_update_file


def test_a_customer_channel_agent_holds_its_saved_tools_and_its_role_tools():
    names = runtime_tool_names(_agent(role="SUPPORT", allowed_tools=["discount_create_draft", "order.lookup"]))
    assert names[:2] == ["discount_create_draft", "order.lookup"]
    assert "escalate_to_human" in names
    assert "order_lookup" not in names  # already held under its other spelling


def test_an_agent_without_role_tools_keeps_its_saved_ones():
    assert "product_search" in runtime_tool_names(_agent(role="CUSTOM", allowed_tools=["product_search"]))


def test_a_tool_the_template_forbids_stays_forbidden_on_customer_channels():
    agent, _ = _build_runtime_agent_from_db(_agent(), template=_template(forbidden_tools=["order.refund"]))
    assert agent.forbidden_tools == {"order_refund"} and "order_refund" not in agent.allowed_tools


def test_the_live_template_comes_before_the_copy_saved_at_hiring():
    agent, _ = _build_runtime_agent_from_db(_agent(persona={}), template_instructions={"soul": NEW})
    assert agent._instructions["soul"] == NEW


@pytest.mark.asyncio
async def test_a_saved_change_reaches_the_running_agent_on_the_next_message(monkeypatch):
    from src.services.agent_registry import AgentRegistry
    from src.workflows import orchestration_flow

    template = _template(updated_at=1)
    monkeypatch.setattr(orchestration_flow, "get_template", AsyncMock(return_value=template))
    monkeypatch.setattr(orchestration_flow, "_resolve_agent_model", AsyncMock(return_value="m1"))
    registry, row = AgentRegistry(), _agent(updated_at=1)

    async def running():
        return (await orchestration_flow._load_runtime_agent(company_id="c1", db_agent=row, registry=registry, session=None))[1]

    first = await running()
    assert await running() is first

    row.persona, row.updated_at = {"soulInstructions": "# بعد الحفظ"}, 2
    saved = await running()
    assert saved is not first and saved._instructions["soul"] == "# بعد الحفظ"

    template.updated_at = 2
    newest = await running()
    assert newest is not saved

    monkeypatch.setattr(orchestration_flow, "get_template", AsyncMock(side_effect=RuntimeError("db")))
    assert await running() is newest  # never swapped for one built without its template


def test_reads_over_all_customers_are_not_offered_to_a_customer():
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _filter_skills_for_agent
    from src.skills.registry import get_skill_registry

    everyone = {"order_recent_list", "education_funnel_stats", "education_notification_logs", "education_notification_rules_read"}
    agent, held = _build_runtime_agent_from_db(_agent(role="EDUCATION_CENTER", allowed_tools=["order_recent_list"]))
    assert everyone <= set(held)

    def offered(channel):
        ctx = PipelineContext(message="x", thread_id="t", company_id="c", customer_id="u", agent=agent, channel=channel)
        return {tool.name for tool in _filter_skills_for_agent(ctx, get_skill_registry())}

    assert not everyone & offered("whatsapp")
    assert "order_recent_list" in offered("whatsapp_admin")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("saved", "confirms"),
    [(["order_lookup"], False), (["search_area_by_text", "order_update_details"], True)],
)
async def test_role_tools_do_not_hand_a_channel_agent_the_order_confirmations(monkeypatch, saved, confirms):
    from src.agents.base import BaseAgent
    from src.workers import agent_worker

    row = _agent(role="SUPPORT", template_slug="whatsapp-support-agent", allowed_tools=saved)
    running, _ = _build_runtime_agent_from_db(row)
    assert {"search_area_by_text", "order_update_details"} <= running.allowed_tools

    repo = SimpleNamespace(list_active_agents=AsyncMock(return_value=[row]), get_agent=AsyncMock(return_value=row))
    monkeypatch.setattr(agent_worker, "AgentRepository", lambda _: repo)
    monkeypatch.setattr("src.workflows.orchestration_flow._resolve_channel_agent", AsyncMock(return_value=("a1", running, "db")))
    dedicated = SimpleNamespace(config=SimpleNamespace(id="oc"))
    monkeypatch.setattr(BaseAgent, "from_template", AsyncMock(return_value=dedicated))

    _, agent = await agent_worker._resolve_order_confirmation_agent("c1", None)
    assert agent is (running if confirms else dedicated)
