"""The trust-policy question to the backend: anything but a clear yes means the action waits."""

from __future__ import annotations

import importlib

import httpx
import pytest


@pytest.fixture
def evaluate(monkeypatch):
    """The real function: the shared fixture replaces it with a "no" for every other test."""
    import src.pipeline.trust_policy as trust_policy

    monkeypatch.undo()
    return importlib.reload(trust_policy).evaluate_trust_policy


def _backend(monkeypatch, handler):
    seen: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(respond), **kw))
    return seen


@pytest.fixture
def only_in_env_file(monkeypatch, tmp_path):
    """The server as it is: address and token stand in the .env file, not in the process environment."""
    from src.config import get_settings

    for name in ("MAXP_API_URL", "MAXP_SERVICE_TOKEN", "AI_SERVICE_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text("MAXP_API_URL=https://backend.example/\nMAXP_SERVICE_TOKEN=from-the-file\n", encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


async def _ask(evaluate, **over):
    return await evaluate(
        **{"company_id": "comp1", "action_type": "discount_create", "action_args": {"discount_percent": 10}, "agent_id": "agent_1", **over}
    )


@pytest.mark.asyncio
async def test_returns_the_policy_and_sends_the_agent(evaluate, monkeypatch):
    seen = _backend(monkeypatch, lambda request: httpx.Response(200, json={"success": True, "allowed": True, "policyId": "pol_9"}))

    assert await _ask(evaluate) == "pol_9"

    request = seen[0]
    assert request.url.path == "/api/v1/agent/approvals/internal/evaluate"
    assert request.headers["x-company-id"] == "comp1"
    assert request.headers["authorization"].startswith("Bearer ")
    assert request.read() == b'{"actionType":"discount_create","actionArgs":{"discount_percent":10},"agentId":"agent_1"}'


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, json={"success": True, "allowed": False}),
        httpx.Response(200, json={"success": True, "allowed": "yes", "policyId": "pol_9"}),
        httpx.Response(200, json={"success": True, "allowed": True}),
        httpx.Response(200, json=["allowed"]),
        httpx.Response(403, json={"allowed": True, "policyId": "pol_9"}),
        httpx.Response(500, text="boom"),
    ],
)
async def test_anything_but_a_clear_yes_means_wait(evaluate, monkeypatch, response):
    _backend(monkeypatch, lambda request: response)

    assert await _ask(evaluate) is None


@pytest.mark.asyncio
async def test_a_dead_backend_means_wait(evaluate, monkeypatch):
    def refuse(request):
        raise httpx.ConnectError("refused")

    _backend(monkeypatch, refuse)

    assert await _ask(evaluate) is None


@pytest.mark.asyncio
async def test_address_and_token_from_the_env_file_are_enough(evaluate, only_in_env_file, monkeypatch):
    """Read with os.getenv they were missing on the server, so every saved policy was silently ignored."""
    seen = _backend(monkeypatch, lambda request: httpx.Response(200, json={"success": True, "allowed": True, "policyId": "pol_9"}))

    assert await _ask(evaluate) == "pol_9"
    assert str(seen[0].url) == "https://backend.example/api/v1/agent/approvals/internal/evaluate"
    assert seen[0].headers["authorization"] == "Bearer from-the-file"


@pytest.mark.asyncio
async def test_no_address_or_token_never_calls_out(evaluate, monkeypatch):
    from types import SimpleNamespace

    import src.pipeline.trust_policy as trust_policy

    seen = _backend(monkeypatch, lambda request: httpx.Response(200, json={"allowed": True, "policyId": "pol_9"}))
    monkeypatch.setattr(trust_policy, "get_settings", lambda: SimpleNamespace(maxp_api_url="http://x", maxp_service_token=""))

    assert await _ask(evaluate) is None
    assert seen == []


@pytest.mark.asyncio
async def test_a_new_draft_tells_the_backend_which_agent_asked(only_in_env_file, monkeypatch):
    """Without the agent, a trust policy saved for one agent never matches at the backend."""
    import asyncio
    import json

    from src.workflows.approval import _fire_created_notification

    seen = _backend(monkeypatch, lambda request: httpx.Response(200, json={"success": True}))

    _fire_created_notification(
        draft_id="d1",
        action_type="discount_create",
        action_args={"discount_percent": 10},
        company_id="comp1",
        thread_id="t1",
        expires_at="2027-01-01T00:00:00+00:00",
        agent_id="agent_1",
    )
    for _ in range(50):
        if seen:
            break
        await asyncio.sleep(0.01)

    assert seen[0].url.path == "/api/v1/agent/approvals/internal/notify"
    assert seen[0].headers["authorization"] == "Bearer from-the-file"
    assert json.loads(seen[0].read())["agentId"] == "agent_1"


@pytest.mark.asyncio
async def test_forwards_actor_and_channel_context_when_provided(evaluate, monkeypatch):
    import json

    seen = _backend(monkeypatch, lambda request: httpx.Response(200, json={"success": True, "allowed": True, "policyId": "pol_full"}))

    assert (
        await _ask(
            evaluate,
            action_type="report_platform_request",
            action_args={"title": "طلب جديد"},
            actor_user_id="user_owner_1",
            actor_role="OWNER",
            channel_type="owner_studio",
        )
        == "pol_full"
    )
    body = json.loads(seen[0].read())
    assert body["actorUserId"] == "user_owner_1"
    assert body["actorRole"] == "OWNER"
    assert body["channelType"] == "owner_studio"
