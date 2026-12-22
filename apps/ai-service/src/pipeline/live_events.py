"""Live progress of one chat turn: tools as they run, the reply as it is written.

Only the stream endpoint binds a listener, and only the skills pipeline
publishes. A running tool never sees the listener, so an agent that a tool
delegates to cannot write into the chat of the agent that called it.

The live text is a preview: ``validate_reply`` still decides the final reply,
which replaces it. It is filtered the same way before anyone sees it.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

Listener = Callable[[str, dict[str, Any]], None]

_listener: ContextVar[Listener | None] = ContextVar("maxp_live_listener", default=None)

_PUBLISH_EVERY_S = 0.08
# Filtering rereads the whole text, on the event loop every other chat shares:
# wait this many times what the last update cost, so a long reply updates less often.
_COST_BACKOFF = 10
# ...but never longer than this: the first update after a restart also builds the
# tool-name filter, and that one slow update must not hold back the whole reply.
_MAX_PAUSE_S = 0.5

# Never shown live: reasoning still being written, tool-call syntax, JSON
# contracts and scratchpad prefixes. validate_reply turns these into a reply.
_NOT_A_REPLY_RE = re.compile(
    r"<(think|thought|antThinking|function)\b(?!.*</\1)"
    r"|<[|｜]|CALL_TOOL:|InternalID:|```json|\A\s*[{⚠]",
    re.IGNORECASE | re.DOTALL,
)
_UNFINISHED_WORD_RE = re.compile(r"\S+\Z")


@contextmanager
def live_listener(listener: Listener | None) -> Iterator[None]:
    """Bind who receives live events for the duration of one task."""
    token = _listener.set(listener)
    try:
        yield
    finally:
        _listener.reset(token)


def emit_live(event: str, **data: Any) -> None:
    listener = _listener.get()
    if listener is not None:
        listener(event, data)


def _hold_unfinished_table(text: str) -> str:
    """Release a table row by row, and its header only with the rule under it."""
    lines = text.split("\n")
    if not lines[-1].strip() or lines[-1].lstrip().startswith("|"):
        lines.pop()
    is_row = [line.lstrip().startswith("|") for line in lines[-2:]]
    if is_row and is_row[-1] and not (len(is_row) == 2 and is_row[0]):
        lines.pop()
    return "\n".join(lines)


def _presentable(ctx: Any, text: str, *, finished: bool) -> str:
    from src.pipeline.stages.validate_reply import _sanitize_final_text

    if not finished:
        # A half-written key, tag or number is not recognisable yet, so it is
        # held back before the check below, not after it.
        text = _hold_unfinished_table(_UNFINISHED_WORD_RE.sub("", text))
    stop = _NOT_A_REPLY_RE.search(text)
    if stop:
        text = text[: stop.start()]
    if text.count("**") % 2:
        before, _, after = text.rpartition("**")
        text = before + after
    return _sanitize_final_text(ctx, text, log=False)


class LiveReply:
    """The text of one model call, published while the model writes it."""

    def __init__(self, ctx: Any) -> None:
        self._ctx = ctx
        self._text = ""
        self._shown = ""
        self._next_at = 0.0

    @classmethod
    def start(cls, ctx: Any) -> LiveReply | None:
        return cls(ctx) if _listener.get() is not None else None

    def feed(self, delta: str) -> None:
        self._text += delta
        started = time.monotonic()
        if started >= self._next_at:
            self._publish(_presentable(self._ctx, self._text, finished=False))
            cost = time.monotonic() - started
            self._next_at = started + min(max(_PUBLISH_EVERY_S, cost * _COST_BACKOFF), _MAX_PAUSE_S)

    def finish(self, response: Any) -> None:
        if getattr(response, "tool_calls", None):
            # Text next to a tool call is not the reply: the next call writes it.
            emit_live("text_delta", delta="", replace=True)
            return
        self._publish(_presentable(self._ctx, getattr(response, "text", "") or "", finished=True))

    def _publish(self, text: str) -> None:
        if text == self._shown:
            return
        if self._shown and text.startswith(self._shown):
            emit_live("text_delta", delta=text[len(self._shown):])
        else:
            emit_live("text_delta", delta=text, replace=True)
        self._shown = text
