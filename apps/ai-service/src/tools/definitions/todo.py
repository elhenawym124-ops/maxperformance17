from __future__ import annotations

from collections import OrderedDict
from html import escape
from typing import Any, Literal
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

VALID_STATUSES = {"PENDING", "IN_PROGRESS", "DONE", "BLOCKED"}
ACTIVE_STATUSES = {"PENDING", "IN_PROGRESS", "BLOCKED"}
MAX_TODO_ITEMS = 64
MAX_TITLE_CHARS = 400
MAX_STORED_SESSIONS = 500

TODO_INJECTION_HEADER = "[قائمة مهام الخطة النشطة المحفوظة عبر ضغط المحادثة]:"
TODO_INJECTION_FOOTER = "[نهاية قائمة المهام النشطة]"

_STATUS_ALIASES: dict[str, str] = {
    "pending": "PENDING",
    "todo": "PENDING",
    "to_do": "PENDING",
    "open": "PENDING",
    "queued": "PENDING",
    "in_progress": "IN_PROGRESS",
    "inprogress": "IN_PROGRESS",
    "active": "IN_PROGRESS",
    "doing": "IN_PROGRESS",
    "running": "IN_PROGRESS",
    "done": "DONE",
    "complete": "DONE",
    "completed": "DONE",
    "finished": "DONE",
    "blocked": "BLOCKED",
    "cancelled": "BLOCKED",
    "canceled": "BLOCKED",
    "skipped": "BLOCKED",
    "failed": "BLOCKED",
}


def normalize_todo_status(value: Any) -> str:
    """Normalize any case/alias status string to canonical PENDING/IN_PROGRESS/DONE/BLOCKED."""
    raw = str(value or "PENDING").strip().lower().replace("-", "_").replace(" ", "_")
    if raw.upper() in VALID_STATUSES:
        return raw.upper()
    return _STATUS_ALIASES.get(raw, "PENDING")


def _cap_title(title: Any) -> str:
    clean = " ".join(str(title or "").split()).strip()
    if len(clean) > MAX_TITLE_CHARS:
        return clean[: MAX_TITLE_CHARS - 1].rstrip() + "…"
    return clean


