"""A text the company wrote stays; every other text is the template's, as it is today."""
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.api.admin import agents as agents_api
from src.services import agent_texts
from src.services.agent_texts import is_copy, own_texts, rules_in_use, text_fingerprint, texts_in_use, without_copies
from src.workflows import orchestration_flow

FIRST, SECOND, TODAY, OWN = "# قواعد\r\nأول نسخة\n", "# قواعد\nتاني نسخة", "# عنوان جديد\nنسخة النهارده", "# قواعد\nكتبها التاجر"


def _template(**over):
    return SimpleNamespace(**{
        "slug": "hr-assistant-agent", "role": "HR_ASSISTANT", "name": "HR", "version": "1", "updated_at": 1, "allowed_tools": ["a_tool"],
        "forbidden_tools": [], "allowed_skills": [], "channels": [], "guardrails": {}, "budget": {}, "config": {}, "model_policy": {},
        "instructions_soul": TODAY, "instructions_agents": TODAY, "instructions_tools": TODAY, "instructions_persona": TODAY, **over,
    })


def _agent(**over):
    return SimpleNamespace(**{
        "id": "a1", "name": "مروة", "role": "HR_ASSISTANT", "company_id": "c1", "template_slug": "hr-assistant-agent", "version": "1",
        "allowed_tools": [], "allowed_skills": [], "skills": None, "channels": ["dashboard"], "status": "ACTIVE", "description": None,
        "icon": None, "soul": FIRST, "rules": FIRST, "parent_id": None, "model": "m", "model_policy": {}, "config": {}, "guardrails": {},
        "budget": {}, "metadata_": {}, "updated_at": 1,
        "persona": {"soulInstructions": FIRST, "agentInstructions": SECOND, "toolsInstructions": "", "personaInstructions": OWN}, **over,
    })


@pytest.fixture(autouse=True)
def past(monkeypatch):
    marks = [text_fingerprint(FIRST), text_fingerprint(SECOND)]
    monkeypatch.setattr(agent_texts, "_past_texts", lambda: {"hr-assistant-agent": {key: marks for key in agent_texts.TEXTS}})


def test_only_the_text_the_company_wrote_is_its_own():
    assert own_texts(_agent().persona, _template()) == {
        "soulInstructions": "", "agentInstructions": "", "toolsInstructions": "", "personaInstructions": OWN,
    }
    assert texts_in_use(_agent().persona, _template(), ["dashboard"]) == {
        "soul": TODAY, "agents": TODAY, "tools": TODAY, "persona": OWN,
    }


def test_a_soul_kept_only_in_the_older_column_counts_when_the_company_wrote_it():
    assert texts_in_use({}, _template(), [], OWN)["soul"] == OWN
    assert texts_in_use({}, _template(), [], FIRST)["soul"] == TODAY


def test_an_agent_on_a_customer_channel_keeps_its_saved_texts_for_now():
    texts = texts_in_use(_agent().persona, _template(), ["dashboard", "WhatsApp"])
    assert (texts["soul"], texts["agents"], texts["tools"], texts["persona"]) == (FIRST, SECOND, TODAY, OWN)
    assert without_copies({"soulInstructions": FIRST}, _template(), ["whatsapp"]) == {"soulInstructions": FIRST}


@pytest.mark.parametrize("channels", [["voice"], ["dashboard", "a_channel_nobody_listed"], '["whatsapp"]', ["academy_viewer"]])
def test_a_phone_call_or_an_unknown_channel_counts_as_a_customers(channels):
    assert texts_in_use(_agent().persona, _template(), channels)["soul"] == FIRST


@pytest.mark.parametrize("channels", [None, [], ["scheduler"], ["MARKETING_STUDIO", "dashboard"], ["whatsapp_admin", "telegram_admin"]])
def test_staff_channels_follow_the_template(channels):
    assert texts_in_use(_agent().persona, _template(), channels)["soul"] == TODAY


