"""Per-task skill allowlist for ``load_skill``.

The tool gateway authorizes tool *names*, but ``load_skill`` takes a skill id
from the model. Without a per-task allowlist any agent could read every
platform skill by guessing its id (OWASP LLM08 hidden-context exposure).

``BaseAgent.process_task`` binds the verified agent's allowed skills here for
the duration of one task. Context vars are per-asyncio-task, so concurrent
chats cannot leak into each other.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass


@dataclass(frozen=True)
class SkillScope:
    company_id: str
    allowed_skills: frozenset[str]


_current: ContextVar[SkillScope | None] = ContextVar("maxp_skill_scope", default=None)


@contextmanager
def skill_scope(company_id: str | None, allowed_skills: Iterable[str] | None) -> Iterator[None]:
    """Bind the running agent's skill allowlist for one task."""
    scope = SkillScope(
        company_id=str(company_id or ""),
        allowed_skills=frozenset(str(s) for s in (allowed_skills or ()) if str(s).strip()),
    )
    token = _current.set(scope)
    try:
        yield
    finally:
        _current.reset(token)


def current_skill_scope() -> SkillScope | None:
    """Verified skill scope of the task being executed, if any."""
    return _current.get()
