"""What the platform must know about a tool, written once: in the tool's own definition.

    order_cancel_tool = FunctionTool(
        name="order_cancel",
        ...
        facts=ToolFacts("إلغاء طلب", "approval", always_ask=True),
    )

Every list of tools other modules use (WRITE_TOOL_NAMES, MERCHANT_OPS_ONLY_TOOLS, ...) is computed from these, and so
are the Arabic names in the site, the backend and the Studio app. A new tool needs two things: its facts, and a
template's agent.json or role_tools.yaml that gives it to somebody. After adding or renaming one, run
``python -m scripts.build_tool_labels``.
"""

from __future__ import annotations

import importlib
from collections.abc import Callable, Iterable, Iterator, Set
from dataclasses import dataclass
from typing import Any, Literal

# read      only looks
# light     does something at once, but small or internal (hands the chat over, makes an image, refreshes a copy).
#           Treated like a read, also for partner agencies, except in a preview: there it only gets a made-up answer
#           (`approval_policy.only_reads`). A tool that saves or tells anybody anything is never a "read"
# direct    changes data and runs at once, on purpose
# approval  waits for a person
# A preview offers the last two as a real chat does, and answers them the same made-up way
Access = Literal["read", "light", "direct", "approval"]

# staff       never in a customer conversation or a preview of one
# training    the same, and only about the agent itself: its instructions, rules and skills
# owner_chat  only while the owner writes from their own WhatsApp or Telegram
# signed_in   only for a person whose own companies it may read
# asker       must know who is asking
Audience = Literal["staff", "training", "owner_chat", "signed_in", "asker"]


@dataclass(frozen=True)
class ToolFacts:
    label: str  # Arabic name shown to people
    access: Access
    only: tuple[Audience, ...] = ()
    always_ask: bool = False  # waits for a person even when the agent may act without asking
    basic: bool = False  # what an agent gets when nobody gave it any tools
    unlockable: bool = False  # part of what unlock_advanced_tools opens
    carrier: str | None = None  # carrier capability it needs, see carrier_scope.py
    app: str | None = None  # marketplace app it belongs to, when its name does not say so (app_bindings.py)
    read_actions: tuple[str, ...] = ()  # values of `action` that only look, in a tool that otherwise does something
    refuses: Callable[[Any], dict[str, Any] | None] | None = None  # why an incomplete call is turned down; a preview asks it too


TOOL_FACTS: dict[str, ToolFacts] = {}


def load(tools: Iterable[Any], skills: Iterable[Any]) -> list[str]:
    """Collect the facts once every tool is defined. Returns the tools that came without any: those wait for approval."""
    missing: list[str] = []
    for item in [*tools, *skills]:
        if item.name in TOOL_FACTS:
            continue  # a skill under the name of a tool: the tool is the one that runs
        facts = TOOL_FACTS.get(getattr(item, "runs", None) or "") or getattr(item, "facts", None)
        if facts is None:
            missing.append(item.name)
            facts = ToolFacts(item.name, "approval")
        TOOL_FACTS[item.name] = facts
    return missing


def _all_facts() -> dict[str, ToolFacts]:
    if not TOOL_FACTS:
        importlib.import_module("src.tools.registry")
        if not TOOL_FACTS:
            raise RuntimeError("A list of tools was read while the tools are still loading: read it inside a function")
    return TOOL_FACTS


def facts_of(name: str) -> ToolFacts | None:
    return _all_facts().get(name)


class ToolNames(Set[str]):
    """The names of the tools whose facts match. Computed on first use, so any module may declare one."""

    def __init__(self, test: Callable[[ToolFacts], bool], *also: str, prefix: str = "") -> None:
        self._test, self._also, self._prefix = test, also, prefix
        self._names: frozenset[str] | None = None

    def _get(self) -> frozenset[str]:
        if self._names is None:
            found = (name for name, facts in _all_facts().items() if name.startswith(self._prefix) and self._test(facts))
            self._names = frozenset(found) | {*self._also}
        return self._names

    def __contains__(self, name: object) -> bool:
        return name in self._get()

    def __iter__(self) -> Iterator[str]:
        return iter(self._get())

    def __len__(self) -> int:
        return len(self._get())

    def __repr__(self) -> str:
        return f"ToolNames({sorted(self._get())})"

    @classmethod
    def _from_iterable(cls, names: Iterable[str]) -> set[str]:  # type: ignore[override]
        return set(names)
