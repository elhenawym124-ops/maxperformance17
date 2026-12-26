"""Tests for Phase 1: operator budgets, self-correcting tool retry, DAG checkpoint serialization, and post-approval auto-resume."""
from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.api.resume import _run_post_approval_continuation
from src.pipeline.stages.skills_pipeline import (
    _normalize_tool_args_sig,
    _should_skip_failed_tool_call,
)
from src.planning.dag_planner import CheckpointData, DAGPlannerExecutor, PlanStatus
from src.tools.agent_budget import (
    DEFAULT_MAX_ROUNDS,
    DEFAULT_MAX_TOOL_CALLS,
    OPERATOR_DEFAULT_MAX_ROUNDS,
    OPERATOR_DEFAULT_MAX_TOOL_CALLS,
    SAFE_CAP_MAX_ROUNDS,
    SAFE_CAP_MAX_TOOL_CALLS,
    resolve_max_rounds,
    resolve_max_tool_calls,
)


def test_operator_role_gets_higher_default_budget():
    agent = SimpleNamespace(role="MEDIA_BUYER", config=SimpleNamespace(budget=None))
    ctx = SimpleNamespace(agent=agent)
    assert resolve_max_rounds(ctx) == OPERATOR_DEFAULT_MAX_ROUNDS
    assert resolve_max_tool_calls(ctx) == OPERATOR_DEFAULT_MAX_TOOL_CALLS

    customer_agent = SimpleNamespace(role="SALES", config=SimpleNamespace(budget=None))
    ctx_cust = SimpleNamespace(agent=customer_agent)
    assert resolve_max_rounds(ctx_cust) == DEFAULT_MAX_ROUNDS
    assert resolve_max_tool_calls(ctx_cust) == DEFAULT_MAX_TOOL_CALLS

    assert resolve_max_rounds({"maxRounds": 99}) == SAFE_CAP_MAX_ROUNDS
    assert resolve_max_tool_calls({"maxToolCallsPerRun": 999}) == SAFE_CAP_MAX_TOOL_CALLS


def test_self_correcting_tool_retry_allows_fixed_args_and_blocks_identical_or_excessive():
    sig1 = _normalize_tool_args_sig('{"budget": -50, "campaign_id": "123"}')
    executed = [{"tool": "facebook_ad_update_budget", "status": "error", "_args_sig": sig1}]

    # Identical failing args -> blocked immediately
    skip_same, _ = _should_skip_failed_tool_call(
        executed, "facebook_ad_update_budget", '{"campaign_id": "123", "budget": -50}'
    )
    assert skip_same is True

    # Fixed args on first retry -> allowed!
    skip_fixed, sig2 = _should_skip_failed_tool_call(
        executed, "facebook_ad_update_budget", '{"campaign_id": "123", "budget": 300}'
    )
    assert skip_fixed is False

    # After 2 failures for the same tool -> blocked even with different args
    executed.append({"tool": "facebook_ad_update_budget", "status": "failed", "_args_sig": sig2})
    skip_third, _ = _should_skip_failed_tool_call(
        executed, "facebook_ad_update_budget", '{"campaign_id": "123", "budget": 400}'
    )
    assert skip_third is True


@pytest.mark.asyncio
async def test_dag_planner_checkpoint_serializes_dataclass_without_pydantic_error():
    planner = DAGPlannerExecutor()
    executed_order: list[str] = []

    async def step_a(params, results):
        executed_order.append("a")
        return {"val": 42}

    async def step_b(params, results):
        executed_order.append(f"b:{params['v']}")
        return {"ok": True}

    plan = planner.create_plan([
        {"id": "a", "name": "A", "handler": step_a},
        {"id": "b", "name": "B", "dependencies": ["a"], "params": {"v": "{{a.val}}"}, "handler": step_b},
    ])

    db_session = AsyncMock()
    res = await planner.execute_plan(
        plan,
        db_session=db_session,
        ai_agent_task_id="task_1",
        company_id="comp_1",
    )
    assert res.status == PlanStatus.SUCCESS
    assert executed_order == ["a", "b:42"]
    assert db_session.execute.await_count == 2
    # Confirm JSON payload serialized cleanly
    last_call_params = db_session.execute.await_args_list[-1].args[1]
    parsed = json.loads(last_call_params["checkpoint"])
    assert parsed["plan_id"] == plan.plan_id
    assert parsed["layer_index"] == 1


@pytest.mark.asyncio
async def test_post_approval_continuation_runs_once_and_respects_max_depth():
    approval = SimpleNamespace(
        draft_id="draft_1",
        company_id="comp_1",
        approval_metadata={
            "continuation": {
                "original_message": "اعمل مسودة إعلان وبعدها راجع الميزانية",
                "agent_id": "agent_mb",
                "channel": "merchant",
                "customer_id": "user_1",
                "depth": 0,
                "max_depth": 3,
                "dispatched": False,
            }
        },
    )
    session = AsyncMock()

    with patch(
        "src.workflows.orchestration_flow.run_orchestration",
        new=AsyncMock(return_value={"reply": "اكتملت باقي الخطوات بنجاح.", "tool_results": [{"tool": "x", "status": "success"}]}),
    ) as mock_orch:
        out = await _run_post_approval_continuation(
            approval=approval,
            action_type="facebook_ad_create_full_draft",
            result_summary="Draft created",
            thread_id="thread_1",
            session=session,
        )
        assert out is not None
        assert "اكتملت" in out["reply"]
        assert mock_orch.await_count == 1
        assert approval.approval_metadata["continuation"]["dispatched"] is True

        # Second call on same approval must be a no-op (at-most-once)
        out2 = await _run_post_approval_continuation(
            approval=approval,
            action_type="facebook_ad_create_full_draft",
            result_summary="Draft created",
            thread_id="thread_1",
            session=session,
        )
        assert out2 is None
        assert mock_orch.await_count == 1


@pytest.mark.asyncio
async def test_post_approval_continuation_stops_at_max_depth():
    approval = SimpleNamespace(
        draft_id="draft_max",
        company_id="comp_1",
        approval_metadata={
            "continuation": {
                "original_message": "مهمة متعددة الخطوات",
                "channel": "merchant",
                "depth": 3,
                "max_depth": 3,
                "dispatched": False,
            }
        },
    )
    session = AsyncMock()
    out = await _run_post_approval_continuation(
        approval=approval,
        action_type="facebook_ad_publish_draft",
        result_summary="Published",
        thread_id="thread_1",
        session=session,
    )
    assert out is None
