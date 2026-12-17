from __future__ import annotations

from typing import Any

import pytest


@pytest.mark.asyncio
async def test_order_created_registered_in_handlers():
    """order.created must be wired to handle_order_created."""
    from src.workers import agent_worker

    assert "order.created" in agent_worker.TASK_HANDLERS
    assert agent_worker.TASK_HANDLERS["order.created"].__name__ == "handle_order_created"


@pytest.mark.asyncio
async def test_handle_order_created_skips_when_missing_fields(monkeypatch):
    """Missing company_id/order_number → skip, no agent resolution."""
    from src.workers import agent_worker

    resolved = []

    async def fake_resolve(company_id, session):
        resolved.append(company_id)
        return None, None

    monkeypatch.setattr(agent_worker, "_resolve_order_confirmation_agent", fake_resolve)

    await agent_worker.handle_order_created({"payload": {}})
    await agent_worker.handle_order_created({"payload": {"company_id": "comp1"}})
    assert resolved == []


@pytest.mark.asyncio
async def test_handle_order_created_runs_agent(monkeypatch):
    """With order_number + company_id, the resolved agent must process the task."""
    from src.workers import agent_worker

    processed: list[dict[str, Any]] = []

    class _FakeAgent:
        config = type("_C", (), {"id": "ag_1"})()

        async def process_task(self, task: dict[str, Any]) -> dict[str, Any]:
            processed.append(task)
            return {"result": {"reply": "تم التأكيد"}}

    class _MockSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

    async def fake_resolve(company_id, session):
        assert company_id == "comp1"
        return "ag_1", _FakeAgent()

    monkeypatch.setattr(agent_worker, "_resolve_order_confirmation_agent", fake_resolve)
    monkeypatch.setattr(agent_worker, "async_session", lambda: _MockSession())

    await agent_worker.handle_order_created({
        "payload": {
            "company_id": "comp1",
            "order_number": "ORD-1",
            "address_text": "مدينة نصر شارع 9",
            "governorate": "القاهرة",
            "customer_phone": "01012345678",
        }
    })

    assert len(processed) == 1
    task = processed[0]
    assert task["company_id"] == "comp1"
    assert task["channel"] == "whatsapp"
    assert "ORD-1" in task["description"]
    assert "search_area_by_text" in task["description"]


@pytest.mark.asyncio
async def test_handle_order_created_no_agent_skips(monkeypatch):
    """No resolvable agent → graceful skip."""
    from src.workers import agent_worker

    class _MockSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

    async def fake_resolve(company_id, session):
        return None, None

    monkeypatch.setattr(agent_worker, "_resolve_order_confirmation_agent", fake_resolve)
    monkeypatch.setattr(agent_worker, "async_session", lambda: _MockSession())

    await agent_worker.handle_order_created({
        "payload": {"company_id": "comp1", "order_number": "ORD-2"}
    })


@pytest.mark.asyncio
async def test_handle_order_created_closes_db_session_before_llm_task(monkeypatch):
    """DB session must be closed BEFORE agent.process_task runs to avoid PgBouncer disconnects."""
    from src.workers import agent_worker

    events: list[str] = []

    class _FakeAgent:
        config = type("_C", (), {"id": "ag_1"})()

        async def process_task(self, task: dict[str, Any]) -> dict[str, Any]:
            events.append("process_task")
            return {"result": {"reply": "تم"}}

    class _TrackingSession:
        async def __aenter__(self):
            events.append("session_enter")
            return self

        async def __aexit__(self, exc_type, exc, tb):
            events.append("session_exit")
            return False

    async def fake_resolve(company_id, session):
        events.append("resolve_agent")
        return "ag_1", _FakeAgent()

    monkeypatch.setattr(agent_worker, "_resolve_order_confirmation_agent", fake_resolve)
    monkeypatch.setattr(agent_worker, "async_session", lambda: _TrackingSession())

    await agent_worker.handle_order_created({
        "payload": {"company_id": "comp1", "order_number": "ORD-3"}
    })

    assert events[:4] == ["session_enter", "resolve_agent", "session_exit", "process_task"]


@pytest.mark.asyncio
async def test_resolve_order_confirmation_agent_skips_generic_wa_agent_missing_order_tools(monkeypatch):
    """Generic WhatsApp agents without search_area_by_text/order_update_details must not shadow order-confirmation template."""
    from types import SimpleNamespace
    from src.agents import base as base_mod
    from src.workers import agent_worker
    from src.workflows import orchestration_flow

    class _FakeRepo:
        def __init__(self, _session):
            pass

        async def list_active_agents(self, _company_id):
            return []

    generic_wa_agent = SimpleNamespace(
        config=SimpleNamespace(id="wa_sales_1", allowed_tools=["product_search", "order_lookup"])
    )
    template_oc_agent = SimpleNamespace(
        config=SimpleNamespace(
            id="oc_agent_1",
            allowed_tools=["search_area_by_text", "order_update_details", "whatsapp_send"],
        )
    )

    async def fake_resolve_channel(*args, **kwargs):
        return "wa_sales_1", generic_wa_agent, "db"

    async def fake_from_template(**kwargs):
        assert kwargs["template_slug"] == "order-confirmation-agent"
        return template_oc_agent

    monkeypatch.setattr(agent_worker, "AgentRepository", _FakeRepo)
    monkeypatch.setattr(orchestration_flow, "_resolve_channel_agent", fake_resolve_channel)
    monkeypatch.setattr(base_mod.BaseAgent, "from_template", staticmethod(fake_from_template))

    resolved_id, resolved_agent = await agent_worker._resolve_order_confirmation_agent("comp_x12345678", None)
    assert resolved_id == "oc_agent_1"
    assert resolved_agent is template_oc_agent


@pytest.mark.asyncio
async def test_escalate_to_human_forwards_user_id_and_request_context(monkeypatch):
    from src.tools.definitions import escalate_human

    captured: dict[str, Any] = {}

    class _FakeClient:
        async def flag_conversation_for_human(self, **kwargs):
            captured.update(kwargs)
            return {"flagged": True}

    monkeypatch.setattr(escalate_human, "get_backend_client", lambda: _FakeClient())

    res = await escalate_human.escalate_to_human(
        escalate_human.EscalateToHumanInput(
            target_role="human_store_manager",
            reason="مراجعة طلب ORD-100",
            customer_request="تأكيد منطقة الشحن",
            conversation_id="job-uuid-1",
            company_id="comp_1",
            user_id="cust_99",
        )
    )

    assert res["status"] == "success"
    assert captured["customer_id"] == "cust_99"
    assert captured["customer_request"] == "تأكيد منطقة الشحن"
    assert captured["target_role"] == "human_store_manager"
