"""Service layer for merchant-to-platform agent escalations & closed-loop updates."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
import hashlib
import json
import re
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models.platform_escalation import PlatformEscalation
from src.services.platform_triage_agent import TriageAssessment, evaluate_escalation

logger = structlog.get_logger(__name__)

VALID_CATEGORIES = frozenset({"bug", "missing_feature", "integration_issue", "config_help"})
VALID_SEVERITIES = frozenset({"low", "medium", "high", "critical"})
VALID_STATUSES = frozenset(
    {"submitted", "triaging", "answered", "confirmed_for_devs", "shipped", "rejected"}
)
OPEN_STATUSES = ("submitted", "triaging", "confirmed_for_devs")
UPDATE_NOTIFY_STATUSES = ("answered", "confirmed_for_devs", "shipped")
MAX_DAILY_ESCALATIONS_PER_COMPANY = 15
_BACKGROUND_TRIAGE_TASKS: set[asyncio.Task[Any]] = set()
ESCALATION_EVENTS_CHANNEL = "maxp:platform_escalations:events"
_LOCAL_EVENT_SUBSCRIBERS: set[asyncio.Queue[dict[str, Any]]] = set()


def build_escalation_event_payload(event_type: str, escalation: dict[str, Any]) -> dict[str, Any]:
    """Metadata-only push payload (no raw merchant text or PII)."""
    return {
        "event": event_type,
        "id": escalation.get("id"),
        "status": escalation.get("status"),
        "category": escalation.get("category"),
        "severity": escalation.get("severity"),
        "occurrences_count": int(escalation.get("occurrences_count") or 1),
        "updated_at": escalation.get("updated_at"),
        "ts": datetime.now(UTC).isoformat(),
    }


async def publish_escalation_event(event_type: str, escalation: dict[str, Any]) -> None:
    """Broadcast a real-time escalation signal to Redis Pub/Sub and local fallback streams."""
    if not escalation or not escalation.get("id"):
        return
    payload = build_escalation_event_payload(event_type, escalation)
    encoded = json.dumps(payload)

    try:
        from src.services.redis_client import redis_client

        if redis_client.available and redis_client._client is not None:
            await redis_client._client.publish(ESCALATION_EVENTS_CHANNEL, encoded)
    except Exception as exc:
        logger.debug("escalation_event_redis_publish_failed", error=str(exc))

    for queue in list(_LOCAL_EVENT_SUBSCRIBERS):
        try:
            queue.put_nowait(payload)
        except asyncio.QueueFull:
            try:
                queue.get_nowait()
                queue.put_nowait(payload)
            except Exception:
                pass


async def iter_escalation_events(
    is_disconnected: Callable[[], Awaitable[bool]],
    *,
    heartbeat_seconds: float = 25.0,
) -> AsyncIterator[str]:
    """Yield SSE frames for new/merged/triaged actionable platform escalations."""
    from src.services.redis_client import redis_client

    sub_client = None
    pubsub = None
    if redis_client.available and redis_client._client is not None:
        try:
            import redis.asyncio as aioredis
            from src.config import get_settings

            redis_url = get_settings().redis_url or "redis://localhost:6379/0"
            sub_client = aioredis.from_url(
                redis_url,
                decode_responses=True,
                socket_timeout=10,
                socket_connect_timeout=5,
                socket_keepalive=True,
            )
            pubsub = sub_client.pubsub()
            await pubsub.subscribe(ESCALATION_EVENTS_CHANNEL)
        except Exception as exc:
            logger.warning("escalation_sse_redis_subscribe_failed", error=str(exc))
            if pubsub is not None:
                try:
                    await pubsub.aclose()
                except Exception:
                    pass
                pubsub = None
            if sub_client is not None:
                try:
                    await sub_client.aclose()
                except Exception:
                    pass
                sub_client = None

    if pubsub is not None:
        try:
            yield f"event: ready\ndata: {json.dumps({'ok': True, 'transport': 'redis', 'ts': datetime.now(UTC).isoformat()})}\n\n"
            last_sent = time.monotonic()
            while not await is_disconnected():
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if msg and msg.get("type") == "message":
                    raw = msg.get("data")
                    data_str = raw if isinstance(raw, str) else json.dumps(raw)
                    yield f"event: escalation\ndata: {data_str}\n\n"
                    last_sent = time.monotonic()
                elif time.monotonic() - last_sent >= heartbeat_seconds:
                    yield ": ping\n\n"
                    last_sent = time.monotonic()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("escalation_sse_redis_stream_ended", error=str(exc))
        finally:
            try:
                await pubsub.unsubscribe(ESCALATION_EVENTS_CHANNEL)
                await pubsub.aclose()
            except Exception:
                pass
            if sub_client is not None:
                try:
                    await sub_client.aclose()
                except Exception:
                    pass
        return

    queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=64)
    _LOCAL_EVENT_SUBSCRIBERS.add(queue)
    try:
        yield f"event: ready\ndata: {json.dumps({'ok': True, 'transport': 'local', 'ts': datetime.now(UTC).isoformat()})}\n\n"
        last_sent = time.monotonic()
        while not await is_disconnected():
            try:
                payload = await asyncio.wait_for(queue.get(), timeout=1.0)
                yield f"event: escalation\ndata: {json.dumps(payload)}\n\n"
                last_sent = time.monotonic()
            except asyncio.TimeoutError:
                if time.monotonic() - last_sent >= heartbeat_seconds:
                    yield ": ping\n\n"
                    last_sent = time.monotonic()
    finally:
        _LOCAL_EVENT_SUBSCRIBERS.discard(queue)

_PHONE_RE = re.compile(r"(?<!\d)(?:\+?20|0)?1[0125]\d{8}(?!\d)|(?<!\d)\+?\d{10,15}(?!\d)")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_SECRET_RE = re.compile(
    r"(?:\bsk-[A-Za-z0-9]{12,}\b|\bAIza[0-9A-Za-z_\-]{24,}\b|\beyJ[A-Za-z0-9_\-]{16,}\.[A-Za-z0-9_\-]{8,}\b)"
)


def scrub_pii(value: str | None) -> str:
    """Mask phone numbers, emails, and API tokens before persisting escalations."""
    text_val = str(value or "").strip()
    if not text_val:
        return ""
    text_val = _SECRET_RE.sub("[REDACTED_TOKEN]", text_val)
    text_val = _EMAIL_RE.sub("[REDACTED_EMAIL]", text_val)
    text_val = _PHONE_RE.sub("[REDACTED_PHONE]", text_val)
    return text_val


def compute_dedup_key(category: str, title: str, failed_tool: str | None = None) -> str:
    norm_title = re.sub(r"\s+", " ", re.sub(r"[^\w\u0600-\u06FF\s]", " ", (title or "").lower())).strip()
    norm_tool = (failed_tool or "").strip().lower()
    raw = f"{(category or 'missing_feature').lower()}|{norm_tool}|{norm_title[:120]}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def _schedule_background_triage(escalation_id: str) -> None:
    """Retry triage asynchronously if the synchronous approval turn timed out."""
    async def _run() -> None:
        try:
            from src.db import session as db_session

            if db_session.async_session is None:
                await db_session.init_db()
            if db_session.async_session is None:
                return
            async with db_session.async_session() as bg_session:
                await triage_existing_escalation(bg_session, escalation_id)
        except Exception as exc:
            logger.warning("background_triage_retry_failed", escalation_id=escalation_id, error=str(exc))

    try:
        task = asyncio.create_task(_run())
    except RuntimeError:
        return
    _BACKGROUND_TRIAGE_TASKS.add(task)
    task.add_done_callback(_BACKGROUND_TRIAGE_TASKS.discard)


_TABLE_READY = False


async def ensure_table_exists(session: AsyncSession) -> None:
    """Idempotent safeguard in case migrations have not yet run in a dev DB."""
    global _TABLE_READY
    if _TABLE_READY:
        return
    try:
        await session.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS ai.platform_escalations (
                    id VARCHAR(100) PRIMARY KEY,
                    company_id VARCHAR(100) NOT NULL,
                    agent_id VARCHAR(120),
                    agent_role VARCHAR(80),
                    agent_name VARCHAR(200),
                    thread_id VARCHAR(160),
                    requested_by VARCHAR(120),
                    category VARCHAR(50) NOT NULL DEFAULT 'missing_feature',
                    severity VARCHAR(20) NOT NULL DEFAULT 'medium',
                    title VARCHAR(240) NOT NULL,
                    user_goal TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    failed_tool VARCHAR(140),
                    error_excerpt TEXT,
                    dedup_key VARCHAR(128) NOT NULL,
                    occurrences_count INTEGER NOT NULL DEFAULT 1,
                    status VARCHAR(40) NOT NULL DEFAULT 'submitted',
                    ai_triage_verdict VARCHAR(40),
                    ai_triage_notes TEXT,
                    ai_matched_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
                    ai_triaged_at TIMESTAMPTZ,
                    platform_reply TEXT,
                    resolved_by VARCHAR(140),
                    notified_merchant_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
        )
        await session.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_company_status "
                "ON ai.platform_escalations (company_id, status, created_at DESC);"
            )
        )
        await session.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_dedup "
                "ON ai.platform_escalations (dedup_key, status);"
            )
        )
        await session.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_ai_platform_escalations_unnotified "
                "ON ai.platform_escalations (company_id, status) WHERE notified_merchant_at IS NULL;"
            )
        )
        await session.commit()
        _TABLE_READY = True
    except Exception as exc:
        logger.debug("ensure_platform_escalations_table_skipped", error=str(exc))


def serialize_escalation(row: PlatformEscalation) -> dict[str, Any]:
    return {
        "id": row.id,
        "company_id": row.company_id,
        "agent_id": row.agent_id,
        "agent_role": row.agent_role,
        "agent_name": row.agent_name,
        "thread_id": row.thread_id,
        "requested_by": row.requested_by,
        "category": row.category,
        "severity": row.severity,
        "title": row.title,
        "user_goal": row.user_goal,
        "summary": row.summary,
        "failed_tool": row.failed_tool,
        "error_excerpt": row.error_excerpt,
        "dedup_key": row.dedup_key,
        "occurrences_count": int(row.occurrences_count or 1),
        "status": row.status,
        "ai_triage_verdict": row.ai_triage_verdict,
        "ai_triage_notes": row.ai_triage_notes,
        "ai_matched_capabilities": list(row.ai_matched_capabilities or []),
        "ai_triaged_at": row.ai_triaged_at.isoformat() if row.ai_triaged_at else None,
        "platform_reply": row.platform_reply,
        "resolved_by": row.resolved_by,
        "notified_merchant_at": row.notified_merchant_at.isoformat() if row.notified_merchant_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _apply_triage_to_row(
    row: PlatformEscalation,
    assessment: TriageAssessment,
    *,
    mark_notified_now: bool = False,
) -> None:
    now = datetime.now(UTC)
    row.ai_triage_verdict = assessment.verdict
    row.ai_triage_notes = assessment.triage_notes
    row.ai_matched_capabilities = list(assessment.matched_capabilities or [])
    row.ai_triaged_at = now
    row.updated_at = now

    if assessment.verdict == "solvable_now" and assessment.merchant_reply:
        row.status = "answered"
        row.platform_reply = assessment.merchant_reply
        row.resolved_by = "super_admin_triage_agent"
        row.notified_merchant_at = now if mark_notified_now else None
    elif assessment.verdict == "real_issue_for_devs":
        row.status = "confirmed_for_devs"
        row.platform_reply = (
            assessment.merchant_reply
            or "تم تقييم الملاحظة وتأكيدها من فريق المنصة، وتم تحويلها لفريق المطورين للمتابعة."
        )
        row.resolved_by = "super_admin_triage_agent"
        row.notified_merchant_at = now if mark_notified_now else None


async def create_or_merge_escalation(
    session: AsyncSession,
    *,
    company_id: str,
    category: str,
    title: str,
    user_goal: str,
    summary: str,
    severity: str = "medium",
    failed_tool: str | None = None,
    error_excerpt: str | None = None,
    agent_id: str | None = None,
    agent_role: str | None = None,
    agent_name: str | None = None,
    thread_id: str | None = None,
    requested_by: str | None = None,
    run_triage: bool = True,
    triage_timeout_seconds: float = 10.0,
) -> dict[str, Any]:
    """Create a sanitized escalation (or merge into an open duplicate) and run Triage Agent."""
    await ensure_table_exists(session)

    clean_category = category.strip().lower() if category else "missing_feature"
    if clean_category not in VALID_CATEGORIES:
        clean_category = "missing_feature"
    clean_severity = severity.strip().lower() if severity else "medium"
    if clean_severity not in VALID_SEVERITIES:
        clean_severity = "medium"

    clean_title = scrub_pii(title)[:240] or "طلب/ملاحظة جديدة للمنصة"
    clean_goal = scrub_pii(user_goal)[:2000] or clean_title
    clean_summary = scrub_pii(summary)[:4000] or clean_goal
    clean_tool = (failed_tool or "").strip()[:140] or None
    clean_error = scrub_pii(error_excerpt)[:1500] or None

    dedup_key = compute_dedup_key(clean_category, clean_title, clean_tool)
    now = datetime.now(UTC)

    existing_stmt = (
        select(PlatformEscalation)
        .where(
            PlatformEscalation.company_id == company_id,
            PlatformEscalation.dedup_key == dedup_key,
            PlatformEscalation.status.in_(OPEN_STATUSES),
        )
        .order_by(PlatformEscalation.created_at.desc())
        .limit(1)
    )
    existing = (await session.execute(existing_stmt)).scalar_one_or_none()
    if existing:
        existing.occurrences_count = int(existing.occurrences_count or 1) + 1
        existing.summary = clean_summary
        if clean_error:
            existing.error_excerpt = clean_error
        existing.updated_at = now
        await session.commit()
        await session.refresh(existing)
        serialized_existing = serialize_escalation(existing)
        await publish_escalation_event("escalation_merged", serialized_existing)
        return {
            "escalation": serialized_existing,
            "deduplicated": True,
            "triaged_sync": False,
        }

    cutoff = now - timedelta(hours=24)
    quota_stmt = select(func.count(PlatformEscalation.id)).where(
        PlatformEscalation.company_id == company_id,
        PlatformEscalation.created_at >= cutoff,
    )
    recent_count = (await session.execute(quota_stmt)).scalar()
    if isinstance(recent_count, int) and recent_count >= MAX_DAILY_ESCALATIONS_PER_COMPANY:
        return {
            "escalation": None,
            "rate_limited": True,
            "limit": MAX_DAILY_ESCALATIONS_PER_COMPANY,
            "deduplicated": False,
            "triaged_sync": False,
        }

    esc_id = f"esc_{uuid.uuid4().hex[:12]}"
    row = PlatformEscalation(
        id=esc_id,
        company_id=company_id,
        agent_id=agent_id,
        agent_role=agent_role,
        agent_name=agent_name,
        thread_id=thread_id,
        requested_by=requested_by,
        category=clean_category,
        severity=clean_severity,
        title=clean_title,
        user_goal=clean_goal,
        summary=clean_summary,
        failed_tool=clean_tool,
        error_excerpt=clean_error,
        dedup_key=dedup_key,
        occurrences_count=1,
        status="submitted",
        ai_matched_capabilities=[],
        created_at=now,
        updated_at=now,
    )
    session.add(row)
    await session.commit()
    await session.refresh(row)

    triaged_sync = False
    if run_triage:
        try:
            assessment = await asyncio.wait_for(
                evaluate_escalation(serialize_escalation(row), session=session),
                timeout=triage_timeout_seconds,
            )
            # Mark notified_merchant_at=None if needs_info, or mark_notified_now=True
            # only when we return the instant verdict directly in the approval message.
            _apply_triage_to_row(
                row,
                assessment,
                mark_notified_now=(assessment.verdict in {"solvable_now", "real_issue_for_devs"}),
            )
            await session.commit()
            await session.refresh(row)
            triaged_sync = True
        except asyncio.TimeoutError:
            logger.info("triage_sync_timeout_queued_for_review", escalation_id=row.id)
            _schedule_background_triage(row.id)
        except Exception as exc:
            logger.warning("triage_sync_failed", escalation_id=row.id, error=str(exc))

    serialized = serialize_escalation(row)
    if row.status in OPEN_STATUSES:
        await publish_escalation_event("escalation_created", serialized)

    return {
        "escalation": serialized,
        "deduplicated": False,
        "triaged_sync": triaged_sync,
    }


async def get_escalation_by_id(
    session: AsyncSession,
    escalation_id: str,
) -> dict[str, Any] | None:
    """Fetch a single escalation row directly by primary key."""
    await ensure_table_exists(session)
    row = (
        await session.execute(
            select(PlatformEscalation).where(PlatformEscalation.id == escalation_id)
        )
    ).scalar_one_or_none()
    return serialize_escalation(row) if row else None


async def triage_existing_escalation(
    session: AsyncSession,
    escalation_id: str,
    *,
    llm_client: Any | None = None,
) -> dict[str, Any] | None:
    row = (
        await session.execute(
            select(PlatformEscalation).where(PlatformEscalation.id == escalation_id)
        )
    ).scalar_one_or_none()
    if not row:
        return None

    assessment = await evaluate_escalation(
        serialize_escalation(row),
        session=session,
        llm_client=llm_client,
    )
    _apply_triage_to_row(row, assessment, mark_notified_now=False)
    await session.commit()
    await session.refresh(row)
    serialized = serialize_escalation(row)
    if row.status in OPEN_STATUSES:
        await publish_escalation_event("escalation_triaged", serialized)
    return serialized


async def update_escalation_decision(
    session: AsyncSession,
    escalation_id: str,
    *,
    status: str | None = None,
    platform_reply: str | None = None,
    resolved_by: str | None = None,
) -> dict[str, Any] | None:
    row = (
        await session.execute(
            select(PlatformEscalation).where(PlatformEscalation.id == escalation_id)
        )
    ).scalar_one_or_none()
    if not row:
        return None

    now = datetime.now(UTC)
    if status:
        clean_status = status.strip().lower()
        if clean_status not in VALID_STATUSES:
            raise ValueError(f"Invalid status '{status}'")
        row.status = clean_status
        if clean_status in UPDATE_NOTIFY_STATUSES:
            # Reset notification flag so the merchant's agent delivers this update on the next turn.
            row.notified_merchant_at = None

    if platform_reply is not None:
        row.platform_reply = platform_reply.strip()
        if row.status in UPDATE_NOTIFY_STATUSES or row.status == "submitted":
            if row.status == "submitted" and row.platform_reply:
                row.status = "answered"
            row.notified_merchant_at = None

    if resolved_by:
        row.resolved_by = resolved_by
    row.updated_at = now

    await session.commit()
    await session.refresh(row)
    serialized = serialize_escalation(row)
    if row.status in OPEN_STATUSES:
        await publish_escalation_event("escalation_triaged", serialized)
    return serialized


async def list_escalations(
    session: AsyncSession,
    *,
    status: str | None = None,
    category: str | None = None,
    verdict: str | None = None,
    company_id: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    await ensure_table_exists(session)

    stmt = select(PlatformEscalation)
    if status and status != "ALL":
        stmt = stmt.where(PlatformEscalation.status == status)
    if category and category != "ALL":
        stmt = stmt.where(PlatformEscalation.category == category)
    if verdict and verdict != "ALL":
        stmt = stmt.where(PlatformEscalation.ai_triage_verdict == verdict)
    if company_id:
        stmt = stmt.where(PlatformEscalation.company_id == company_id)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            PlatformEscalation.id.ilike(q)
            | PlatformEscalation.title.ilike(q)
            | PlatformEscalation.summary.ilike(q)
            | PlatformEscalation.user_goal.ilike(q)
            | PlatformEscalation.failed_tool.ilike(q)
        )

    stmt = stmt.order_by(PlatformEscalation.created_at.desc()).limit(limit).offset(offset)
    rows = (await session.execute(stmt)).scalars().all()

    # Aggregate status summary
    counts_stmt = select(PlatformEscalation.status, func.count(PlatformEscalation.id)).group_by(
        PlatformEscalation.status
    )
    if company_id:
        counts_stmt = counts_stmt.where(PlatformEscalation.company_id == company_id)
    count_rows = (await session.execute(counts_stmt)).all()
    by_status = {str(r[0]): int(r[1]) for r in count_rows}

    return {
        "items": [serialize_escalation(r) for r in rows],
        "summary": {
            "total": sum(by_status.values()),
            "submitted": by_status.get("submitted", 0),
            "answered": by_status.get("answered", 0),
            "confirmed_for_devs": by_status.get("confirmed_for_devs", 0),
            "shipped": by_status.get("shipped", 0),
            "rejected": by_status.get("rejected", 0),
        },
    }


async def list_grouped_escalations(session: AsyncSession, limit: int = 50) -> list[dict[str, Any]]:
    """Cross-tenant grouped demand view for the product & dev team."""
    await ensure_table_exists(session)
    stmt = (
        select(
            PlatformEscalation.dedup_key,
            func.max(PlatformEscalation.title).label("title"),
            func.max(PlatformEscalation.category).label("category"),
            func.max(PlatformEscalation.failed_tool).label("failed_tool"),
            func.count(func.distinct(PlatformEscalation.company_id)).label("companies_count"),
            func.sum(PlatformEscalation.occurrences_count).label("total_occurrences"),
            func.max(PlatformEscalation.status).label("latest_status"),
            func.max(PlatformEscalation.created_at).label("last_seen_at"),
        )
        .group_by(PlatformEscalation.dedup_key)
        .order_by(func.count(func.distinct(PlatformEscalation.company_id)).desc(), func.max(PlatformEscalation.created_at).desc())
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()
    return [
        {
            "dedup_key": r.dedup_key,
            "title": r.title,
            "category": r.category,
            "failed_tool": r.failed_tool,
            "companies_count": int(r.companies_count or 1),
            "total_occurrences": int(r.total_occurrences or 1),
            "latest_status": r.latest_status,
            "last_seen_at": r.last_seen_at.isoformat() if r.last_seen_at else None,
        }
        for r in rows
    ]


async def fetch_pending_merchant_updates(
    session: AsyncSession | None,
    company_id: str | None,
    *,
    thread_id: str | None = None,
    agent_id: str | None = None,
    channel: str | None = None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Return un-notified platform escalation decisions for a merchant's agent to relay.

    When ``thread_id`` is provided, only rows originating in this thread (or
    legacy rows with ``thread_id IS NULL``) are eligible for one-shot
    consumption. This prevents an unrelated channel/thread (such as an owner
    ping on ``whatsapp_admin``) from stealing ``notified_merchant_at`` before
    the merchant returns to the dashboard thread where they opened the ticket.
    """
    if not session or not company_id:
        return []
    try:
        stmt = select(PlatformEscalation).where(
            PlatformEscalation.company_id == company_id,
            PlatformEscalation.status.in_(UPDATE_NOTIFY_STATUSES),
            PlatformEscalation.notified_merchant_at.is_(None),
        )
        clean_thread = str(thread_id or "").strip()
        if clean_thread:
            stmt = stmt.where(
                or_(
                    PlatformEscalation.thread_id == clean_thread,
                    PlatformEscalation.thread_id.is_(None),
                )
            )
        stmt = stmt.order_by(PlatformEscalation.updated_at.desc()).limit(limit)
        rows = (await session.execute(stmt)).scalars().all()
        return [serialize_escalation(r) for r in rows]
    except Exception as exc:
        logger.debug("fetch_pending_merchant_updates_skipped", error=str(exc))
        return []


