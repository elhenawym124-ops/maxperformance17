from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.chat import SAFE_FALLBACK_REPLY
from src.config import get_settings
from src.db.session import get_session


def _create_test_app(mock_session: AsyncMock) -> FastAPI:
    """Create app with init_db/close_db mocked and get_session overridden."""
    settings = get_settings()

    app = FastAPI(title="MaxP AI Service Test", version=settings.version)

    from src.api.chat import router as chat_router
    from src.api.health import router as health_router
    from src.api.middleware import ServiceAuthMiddleware, TenantMiddleware

    if settings.cors_origins:
        from fastapi.middleware.cors import CORSMiddleware

        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    app.add_middleware(ServiceAuthMiddleware)
    app.add_middleware(TenantMiddleware)
    app.include_router(health_router)
    app.include_router(chat_router)
    app.dependency_overrides[get_session] = lambda: mock_session

    @app.get("/")
    async def root() -> dict[str, str]:
        return {"service": settings.app_name, "version": settings.version, "status": "running"}

    return app


@pytest.fixture
def mock_session():
    session = AsyncMock(spec=AsyncSession)
    session.execute = AsyncMock()
    session.commit = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    session.close = AsyncMock()
    return session


@pytest.fixture
def app(mock_session):
    return _create_test_app(mock_session)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


def test_chat_missing_company_id(client):
    resp = client.post(
        "/chat",
        json={"message": "hi"},
        headers={"Authorization": "Bearer test-service-token"},
    )
    assert resp.status_code == 401


def test_chat_missing_auth(client):
    resp = client.post(
        "/chat",
        json={"message": "hi"},
        headers={
            "X-Company-Id": "comp1",
            "X-Customer-Id": "cust1",
        },
    )
    assert resp.status_code == 401