def _sanitize_tasks(tasks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deduplicate by id, cap count/length, and strip dangling or cyclic parent pointers."""
    seen: set[int] = set()
    cleaned: list[dict[str, Any]] = []
    for raw in tasks:
        if len(cleaned) >= MAX_TODO_ITEMS:
            break
        try:
            task_id = int(raw.get("id"))
        except (TypeError, ValueError):
            task_id = len(cleaned) + 1
        if task_id in seen:
            continue
        seen.add(task_id)
        title = _cap_title(raw.get("title") or f"خطوة {task_id}")
        status = normalize_todo_status(raw.get("status"))
        entry: dict[str, Any] = {"id": task_id, "title": title, "status": status}
        if raw.get("note"):
            entry["note"] = str(raw["note"])
        parent = raw.get("parent")
        if parent is not None and parent != "":
            try:
                p_id = int(parent)
                if p_id != task_id:
                    entry["parent"] = p_id
            except (TypeError, ValueError):
                pass
        cleaned.append(entry)

    by_id = {item["id"]: item for item in cleaned}
    for item in cleaned:
        p = item.get("parent")
        if p is None:
            continue
        if p not in by_id:
            item.pop("parent", None)
            continue
        # Detect parent cycles
        visited = {item["id"]}
        cur: int | None = p
        while cur is not None:
            if cur in visited:
                item.pop("parent", None)
                break
            visited.add(cur)
            nxt = by_id.get(cur)
            cur = nxt.get("parent") if nxt else None

    return cleaned


class TaskItem(BaseModel):
    id: int = Field(description="Sequential 1-based task ID")
    title: str | None = Field(default=None, description="Clear, actionable task description")
    status: str = Field(
        default="PENDING",
        description="Current execution state of the step: PENDING, IN_PROGRESS, DONE, or BLOCKED",
    )
    parent: int | None = Field(
        default=None,
        description="Optional parent task ID to nest this item as a subtask",
    )
    note: str | None = Field(
        default=None,
        description="Ids, figures or links this step produced that later steps need; kept for the next turns",
    )


class ManageTodoInput(BaseModel):
    action: Literal["create", "update", "get", "clear"] = Field(
        default="get",
        description="Action to perform on the in-session plan checklist ('create', 'update', 'get', 'clear')",
    )
    plan_title: str | None = Field(
        default=None,
        description="Overall mission title (e.g. 'خطة إطلاق وتوسيع حملة كوتشي Dash')",
    )
    tasks: list[TaskItem] | None = Field(
        default=None,
        description="Ordered list of tasks in the checklist with their statuses",
    )
    merge: bool = Field(
        default=False,
        description="When true on action='update', updates only the provided task IDs and appends new ones without erasing untouched steps",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    conversation_id: str | None = Field(default=None, description="Session/thread ID (auto-injected)")


# Bounded LRU in-memory store keyed strictly by (company_id, conversation_id) so concurrent
# agents and conversations in the same company never overwrite each other's plan. After a restart
# `staff_execution.open_plan_block` reads it back from the stored chat.
_ACTIVE_TODO_PLANS: OrderedDict[str, dict[str, Any]] = OrderedDict()


def conversation_key(company_id: str | None, conversation_id: str | None) -> str:
    cid = str(company_id or "default_tenant").strip() or "default_tenant"
    tid = str(conversation_id or "default_session").strip() or "default_session"
    return f"{cid}:{tid}"


def remembered_plan(key: str) -> dict[str, Any] | None:
    return _ACTIVE_TODO_PLANS.get(key)


def remember_plan(key: str, plan: dict[str, Any]) -> None:
    _ACTIVE_TODO_PLANS[key] = plan
    _ACTIVE_TODO_PLANS.move_to_end(key)
    while len(_ACTIVE_TODO_PLANS) > MAX_STORED_SESSIONS:
        _ACTIVE_TODO_PLANS.popitem(last=False)


def get_active_todo_plan(company_id: str | None, conversation_id: str | None) -> dict[str, Any] | None:
    """Return a shallow copy of the active plan for (company_id, conversation_id), if any."""
    key = conversation_key(company_id, conversation_id)
    plan = _ACTIVE_TODO_PLANS.get(key)
    if not plan:
        return None
    _ACTIVE_TODO_PLANS.move_to_end(key)
    return {**plan, "tasks": [dict(t) for t in plan.get("tasks", [])]}


def format_active_todos_for_injection(company_id: str | None, conversation_id: str | None) -> str | None:
    """Render ONLY unfinished tasks (plus active-child parent context) for post-compaction injection.

    A title can quote a page or a customer: it stays text, never markup of the prompt.
    Omitting completed standalone tasks prevents the model from re-running finished work after compression.
    """
    plan = get_active_todo_plan(company_id, conversation_id)
    if not plan or not plan.get("tasks"):
        return None

    tasks = plan["tasks"]
    children: dict[int, list[dict[str, Any]]] = {}
    roots: list[dict[str, Any]] = []
    for item in tasks:
        parent_id = item.get("parent")
        if parent_id is not None:
            children.setdefault(parent_id, []).append(item)
        else:
            roots.append(item)

    markers = {"DONE": "[x]", "IN_PROGRESS": "[>]", "PENDING": "[ ]", "BLOCKED": "[!]"}
    lines: list[str] = []

    def _render(item: dict[str, Any], depth: int) -> bool:
        kid_lines: list[str] = []
        has_active_kid = False
        for kid in children.get(item["id"], []):
            before_len = len(lines)
            active_kid = _render(kid, depth + 1)
            if active_kid:
                has_active_kid = True
                kid_lines.extend(lines[before_len:])
            del lines[before_len:]
        keep = item["status"] in ACTIVE_STATUSES or has_active_kid
        if keep:
            indent = "  " * depth
            lines.append(f"{indent}- {markers.get(item['status'], '[ ]')} {item['id']}. {escape(item['title'], quote=False)} ({item['status']})")
            lines.extend(kid_lines)
        return keep

    for root in roots:
        _render(root, 0)

    if not lines:
        return None

    title = plan.get("title") or "خطة العمل"
    return "\n".join([TODO_INJECTION_HEADER, f"الخطة: {escape(title, quote=False)}", *lines, TODO_INJECTION_FOOTER])


def _build_plan_payload(
    *,
    title: str,
    tasks: list[dict[str, Any]],
    revision: int,
    conversation_id: str | None,
) -> dict[str, Any]:
    sanitized = _sanitize_tasks(tasks)
    completed = sum(1 for t in sanitized if t["status"] == "DONE")
    in_progress = sum(1 for t in sanitized if t["status"] == "IN_PROGRESS")
    blocked = sum(1 for t in sanitized if t["status"] == "BLOCKED")
    return {
        "title": _cap_title(title or "خطة العمل التنفيذية"),
        "tasks": sanitized,
        "total_tasks": len(sanitized),
        "completed_tasks": completed,
        "in_progress_tasks": in_progress,
        "blocked_tasks": blocked,
        "revision": revision,
        "conversation_id": str(conversation_id or "") or None,
    }


async def manage_todo(input_data: ManageTodoInput) -> dict[str, Any]:
    """Hermes-grade Dynamic In-Session TODO & Plan Tracker:
    Session-isolated, revisioned checklist supporting merge updates, subtasks, flexible status aliases,
    and automatic post-compaction preservation of unfinished steps.
    """
    key = conversation_key(input_data.company_id, input_data.conversation_id)
    action = input_data.action
    existing = _ACTIVE_TODO_PLANS.get(key)

    if action == "clear":
        _ACTIVE_TODO_PLANS.pop(key, None)
        return {
            "success": True,
            "action": "clear",
            "plan": None,
            "message": "تم مسح قائمة المهام النشطة لهذه الجلسة.",
        }

    if action == "create":
        if not input_data.tasks:
            return {"success": False, "error": "tasks list is required to create a plan"}

        raw_tasks = [t.model_dump() for t in input_data.tasks]
        next_rev = int((existing or {}).get("revision") or 0) + 1
        plan = _build_plan_payload(
            title=input_data.plan_title or "خطة العمل التنفيذية",
            tasks=raw_tasks,
            revision=next_rev,
            conversation_id=input_data.conversation_id,
        )
        remember_plan(key, plan)

        return {
            "success": True,
            "action": "create",
            "plan": plan,
            "message": f"تم إنشاء خطة العمل ({plan['title']}) بعدد {plan['total_tasks']} خطوات بنجاح.",
        }

    if action == "update":
        if not existing and not input_data.tasks:
            return {"success": False, "error": "No existing plan found to update"}

        existing_title = input_data.plan_title or (existing["title"] if existing else "خطة العمل")
        next_rev = int((existing or {}).get("revision") or 0) + 1

        if input_data.tasks:
            incoming = [t.model_dump() for t in input_data.tasks]
            if input_data.merge and existing and existing.get("tasks"):
                merged_by_id: dict[int, dict[str, Any]] = {int(t["id"]): dict(t) for t in existing["tasks"]}
                order: list[int] = [int(t["id"]) for t in existing["tasks"]]
                for patch in incoming:
                    tid = int(patch["id"])
                    if tid in merged_by_id:
                        cur = merged_by_id[tid]
                        if patch.get("title"):
                            cur["title"] = patch["title"]
                        if patch.get("status"):
                            cur["status"] = normalize_todo_status(patch["status"])
                        if patch.get("note"):
                            cur["note"] = patch["note"]
                        if patch.get("parent") is not None:
                            cur["parent"] = patch["parent"]
                    else:
                        merged_by_id[tid] = {
                            "id": tid,
                            "title": patch.get("title") or f"خطوة {tid}",
                            "status": normalize_todo_status(patch.get("status")),
                            "note": patch.get("note"),
                            **({"parent": patch["parent"]} if patch.get("parent") is not None else {}),
                        }
                        order.append(tid)
                final_tasks = [merged_by_id[i] for i in order]
            else:
                final_tasks = incoming

            plan = _build_plan_payload(
                title=existing_title,
                tasks=final_tasks,
                revision=next_rev,
                conversation_id=input_data.conversation_id,
            )
            remember_plan(key, plan)
            return {
                "success": True,
                "action": "update",
                "plan": plan,
                "message": f"تم تحديث خطة العمل: {plan['completed_tasks']}/{plan['total_tasks']} مكتملة.",
            }

        assert existing is not None
        updated_existing = _build_plan_payload(
            title=existing_title,
            tasks=existing.get("tasks", []),
            revision=next_rev,
            conversation_id=input_data.conversation_id,
        )
        remember_plan(key, updated_existing)
        return {"success": True, "action": "update", "plan": updated_existing}

    # action == "get"
    plan = get_active_todo_plan(input_data.company_id, input_data.conversation_id)
    if not plan:
        return {
            "success": True,
            "action": "get",
            "has_active_plan": False,
            "message": "لا توجد خطة عمل نشطة حالياً في هذه الجلسة.",
        }

    return {
        "success": True,
        "action": "get",
        "has_active_plan": True,
        "plan": plan,
    }


def format_todo_result(result: dict[str, Any]) -> str:
    """Format TODO execution cleanly for chat interface."""
    if not result.get("success"):
        return f"تعذر تحديث خطة العمل: {result.get('error')}"

    plan = result.get("plan")
    if not plan or not plan.get("tasks"):
        return result.get("message", "تم تنفيذ عملية الخطة بنجاح.")

    lines = [f"### 📋 {plan.get('title', 'خطة العمل التنفيذية')}:"]
    for t in plan.get("tasks", []):
        icon = "✅" if t["status"] == "DONE" else ("⏳" if t["status"] == "IN_PROGRESS" else ("⚠️" if t["status"] == "BLOCKED" else "⚪"))
        prefix = "  " if t.get("parent") is not None else ""
        lines.append(f"{prefix}- {icon} **خطوة {t['id']}:** {t['title']} `[{t['status']}]`")

    lines.append(f"\n*الإنجاز: {plan.get('completed_tasks', 0)} من أصل {plan.get('total_tasks', len(plan.get('tasks', [])))} خطوات مكتملة.*")
    return "\n".join(lines)


todo_tool = FunctionTool(
    name="manage_todo",
    description=(
        "Hermes-grade In-Session Dynamic Plan & TODO Tracker: Creates and updates live session-isolated "
        "checklists for complex multi-step missions (supports merge=true partial updates, subtasks via parent, "
        "and automatic preservation across context compression)."
    ),
    func=manage_todo,
    input_model=ManageTodoInput,
    format_result=format_todo_result,
    facts=ToolFacts("خطة المهام", "direct"),
)

__all_tools__ = [
    todo_tool,
]
