"""Worker test: scheduled MEDIA_BUYER review runs with a real prompt and writes the merchant outbox."""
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
        self.config = SimpleNamespace(id="agent_mb_1", model="deepseek-flash")
        self.process_task = process_task_mock


def _db_agent():
    return SimpleNamespace(
        template_slug="facebook-media-buyer-agent",
        name="عباس",
        role="MEDIA_BUYER",
        model="deepseek-flash",
        allowed_tools=["facebook_ad_get_decision", "orders_campaign_attribution_report"],
    )


@pytest.mark.asyncio
async def test_media_buyer_scheduled_task_uses_instruction_and_delivers_outbox():
    session = _FakeSession()
    process_task = AsyncMock(
        return_value={
            "status": "SUCCESS",
            "result": {"reply": "أفضل حملة: حملة كوتشي (ROAS حقيقي 4x) — القرار: SCALE"},
        }
    )
    fake_agent = _FakeAgent(process_task)

    with (
        patch.object(agent_worker, "async_session", lambda: session),
        patch.object(agent_worker, "AgentRepository", lambda s: _FakeRepo(s, _db_agent())),
        patch.object(agent_worker, "_log_agent_run", AsyncMock()),
        patch("src.agents.base.BaseAgent.from_template", AsyncMock(return_value=fake_agent)),
    ):
        await agent_worker.handle_scheduled_agent_task(
            {
                "id": "job_1",
                "payload": {
                    "company_id": "c1",
                    "agent_id": "agent_mb_1",
                    "type": "MEDIA_BUYER",
                    "schedule_id": "sched_1",
                    "task_id": "task_1",
                    "context": {
                        "instruction": "راجع حملات الأسبوع وقارنها بالشهر اللي فات",
                        "channel": "dashboard",
                    },
                },
            }
        )

    process_task.assert_awaited_once()
    task_arg = process_task.await_args.args[0]
    assert task_arg["current_message"] == "راجع حملات الأسبوع وقارنها بالشهر اللي فات"
    assert task_arg["description"] == task_arg["current_message"]
    assert task_arg["channel"] == "dashboard"

    outbox_calls = [
        (sql, params)
        for sql, params in session.executed
        if "ai_delivery_outbox" in sql and "MEDIA_BUYER_REVIEW" in sql
    ]
    assert len(outbox_calls) == 1
    _sql, params = outbox_calls[0]
    assert params["cid"] == "c1"
    assert params["key"].startswith("media_buyer_review:c1:sched_1:")
    assert "ROAS حقيقي" in params["payload"]

    # The merchant gets a notification that opens the report as a conversation in the ads page chat.
    def _written(table):
        return [p for sql, p in session.executed if f"INSERT INTO public.{table} " in sql]

    (notification,) = _written("notifications")
    (chat,) = _written("facebook_ads_ai_chat_sessions")
    (message,) = _written("facebook_ads_ai_chat_messages")
    assert notification["type"] == "MEDIA_BUYER_REVIEW"
    assert notification["cid"] == chat["cid"] == "c1"
    assert "ROAS حقيقي" in notification["message"]
    assert message == {"id": message["id"], "chat_id": chat["chat_id"], "report": params["payload"]}
    url = json.loads(notification["data"])["url"]
    assert url.startswith(f"/advertising/facebook-ads?copilot={chat['chat_id']}&at=")
    assert url.endswith("&switchCompany=c1")

    schedule_updates = [p for sql, p in session.executed if 'UPDATE ai_agent_schedules' in sql and p.get("status") == "SUCCESS"]
    assert len(schedule_updates) == 1
    assert schedule_updates[0]["sid"] == "sched_1"


@pytest.mark.asyncio
async def test_media_buyer_scheduled_task_falls_back_to_default_review_prompt():
    session = _FakeSession()
    process_task = AsyncMock(
        return_value={"status": "SUCCESS", "result": {"reply": "تقرير المراجعة"}}
    )
    fake_agent = _FakeAgent(process_task)

    with (
        patch.object(agent_worker, "async_session", lambda: session),
        patch.object(agent_worker, "AgentRepository", lambda s: _FakeRepo(s, _db_agent())),
        patch.object(agent_worker, "_log_agent_run", AsyncMock()),
        patch("src.agents.base.BaseAgent.from_template", AsyncMock(return_value=fake_agent)),
    ):
        await agent_worker.handle_scheduled_agent_task(
            {
                "id": "job_2",
                "payload": {
                    "company_id": "c1",
                    "agent_id": "agent_mb_1",
                    "type": "MEDIA_BUYER",
                    "schedule_id": "sched_2",
                    "task_id": "task_2",
                    "context": {},
                },
            }
        )

    task_arg = process_task.await_args.args[0]
    assert "facebook_ad.get_decision" in task_arg["current_message"]
    assert "orders.campaign_attribution_report" in task_arg["current_message"]
    assert "real_roas" in task_arg["current_message"]
    assert task_arg["channel"] == "dashboard"

    outbox_calls = [p for sql, p in session.executed if "MEDIA_BUYER_REVIEW" in sql]
    assert len(outbox_calls) == 1
    assert outbox_calls[0]["payload"] == "تقرير المراجعة"


