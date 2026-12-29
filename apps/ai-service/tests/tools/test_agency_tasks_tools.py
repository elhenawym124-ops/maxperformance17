"""Regression tests for agency scheduled tasks & AGENCY_MANAGER workspace app visibility."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agency_approval_policy import AGENCY_APPROVAL_ACTIONS
from src.tools.definitions.agency import (
    AgencyTaskCreateInput,
    AgencyTaskUpdateInput,
    AgencyTasksListInput,
    agency_task_create,
    agency_task_update,
    agency_tasks_list,
)
from src.tools.registry import WRITE_TOOL_NAMES, get_tool, get_tool_names_for_role, unclassified_mutating_tools
from src.tools.runtime_inventory import merge_role_shipping_tools


def test_agency_tasks_registered_classified_and_exposed_to_agency_manager() -> None:
    unclassified = set(unclassified_mutating_tools())
    for name in ("agency_tasks_list", "agency_task_create", "agency_task_update"):
        assert name not in unclassified
        assert get_tool(name) is not None

    assert "agency_task_create" in WRITE_TOOL_NAMES
    assert "agency_task_update" in WRITE_TOOL_NAMES
    assert "agency_task_create" in AGENCY_APPROVAL_ACTIONS
    assert "agency_task_update" in AGENCY_APPROVAL_ACTIONS

    assert get_tool("agency_task_create").approval_mode == "always_require"
    assert get_tool("agency_task_update").approval_mode == "always_require"

    role_tools = set(get_tool_names_for_role("AGENCY_MANAGER"))
    for expected in (
        "agency_tasks_list",
        "agency_task_create",
        "agency_task_update",
        "scheduler_create_job",
        "manage_todo",
        "workspace_apps_list",
        "workspace_app_manage",
    ):
        assert expected in role_tools

    merged = merge_role_shipping_tools(["agency_overview"], role="AGENCY_MANAGER")
    assert "agency_tasks_list" in merged
    assert "agency_task_create" in merged
    assert "workspace_apps_list" in merged


@pytest.mark.asyncio
async def test_agency_tasks_tools_forward_expected_http_calls() -> None:
    fake_client = SimpleNamespace(_request=AsyncMock(return_value={"success": True, "data": []}))
    with patch("src.tools.definitions.agency.get_backend_client", return_value=fake_client):
        await agency_tasks_list(AgencyTasksListInput(company_id="comp_1", status="pending", activity_type="visit"))
        assert fake_client._request.await_args.args == ("GET", "/api/v1/agency/tasks")
        assert fake_client._request.await_args.kwargs["params"] == {"limit": 30, "status": "PENDING", "activityType": "VISIT"}

        await agency_task_create(
            AgencyTaskCreateInput(
                company_id="comp_1",
                title="مراجعة حملة عميل",
                activity_type="REMINDER",
                due_at="2026-12-31T10:00:00Z",
                reminder_minutes_before=30,
                client_name="متجر النور",
                assignee_name="أحمد",
            )
        )
        assert fake_client._request.await_args.args == ("POST", "/api/v1/agency/tasks")
        body = fake_client._request.await_args.kwargs["json_body"]
        assert body["activityType"] == "REMINDER"
        assert body["reminderMinutesBefore"] == 30
        assert body["clientName"] == "متجر النور"

        await agency_task_update(AgencyTaskUpdateInput(company_id="comp_1", task_id="agtask_1", status="completed"))
        assert fake_client._request.await_args.args == ("PATCH", "/api/v1/agency/tasks/agtask_1")
        assert fake_client._request.await_args.kwargs["json_body"]["status"] == "COMPLETED"
