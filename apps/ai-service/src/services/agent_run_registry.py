"""Detached agent-run event registry for resilient chat streaming.

Every ``/admin/agents/chat/stream`` run executes detached from its HTTP
connection: events are recorded in-process (and mirrored to Redis Streams
when Redis is available) so a reconnecting client can resume exactly where
it dropped, using ``resume_run_id`` + ``last_event_id`` — including runs
that finished while nobody was listening.

Wire contract (additive only):
- ``run_started`` gains ``run_id``.
- Every SSE frame gains an ``id: <seq>`` line.
- New events: ``run_resumed``, ``run_not_found``.
- Heartbeats are SSE comments (``: ping``) — ignored by every parser.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import structlog

from src.services.redis_client import redis_client

logger = structlog.get_logger(__name__)

# Fire-and-forget tasks must stay referenced until they finish (RUF006).
_background_tasks: set[asyncio.Task] = set()


def spawn(coro) -> asyncio.Task:
    task = asyncio.ensure_future(coro)
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return task

# Finished runs stay resumable for 30 minutes; their Redis mirror lives 2h.
RUN_TTL_SECONDS = 30 * 60
REDIS_EVENT_TTL_SECONDS = 2 * 60 * 60
# Bounded per run: agent turns emit tool events + text deltas; 4000 covers it.
MAX_EVENTS_PER_RUN = 4000
TERMINAL_EVENTS = ("run_finished", "run_error")


@dataclass
class RunEvent:
    seq: int
    name: str
    data: dict[str, Any]


@dataclass
class RunState:
    run_id: str
    company_id: str
    thread_id: str
    agent_id: str | None
    seq: int = 0
    events: list[RunEvent] = field(default_factory=list)
    subscribers: set[asyncio.Queue] = field(default_factory=set)
    status: str = "running"  # running | finished | error
    final: dict[str, Any] | None = None
    terminal_published: bool = False
    created_at: float = field(default_factory=time.monotonic)

    @property
    def expired(self) -> bool:
        return self.status != "running" and (time.monotonic() - self.created_at) > RUN_TTL_SECONDS


_RUNS: dict[str, RunState] = {}


def _prune_expired() -> None:
    for rid in [rid for rid, run in _RUNS.items() if run.expired]:
        _RUNS.pop(rid, None)


def _stream_key(run_id: str) -> str:
    return f"ai:run:{run_id}:events"


def _meta_key(run_id: str) -> str:
    return f"ai:run:{run_id}:meta"


def _final_key(run_id: str) -> str:
    return f"ai:run:{run_id}:final"


def _redis() -> Any:
    return redis_client._client if redis_client.available else None


async def create_run(company_id: str, thread_id: str, agent_id: str | None = None) -> RunState:
    _prune_expired()
    run = RunState(run_id=uuid.uuid4().hex, company_id=company_id, thread_id=thread_id, agent_id=agent_id)
    _RUNS[run.run_id] = run
    client = _redis()
    if client:
        try:
            await client.set(
                _meta_key(run.run_id),
                json.dumps({"company_id": company_id, "thread_id": thread_id}),
                ex=REDIS_EVENT_TTL_SECONDS,
            )
        except Exception as exc:  # Redis hiccup must never break a chat
            logger.warning("run_registry_meta_write_failed", error=str(exc), run_id=run.run_id)
    return run


def publish(run: RunState, name: str, data: dict[str, Any]) -> RunEvent:
    """Record one event, wake live subscribers, and mirror it to Redis.

    Sync + non-blocking: called from the agent's live-event callback inside a
    running loop. The Redis write is fire-and-forget.
    """
    run.seq += 1
    if len(run.events) >= MAX_EVENTS_PER_RUN:
        run.events.pop(0)
    event = RunEvent(seq=run.seq, name=name, data=data)
    run.events.append(event)
    for queue in list(run.subscribers):
        queue.put_nowait(event)
    client = _redis()
    if client:
        try:
            spawn(
                client.xadd(
                    _stream_key(run.run_id),
                    {"seq": run.seq, "name": name, "data": json.dumps(data, ensure_ascii=False, default=str)},
                    maxlen=MAX_EVENTS_PER_RUN,
                )
            )
            spawn(client.expire(_stream_key(run.run_id), REDIS_EVENT_TTL_SECONDS))
        except RuntimeError:
            pass  # no running loop (tests calling publish directly)
        except Exception as exc:
            logger.warning("run_registry_publish_failed", error=str(exc), run_id=run.run_id)
    return event


async def finish_run(run: RunState, status: str, final: dict[str, Any]) -> None:
    run.status = status
    run.final = final
    client = _redis()
    if client:
        try:
            await client.set(
                _final_key(run.run_id),
                json.dumps(final, ensure_ascii=False, default=str),
                ex=REDIS_EVENT_TTL_SECONDS,
            )
        except Exception as exc:
            logger.warning("run_registry_final_write_failed", error=str(exc), run_id=run.run_id)


def subscribe(run: RunState) -> asyncio.Queue:
    queue: asyncio.Queue = asyncio.Queue()
    run.subscribers.add(queue)
    return queue


def unsubscribe(run: RunState, queue: asyncio.Queue) -> None:
    run.subscribers.discard(queue)


def close(run: RunState) -> None:
    """Wake every subscriber with the end-of-stream sentinel."""
    for queue in list(run.subscribers):
        queue.put_nowait(None)


def get_run(run_id: str) -> RunState | None:
    run = _RUNS.get(run_id)
    if run and run.expired:
        _RUNS.pop(run_id, None)
        return None
    return run


class ResumeHandle:
    """Normalized result of resolving a resume request."""

    def __init__(
        self,
        kind: str,
        run: RunState | None = None,
        replay: list[RunEvent] | None = None,
        finished: bool = False,
        final: dict[str, Any] | None = None,
        last_entry_id: str | None = None,
    ) -> None:
        self.kind = kind  # memory | redis | not_found
        self.run = run
        self.replay = replay or []
        self.finished = finished
        self.final = final
        self.last_entry_id = last_entry_id


async def resolve_resume(run_id: str, company_id: str, last_seq: int) -> ResumeHandle:
    """Resolve a resume request against memory first, then the Redis mirror."""
    _prune_expired()
    run = _RUNS.get(run_id)
    if run:
        if run.company_id != company_id:
            return ResumeHandle("not_found")  # cross-tenant probe: say nothing
        replay = [event for event in run.events if event.seq > last_seq]
        if run.status != "running":
            return ResumeHandle("memory", run=run, replay=replay, finished=True, final=run.final)
        return ResumeHandle("memory", run=run, replay=replay)

    # Not in this process: the Redis mirror covers runs from any worker.
    return await _resolve_resume_redis(run_id, company_id, last_seq)


async def _resolve_resume_redis(run_id: str, company_id: str, last_seq: int) -> ResumeHandle:
    client = _redis()
    if not client:
        return ResumeHandle("not_found")
    try:
        meta_raw = await client.get(_meta_key(run_id))
        if not meta_raw:
            return ResumeHandle("not_found")
        meta = json.loads(meta_raw)
        if meta.get("company_id") != company_id:
            return ResumeHandle("not_found")
        entries = await client.xrange(_stream_key(run_id), min=f"({last_seq}", max="+")
        replay: list[RunEvent] = []
        for _entry_id, fields in entries:
            replay.append(
                RunEvent(
                    seq=int(fields.get("seq", 0)),
                    name=str(fields.get("name", "")),
                    data=json.loads(fields.get("data") or "{}"),
                )
            )
        final_raw = await client.get(_final_key(run_id))
        final = json.loads(final_raw) if final_raw else None
        has_terminal = any(event.name in TERMINAL_EVENTS for event in replay)
        last_entry_id = entries[-1][0] if entries else "$"
        return ResumeHandle(
            "redis",
            replay=replay,
            finished=final is not None or has_terminal,
            final=final,
            last_entry_id=last_entry_id,
        )
    except Exception as exc:
        logger.warning("run_registry_redis_resume_failed", error=str(exc), run_id=run_id)
        return ResumeHandle("not_found")


# ~10 minutes of silence on a redis tail before giving up (15s per cycle).
REDIS_TAIL_MAX_IDLE_CYCLES = 40


async def tail_redis(run_id: str, after_entry_id: str = "$") -> AsyncIterator[RunEvent | None]:
    """Yield events appended to the Redis mirror, or ``None`` on each idle cycle."""
    client = _redis()
    if not client:
        return
    key = _stream_key(run_id)
    idle_cycles = 0
    while True:
        try:
            result = await client.xread({key: after_entry_id}, block=15000, count=100)
        except Exception as exc:
            logger.warning("run_registry_redis_tail_failed", error=str(exc), run_id=run_id)
            return
        if not result:
            idle_cycles += 1
            if idle_cycles >= REDIS_TAIL_MAX_IDLE_CYCLES:
                return
            yield None  # idle — caller emits a keep-alive ping
            continue
        idle_cycles = 0
        for entry_id, fields in result[0][1]:
            after_entry_id = entry_id
            yield RunEvent(
                seq=int(fields.get("seq", 0)),
                name=str(fields.get("name", "")),
                data=json.loads(fields.get("data") or "{}"),
            )
