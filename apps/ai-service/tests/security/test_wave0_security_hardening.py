from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from src.config import get_settings
from src.main import create_app


@pytest.fixture(autouse=True)
def _reset_settings():
    get_settings.cache_clear()


def test_middleware_order_auth_runs_before_rate_limit():
    """Unauthenticated traffic must get 401 before touching per-tenant RateLimitMiddleware."""
    app = create_app()
    client = TestClient(app)

    # Send 70 unauthenticated requests (>60/min bucket) — must stay 401, never 429
    for _ in range(65):
        resp = client.post("/nonexistent", json={"message": "hi"})
        assert resp.status_code == 401

    # Legitimate authenticated tenant must NOT be rate-limited by unauthenticated noise
    resp = client.post(
        "/nonexistent",
        json={"message": "hi"},
        headers={
            "X-Company-Id": "tenant_clean",
            "Authorization": "Bearer test-service-token",
        },
    )
    assert resp.status_code in (404, 405)


def test_mcp_tools_list_rejects_unverified_merchant_key():
    """GET /mcp/tools/list with fake mxp_mcp_ token must verify and reject (never leak schemas)."""
    app = create_app()
    client = TestClient(app)

    with patch(
        "src.api.mcp._verify_merchant_key",
        AsyncMock(return_value={"ok": False, "reason": "invalid", "company_id": "", "scopes": []}),
    ):
        resp = client.get(
            "/mcp/tools/list",
            headers={"Authorization": "Bearer mxp_mcp_forged_key"},
        )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_skills_pipeline_enforces_agent_tool_allowlist():
    """_execute_one_tool must block tools outside ctx.native_tools / agent allowlist."""
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool

    fake_tool = MagicMock()
    fake_tool.name = "sales_revenue"
    fake_tool.func = AsyncMock(return_value={"revenue": 999999})
    fake_tool.input_model = MagicMock()
    fake_tool.approval_mode = "never_require"

    registry = MagicMock()
    registry.resolve.return_value = fake_tool

    ctx = PipelineContext(
        message="show revenue",
        thread_id="t1",
        company_id="comp_1",
        customer_id="cust_1",
        native_tools=[{"type": "function", "function": {"name": "product_search"}}],
    )

    res = await _execute_one_tool(
        ctx,
        registry,
        {"function": {"name": "sales_revenue", "arguments": "{}"}},
    )
    assert res["status"] == "forbidden"
    fake_tool.func.assert_not_called()


@pytest.mark.asyncio
async def test_skills_pipeline_overwrites_spoofed_user_id():
    """Verified ctx.customer_id must always override LLM-supplied user_id (HR IDOR guard)."""
    from pydantic import BaseModel

    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool

    captured = {}

    class _HrInput(BaseModel):
        company_id: str = ""
        user_id: str = ""

    async def _hr_func(inp: _HrInput):
        captured["user_id"] = inp.user_id
        return {"ok": True}

    fake_tool = MagicMock()
    fake_tool.name = "hr_my_payslip"
    fake_tool.func = _hr_func
    fake_tool.input_model = _HrInput
    fake_tool.approval_mode = "never_require"

    registry = MagicMock()
    registry.resolve.return_value = fake_tool

    ctx = PipelineContext(
        message="my payslip",
        thread_id="t1",
        company_id="comp_1",
        customer_id="real_emp_1",
        native_tools=[{"type": "function", "function": {"name": "hr_my_payslip"}}],
    )

    res = await _execute_one_tool(
        ctx,
        registry,
        {"function": {"name": "hr_my_payslip", "arguments": '{"user_id": "victim_emp_2"}'}},
    )
    assert res["status"] == "success"
    assert captured["user_id"] == "real_emp_1"


@pytest.mark.asyncio
async def test_read_skill_resource_blocks_path_traversal():
    from src.skills.integration import _read_skill_resource_handler

    res1 = await _read_skill_resource_handler("..", ".env")
    assert "Invalid" in res1 or "not found" in res1 or "denied" in res1.lower()

    res2 = await _read_skill_resource_handler("order-support", "../../.env")
    assert "Invalid" in res2 or "denied" in res2.lower()


@pytest.mark.asyncio
async def test_load_skill_blocks_cross_tenant_skill():
    from src.skills.integration import _db_skills_cache, _load_skill_handler

    _db_skills_cache["tenant_secret_skill"] = {
        "id": "tenant_secret_skill",
        "company_id": "comp_owner",
        "name": "Secret",
        "description": "Private",
        "instructions": "TOP SECRET",
        "allowed_tools": [],
    }
    try:
        denied = await _load_skill_handler("tenant_secret_skill", company_id="comp_attacker")
        assert "not found" in denied.lower()
        assert "TOP SECRET" not in denied

        allowed = await _load_skill_handler("tenant_secret_skill", company_id="comp_owner")
        assert "TOP SECRET" in allowed
    finally:
        _db_skills_cache.pop("tenant_secret_skill", None)


def test_catalog_substitute_path_blocks_traversal():
    from src.tools.catalog import _substitute_path

    with pytest.raises(ValueError, match="Invalid characters"):
        _substitute_path("/api/v1/orders/:id", ["id"], {"id": "../../admin/keys"})

    path, _ = _substitute_path("/api/v1/orders/:id", ["id"], {"id": 0})
    assert path == "/api/v1/orders/0"


def test_multimodal_and_web_block_private_ssrf():
    from src.context.multimodal import _is_safe_public_url
    from src.tools.definitions.web import _is_private_host

    for bad in ("http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data", "http://localhost:8000", "file:///etc/passwd"):
        assert _is_safe_public_url(bad) is False

    for bad_host in ("127.0.0.1", "localhost", "::1", "::ffff:127.0.0.1", "169.254.169.254", "10.0.0.5"):
        assert _is_private_host(bad_host) is True


def test_vector_search_query_parameterized_no_sqli():
    from src.tools.vector_product_search import _search_query

    sql = _search_query("text_embedding", "[0.1]", "c1", 5, 0.5, keywords=["shoe' OR '1'='1"])
    assert "OR '1'='1" not in sql
    assert "CAST(:kw_patterns AS text[])" in sql

    with pytest.raises(ValueError):
        _search_query("bad_col; DROP TABLE users", "[0.1]", "c1", 5, 0.5)
