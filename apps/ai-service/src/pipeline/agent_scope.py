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

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_current_agent: ContextVar[tuple[str, str]] = ContextVar("maxp_current_agent", default=("", ""))


@contextmanager
def agent_scope(agent_id: str | None, agent_role: str | None) -> Iterator[None]:
    """Bind the running agent for the duration of one task."""
    token = _current_agent.set((str(agent_id or "").strip(), str(agent_role or "").strip()))
    try:
        yield
    finally:
        _current_agent.reset(token)


def current_agent_id() -> str | None:
    """Verified agent id of the task being executed, if any."""
    return _current_agent.get()[0] or None


def current_agent_role() -> str | None:
    """Verified agent role of the task being executed, if any."""
    return _current_agent.get()[1] or None
