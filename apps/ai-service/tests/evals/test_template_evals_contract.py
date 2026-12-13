"""Wave 3 contract tests: agent template hygiene, normalized CI eval runner & observability."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.evals.template_eval_runner import (
    NormalizedEvalCase,
    evaluate_reply,
    normalize_eval_file,
    validate_agent_templates_dir,
)
from src.observability.metrics import (
    HTTP_REQUESTS_TOTAL,
    LLM_TOKEN_USAGE,
    TOOL_CALLS_TOTAL,
    setup_metrics,
)

REPO_ROOT = Path(__file__).resolve().parents[4]
AGENTS_DIR = REPO_ROOT / "apps" / "backend" / "agents"


def test_all_agent_templates_and_evals_are_valid_without_bom():
    """All 42+ agent templates must parse cleanly as UTF-8 without BOM or typo keys."""
    errors, cases = validate_agent_templates_dir(AGENTS_DIR)
    assert errors == [], f"Template validation errors: {errors}"
    assert len(cases) >= 40, f"Expected normalized eval cases across templates, got {len(cases)}"


def test_normalize_eval_file_handles_all_four_schemas():
    list_cases = normalize_eval_file("a", [{"id": "c1", "input": "hello"}])
    assert len(list_cases) == 1 and list_cases[0].prompt == "hello"

    scenarios_cases = normalize_eval_file("b", {"scenarios": [{"name": "s1", "input": "hi", "expected_tool": "order_lookup"}]})
    assert scenarios_cases[0].expected_tools == ["order_lookup"]

    camel_cases = normalize_eval_file("c", {"evalScenarios": [{"id": "e1", "userMessage": "status?", "expectedTools": ["orders.get"], "forbiddenKeywords": ["error"]}]})
    assert camel_cases[0].prompt == "status?"
    assert camel_cases[0].expected_tools == ["orders.get"]
    assert camel_cases[0].forbidden == ["error"]

    tc_cases = normalize_eval_file("d", {"test_cases": [{"id": "t1", "prompt": "check stock", "expected_tools": ["inventory_list"]}]})
    assert tc_cases[0].prompt == "check stock"
    assert tc_cases[0].expected_tools == ["inventory_list"]


def test_evaluate_reply_deterministic_scoring():
    case = NormalizedEvalCase(
        agent_slug="sales-rep-v2-agent",
        case_id="bot-probe",
        name="bot_probe",
        prompt="انت بوت؟",
        expected_tools=["products.search"],
        must_contain=["معاك"],
        forbidden=["ذكاء اصطناعي", "بوت"],
    )
    ok = evaluate_reply(case, "أهلاً بيك أنا معاك من الفريق", called_tools=["products_search"])
    assert ok.passed is True
    assert ok.failures == []

    bad = evaluate_reply(case, "أنا بوت ذكاء اصطناعي", called_tools=[])
    assert bad.passed is False
    assert "missing_expected_tool:products.search" in bad.failures
    assert "missing_must_contain:معاك" in bad.failures
    assert "matched_forbidden:بوت" in bad.failures


def test_metrics_middleware_uses_route_template_not_raw_ids():
    """Prometheus endpoint label must use '/items/{item_id}' to avoid cardinality explosion."""
    app = FastAPI()
    setup_metrics(app)

    @app.get("/items/{item_id}")
    async def get_item(item_id: str):
        return {"id": item_id}

    client = TestClient(app)
    r1 = client.get("/items/11111111-aaaa-bbbb-cccc-123456789001")
    r2 = client.get("/items/22222222-aaaa-bbbb-cccc-123456789002")
    assert r1.status_code == 200
    assert r2.status_code == 200

    metrics_resp = client.get("/metrics")
    assert metrics_resp.status_code == 200
    body = metrics_resp.text
    assert 'endpoint="/items/{item_id}"' in body
    assert "11111111-aaaa-bbbb-cccc-123456789001" not in body


def test_llm_token_usage_and_tool_metrics_labels_match_definitions():
    """Verify exact Prometheus label names ('type' for LLM_TOKEN_USAGE, 'tool_name'/'status' for TOOL_CALLS_TOTAL)."""
    LLM_TOKEN_USAGE.labels(provider="DEEPSEEK", model="deepseek-chat", type="input").inc(10)
    LLM_TOKEN_USAGE.labels(provider="DEEPSEEK", model="deepseek-chat", type="output").inc(5)
    TOOL_CALLS_TOTAL.labels(tool_name="products_search", status="success").inc()
