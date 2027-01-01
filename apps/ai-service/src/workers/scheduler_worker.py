from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

try:
    import structlog
    logger = structlog.get_logger(__name__)
except ImportError:
    import logging
    logger = logging.getLogger(__name__)

try:
    from sqlalchemy import text
except ImportError:
    class _TextClause:
        def __init__(self, text_str: str):
            self.text = text_str
        def __str__(self):
            return self.text
    text = _TextClause

from src.services.queue_service import QueuePriority, queue_service
from src.services.template_release import advance_releases

# Default timezone (Africa/Cairo — respects Egypt DST automatically via ZoneInfo)
CAIRO_OFFSET_HOURS = 2


_WEEKDAY_MAP = {
    "MONDAY": 0, "MON": 0,
    "TUESDAY": 1, "TUE": 1,
    "WEDNESDAY": 2, "WED": 2,
    "THURSDAY": 3, "THU": 3,
    "FRIDAY": 4, "FRI": 4,
    "SATURDAY": 5, "SAT": 5,
    "SUNDAY": 6, "SUN": 6,
}


def compute_next_run_at(
    schedule_type: str = "INTERVAL",
    interval_minutes: int = 30,
    target_time: str | None = None,
    tz_offset_hours: int | None = None,
    from_dt: datetime | None = None,
    tz_name: str = "Africa/Cairo",
    day_of_week: str | None = None,
) -> datetime:
    """Compute the next run time in UTC.
    
    Supports:
    - DAILY at HH:MM (e.g. 14:00 Africa/Cairo with DST): Computes exact next occurrence.
    - WEEKLY at day_of_week + HH:MM: Computes exact next weekly occurrence.
    - INTERVAL: Adds interval_minutes to from_dt.
    """
    if tz_offset_hours is not None:
        tz: Any = timezone(timedelta(hours=tz_offset_hours))
    else:
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo(tz_name or "Africa/Cairo")
        except Exception:
            tz = timezone(timedelta(hours=CAIRO_OFFSET_HOURS))
    from_dt = from_dt or datetime.now(timezone.utc)
    mode = schedule_type.upper()

    if mode in ("DAILY", "WEEKLY") and target_time:
        try:
            parts = target_time.strip().split(":")
            target_h = int(parts[0])
            target_m = int(parts[1])
            local_now = from_dt.astimezone(tz)
            if mode == "WEEKLY":
                target_wd = _WEEKDAY_MAP.get(str(day_of_week or "").strip().upper(), local_now.weekday())
                days_ahead = (target_wd - local_now.weekday()) % 7
                next_run = (local_now + timedelta(days=days_ahead)).replace(hour=target_h, minute=target_m, second=0, microsecond=0)
                if next_run <= local_now:
                    next_run += timedelta(days=7)
            else:
                today_target = local_now.replace(hour=target_h, minute=target_m, second=0, microsecond=0)
                if today_target > local_now:
                    next_run = today_target
                else:
                    next_run = today_target + timedelta(days=1)
            return next_run.astimezone(timezone.utc)
        except Exception as e:
            logger.warning("target_time_parse_failed", target_time=target_time, error=str(e))
            return from_dt + timedelta(minutes=interval_minutes)
    else:
        return from_dt + timedelta(minutes=max(interval_minutes, 1))


async def _ensure_session():
    try:
        from src.db.session import async_session, init_db
        if async_session is None:
            await init_db()
            from src.db.session import async_session
        return async_session()
    except Exception as err:
        raise RuntimeError(f"Database session unavailable: {err}") from err


