"""Worker test: scheduled COMPETITOR monitoring delivers to merchant outbox and notifications."""
from __future__ import annotations

import json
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
        self.config = SimpleNamespace(id="agent_comp_1", model="deepseek-flash", budget={}, approval_mode="open")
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
        patch("src.services.competitor_price_cards.issue_price_cards", AsyncMock(return_value=("", 0))),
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
    assert "url" not in json.loads(notif_calls[0][1]["data"])


async def _daily_run(cards, *, status="SUCCESS", tools=()):
    """One daily run of an agent set to "open". Returns its config as the model ran, the cards call and the writes."""
    session = _FakeSession()
    seen = {}

    async def process_task(task):
        seen.update(mode=agent.config.approval_mode, message=task["current_message"])
        return {"status": status, "result": {"reply": "التقرير", "tools": list(tools)}}

    agent = _FakeAgent(process_task)
    with (
        patch.object(agent_worker, "async_session", lambda: session),
        patch.object(agent_worker, "AgentRepository", lambda s: _FakeRepo(s, _db_agent())),
        patch.object(agent_worker, "_log_agent_run", AsyncMock()),
        patch("src.agents.base.BaseAgent.from_template", AsyncMock(return_value=agent)),
        patch("src.services.competitor_price_cards.issue_price_cards", cards),
    ):
        await agent_worker.handle_scheduled_agent_task({"id": "job", "payload": {
            "company_id": "c1", "agent_id": "agent_comp_1", "type": "COMPETITOR", "schedule_id": "s1", "task_id": "t1",
            "context": {"instruction": "راقب المنافسين كل يوم"},
        }})
    notes = [params for sql, params in session.executed if "public.notifications" in sql]
    return seen, notes


@pytest.mark.asyncio
async def test_the_daily_run_never_saves_unattended_and_links_its_cards():
    request = {"tool": "competitor_save", "status": "awaiting_approval", "action_args": {"name": "Rival"}}
    cards = AsyncMock(return_value=("## كروت مستنية موافقتك (2)\n\n", 2))
    seen, notes = await _daily_run(cards, tools=[request])
    assert seen["mode"] == "approval"
    assert seen["message"].startswith("راقب المنافسين كل يوم") and "competitor_save" in seen["message"]
    assert cards.await_args.args[:3] == ("c1", "agent_comp_1", [request])
    assert cards.await_args.args[3].tzinfo is not None
    assert notes[0]["message"].startswith("## كروت مستنية موافقتك (2)") and notes[0]["message"].endswith("التقرير")
    assert json.loads(notes[0]["data"])["url"] == "/admin/agent-approvals?switchCompany=c1"


@pytest.mark.asyncio
async def test_cards_are_announced_even_when_the_agent_itself_failed():
    _, notes = await _daily_run(AsyncMock(return_value=("## كروت مستنية موافقتك (1)\n\n", 1)), status="FAILED")
    assert len(notes) == 1
    _, notes = await _daily_run(AsyncMock(return_value=("", 0)), status="FAILED")
    assert notes == []


@pytest.mark.asyncio
async def test_a_cards_failure_is_told_and_does_not_lose_the_report():
    _, notes = await _daily_run(AsyncMock(side_effect=RuntimeError("db down")))
    assert "تعذر تجهيز كروت الموافقة" in notes[0]["message"] and "التقرير" in notes[0]["message"]
    assert "url" not in json.loads(notes[0]["data"])
