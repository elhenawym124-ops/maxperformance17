from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.middleware import ServiceAuthMiddleware, TenantMiddleware
from src.db.session import get_session

AUTH_HEADERS = {
    "Authorization": "Bearer test-service-token",
    "X-Company-Id": "comp1",
}


def _create_test_app(mock_session: AsyncMock) -> FastAPI:
    app = FastAPI(title="MaxP AI Service Test")

    from src.api.agent_command import router as agent_command_router

    app.add_middleware(ServiceAuthMiddleware)
    app.add_middleware(TenantMiddleware)
    app.include_router(agent_command_router)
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


def _payload(message: str = "العميل خلص، سجّل الأوردر") -> dict:
    return {
        "conversation_id": "conv-1",
        "message": message,
    }


def test_command_requires_auth(client):
    response = client.post("/agents/command", json=_payload())
    assert response.status_code == 401


def test_command_requires_company_header(client):
    response = client.post(
        "/agents/command",
        json=_payload(),
        headers={"Authorization": "Bearer test-service-token"},
    )
    assert response.status_code == 401


def test_command_rejects_too_short_message(client):
    response = client.post("/agents/command", json=_payload("x"), headers=AUTH_HEADERS)
    assert response.status_code == 422


def test_command_returns_ok_without_approval(client):
    outcome = {
        "reply": "تمام، سجلت الأوردر.",
        "tool_results": [{"tool": "order_create_draft", "status": "success", "success": True}],
    }
    with (
        patch("src.api.agent_command.AgentRepository") as repo_cls,
        patch("src.api.agent_command._run_orchestration", new=AsyncMock(return_value=outcome)) as run,
    ):
        repo_cls.return_value.list_active_agents = AsyncMock(return_value=[])
        response = client.post("/agents/command", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["status"] == "ok"
    assert body["reply"] == "تمام، سجلت الأوردر."
    assert body["tool_calls"][0]["tool"] == "order_create_draft"

    kwargs = run.await_args.kwargs
    assert kwargs["conversation_id"] == "conv-1"
    assert kwargs["is_merchant"] is True
    assert kwargs["thread_id"].startswith("command:conv-1:")


def test_command_prefers_order_capable_agent(client):
    outcome = {"reply": "تحت أمرك.", "tool_results": []}
    order_agent = MagicMock()
    order_agent.id = "agent-order"
    order_agent.role = "ORDER"

    with (
        patch("src.api.agent_command.AgentRepository") as repo_cls,
        patch("src.api.agent_command._run_orchestration", new=AsyncMock(return_value=outcome)) as run,
    ):
        repo_cls.return_value.list_active_agents = AsyncMock(return_value=[order_agent])
        response = client.post("/agents/command", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    assert response.json()["agent_id"] == "agent-order"
    assert run.await_args.kwargs["agent_id"] == "agent-order"


def test_command_creates_approval_draft_for_write_tools(client, mock_session):
    outcome = {
        "reply": "جهزت المسودة، محتاجة اعتمادك.",
        "tool_results": [
            {
                "tool": "order_create_draft",
                "status": "awaiting_approval",
                "action_type": "order_create_draft",
                "action_args": {"items": []},
            }
        ],
    }
    approval = AsyncMock()
    approval.request_approval = AsyncMock(return_value={"draft_id": "draft-9"})

    with (
        patch("src.api.agent_command.AgentRepository") as repo_cls,
        patch("src.api.agent_command.ApprovalService", return_value=approval),
        patch("src.api.agent_command._run_orchestration", new=AsyncMock(return_value=outcome)),
    ):
        repo_cls.return_value.list_active_agents = AsyncMock(return_value=[])
        response = client.post("/agents/command", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "awaiting_approval"
    assert body["draft_id"] == "draft-9"
    assert body["action_type"] == "order_create_draft"
    approval.request_approval.assert_awaited_once()


def test_command_fails_soft_when_orchestration_raises(client):
    with (
        patch("src.api.agent_command.AgentRepository") as repo_cls,
        patch(
            "src.api.agent_command._run_orchestration",
            new=AsyncMock(side_effect=RuntimeError("no provider")),
        ),
    ):
        repo_cls.return_value.list_active_agents = AsyncMock(return_value=[])
        response = client.post("/agents/command", json=_payload(), headers=AUTH_HEADERS)

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is False
    assert body["error"] == "COMMAND_FAILED"
