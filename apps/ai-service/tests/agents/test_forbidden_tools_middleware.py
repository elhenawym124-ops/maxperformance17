"""Contract `forbiddenTools` are enforced at invocation time (fail-closed).

The deny-list travelled from agent.json into agent_templates.forbidden_tools
and reaches the runtime through MaxPForbiddenToolsMiddleware — a forbidden
tool never reaches tool.func even if it slipped into the allowed set.
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.agents.middleware import MaxPForbiddenToolsMiddleware, build_maxp_function_middleware


def _ctx(tool_name: str) -> SimpleNamespace:
    return SimpleNamespace(function=SimpleNamespace(name=tool_name), result=None)


@pytest.mark.asyncio
async def test_forbidden_tool_is_blocked_without_execution():
    call_next = AsyncMock()
    mw = MaxPForbiddenToolsMiddleware(forbidden_tools=["order.cancel"])
    context = _ctx("order.cancel")

    await mw.process(context, call_next)

    assert context.result["status"] == "forbidden"
    assert "ممنوع" in context.result["error"]
    call_next.assert_not_awaited()


@pytest.mark.asyncio
async def test_allowed_tool_passes_through():
    call_next = AsyncMock()
    mw = MaxPForbiddenToolsMiddleware(forbidden_tools=["order.cancel"])
    context = _ctx("product.search")

    await mw.process(context, call_next)

    call_next.assert_awaited_once()
    assert context.result is None


@pytest.mark.asyncio
async def test_dotted_and_plain_names_deny_the_same_tool():
    call_next = AsyncMock()
    mw = MaxPForbiddenToolsMiddleware(forbidden_tools=["order_cancel"])

    for name in ("order_cancel", "order.cancel"):
        context = _ctx(name)
        await mw.process(context, call_next)
        assert context.result["status"] == "forbidden"

    assert call_next.await_count == 0


def test_builder_omits_deny_middleware_without_forbidden_tools():
    middleware = build_maxp_function_middleware("c1", "SUPPORT")
    assert not any(isinstance(m, MaxPForbiddenToolsMiddleware) for m in middleware)


def test_builder_includes_deny_middleware_with_forbidden_tools():
    middleware = build_maxp_function_middleware("c1", "SUPPORT", forbidden_tools=["order.cancel"])
    deny = [m for m in middleware if isinstance(m, MaxPForbiddenToolsMiddleware)]
    assert len(deny) == 1
    # deny sits before the audit middleware so blocked calls are never audited as executed
    assert middleware.index(deny[0]) < len(middleware) - 1
