"""The copy of AGENTS.md saved when an agent was hired must not come back after AGENTS.md is edited."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.agents.loader import own_rules
from src.context.assembler import ContextAssembler
from src.pipeline.context import PipelineContext
from src.services import agent_registry
from src.workflows.orchestration_flow import _build_runtime_agent_from_db

HIRED_WITH = "# Sales Agent Operating Rules\n- اعرض القميص القديم دايما"
EDITED = "# Sales Agent Operating Rules\n- الأسعار من الكتالوج"
REWRITTEN = "# طريقة الشغل\n- الأسعار من الكتالوج"
OWN = "ممنوع خصم أكتر من 20%"


@pytest.mark.parametrize(
    ("rules", "agents_files", "kept"),
    [
        (HIRED_WITH, (HIRED_WITH,), ""),
        (HIRED_WITH, (EDITED,), ""),
        (HIRED_WITH.replace("\n", "\r\n"), (EDITED,), ""),
        (HIRED_WITH, (REWRITTEN, HIRED_WITH + "\n- سطر جديد في القالب"), ""),
        (OWN, (EDITED, HIRED_WITH), OWN),
        (OWN, (None, ""), OWN),
        (None, (EDITED,), ""),
        ("", (None,), ""),
    ],
)
def test_only_rules_written_for_the_agent_are_kept(rules, agents_files, kept):
    assert own_rules(rules, *agents_files) == kept


async def _prompt(agents_file: str, rules: str | None) -> str:
    row = SimpleNamespace(
        id="a1", name="ندى", role="SALES", company_id="c1", template_slug="sales-agent",
        allowed_tools=["product_search"], skills=None, channels=[], model="deepseek-flash", config={},
        persona={"agentInstructions": agents_file}, soul="", rules=rules,
    )
    agent, _ = _build_runtime_agent_from_db(row, template=SimpleNamespace(slug="sales-agent", instructions_agents=HIRED_WITH))
    ctx = PipelineContext(message="أهلا", thread_id="t1", company_id="", customer_id=None, agent=agent, channel="dashboard")
    return await ContextAssembler().build_system_prompt(ctx)


@pytest.mark.asyncio
@pytest.mark.parametrize("agents_file", [EDITED, REWRITTEN])
async def test_an_edited_agent_no_longer_gets_its_old_instructions(agents_file):
    prompt = await _prompt(agents_file, HIRED_WITH)
    assert "الأسعار من الكتالوج" in prompt
    assert "اعرض القميص القديم" not in prompt


@pytest.mark.asyncio
async def test_an_unedited_agent_gets_its_instructions_once():
    assert (await _prompt(HIRED_WITH, HIRED_WITH)).count("اعرض القميص القديم") == 1


@pytest.mark.asyncio
async def test_rules_written_for_the_agent_still_reach_it_once():
    assert (await _prompt(EDITED, OWN)).count(OWN) == 1


@pytest.mark.asyncio
async def test_agents_loaded_at_startup_follow_the_same_rule(monkeypatch):
    def row(agent_id, rules):
        return SimpleNamespace(
            id=agent_id, name=agent_id, role="SALES", company_id="c1", template_slug="sales-agent", status="ACTIVE",
            allowed_tools=["product_search"], allowed_skills=[], skills=None, channels=[], model="deepseek-flash",
            config={}, model_policy={}, guardrails={}, persona={"agentInstructions": REWRITTEN}, soul="", rules=rules,
        )

    session = AsyncMock()
    session.execute.return_value = [("c1",)]
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    repo = SimpleNamespace(list_active_agents=AsyncMock(return_value=[row("copy", HIRED_WITH), row("own", OWN)]))
    monkeypatch.setattr(agent_registry, "_registry", None)
    monkeypatch.setattr(agent_registry, "AgentRepository", lambda _: repo)
    template = SimpleNamespace(instructions_soul="", instructions_tools="", instructions_persona="", instructions_agents=HIRED_WITH)
    monkeypatch.setattr("src.workflows.orchestration_flow.get_template", AsyncMock(return_value=template))

    await agent_registry.init_registry_from_db(factory)

    registry = agent_registry.get_agent_registry()
    assert registry.get("c1", "copy")._db_rules == ""
    assert registry.get("c1", "own")._db_rules == OWN
