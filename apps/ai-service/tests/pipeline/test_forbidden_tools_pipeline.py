"""The contract deny-list is a hard floor on the live chat pipeline path.

`forbiddenTools` was only enforced by the SDK function middleware; the chat
pipeline executes registry tools directly in `_execute_one_tool`, so a shared
skill could carry a write tool into a read-only agent (order-support brings
order_cancel into browser-copilot) and the allowlist passed it.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool


def _ctx(*, forbidden: list[str], offered: list[str]) -> PipelineContext:
    return PipelineContext(
        message="إلغِ الطلب",
        thread_id="t1",
        company_id="comp1",
        customer_id="merchant",
        agent=SimpleNamespace(id="copilot-1", forbidden_tools=forbidden, allowed_tools=[]),
        native_tools=[{"function": {"name": name}} for name in offered],
    )


def _registry(func: AsyncMock):
    return SimpleNamespace(
        resolve=lambda name: SimpleNamespace(
            name=name,
            func=func,
            input_model=lambda **kw: SimpleNamespace(**kw),
            approval_mode="never_require",
        )
    )


def _tool_call(name: str) -> dict:
    return {"function": {"name": name, "arguments": '{"order_id": "o1"}'}}


@pytest.mark.asyncio
async def test_denied_tool_is_blocked_even_when_offered():
    """The tool is in the offered set (allowlist passes) — deny still wins."""
    func = AsyncMock(return_value={"success": True})
    ctx = _ctx(forbidden=["order.cancel"], offered=["order_cancel", "order_lookup"])

    result = await _execute_one_tool(ctx, _registry(func), _tool_call("order_cancel"))

    func.assert_not_awaited()
    assert result["status"] == "forbidden"
    assert result["result"]["error"] == "TOOL_FORBIDDEN_BY_CONTRACT"
    assert "forbidden" in result["error"]


@pytest.mark.asyncio
async def test_sibling_tool_from_the_same_skill_still_runs():
    func = AsyncMock(return_value={"success": True})
    ctx = _ctx(forbidden=["order_cancel"], offered=["order_cancel", "order_lookup"])

    result = await _execute_one_tool(ctx, _registry(func), _tool_call("order_lookup"))

    func.assert_awaited_once()
    assert result["status"] == "success"


@pytest.mark.asyncio
async def test_agent_without_deny_list_is_untouched():
    func = AsyncMock(return_value={"success": True})
    ctx = _ctx(forbidden=[], offered=["order_lookup"])

    result = await _execute_one_tool(ctx, _registry(func), _tool_call("order_lookup"))

    func.assert_awaited_once()
    assert result["status"] == "success"
