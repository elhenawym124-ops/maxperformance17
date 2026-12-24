"""Self-edit tools must target the *verified* running agent.

Regression tests for three live defects:
1. The LLM never knows its own agent id, so skills/identity edits were applied
   to a heuristic agent ("first MEDIA_BUYER, else newest") of the company.
2. Learned rules were written into the playbook domain the model guessed, which
   a DIFFERENT domain's agent can never read back (skills are injected per
   domain). The verified agent role now wins.
3. `update_agent_identity` wrote `persona_meta`, a column that only exists on
   `ai.agent_templates`. Real `ai.agents` rows store it in `persona`, so every
   approved rename raised AttributeError. These tests use the real SQLAlchemy
   model (not a MagicMock) so the column mismatch cannot hide again.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.db.models.agent import Agent as AgentModel
from src.pipeline.agent_scope import agent_scope
from src.tools.definitions.tenant_learning import (
    ManageAgentSkillInput,
    RecordLearnedRuleInput,
    UpdateAgentIdentityInput,
    manage_agent_skill,
    record_learned_rule,
    update_agent_identity,
)


def _session_with_agent(agent: AgentModel) -> AsyncMock:
    """Fake AsyncSession whose lookups return the given real Agent row."""
    session = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = agent
    result.scalars.return_value.first.return_value = agent
    session.execute.return_value = result
    session.commit = AsyncMock()
    session.add = MagicMock()
    session.rollback = AsyncMock()
    return session


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
async def test_record_rule_uses_verified_agent_and_role(mock_audit):
    inp = RecordLearnedRuleInput(
        company_id="comp_1",
        rule_category="SALES",
        rule_title="تعريف الويبينار",
        rule_instructions="الويبينار حصة تجريبية أونلاين.",
        approved=False,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await record_learned_rule(inp)

    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["agent_id"] == "agent_nour"
    assert res["action_args"]["agent_role"] == "EDUCATION_CENTER"
    # The verified role wins over the model-guessed category, otherwise the
    # rule lands in a playbook the learning agent cannot read.
    assert res["action_args"]["rule_category"] == "EDUCATION_CENTER"
    metadata = mock_audit.call_args[1]["metadata"]
    assert metadata["agent_id"] == "agent_nour"
    assert metadata["agent_role"] == "EDUCATION_CENTER"


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
async def test_approved_rule_lands_in_agent_domain_playbook(mock_audit):
    learner = MagicMock()
    learner.record_universal_rule = AsyncMock(
        return_value={
            "success": True,
            "skill_id": "education_playbook_comp_1",
            "skill_name": "كتيب المراكز التعليمية",
            "rule_title": "تعريف الويبينار",
        }
    )
    inp = RecordLearnedRuleInput(
        company_id="comp_1",
        rule_category="SALES",
        rule_title="تعريف الويبينار",
        rule_instructions="الويبينار حصة تجريبية أونلاين.",
        approved=True,
    )
    with patch("src.skills.learner.autonomous_skill_learner", learner):
        with agent_scope("agent_nour", "EDUCATION_CENTER"):
            res = await record_learned_rule(inp)

    assert res["success"] is True
    kwargs = learner.record_universal_rule.await_args.kwargs
    assert kwargs["rule_category"] == "EDUCATION_CENTER"
    recorded = mock_audit.call_args[1]
    assert recorded["action"] == "LEARNED_RULE_RECORDED"
    assert recorded["metadata"]["playbook_id"] == "education_playbook_comp_1"


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_identity_request_targets_verified_agent(mock_async_session, mock_audit):
    target = AgentModel(
        id="agent_nour",
        company_id="comp_1",
        name="نور — منسقة التسجيل",
        role="EDUCATION_CENTER",
        persona={},
    )
    mock_async_session.return_value.__aenter__.return_value = _session_with_agent(target)

    inp = UpdateAgentIdentityInput(company_id="comp_1", name="سارة", approved=False)
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_identity(inp)

    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["agent_id"] == "agent_nour"
    assert res["action_args"]["previous_name"] == "نور — منسقة التسجيل"


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
@patch("src.db.session.async_session")
async def test_approved_identity_update_persists_on_real_agent_model(
    mock_async_session,
    mock_audit,
):
    target = AgentModel(
        id="agent_nour",
        company_id="comp_1",
        name="نور — منسقة التسجيل",
        role="EDUCATION_CENTER",
        persona={"language": "arabic"},
    )
    mock_async_session.return_value.__aenter__.return_value = _session_with_agent(target)

    inp = UpdateAgentIdentityInput(
        company_id="comp_1",
        name="سارة",
        title="منسقة التسجيل",
        approved=True,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await update_agent_identity(inp)

    assert res["success"] is True
    assert target.name == "سارة — منسقة التسجيل"
    # Identity history lives in the real column, and the old persona keys survive.
    assert target.persona["language"] == "arabic"
    assert target.persona["identity_history"][0]["name"] == "نور — منسقة التسجيل"
    assert target.persona["display_name"] == "سارة — منسقة التسجيل"


@pytest.mark.asyncio
@patch("src.db.session.async_session")
async def test_skill_request_carries_verified_agent(mock_async_session):
    session = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = None
    session.execute.return_value = result
    session.commit = AsyncMock()
    mock_async_session.return_value.__aenter__.return_value = session

    inp = ManageAgentSkillInput(
        company_id="comp_1",
        action="create",
        name="مهارة متابعة أولياء الأمور",
        instructions="تذكير ولي الأمر بموعد الديمو.",
        approved=False,
    )
    with agent_scope("agent_nour", "EDUCATION_CENTER"):
        res = await manage_agent_skill(inp)

    assert res["status"] == "awaiting_approval"
    assert res["action_args"]["agent_id"] == "agent_nour"


@pytest.mark.parametrize(
    ("tools", "needs_approval"),
    [
        (["shipping_ticket_get", "shipping_ticket_reply", "shipping_ticket_create"], False),
        (["shipment_conversation_send"], False),
        (["shipping_ticket_reply", "order_cancel"], True),
        ([], False),
        (None, False),
    ],
)
def test_skill_is_supervised_only_when_a_tool_is_gated(tools, needs_approval):
    from src.tools.definitions.tenant_learning import _skill_needs_approval

    assert _skill_needs_approval(tools) is needs_approval
