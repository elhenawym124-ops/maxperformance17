"""Demo Day lead workload/assign tools: supervisor-only, signed-in, approved, frozen plan."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.pipeline.agent_scope import asking_user
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool, _filter_skills_for_agent
from src.skills.registry import get_skill_registry
from src.tools import education_tools
from src.tools.backend_client import BackendAPIError
from src.tools.definitions.education import (
    DemoLeadAssignInput,
    education_demo_lead_assign,
)
from src.tools.runtime_inventory import (
    MERCHANT_OPS_ONLY_TOOLS,
    ASKER_ONLY_TOOLS,
    SIGNED_IN_USER_TOOLS,
    merge_role_shipping_tools,
)

WORKLOAD = "education_demo_lead_workload"
ASSIGN = "education_demo_lead_assign"
AGENT_ALLOWED = ["education_info", WORKLOAD, ASSIGN]
REPO_ROOT = Path(__file__).resolve().parents[4]
AGENT_MANIFEST = REPO_ROOT / "apps" / "backend" / "agents" / "education-center-agent" / "agent.json"


def _ctx(*, channel="dashboard", user="u1", company="cmp1", memory=None, is_customer=None):
    agent = SimpleNamespace(
        id="edu1",
        name="وكيل المركز",
        role="EDUCATION_CENTER",
        allowed_tools=list(AGENT_ALLOWED),
        allowed_skills=[],
        config={},
        forbidden_tools=None,
    )
    if is_customer is None:
        is_customer = channel in ("whatsapp", "web_chat")
    return PipelineContext(
        message="توزيع الليدز",
        thread_id="t1",
        company_id=company,
        customer_id=user,
        channel=channel,
        is_customer_channel=is_customer,
        agent=agent,
        external_memory_context=memory or {},
    )


async def _run_tool(ctx, name, arguments):
    call = {"function": {"name": name, "arguments": json.dumps(arguments)}}
    return await _execute_one_tool(ctx, get_skill_registry(), call)


def test_tools_are_registered_approval_gated_and_in_every_list():
    pytest.importorskip("agent_framework")
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool
    from src.tools.role_config import load_role_tools

    workload = get_tool(WORKLOAD)
    assign = get_tool(ASSIGN)
    assert workload is not None and assign is not None
    assert workload.approval_mode == "never_require"
    assert assign.approval_mode == "always_require"
    assert ASSIGN in WRITE_TOOL_NAMES
    assert ASSIGN not in DIRECT_WRITE_TOOL_NAMES
    assert WORKLOAD not in WRITE_TOOL_NAMES

    for name in (WORKLOAD, ASSIGN):
        assert name in MERCHANT_OPS_ONLY_TOOLS
        assert name in ASKER_ONLY_TOOLS
        assert name not in SIGNED_IN_USER_TOOLS
        assert name in merge_role_shipping_tools(["education_info"], "EDUCATION_CENTER")

    roles = load_role_tools()
    assert {WORKLOAD, ASSIGN} <= set(roles["EDUCATION_CENTER"])
    for role, names in roles.items():
        if role != "EDUCATION_CENTER":
            assert WORKLOAD not in names and ASSIGN not in names

    manifest = json.loads(AGENT_MANIFEST.read_text(encoding="utf-8"))
    assert {WORKLOAD, ASSIGN} <= set(manifest["allowedTools"])
    assert ASSIGN in manifest["humanApproval"]["requiredTools"]
    assert WORKLOAD not in manifest["humanApproval"]["requiredTools"]


@pytest.mark.parametrize(
    "ctx_kwargs",
    [
        {"channel": "whatsapp"},
        {"channel": "whatsapp_admin"},
        {"channel": "web_chat"},
        {"channel": "external_api"},
        {"user": "anonymous"},
        {"memory": {"chatMode": "customer_preview"}},
    ],
)
async def test_not_offered_and_not_runnable_outside_signed_in_dashboard(ctx_kwargs, monkeypatch):
    context = _ctx(**ctx_kwargs)
    offered = {s.name for s in _filter_skills_for_agent(context, get_skill_registry())}
    assert WORKLOAD not in offered
    assert ASSIGN not in offered

    plan = AsyncMock(return_value={"success": True, "action": "ASSIGN", "summary": "x", "to": [], "leadIds": []})
    workload = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)
    monkeypatch.setattr(education_tools, "demo_lead_workload", workload)

    for name, args in ((WORKLOAD, {}), (ASSIGN, {"to_employees": ["u2"]})):
        result = await _run_tool(context, name, args)
        assert result["status"] in ("forbidden", "failed")
    plan.assert_not_awaited()
    workload.assert_not_awaited()


async def test_a_linked_owner_on_whatsapp_uses_them_with_the_education_agent_only(monkeypatch):
    context = _ctx(channel="whatsapp_admin", user="customer_row")
    context.asking_user_id = "owner1"
    assert {WORKLOAD, ASSIGN} <= {s.name for s in _filter_skills_for_agent(context, get_skill_registry())}

    plan = AsyncMock(return_value={"success": True, "action": "DISTRIBUTE", "summary": "x", "to": []})
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)
    card = await _run_tool(context, ASSIGN, {})
    assert plan.await_args.args[:2] == ("cmp1", "owner1")
    assert card["action_args"]["user_id"] == "owner1"

    context.agent.role, context.agent.allowed_tools = "CUSTOMER_SUPPORT", ["product_search"]
    assert not {WORKLOAD, ASSIGN} & {s.name for s in _filter_skills_for_agent(context, get_skill_registry())}
    assert (await _run_tool(context, WORKLOAD, {}))["status"] in ("forbidden", "failed")


async def test_the_model_cannot_name_another_user(monkeypatch):
    plan = AsyncMock(return_value={
        "success": True,
        "action": "ASSIGN",
        "summary": "توزيع 1 ليدز على منى (1)",
        "from": None,
        "to": [{"id": "u2", "name": "منى", "count": 1}],
        "leadIds": ["DEMO_REQUEST:r1"],
        "skipped": [],
    })
    workload = AsyncMock(return_value={"success": True, "unassignedCount": 1})
    assign_run = AsyncMock(return_value={"success": True, "assignedCount": 1})
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)
    monkeypatch.setattr(education_tools, "demo_lead_workload", workload)
    monkeypatch.setattr(education_tools, "assign_demo_leads", assign_run)

    result = await _run_tool(_ctx(), WORKLOAD, {"company_id": "other", "user_id": "attacker"})
    assert result["status"] == "success"
    workload.assert_awaited_once_with("cmp1", "u1")

    card = await _run_tool(
        _ctx(),
        ASSIGN,
        {"to_employees": ["منى"], "count": 1, "company_id": "other", "user_id": "attacker", "approved": True},
    )
    assert card["status"] == "awaiting_approval"
    assert plan.await_args.args[:2] == ("cmp1", "u1")
    assert card["action_args"]["user_id"] == "u1"
    assert card["action_args"]["company_id"] == "cmp1"
    assign_run.assert_not_awaited()


@pytest.mark.parametrize("arguments", [{"to_employees": "منى"}, {"to_employees": ["منى"], "count": "كلهم"}, {"to_employees": ["منى"], "count": 0}])
async def test_malformed_arguments_never_reach_the_plan(monkeypatch, arguments):
    # A bare string would otherwise be read letter by letter, as that many employees.
    plan = AsyncMock()
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)
    assert (await _run_tool(_ctx(), ASSIGN, arguments))["status"] == "failed"
    plan.assert_not_awaited()


async def test_refusal_from_plan_gives_no_approval_card(monkeypatch):
    plan = AsyncMock(return_value={
        "success": False,
        "error": "الموظف مش موجود — راجع الأسماء من أرقام الفريق",
        "error_code": "EMPLOYEE_NOT_CLEAR",
        "matches": [{"id": "u2", "name": "منى", "role": "AGENT", "openCount": 1}],
    })
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)

    result = await _run_tool(_ctx(), ASSIGN, {"to_employees": ["مش موجود"]})
    assert result["status"] == "failed"
    assert result["error"] == "الموظف مش موجود — راجع الأسماء من أرقام الفريق"
    assert result["result"]["error_code"] == "EMPLOYEE_NOT_CLEAR"
    assert result["result"]["matches"][0]["id"] == "u2"
    assert "action_type" not in result
    assert "summary" not in result

    plan.reset_mock()
    no_user = await _run_tool(_ctx(user="anonymous"), ASSIGN, {"to_employees": ["u2"]})
    assert no_user["status"] == "failed"
    assert no_user["result"]["error"] == "SIGN_IN_REQUIRED"
    assert "action_type" not in no_user
    plan.assert_not_awaited()


async def test_accepted_plan_card_carries_resolved_ids_and_summary(monkeypatch):
    plan = AsyncMock(return_value={
        "success": True,
        "action": "ASSIGN",
        "summary": "توزيع 2 ليدز على منى (1) وعلي (1)",
        "from": None,
        "to": [{"id": "u2", "name": "منى", "count": 1}, {"id": "u3", "name": "علي", "count": 1}],
        "leadIds": ["DEMO_REQUEST:r1", "DEMO_REQUEST:r2"],
        "skipped": [],
    })
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)

    result = await _run_tool(
        _ctx(),
        ASSIGN,
        {"to_employees": ["منى", "علي"], "count": 2, "lead_ids": ["old"], "user_id": "attacker"},
    )
    assert result["status"] == "awaiting_approval"
    assert result["action_type"] == ASSIGN
    assert result["summary"] == "توزيع 2 ليدز على منى (1) وعلي (1)"
    args = result["action_args"]
    assert args["to_employees"] == ["u2", "u3"]
    assert args["lead_ids"] == ["DEMO_REQUEST:r1", "DEMO_REQUEST:r2"]
    assert "count" not in args
    assert "from_employee" not in args
    assert args["user_id"] == "u1"


async def test_transfer_plan_card_pins_from_and_target_ids(monkeypatch):
    plan = AsyncMock(return_value={
        "success": True,
        "action": "TRANSFER",
        "summary": "نقل كل ليدز منى المفتوحة (2) لعلي",
        "from": {"id": "u2", "name": "منى"},
        "to": [{"id": "u3", "name": "علي"}],
        "skipped": [],
    })
    monkeypatch.setattr(education_tools, "plan_demo_lead_assign", plan)

    result = await _run_tool(_ctx(), ASSIGN, {"from_employee": "منى", "to_employees": ["علي"]})
    assert result["status"] == "awaiting_approval"
    assert result["summary"] == "نقل كل ليدز منى المفتوحة (2) لعلي"
    args = result["action_args"]
    assert args["from_employee"] == "u2"
    assert args["to_employees"] == ["u3"]
    assert "count" not in args
    assert "lead_ids" not in args


async def test_approved_run_uses_stored_user_id_and_unapproved_direct_call_refuses(monkeypatch):
    run = AsyncMock(return_value={"success": True, "action": "ASSIGN", "assignedCount": 1})
    monkeypatch.setattr(education_tools, "assign_demo_leads", run)
    assert asking_user() is None

    direct_refusal = await education_demo_lead_assign(DemoLeadAssignInput(
        company_id="cmp1", user_id="u_stored", to_employees=["u2"], approved=False,
    ))
    assert direct_refusal["success"] is False
    assert direct_refusal["error"] == "SIGN_IN_REQUIRED"
    run.assert_not_awaited()

    from src.tools.gateway import ToolResultStatus, gateway

    with patch("src.tools.app_scope.is_app_active", new=AsyncMock(return_value=True)):
        awaiting = await gateway.execute(
            ASSIGN,
            "cmp1",
            input_data={"user_id": "u_stored", "from_employee": "emp1", "to_employees": ["u2"]},
            approval_granted=False,
        )
        assert awaiting["status"] == ToolResultStatus.AWAITING_APPROVAL
        run.assert_not_awaited()

        ok = await gateway.execute(
            ASSIGN,
            "cmp1",
            input_data={
                "user_id": "u_stored",
                "from_employee": "emp1",
                "to_employees": ["u2"],
                "plan_summary": "نقل كل ليدز منى المفتوحة (2) لعلي",
            },
            approval_granted=True,
        )
    assert ok["status"] == ToolResultStatus.SUCCESS
    assert run.await_args.args == ("cmp1", "u_stored")
    assert run.await_args.kwargs["from_employee"] == "emp1"
    assert run.await_args.kwargs["to_employees"] == ["u2"]


async def test_backend_errors_and_timezone_mapping(monkeypatch):
    client = AsyncMock()
    client.get_education_demo_lead_workload.side_effect = BackendAPIError(
        "الاسم مش واضح", 400, "EMPLOYEE_NOT_CLEAR", details={"matches": [{"id": "u2", "name": "منى"}]}
    )
    monkeypatch.setattr(education_tools, "get_backend_client", lambda: client)
    refused = await education_tools.demo_lead_workload("cmp1", "u1")
    assert refused["success"] is False
    assert refused["error"] == "الاسم مش واضح"
    assert refused["error_code"] == "EMPLOYEE_NOT_CLEAR"
    assert refused["matches"] == [{"id": "u2", "name": "منى"}]

    client.get_education_demo_lead_workload.side_effect = None
    client.get_education_demo_lead_workload.return_value = {
        "success": True,
        "data": {
            "unassignedCount": 1,
            "unassignedLeads": [{
                "leadId": "DEMO_REQUEST:r1",
                "studentName": "طالب",
                "branchName": "فرع",
                "eventTitle": "ديمو داي",
                "eventAt": "2026-12-10T17:00:00+00:00",
                "createdAt": "2026-12-01T10:00:00+00:00",
            }],
            "employees": [],
            "autoDistributionEnabled": True,
            "teamChosen": True,
        },
    }
    client.get_company_timezone.return_value = "Africa/Cairo"
    loaded = await education_tools.demo_lead_workload("cmp1", "u1")
    assert loaded["success"] is True
    lead = loaded["unassignedLeads"][0]
    assert lead["eventAtIso"] == "2026-12-10T17:00:00+00:00"
    assert lead["eventAt"] != "2026-12-10T17:00:00+00:00"
    assert lead["eventAt"]

    client.assign_education_demo_leads.side_effect = RuntimeError("boom")
    plan = await education_tools.plan_demo_lead_assign("cmp1", "u1", to_employees=["u2"])
    assert plan["success"] is False
    assert "تعذر" in plan["error"]
