"""Execution traces for approved self-edits.

The agent-profile change log is built from activity_logs. Before this, a failed
execution (e.g. the identity rename AttributeError) left only "approval granted"
rows — the merchant saw an approved change that never happened and had nowhere
to see why. These tests pin the failure/success audit rows.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.services.approval_service import _log_approval_execution


def _approval(action_type: str, args: dict | None = None) -> SimpleNamespace:
    return SimpleNamespace(
        draft_id="comp_1:thread_1:update_agent_identity",
        company_id="comp_1",
        action_type=action_type,
        action_args=args or {},
        approval_metadata={},
    )


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
async def test_failed_self_edit_is_logged_with_reason_and_agent(mock_audit):
    approval = _approval(
        "update_agent_identity",
        {"agent_id": "agent_nour", "name": "سارة", "old_name": "نور"},
    )

    await _log_approval_execution(
        approval,
        company_id="comp_1",
        executed=False,
        error="'Agent' object has no attribute 'persona_meta'",
    )

    kwargs = mock_audit.call_args[1]
    assert kwargs["action"] == "AGENT_APPROVAL_EXECUTION_FAILED"
    assert kwargs["is_success"] is False
    assert kwargs["severity"] == "HIGH"
    assert "فشل تنفيذ" in kwargs["description"]
    assert kwargs["metadata"]["agent_id"] == "agent_nour"
    assert "persona_meta" in kwargs["metadata"]["error"]


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
async def test_successful_self_edit_logs_rule_and_playbook(mock_audit):
    approval = _approval(
        "record_learned_rule",
        {"agent_id": "agent_nour", "rule_title": "تعريف الويبينار", "rule_category": "EDUCATION"},
    )

    await _log_approval_execution(
        approval,
        company_id="comp_1",
        executed=True,
        result={
            "success": True,
            "rule_title": "تعريف الويبينار",
            "skill_id": "education_playbook_comp_1",
            "skill_name": "كتيب المراكز التعليمية",
        },
    )

    kwargs = mock_audit.call_args[1]
    assert kwargs["action"] == "AGENT_APPROVAL_EXECUTED"
    assert kwargs["is_success"] is True
    assert kwargs["metadata"]["result"]["skill_id"] == "education_playbook_comp_1"


@pytest.mark.asyncio
@patch("src.tools.repositories.audit_repository.log_agent_audit_event", new_callable=AsyncMock)
async def test_non_self_edit_approvals_are_not_duplicated(mock_audit):
    await _log_approval_execution(
        _approval("order_cancel", {"order_id": "ord_1"}),
        company_id="comp_1",
        executed=True,
        result={"success": True},
    )

    mock_audit.assert_not_called()