async def fetch_recent_escalations_for_context(
    session: AsyncSession | None,
    company_id: str | None,
    *,
    thread_id: str | None = None,
    agent_id: str | None = None,
    exclude_ids: list[str] | None = None,
    days: int = 14,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Read-only status snapshot of recent escalations for this thread or agent.

    Injected into owner/training prompts regardless of ``notified_merchant_at``
    so follow-up questions like «إيه الأخبار؟ / ردّوا ولا لسه؟» always read the
    authoritative DB status and ``platform_reply`` rather than stale chat history.
    """
    if not session or not company_id:
        return []
    clean_thread = str(thread_id or "").strip()
    clean_agent = str(agent_id or "").strip()
    if not clean_thread and not clean_agent:
        return []
    try:
        cutoff = datetime.now(UTC) - timedelta(days=max(1, int(days or 14)))
        scope_filters = []
        if clean_thread:
            scope_filters.append(PlatformEscalation.thread_id == clean_thread)
        if clean_agent:
            scope_filters.append(PlatformEscalation.agent_id == clean_agent)

        stmt = select(PlatformEscalation).where(
            PlatformEscalation.company_id == company_id,
            PlatformEscalation.updated_at >= cutoff,
            or_(*scope_filters),
        )
        excluded = [str(eid).strip() for eid in (exclude_ids or []) if str(eid).strip()]
        if excluded:
            stmt = stmt.where(~PlatformEscalation.id.in_(excluded))
        stmt = stmt.order_by(PlatformEscalation.updated_at.desc()).limit(limit)
        rows = (await session.execute(stmt)).scalars().all()
        items = [serialize_escalation(r) for r in rows]
        if clean_thread:
            items.sort(key=lambda item: (0 if item.get("thread_id") == clean_thread else 1))
        return items
    except Exception as exc:
        logger.debug("fetch_recent_escalations_for_context_skipped", error=str(exc))
        return []


async def mark_updates_notified(
    session: AsyncSession | None,
    escalation_ids: list[str],
) -> None:
    if not session or not escalation_ids:
        return
    try:
        now = datetime.now(UTC)
        stmt = select(PlatformEscalation).where(PlatformEscalation.id.in_(escalation_ids))
        rows = (await session.execute(stmt)).scalars().all()
        for r in rows:
            r.notified_merchant_at = now
        await session.commit()
    except Exception as exc:
        logger.warning("mark_updates_notified_failed", error=str(exc))


def build_merchant_updates_prompt_block(updates: list[dict[str, Any]]) -> str:
    """Format un-notified platform decisions for first-reply delivery in owner chat."""
    if not updates:
        return ""
    status_labels = {
        "answered": "تم الرد بحل مباشر من فريق المنصة",
        "confirmed_for_devs": "تم تأكيد الملاحظة/الطلب وتحويله لفريق المطورين",
        "shipped": "تم تنفيذ التطوير وإطلاقه في المنصة",
    }
    lines = [
        "<platform_support_updates>",
        "تنبيه هام في أول رد: توجد تحديثات جديدة من فريق منصة MaxP بخصوص طلبات/مشاكل سبق رفعها لهذا المتجر.",
        "يجب إبلاغ صاحب المتجر بهذه التحديثات بوضوح ولباقة في بداية ردك الحالي قبل أو مع الإجابة على سؤاله:",
    ]
    for item in updates:
        st = status_labels.get(str(item.get("status") or ""), str(item.get("status") or ""))
        reply = str(item.get("platform_reply") or "").strip()
        lines.append(
            f"- طلب [{item.get('id')}] «{item.get('title')}» — الحالة: {st}"
            + (f" | الرد: {reply}" if reply else "")
        )
    lines.append("</platform_support_updates>")
    return "\n".join(lines)


def ensure_updates_mentioned_in_reply(reply_text: str, updates: list[dict[str, Any]]) -> str:
    """Guarantee un-notified platform updates appear in the first reply if the LLM skipped them."""
    reply = (reply_text or "").strip()
    if not reply or not updates:
        return reply

    missing: list[dict[str, Any]] = []
    for item in updates:
        esc_id = str(item.get("id") or "").strip()
        title = str(item.get("title") or "").strip()
        snippet = str(item.get("platform_reply") or "").strip()[:32]
        mentioned = (
            (esc_id and esc_id in reply)
            or (len(title) >= 6 and title[:18] in reply)
            or (len(snippet) >= 10 and snippet in reply)
        )
        if not mentioned:
            missing.append(item)

    if not missing:
        return reply

    status_labels = {
        "answered": "تم الرد بحل مباشر",
        "confirmed_for_devs": "تم التأكيد وتحويله للمطورين",
        "shipped": "تم التطوير والإطلاق",
    }
    footer_lines = ["", "---", "تحديث من فريق منصة MaxP:"]
    for item in missing:
        st = status_labels.get(str(item.get("status") or ""), str(item.get("status") or ""))
        title = str(item.get("title") or "").strip()
        platform_reply = str(item.get("platform_reply") or "").strip()
        eid = str(item.get("id") or "").strip()
        footer_lines.append(
            f"- [{eid}] «{title}» ({st})" + (f": {platform_reply}" if platform_reply else "")
        )
    return f"{reply}\n" + "\n".join(footer_lines)


def build_merchant_escalation_status_block(escalations: list[dict[str, Any]]) -> str:
    """Format live DB status of recent escalations linked to this thread/agent."""
    if not escalations:
        return ""
    status_labels = {
        "submitted": "تم الاستلام وبانتظار المراجعة",
        "triaging": "قيد التقييم لدى فريق المنصة",
        "answered": "تم الرد بحل مباشر من فريق المنصة",
        "confirmed_for_devs": "تم تأكيد الطلب وتحويله لفريق المطورين",
        "shipped": "تم التطوير والإطلاق فعلياً على المنصة",
        "rejected": "تم إغلاق الطلب",
    }
    lines = [
        "<platform_support_status>",
        "الحالة الحية الرسمية من قاعدة البيانات لطلبات/تصعيدات منصة MaxP المرتبطة بهذه المحادثة أو الوكيل "
        "(اعتمد عليها عند أي سؤال مثل «إيه الأخبار؟» أو «ردّوا ولا لسه؟» ولا تعتمد على رسائل قديمة في سجل المحادثة):",
    ]
    for item in escalations:
        raw_status = str(item.get("status") or "").strip()
        st = status_labels.get(raw_status, raw_status)
        reply = str(item.get("platform_reply") or "").strip()
        lines.append(
            f"- طلب [{item.get('id')}] «{item.get('title')}» — الحالة الحالية: {st} ({raw_status})"
            + (f" | رد فريق المنصة: {reply}" if reply else "")
        )
    lines.append("</platform_support_status>")
    return "\n".join(lines)


PLATFORM_SUPPORT_POLICY_BLOCK = """<platform_support_policy>
بروتوكول الدعم والتصعيد الموحد لفريق منصة MaxP (في وضع تدريب وإدارة المالك فقط):
1. إذا طلب منك صاحب المتجر ميزة أو ربطاً غير موجود حالياً في المنصة، أو واجهتك/واجهته مشكلة تقنية أو فشل متكرر في أداة:
   - لا تخترع صلاحيات أو طرقاً غير موجودة، ولا تعده بأن المنصة ستنفذ التطوير فوراً أو في موعد محدد.
   - أخبره بوضوح ولباقة: «أقدر أرفع الطلب أو المشكلة دي لفريق منصة MaxP دلوقتي — لو ليها حل متاح حالياً هيردوا علينا فوراً، ولو محتاجة تطوير هيأكدوها ويحولوها لفريق المطورين، وأول ما يردوا هبلّغك هنا».
   - استدعِ أداة `report_platform_request` بتفاصيل واضحة (بدون أي أرقام هواتف أو بيانات عملاء) ليظهر له زر الموافقة على الإرسال.
2. لا تستدعِ `report_platform_request` إلا عندما تكون المشكلة أو الميزة المطلوبة خاصة بحدود/أعطال منصة MaxP نفسها، وليس لنقص بيانات المتجر (مثل الأسعار أو سياسة الشحن — فتلك تُحل بتدريب الوكيل أو سؤال التاجر).
3. عند سؤال صاحب المتجر عن حالة طلب مرفوع لفريق المنصة (مثل «إيه الأخبار؟» أو «ردّوا ولا لسه؟»): اعتمد حصراً على `<platform_support_updates>` و `<platform_support_status>` كمصدر الحقيقة المحدّث من النظام، ولا تفترض من رسائل قديمة في المحادثة أن الطلب ما زال مفتوحاً أو بدون رد إذا كانت حالته الحالية `shipped` أو `answered`.
</platform_support_policy>"""
