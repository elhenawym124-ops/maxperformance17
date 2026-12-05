from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.middleware import ServiceAuthMiddleware, TenantMiddleware
from src.db.models.conversation_review import ConversationReview
from src.db.session import get_session

AUTH_HEADERS = {
    "Authorization": "Bearer test-service-token",
    "X-Company-Id": "comp1",
}


class _FakeClient:
    def __init__(self, text: str):
        self._text = text

    async def generate(self, messages=None, tools=None, temperature=0.1):
        response = MagicMock()
        response.text = self._text
        return response


def _create_test_app(mock_session: AsyncMock) -> FastAPI:
    app = FastAPI(title="MaxP AI Service Test")

    from src.api.agent_review import router as agent_review_router

    app.add_middleware(ServiceAuthMiddleware)
    app.add_middleware(TenantMiddleware)
    app.include_router(agent_review_router)
    app.dependency_overrides[get_session] = lambda: mock_session
    return app


@pytest.fixture
def mock_session():
    session = AsyncMock(spec=AsyncSession)
    session.add = MagicMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.execute = AsyncMock()
    return session


@pytest.fixture
def client(mock_session):
    with TestClient(_create_test_app(mock_session)) as test_client:
        yield test_client


def _payload() -> dict:
    return {
        "order_id": "ord-1",
        "trigger": "message_sent",
        "activity_label": "رسالة نصية للعميل",
        "messages": [
            {"role": "customer", "text": "الطلب امتى يوصل؟"},
            {"role": "agent", "text": "هيوصلك بكرة بإذن الله"},
        ],
        "order_context": {"orderNumber": "1001", "status": "PENDING"},
    }


def test_re_evaluate_requires_auth(client):
    response = client.post("/agents/re-evaluate", json=_payload())
    assert response.status_code == 401


def test_re_evaluate_requires_company_header(client):
    response = client.post(
        "/agents/re-evaluate",
        json=_payload(),
        headers={"Authorization": "Bearer test-service-token"},
    )
    assert response.status_code == 401


def test_re_evaluate_rejects_missing_order_id(client):
    response = client.post(
        "/agents/re-evaluate",
        json={"trigger": "manual", "messages": []},
        headers=AUTH_HEADERS,
    )
    assert response.status_code == 422


def test_re_evaluate_returns_normalized_verdict(client, mock_session):
    verdict = {
        "score": 84.7,
        "verdict": "good",
        "summary": "محادثة واضحة وتقدّم جيد.",
        "issues": ["لم يذكر سعر الشحن"],
        "strengths": ["رد سريع ومهذب", ""],
        "next_action": {
            "kind": "message",
            "label": "أكد موعد التسليم",
            "draft_message": "بكرة الصبح إن شاء الله.",
        },
    }

    with (
        patch(
            "src.api.agent_review._resolve_review_client",
            new=AsyncMock(return_value=(_FakeClient(json.dumps(verdict)), "deepseek-flash")),
        ),
    ):
        response = client.post("/agents/re-evaluate", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    data = body["data"]
    assert data["score"] == 84
    assert data["verdict"] == "good"
    assert data["strengths"] == ["رد سريع ومهذب"]
    assert data["next_action"]["kind"] == "message"
    assert data["next_action"]["draft_message"] == "بكرة الصبح إن شاء الله."
    assert data["order_id"] == "ord-1"
    assert data["model_used"] == "deepseek-flash"

    assert mock_session.add.call_count == 1
    stored = mock_session.add.call_args.args[0]
    assert isinstance(stored, ConversationReview)
    assert stored.company_id == "comp1"
    assert stored.trigger == "message_sent"
    mock_session.commit.assert_awaited_once()


def test_re_evaluate_drops_draft_for_non_message_actions(client, mock_session):
    verdict = {
        "score": 60,
        "verdict": "needs_improvement",
        "summary": "الأيجنت وعد بخصم غير موجود.",
        "issues": ["وعد بخصم"],
        "strengths": [],
        "next_action": {
            "kind": "site_action",
            "label": "راجع الطلب قبل الرد",
            "draft_message": "نص لا يجب أن يظهر",
        },
    }

    with patch(
        "src.api.agent_review._resolve_review_client",
        new=AsyncMock(return_value=(_FakeClient(json.dumps(verdict)), "deepseek-flash")),
    ):
        response = client.post("/agents/re-evaluate", json=_payload(), headers=AUTH_HEADERS)

    data = response.json()["data"]
    assert data["next_action"]["kind"] == "site_action"
    assert data["next_action"]["draft_message"] == ""


def test_re_evaluate_without_review_model_is_soft_failure(client):
    with patch(
        "src.api.agent_review._resolve_review_client",
        new=AsyncMock(return_value=(None, "")),
    ):
        response = client.post("/agents/re-evaluate", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json() == {"success": False, "error": "NO_REVIEW_MODEL"}


def test_re_evaluate_unparseable_output_is_soft_failure(client):
    with patch(
        "src.api.agent_review._resolve_review_client",
        new=AsyncMock(return_value=(_FakeClient("not json at all"), "deepseek-flash")),
    ):
        response = client.post("/agents/re-evaluate", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json() == {"success": False, "error": "UNPARSEABLE_REVIEW"}


def test_list_re_evaluations_serializes_rows(client, mock_session):
    review = ConversationReview(
        company_id="comp1",
        order_id="ord-1",
        trigger="site_action",
        score=91,
        verdict="excellent",
        summary="تمام",
        issues=[],
        strengths=["وضوح"],
        next_action={"kind": "none", "label": "", "draft_message": ""},
    )
    review.id = "11111111-1111-1111-1111-111111111111"
    review.created_at = None

    result = MagicMock()
    result.scalars.return_value.all.return_value = [review]
    mock_session.execute.return_value = result

    response = client.get(
        "/agents/re-evaluate",
        params={"order_id": "ord-1"},
        headers=AUTH_HEADERS,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["data"][0]["score"] == 91
    assert body["data"][0]["order_id"] == "ord-1"