@pytest.mark.asyncio
async def test_media_buyer_meta_updates_scheduled_task_delivers_outbox_and_notification():
    session = _FakeSession()
    process_task = AsyncMock(
        return_value={"status": "SUCCESS", "result": {"reply": "تحديثات ميتا الرسمية: تحديث Advantage+ والمصدر developers.facebook.com"}}
    )
    fake_agent = _FakeAgent(process_task)

    with (
        patch.object(agent_worker, "async_session", lambda: session),
        patch.object(agent_worker, "AgentRepository", lambda s: _FakeRepo(s, _db_agent())),
        patch.object(agent_worker, "_log_agent_run", AsyncMock()),
        patch("src.agents.base.BaseAgent.from_template", AsyncMock(return_value=fake_agent)) as from_tpl_mock,
    ):
        await agent_worker.handle_scheduled_agent_task(
            {
                "id": "job_meta_1",
                "payload": {
                    "company_id": "c1",
                    "agent_id": "agent_mb_1",
                    "type": "MEDIA_BUYER_META_UPDATES",
                    "schedule_id": "mb_meta_1",
                    "task_id": "task_meta_1",
                    "context": {},
                },
            }
        )

    merged_overrides = from_tpl_mock.await_args.kwargs["overrides"]
    assert "web_search" in merged_overrides["allowed_tools"]
    assert "web_fetch" in merged_overrides["allowed_tools"]

    task_arg = process_task.await_args.args[0]
    assert "developers.facebook.com" in task_arg["current_message"]
    assert "web_search" in task_arg["current_message"]
    assert task_arg["channel"] == "dashboard"

    outbox_calls = [p for sql, p in session.executed if "MEDIA_BUYER_META_UPDATES" in sql and "ai_delivery_outbox" in sql]
    assert len(outbox_calls) == 1
    assert outbox_calls[0]["key"].startswith("media_buyer_meta_updates:c1:mb_meta_1:")

    notifications = [p for sql, p in session.executed if "INSERT INTO public.notifications " in sql]
    assert len(notifications) == 1
    assert notifications[0]["type"] == "MEDIA_BUYER_META_UPDATES"
    assert notifications[0]["title"] == "ملخص تحديثات Meta الرسمية"
    assert "mb_meta_updates_c1" in json.loads(notifications[0]["data"])["url"]


def test_scheduler_worker_weekly_next_run_computation_and_sql():
    from datetime import datetime, timezone
    import inspect
    from src.workers import scheduler_worker

    # 2026-12-28 is Monday; next SUNDAY at 09:00 Africa/Cairo (UTC+2) -> 2027-01-03 07:00 UTC
    base = datetime(2026, 12, 28, 10, 0, tzinfo=timezone.utc)
    nxt = scheduler_worker.compute_next_run_at(
        schedule_type="WEEKLY",
        target_time="09:00",
        from_dt=base,
        tz_name="Africa/Cairo",
        day_of_week="SUNDAY",
    )
    assert nxt == datetime(2027, 1, 3, 7, 0, tzinfo=timezone.utc)

    # Same day before target time stays on the same Sunday
    same_sunday_early = datetime(2027, 1, 3, 6, 0, tzinfo=timezone.utc)
    assert scheduler_worker.compute_next_run_at(
        schedule_type="WEEKLY",
        target_time="09:00",
        from_dt=same_sunday_early,
        tz_name="Africa/Cairo",
        day_of_week="SUNDAY",
    ) == datetime(2027, 1, 3, 7, 0, tzinfo=timezone.utc)

    tick_src = inspect.getsource(scheduler_worker.tick_scheduler)
    assert "s.\"scheduleType\" = 'WEEKLY'" in tick_src
    # The stored time is UTC: skipping that step moves runs after midnight one day back every week.
    assert tick_src.count("s.\"nextRunAt\" AT TIME ZONE 'UTC' AT TIME ZONE") == 3