def test_chat_valid_request(client, mock_session):
    # No thread row exists: every lookup path must resolve to None. Note
    # result.scalars() is itself called, so first must sit on its return value —
    # a truthy MagicMock would leak a non-UUID thread.id into the response.
    exec_result = MagicMock(scalar_one_or_none=MagicMock(return_value=None))
    exec_result.scalars.return_value.first.return_value = None
    mock_session.execute.return_value = exec_result

    import src.api.chat as chat_module

    original = chat_module.run_orchestration
    chat_module.run_orchestration = AsyncMock(
        return_value={
            "reply": "مرحباً! كيف يمكنني مساعدتك؟",
            "thread_id": "comp1:cust1:chat",
        }
    )

    try:
        resp = client.post(
            "/chat",
            json={"message": "مرحبا"},
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["reply"] == "مرحباً! كيف يمكنني مساعدتك؟"
    uuid.UUID(data["thread_id"])


def test_chat_passes_original_thread_id_as_conversation_id(client, mock_session):
    conversation_id = "cmqodplse007dju4hdnz1shav"
    # Same as above: the handler creates a real (deterministic uuid5) thread.
    exec_result = MagicMock(scalar_one_or_none=MagicMock(return_value=None))
    exec_result.scalars.return_value.first.return_value = None
    mock_session.execute.return_value = exec_result

    import src.api.chat as chat_module

    original = chat_module.run_orchestration
    run_mock = AsyncMock(
        return_value={
            "reply": "تمام، هراجع مصاريف الشحن.",
            "thread_id": "internal-thread",
        }
    )
    chat_module.run_orchestration = run_mock

    try:
        resp = client.post(
            "/chat",
            json={
                "message": "لقيت ايه ؟",
                "thread_id": conversation_id,
                "channel": "WHATSAPP",
            },
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original

    assert resp.status_code == 200
    assert run_mock.await_args.kwargs["conversation_id"] == conversation_id
    assert run_mock.await_args.kwargs["channel"] == "WHATSAPP"
    uuid.UUID(run_mock.await_args.kwargs["thread_id"])


@pytest.mark.parametrize(("dry_run", "rows"), [(True, 0), (False, 1)])
def test_a_draft_for_the_merchant_opens_no_thread(client, mock_session, monkeypatch, dry_run, rows):
    found = MagicMock(scalar_one_or_none=MagicMock(return_value=None))
    found.scalars.return_value.first.return_value = None
    mock_session.execute.return_value = found
    run = AsyncMock(return_value={"reply": "أهلًا بحضرتك.", "agent_id": "a1"})
    monkeypatch.setattr("src.api.chat.run_orchestration", run)

    resp = client.post(
        "/chat",
        json={"message": "السلام عليكم", "thread_id": "conv_1", "channel": "WHATSAPP", "dry_run": dry_run},
        headers={"X-Company-Id": "comp1", "X-Customer-Id": "cust1", "Authorization": "Bearer test-service-token"},
    )

    assert resp.json()["reply"] == "أهلًا بحضرتك."
    assert run.await_args.kwargs["dry_run"] is dry_run
    assert mock_session.add.call_count == rows


def test_chat_strips_internal_thought_markers(client, mock_session):
    mock_session.execute.return_value = MagicMock(
        scalar_one_or_none=MagicMock(return_value=None)
    )

    import src.api.chat as chat_module

    original = chat_module.run_orchestration
    chat_module.run_orchestration = AsyncMock(
        return_value={
            "reply": "<thought>internal reasoning must not leak</thought>\nخدمة الذكاء الصناعي تعمل.",
            "thread_id": "comp1:cust1:chat",
        }
    )

    try:
        resp = client.post(
            "/chat",
            json={"message": "اختبار"},
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["reply"] == "خدمة الذكاء الصناعي تعمل."
    assert "<thought>" not in data["reply"]


def test_chat_uses_safe_reply_for_unclosed_thought_marker(client, mock_session):
    mock_session.execute.return_value = MagicMock(
        scalar_one_or_none=MagicMock(return_value=None)
    )

    import src.api.chat as chat_module

    original = chat_module.run_orchestration
    chat_module.run_orchestration = AsyncMock(
        return_value={
            "reply": "<thought>internal reasoning without a closing tag",
            "thread_id": "comp1:cust1:chat",
        }
    )

    try:
        resp = client.post(
            "/chat",
            json={"message": "اختبار"},
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["reply"] == SAFE_FALLBACK_REPLY
    assert "thought" not in data["reply"].lower()


def test_chat_error_handling(client, mock_session):
    mock_session.execute.return_value = MagicMock(
        scalar_one_or_none=MagicMock(return_value=None)
    )

    import src.api.chat as chat_module

    original = chat_module.run_orchestration
    chat_module.run_orchestration = AsyncMock(side_effect=Exception("API failure"))

    try:
        resp = client.post(
            "/chat",
            json={"message": "مرحبا"},
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original

    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "escalated"
    assert data["reply"] is None


def test_chat_passes_sdk_approval_id_to_draft(client, mock_session):
    mock_session.execute.return_value = MagicMock(
        scalar_one_or_none=MagicMock(return_value=None)
    )

    import src.api.chat as chat_module

    original_run = chat_module.run_orchestration
    original_service = chat_module.ApprovalService
    chat_module.run_orchestration = AsyncMock(
        return_value={
            "reply": "approval needed",
            "thread_id": "comp1:cust1:chat",
            "tool_results": [
                {
                    "status": "awaiting_approval",
                    "action_type": "discount_create",
                    "action_args": {"product_id": "prod_1"},
                    "company_id": "comp1",
                    "sdk_approval_id": "call-1",
                }
            ],
        }
    )
    service_mock = MagicMock()
    service_mock.request_approval = AsyncMock(return_value={"draft_id": "draft_123", "status": "pending"})
    chat_module.ApprovalService = MagicMock(return_value=service_mock)

    try:
        resp = client.post(
            "/chat",
            json={"message": "discount"},
            headers={
                "X-Company-Id": "comp1",
                "X-Customer-Id": "cust1",
                "Authorization": "Bearer test-service-token",
            },
        )
    finally:
        chat_module.run_orchestration = original_run
        chat_module.ApprovalService = original_service

    assert resp.status_code == 200
    assert resp.json()["status"] == "awaiting_approval"
    assert service_mock.request_approval.await_args.kwargs["sdk_approval_id"] == "call-1"


@pytest.mark.asyncio
async def test_thread_turn_lock_serializes_same_thread_and_allows_parallel_threads():
    import asyncio
    from src.api.chat import _local_thread_locks, _thread_turn_lock

    active_same = 0
    max_same = 0
    order: list[str] = []

    async def run_turn(label: str, delay: float) -> None:
        nonlocal active_same, max_same
        async with _thread_turn_lock("comp1", "thread-same"):
            active_same += 1
            max_same = max(max_same, active_same)
            order.append(f"start:{label}")
            await asyncio.sleep(delay)
            order.append(f"end:{label}")
            active_same -= 1

    await asyncio.gather(run_turn("first", 0.05), run_turn("second", 0.01))

    assert max_same == 1
    assert order == ["start:first", "end:first", "start:second", "end:second"]
    assert "chat_turn:comp1:thread-same" not in _local_thread_locks

    # Different threads must still run concurrently
    active_diff = 0
    max_diff = 0

    async def run_other(tid: str) -> None:
        nonlocal active_diff, max_diff
        async with _thread_turn_lock("comp1", tid):
            active_diff += 1
            max_diff = max(max_diff, active_diff)
            await asyncio.sleep(0.04)
            active_diff -= 1

    await asyncio.gather(run_other("thread-a"), run_other("thread-b"))
    assert max_diff == 2


@pytest.mark.asyncio
async def test_thread_turn_lock_releases_redis_lock_on_cancellation(monkeypatch):
    import asyncio
    import src.api.chat as chat_module

    released: list[tuple[str, str]] = []
    entered = asyncio.Event()

    class FakeRedis:
        available = True

        async def acquire_token_lock(self, key: str, token: str, ttl: int = 90) -> bool:
            return True

        async def release_token_lock(self, key: str, token: str) -> None:
            await asyncio.sleep(0.01)
            released.append((key, token))

    monkeypatch.setattr(chat_module, "redis_client", FakeRedis())

    async def worker() -> None:
        async with chat_module._thread_turn_lock("comp1", "thread-cancel"):
            entered.set()
            await asyncio.sleep(10)

    task = asyncio.create_task(worker())
    await entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert len(released) == 1
    assert released[0][0] == "chat_turn:comp1:thread-cancel"
    assert "chat_turn:comp1:thread-cancel" not in chat_module._local_thread_locks




@pytest.mark.parametrize(("memory", "status"), [({"publicComment": {"post": "x"}}, "escalated"), (None, "ok")])
def test_the_pause_notice_is_never_a_public_reply(client, monkeypatch, memory, status):
    """A chat may hear that the agent is paused; a comment under a post goes to staff instead."""
    import src.api.chat as chat_module

    monkeypatch.setattr(
        chat_module,
        "run_orchestration",
        AsyncMock(return_value={"paused": True, "reply": "", "reply_hint": "internal reason", "tool_results": []}),
    )
    response = client.post(
        "/chat",
        json={"message": "بكام؟", "channel": "FACEBOOK", "memory_context": memory},
        headers={"Authorization": "Bearer test-service-token", "X-Company-Id": "comp1", "X-Customer-Id": "cust1"},
    )
    body = response.json()
    assert body["status"] == status
    assert bool(body["reply"]) is (status == "ok")
    if status == "escalated":
        assert body["escalation"] == {"reason": "agent_paused"}
