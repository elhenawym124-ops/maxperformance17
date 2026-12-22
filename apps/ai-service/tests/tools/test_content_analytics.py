"""Unit tests for Content & Publishing Results Analytics tools (/publishing).

Runnable both ways:
  * CI:         pytest tests/tools/test_content_analytics.py
  * Standalone: python tests/tools/test_content_analytics.py
"""

from __future__ import annotations

import asyncio
import os
import sys
import types
from pathlib import Path
from unittest.mock import AsyncMock, patch

AI_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if AI_SERVICE_DIR not in sys.path:
    sys.path.insert(0, AI_SERVICE_DIR)

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

try:
    import structlog
except ImportError:
    class _DummyLogger:
        def info(self, *a, **kw): pass
        def warning(self, *a, **kw): pass
        def error(self, *a, **kw): pass
        def bind(self, *a, **kw): return self

    _mod = types.ModuleType("structlog")
    _mod.get_logger = lambda *a, **kw: _DummyLogger()
    sys.modules["structlog"] = _mod

try:
    import agent_framework
except ImportError:
    _af_mod = types.ModuleType("agent_framework")

    class _DummyFunctionTool:
        def __init__(self, name="", description="", func=None, input_model=None, **kwargs):
            self.name = name
            self.description = description
            self.func = func
            self.input_model = input_model
            self.approval_mode = kwargs.get("approval_mode", "never_require")

    _af_mod.FunctionTool = _DummyFunctionTool
    _af_mod.FunctionInvocationContext = object
    sys.modules["agent_framework"] = _af_mod

try:
    import httpx
except ImportError:
    _httpx_mod = types.ModuleType("httpx")
    _httpx_mod.HTTPStatusError = Exception
    _httpx_mod.RequestError = Exception
    _httpx_mod.HTTPError = Exception
    _httpx_mod.AsyncClient = object
    sys.modules["httpx"] = _httpx_mod

try:
    import pydantic
except ImportError:
    _p_mod = types.ModuleType("pydantic")

    class _DummyBaseModel:
        def __init__(self, **kw):
            for k, v in self.__class__.__dict__.items():
                if not k.startswith("_") and not callable(v):
                    setattr(self, k, v)
            for k, v in kw.items():
                setattr(self, k, v)

    def _dummy_field(*args, **kwargs):
        if "default" in kwargs:
            return kwargs["default"]
        if "default_factory" in kwargs and callable(kwargs["default_factory"]):
            return kwargs["default_factory"]()
        return None

    _p_mod.BaseModel = _DummyBaseModel
    _p_mod.Field = _dummy_field
    _p_mod.model_validator = lambda *args, **kwargs: (lambda fn: fn)
    sys.modules["pydantic"] = _p_mod
    pydantic = _p_mod

try:
    import pydantic_settings
except ImportError:
    _ps_mod = types.ModuleType("pydantic_settings")
    _ps_mod.BaseSettings = getattr(pydantic, "BaseModel", object)
    _ps_mod.SettingsConfigDict = dict
    sys.modules["pydantic_settings"] = _ps_mod

from src.tools.app_cards import get_app_card
from src.tools.definitions.content_analytics import (
    ContentAnalyticsOverviewInput,
    ContentAutomationPerformanceInput,
    ContentPostDetailInput,
    ContentPublishingReadinessInput,
    ContentTopPostsInput,
    content_analytics_overview,
    content_automation_performance,
    content_post_detail,
    content_publishing_readiness,
    content_top_posts,
)


def _run(coro):
    return asyncio.run(coro)


def test_overview_requires_company_id():
    res = _run(content_analytics_overview(ContentAnalyticsOverviewInput(days=30, company_id="")))
    assert res["success"] is False
    assert "company_id" in res["error"]


def test_overview_clamps_days_and_unwraps_data():
    mock_client = types.SimpleNamespace(
        _request=AsyncMock(return_value={"success": True, "data": {"publishingOperations": {"total": 12}}})
    )
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=mock_client):
        res = _run(content_analytics_overview(ContentAnalyticsOverviewInput(days=999, company_id="comp_1")))
    assert res["success"] is True
    assert res["days"] == 90
    assert res["overview"]["publishingOperations"]["total"] == 12
    mock_client._request.assert_awaited_once_with(
        "GET",
        "/api/v1/social-publishing/analytics/overview",
        params={"companyId": "comp_1", "days": 90},
    )


def test_top_posts_filters_and_sorts():
    mock_client = types.SimpleNamespace(
        _request=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "totalFound": 2,
                    "posts": [{"platform": "INSTAGRAM", "externalId": "m1"}],
                    "bottomPosts": [{"platform": "INSTAGRAM", "externalId": "m2"}],
                    "platformStatus": {"INSTAGRAM": {"connected": True, "count": 2}},
                },
            }
        )
    )
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=mock_client):
        res = _run(
            content_top_posts(
                ContentTopPostsInput(days=14, platform="INSTAGRAM", sort_by="views", limit=5, company_id="comp_1")
            )
        )
    assert res["success"] is True
    assert res["totalFound"] == 2
    assert res["posts"][0]["externalId"] == "m1"
    mock_client._request.assert_awaited_once_with(
        "GET",
        "/api/v1/social-publishing/analytics/posts",
        params={"companyId": "comp_1", "days": 14, "platform": "INSTAGRAM", "sortBy": "views", "limit": 5},
    )


