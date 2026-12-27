"""Per-request agent scope for pipeline tool calls.

The chat pipeline has always injected the *tenant* (``company_id``) into tool
arguments, but never **who** is running: a profile-chat manager talking to one
agent looked exactly like any other agent of the company. Tools that edit the
agent itself (``manage_agent_skill`` / ``update_agent_identity`` /
``record_learned_rule``) then had to guess the target agent with a heuristic
("first MEDIA_BUYER, else the newest one") and could hit the wrong agent.

This module keeps the verified agent identity in a context var for the
duration of one task, so tools can resolve it without the LLM ever supplying
it. Context vars are per-task (asyncio-safe), so concurrent chats cannot leak
into each other.

Approval execution (``ApprovalService._execute_action``) runs outside the
pipeline: there the agent id is read back from the stored ``action_args``
instead, so nothing depends on this module being set.
"""

from __future__ import annotations

import base64
import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_current_agent: ContextVar[tuple[str, str, str]] = ContextVar(
    "maxp_current_agent", default=("", "", "")
)
_asking_user: ContextVar[tuple[str, str]] = ContextVar("maxp_asking_user", default=("", ""))
_NAME_SPLIT_RE = re.compile(r"\s*[—|]\s*|\s+-\s+")


@contextmanager
def agent_scope(
    agent_id: str | None,
    agent_role: str | None,
    agent_name: str | None = None,
) -> Iterator[None]:
    """Bind the running agent identity for the duration of one task."""
    token = _current_agent.set(
        (
            str(agent_id or "").strip(),
            str(agent_role or "").strip(),
            str(agent_name or "").strip(),
        )
    )
    try:
        yield
    finally:
        _current_agent.reset(token)


@contextmanager
def asking_user_scope(user_id: str | None, company_id: str | None) -> Iterator[None]:
    """Bind the signed-in person a tool runs for and the company they have open.

    Set only by the chat pipeline, for dashboard chats.
    """
    token = _asking_user.set((str(user_id or "").strip(), str(company_id or "").strip()))
    try:
        yield
    finally:
        _asking_user.reset(token)


def asking_user() -> tuple[str, str] | None:
    """(user id, open company id) of this tool call; None on every other path (customers, API keys, scheduled runs)."""
    user_id, company_id = _asking_user.get()
    return (user_id, company_id) if user_id and company_id else None


def current_agent_id() -> str | None:
    """Verified agent id of the task being executed, if any."""
    return _current_agent.get()[0] or None


def current_agent_role() -> str | None:
    """Verified agent role of the task being executed, if any."""
    return _current_agent.get()[1] or None


def current_agent_name() -> str | None:
    """Verified full profile name of the task being executed, if any."""
    return _current_agent.get()[2] or None


def current_agent_short_name() -> str | None:
    """Short attribution name (e.g. 'ياسمين' from 'ياسمين — مسؤولة الدعم الفني')."""
    full = current_agent_name()
    if not full:
        return None
    short = _NAME_SPLIT_RE.split(full, maxsplit=1)[0].strip()
    return short or full


def agent_attribution_headers() -> dict[str, str]:
    """ASCII-safe internal HTTP headers carrying the running AI agent's identity."""
    headers: dict[str, str] = {}
    agent_id = current_agent_id()
    short_name = current_agent_short_name()
    if agent_id:
        headers["x-agent-id"] = agent_id
    if short_name:
        headers["x-agent-name-b64"] = base64.b64encode(short_name.encode("utf-8")).decode("ascii")
    return headers


def sign_agent_message(message: str, agent_name: str | None = None) -> str:
    """Append an agent signature line only when running as a named AI agent."""
    text = str(message or "").strip()
    name = (agent_name if agent_name is not None else current_agent_short_name()) or ""
    name = name.strip()
    if not text or not name:
        return text
    tail = text[-120:]
    if f"— {name}" in tail or f"- {name}" in tail or f"[{name}]" in tail or tail.endswith(name):
        return text
    return f"{text}\n— {name}"