async def tick_scheduler(limit: int = 20) -> list[str]:
    """Poll for due schedules, atomically claim them with lease, and enqueue jobs."""
    token = str(uuid.uuid4())
    enqueued_schedule_ids: list[str] = []

    # Primary daily-aware statement
    # nextRunAt is stored in UTC without a zone: read it as UTC before taking its local weekday.
    stmt_daily = text("""
        WITH due AS (
          SELECT id FROM ai_agent_schedules
          WHERE enabled = true AND "nextRunAt" <= now()
            AND ("lockExpiresAt" IS NULL OR "lockExpiresAt" < now())
          ORDER BY "nextRunAt" ASC
          LIMIT :limit
          FOR UPDATE SKIP LOCKED
        )
        UPDATE ai_agent_schedules s
        SET "lockToken" = :lock_token,
            "lockExpiresAt" = now() + interval '120 seconds',
            "nextRunAt" = CASE 
                WHEN s."scheduleType" = 'WEEKLY' AND s."targetTime" IS NOT NULL THEN
                  CASE
                    WHEN (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + ((EXTRACT(ISODOW FROM (s."nextRunAt" AT TIME ZONE 'UTC' AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int - EXTRACT(ISODOW FROM (now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int + 7) % 7) * interval '1 day' + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo') > now()
                    THEN (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + ((EXTRACT(ISODOW FROM (s."nextRunAt" AT TIME ZONE 'UTC' AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int - EXTRACT(ISODOW FROM (now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int + 7) % 7) * interval '1 day' + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')
                    ELSE (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + (((EXTRACT(ISODOW FROM (s."nextRunAt" AT TIME ZONE 'UTC' AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int - EXTRACT(ISODOW FROM (now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')))::int + 7) % 7) + 7) * interval '1 day' + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')
                  END
                WHEN s."scheduleType" = 'DAILY' AND s."targetTime" IS NOT NULL THEN
                  CASE
                    WHEN (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo') > now()
                    THEN (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')
                    ELSE (date_trunc('day', now() AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')) + interval '1 day' + (CASE WHEN length(s."targetTime") = 5 THEN s."targetTime" || chr(58) || '00' ELSE s."targetTime" END)::interval) AT TIME ZONE coalesce(s.timezone, 'Africa/Cairo')
                  END
                ELSE
                  now() + (s."intervalMinutes" || ' minutes')::interval
            END,
            "lastRunAt" = now(),
            "lastStatus" = 'ENQUEUED',
            "updatedAt" = now()
        FROM due WHERE s.id = due.id
        RETURNING s.*;
    """)

    # Fallback legacy statement (if scheduleType column does not yet exist)
    stmt_legacy = text("""
        WITH due AS (
          SELECT id FROM ai_agent_schedules
          WHERE enabled = true AND "nextRunAt" <= now()
            AND ("lockExpiresAt" IS NULL OR "lockExpiresAt" < now())
          ORDER BY "nextRunAt" ASC
          LIMIT :limit
          FOR UPDATE SKIP LOCKED
        )
        UPDATE ai_agent_schedules s
        SET "lockToken" = :lock_token,
            "lockExpiresAt" = now() + interval '120 seconds',
            "nextRunAt" = now() + (s."intervalMinutes" || ' minutes')::interval,
            "lastRunAt" = now(),
            "lastStatus" = 'ENQUEUED',
            "updatedAt" = now()
        FROM due WHERE s.id = due.id
        RETURNING s.*;
    """)

    rows = []
    try:
        session = await _ensure_session()
        async with session:
            try:
                res = await session.execute(stmt_daily, {"lock_token": token, "limit": limit})
                rows = res.mappings().all()
                await session.commit()
            except Exception as e:
                # If column scheduleType does not exist, retry with legacy
                if "scheduleType" in str(e):
                    res = await session.execute(stmt_legacy, {"lock_token": token, "limit": limit})
                    rows = res.mappings().all()
                    await session.commit()
                else:
                    raise
    except Exception as exc:
        logger.warning("scheduler_claim_query_failed", error=str(exc))
        return []

    for row in rows:
        schedule_id = row.get("id")
        company_id = row.get("companyId")
        agent_id = row.get("agentId")
        task_type = row.get("taskType") or "GENERAL"
        schedule_type = row.get("scheduleType") or "INTERVAL"
        target_time = row.get("targetTime")
        tz_name = row.get("timezone") or "Africa/Cairo"

        raw_context = row.get("context")
        if isinstance(raw_context, str):
            try:
                context = json.loads(raw_context)
            except Exception:
                context = {}
        elif isinstance(raw_context, dict):
            context = raw_context
        else:
            context = {}

        now_dt = datetime.now(timezone.utc)
        due_at = row.get("lastRunAt") or now_dt
        due_ts = int(due_at.timestamp()) if hasattr(due_at, "timestamp") else int(now_dt.timestamp())

        dedupe_key = f"agent:{company_id}:{agent_id}:{schedule_id}:{due_ts}"
        task_id = f"task_{uuid.uuid4().hex[:16]}"

        payload = {
            "company_id": company_id,
            "agent_id": agent_id,
            "type": task_type,
            "schedule_id": schedule_id,
            "schedule_type": schedule_type,
            "target_time": target_time,
            "timezone": tz_name,
            "task_id": task_id,
            "context": context,
        }

        try:
            await queue_service.enqueue(
                queue_name="agent-tasks",
                task_type="agent.scheduled_task",
                payload=payload,
                priority=QueuePriority.MEDIUM,
                dedupe_key=dedupe_key,
                agent_id=agent_id,
                company_id=company_id,
            )
            enqueued_schedule_ids.append(schedule_id)
        except Exception as exc:
            logger.error(
                "scheduler_enqueue_failed",
                schedule_id=schedule_id,
                dedupe_key=dedupe_key,
                error=str(exc),
            )

    return enqueued_schedule_ids


async def start_scheduler_worker(poll_interval: float = 30.0) -> None:
    """Run the periodic scheduler loop every poll_interval seconds."""
    logger.info("scheduler worker started", interval=poll_interval)
    audit_check_interval = 1800.0  # Check for due 6-hour agent conversation audits every 30 min
    loop = asyncio.get_running_loop()
    last_audit_check = loop.time() - audit_check_interval + 60.0  # First sweep ~60s after boot
    while True:
        try:
            enqueued = await tick_scheduler()
            if enqueued:
                logger.info("scheduler enqueued tasks", count=len(enqueued), schedules=enqueued)
        except asyncio.CancelledError:
            logger.info("scheduler worker cancelled")
            break
        except Exception as exc:
            logger.error("scheduler tick crashed", error=str(exc))

        try:
            async with await _ensure_session() as session:
                await advance_releases(session)
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.error("template_release_tick_failed", error=str(exc)[:200])

        now_mono = loop.time()
        if (now_mono - last_audit_check) >= audit_check_interval:
            last_audit_check = now_mono
            try:
                from src.services.conversation_auditor import run_scheduled_conversation_audits

                audited = await run_scheduled_conversation_audits(interval_hours=6, max_agents=10)
                if audited:
                    logger.info("scheduled_conversation_audits_completed", count=len(audited))
            except asyncio.CancelledError:
                break
            except Exception as audit_exc:
                logger.warning("scheduled_conversation_audits_failed", error=str(audit_exc))

        await asyncio.sleep(poll_interval)