def test_post_detail_validates_inputs():
    res = _run(content_post_detail(ContentPostDetailInput(company_id="comp_1")))
    assert res["success"] is False


def test_post_detail_fetches_by_post_id():
    mock_client = types.SimpleNamespace(
        _request=AsyncMock(
            return_value={
                "success": True,
                "data": {
                    "post": {"id": "sp_1", "body": "عرض خاص"},
                    "targets": [{"platform": "FACEBOOK", "liveMetrics": {"likes": 50}}],
                },
            }
        )
    )
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=mock_client):
        res = _run(content_post_detail(ContentPostDetailInput(post_id="sp_1", company_id="comp_1")))
    assert res["success"] is True
    assert res["post"]["id"] == "sp_1"
    assert res["targets"][0]["liveMetrics"]["likes"] == 50


def test_automation_performance_handles_backend_error_safely():
    mock_client = types.SimpleNamespace(_request=AsyncMock(side_effect=RuntimeError("timeout")))
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=mock_client):
        res = _run(content_automation_performance(ContentAutomationPerformanceInput(days=7, company_id="comp_1")))
    assert res["success"] is False
    assert "timeout" in res["error"]


def test_publishing_readiness_fetches_readiness_and_targets():
    mock_client = types.SimpleNamespace(
        _request=AsyncMock(
            side_effect=[
                {"success": True, "data": {"FACEBOOK": {"ready": True}}},
                {"success": True, "data": [{"platform": "FACEBOOK", "targets": []}]},
            ]
        )
    )
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=mock_client):
        res = _run(content_publishing_readiness(ContentPublishingReadinessInput(company_id="comp_1")))
    assert res["success"] is True
    assert res["readiness"]["FACEBOOK"]["ready"] is True
    assert len(res["targets"]) == 1


def test_publishing_readiness_reaches_the_model_whole_with_hundreds_of_pages():
    """233 Facebook pages used to push YouTube out of what the agent could read."""
    from src.pipeline.stages.skills_pipeline import _compact_for_llm

    accounts = {
        "FACEBOOK": [f"Roze store {i}" for i in range(233)],
        "INSTAGRAM": [f"sola_{i}" for i in range(40)],
        "YOUTUBE": ["MaxP Social"],
        "WHATSAPP": ["swan"],
    }
    readiness = {
        "platforms": [
            {
                "platform": name,
                "requirements": [{"key": f"{name}_{i}", "label": "صلاحية النشر معتمدة", "met": True} for i in range(6)],
                "connected": len(names),
                "accounts": names,
            }
            for name, names in accounts.items()
        ]
    }
    targets = [
        {"platform": name, "targets": [{"ref": f"{i:015d}", "name": n, "detail": "connected"} for i, n in enumerate(names)]}
        for name, names in accounts.items()
    ]
    client = types.SimpleNamespace(_request=AsyncMock(side_effect=[{"data": readiness}, {"data": targets}]))
    with patch("src.tools.definitions.content_analytics.get_backend_client", return_value=client):
        res = _run(content_publishing_readiness(ContentPublishingReadinessInput(company_id="comp_1")))

    seen = _compact_for_llm(res, tool_name="content_publishing_readiness")
    assert "truncated" not in seen
    assert seen["readiness"]["platforms"] == readiness["platforms"]  # every platform, every account name
    facebook, _, youtube, _ = res["targets"]
    assert facebook["total"] == 233 and len(facebook["targets"]) == 20
    assert youtube == targets[2]


def test_social_publishing_app_card_and_role_configs():
    card = get_app_card("social-publishing")
    assert card is not None
    assert "/publishing/analytics" in card["screens"]

    roles_manifest = Path(AI_SERVICE_DIR, "src", "agents", "roles.manifest.yaml").read_text(encoding="utf-8")
    assert "CONTENT_ANALYST:" in roles_manifest

    role_tools = Path(AI_SERVICE_DIR, "src", "tools", "role_tools.yaml").read_text(encoding="utf-8")
    for tool_name in (
        "content_analytics_overview",
        "content_top_posts",
        "content_post_detail",
        "content_automation_performance",
        "content_publishing_readiness",
    ):
        assert tool_name in role_tools
    assert "CONTENT_ANALYST:" in role_tools


if __name__ == "__main__":
    tests = [
        test_overview_requires_company_id,
        test_overview_clamps_days_and_unwraps_data,
        test_top_posts_filters_and_sorts,
        test_post_detail_validates_inputs,
        test_post_detail_fetches_by_post_id,
        test_automation_performance_handles_backend_error_safely,
        test_publishing_readiness_fetches_readiness_and_targets,
        test_social_publishing_app_card_and_role_configs,
    ]
    print(f"\nRunning {len(tests)} tests for content analytics tools...\n")
    failed = 0
    for fn in tests:
        try:
            fn()
            print(f"  PASS  {fn.__name__}")
        except Exception as exc:
            print(f"  FAIL  {fn.__name__}: {exc}")
            failed += 1
    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    if failed:
        sys.exit(1)
