"""Worker test: scheduled COMPETITOR monitoring delivers to merchant outbox and notifications."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.workers import agent_worker


class _Result:
    def __init__(self, rows=None):
        self._rows = rows or []

    def first(self):
        return self._rows[0] if self._rows else None

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None


class _FakeSession:
    def __init__(self):
        self.executed: list[tuple[str, dict]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def execute(self, stmt, params=None):
        self.executed.append((str(stmt), dict(params or {})))
        return _Result()

    async def commit(self):
        return None


class _FakeRepo:
    def __init__(self, session, db_agent):
        self._db_agent = db_agent

    async def get_agent(self, agent_id, company_id):
        return self._db_agent


class _FakeAgent:
    def __init__(self, process_task_mock):
        self.config = SimpleNamespace(id="agent_comp_1", model="deepseek-flash", budget={})
        self.process_task = process_task_mock


def _db_agent():
    return SimpleNamespace(
        template_slug="competitor-analysis",
        name="محلل المنافسين",
        role="COMPETITOR",
        model="deepseek-flash",
        # Saved before the daily tracking tools shipped, as on real agents.
        allowed_tools=["competitor.search", "competitor.read.store", "web.search"],
    )


@pytest.mark.asyncio
async def test_competitor_scheduled_task_delivers_outbox_and_notification():
    session = _FakeSession()
    process_task = AsyncMock(
        return_value={
            "status": "SUCCESS",
            "result": {"reply": "تم رصد تغيّر سعر باقة البرمجة عند المنافس من 1000 إلى 850 جنيه"},
        }
    )
    fake_agent = _FakeAgent(process_task)

    with (
        patch.object(agent_worker, "async_session", lambda: session),
        patch.object(agent_worker, "AgentRepository", lambda s: _FakeRepo(s, _db_agent())),
        patch.object(agent_worker, "_log_agent_run", AsyncMock()),
        patch("src.agents.base.BaseAgent.from_template", AsyncMock(return_value=fake_agent)) as from_template,
    ):
        await agent_worker.handle_scheduled_agent_task(
            {
                "id": "job_comp_1",
                "payload": {
                    "company_id": "c1",
                    "agent_id": "agent_comp_1",
                    "type": "COMPETITOR",
                    "schedule_id": "sched_comp_1",
                    "task_id": "task_comp_1",
                    "context": {},
                },
            }
        )

    offered = from_template.await_args.kwargs["overrides"]["allowed_tools"]
    assert {"competitor_check_page_changes", "competitor_auto_discover", "competitor_ad_library_search"} <= set(offered)

    process_task.assert_awaited_once()
    task_arg = process_task.await_args.args[0]
    assert "competitor_check_page_changes" in task_arg["current_message"]
    assert "competitor_ad_library_search" in task_arg["current_message"]
    assert task_arg["channel"] == "dashboard"

    outbox_calls = [
        (sql, params)
        for sql, params in session.executed
        if "ai_delivery_outbox" in sql and "COMPETITOR_MONITOR_REPORT" in sql
    ]
    assert len(outbox_calls) == 1
    assert outbox_calls[0][1]["key"].startswith("competitor_monitor:c1:sched_comp_1:")
    assert "850 جنيه" in outbox_calls[0][1]["payload"]

    notif_calls = [
        (sql, params)
        for sql, params in session.executed
        if "public.notifications" in sql and params["type"] == "COMPETITOR_PRICE_ALERT"
    ]
    assert len(notif_calls) == 1
    assert notif_calls[0][1]["cid"] == "c1"
    assert "850 جنيه" in notif_calls[0][1]["message"]