@pytest.mark.asyncio
async def test_a_delegated_task_runs_on_the_saved_agent_not_on_the_copy_in_memory(monkeypatch):
    from src.services.agent_manager_service import AgentManagerService
    from src.services.agent_registry import AgentRegistry

    registry = AgentRegistry()
    stale, fresh = (SimpleNamespace(name=name, role="HR_ASSISTANT", ensure_client=AsyncMock(), process_task=AsyncMock(return_value={"by": name})) for name in ("stale", "fresh"))
    registry.register("c1", "a1", stale)
    service = AgentManagerService(registry=registry)
    monkeypatch.setattr(service, "_load_company_agents_from_db", AsyncMock(side_effect=lambda _: registry.register("c1", "a1", fresh)))
    await service.run_agent_task("c1", "x", agent_id="a1")
    fresh.process_task.assert_awaited_once()
    stale.process_task.assert_not_awaited()


def test_without_its_template_an_agent_keeps_what_was_saved():
    assert texts_in_use(_agent().persona, None, [])["soul"] == FIRST
    assert texts_in_use({}, None, [], FIRST)["soul"] == FIRST
    assert texts_in_use(_agent().persona, _template(instructions_soul=""), [])["soul"] == FIRST


@pytest.mark.parametrize(("rules", "kept"), [(FIRST, ""), (SECOND, ""), ("ممنوع السلف", "ممنوع السلف"), (None, "")])
def test_the_rules_copied_at_hiring_do_not_come_back_once_the_saved_text_is_gone(rules, kept):
    assert rules_in_use(rules, {"agentInstructions": ""}, _template()) == kept


@pytest.mark.asyncio
async def test_staff_chats_and_channels_are_prompted_with_the_same_texts(monkeypatch):
    agent, template = _agent(), _template()
    built, _ = orchestration_flow._build_runtime_agent_from_db(agent, template=template)
    assert built._instructions == {"soul": TODAY, "agents": TODAY, "tools": TODAY, "persona": OWN} and built._db_rules == ""

    rows = iter([SimpleNamespace(mappings=lambda: SimpleNamespace(one_or_none=lambda: None)),
                 SimpleNamespace(scalar_one_or_none=lambda: agent)])
    monkeypatch.setattr(agents_api, "get_template", AsyncMock(return_value=template))
    build = AsyncMock(return_value=SimpleNamespace())
    monkeypatch.setattr(agents_api.BaseAgent, "from_template", build)
    await agents_api._load_chat_agent(
        agents_api.AgentChatRequest(company_id="c1", agent_id="a1", message="x", channel="dashboard"),
        SimpleNamespace(execute=AsyncMock(side_effect=lambda *_a, **_k: next(rows))),
    )
    assert build.await_args.kwargs["overrides"]["instructions"] == built._instructions


@pytest.mark.asyncio
async def test_a_better_template_reaches_a_running_agent_on_the_next_message(monkeypatch):
    from src.services.agent_registry import AgentRegistry

    template, registry = _template(), AgentRegistry()
    monkeypatch.setattr(orchestration_flow, "get_template", AsyncMock(return_value=template))
    monkeypatch.setattr(orchestration_flow, "_resolve_agent_model", AsyncMock(return_value="m"))

    async def soul():
        _, running = await orchestration_flow._load_runtime_agent(company_id="c1", db_agent=_agent(), registry=registry, session=None)
        return running._instructions["soul"]

    assert await soul() == TODAY
    template.instructions_soul, template.updated_at = "# أحسن", 2
    assert await soul() == "# أحسن"


def test_a_screen_that_sends_every_text_back_stores_only_the_edited_one():
    sent = {"soulInstructions": TODAY, "agentInstructions": TODAY + "\n- بند جديد", "toolsInstructions": SECOND, "merchantRules": TODAY}
    assert without_copies(sent, _template(), []) == {
        "soulInstructions": "", "agentInstructions": TODAY + "\n- بند جديد", "toolsInstructions": "", "merchantRules": TODAY,
    }


def test_an_agent_from_scratch_has_nothing_to_follow():
    blank = _template(slug="blank", instructions_soul="", instructions_agents=None, instructions_tools=None, instructions_persona=None)
    assert not is_copy("soulInstructions", FIRST, blank)
    assert texts_in_use({"soulInstructions": OWN}, blank, [])["soul"] == OWN

