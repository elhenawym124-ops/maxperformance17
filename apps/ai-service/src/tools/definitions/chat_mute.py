"""Per-conversation temporary AI mute tool (Hermes Chat Mute pattern).

When a human sales/support agent steps into a specific customer WhatsApp/Messenger conversation,
they (or the manager agent) can mute AI auto-replies on that ONE customer thread for 30m / 1h / 2h
without pausing the agent for the rest of the store's customers.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Any, Literal

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.facts import ToolFacts

MAX_MUTED_THREADS = 2_000
MIN_MUTE_MINUTES = 5
MAX_MUTE_MINUTES = 24 * 60  # 24 hours

# Keyed strictly by "{company_id}:{conversation_id}" -> {"expires_at": float, "reason": str, "muted_at": float}
_MUTED_CONVERSATIONS: OrderedDict[str, dict[str, Any]] = OrderedDict()


def _mute_key(company_id: str | None, conversation_id: str | None) -> str:
    cid = str(company_id or "default_tenant").strip() or "default_tenant"
    tid = str(conversation_id or "").strip()
    return f"{cid}:{tid}"


def _prune_expired(now: float | None = None) -> None:
    ts = now if now is not None else time.time()
    expired = [k for k, v in _MUTED_CONVERSATIONS.items() if float(v.get("expires_at", 0)) <= ts]
    for k in expired:
        _MUTED_CONVERSATIONS.pop(k, None)


def is_conversation_muted(company_id: str | None, conversation_id: str | None, *, now: float | None = None) -> bool:
    """Fast O(1) check used by customer auto-reply pipelines to respect temporary staff takeover mutes."""
    if not conversation_id:
        return False
    ts = now if now is not None else time.time()
    key = _mute_key(company_id, conversation_id)
    rec = _MUTED_CONVERSATIONS.get(key)
    if not rec:
        return False
    if float(rec.get("expires_at", 0)) <= ts:
        _MUTED_CONVERSATIONS.pop(key, None)
        return False
    return True


class ManageChatMuteInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    action: Literal["mute", "unmute", "status", "list"] = Field(
        default="status",
        description="Action: 'mute' a specific customer conversation, 'unmute', check 'status', or 'list' active mutes",
    )
    conversation_id: str | None = Field(
        default=None,
        description="Target customer conversation/thread ID to mute or unmute",
    )
    duration_minutes: int = Field(
        default=60,
        ge=MIN_MUTE_MINUTES,
        le=MAX_MUTE_MINUTES,
        description="How many minutes to mute AI auto-replies on this conversation (5..1440, default 60)",
    )
    reason: str | None = Field(
        default=None,
        description="Optional short Arabic note (e.g. 'تدخل موظف المبيعات يدويًا')",
    )


async def manage_chat_mute_handler(input_data: ManageChatMuteInput) -> dict[str, Any]:
    now = time.time()
    _prune_expired(now)
    cid = str(input_data.company_id or "default_tenant").strip() or "default_tenant"
    tid = str(input_data.conversation_id or "").strip()

    if input_data.action == "list":
        prefix = f"{cid}:"
        active = []
        for k, rec in _MUTED_CONVERSATIONS.items():
            if not k.startswith(prefix):
                continue
            rem = max(0, int((float(rec["expires_at"]) - now) / 60))
            active.append(
                {
                    "conversation_id": k[len(prefix) :],
                    "remaining_minutes": rem,
                    "reason": rec.get("reason") or "",
                }
            )
        return {
            "success": True,
            "action": "list",
            "muted": active,
            "count": len(active),
        }

    if not tid:
        return {"success": False, "error": "conversation_id is required for mute/unmute/status"}

    key = _mute_key(cid, tid)

    if input_data.action == "mute":
        mins = max(MIN_MUTE_MINUTES, min(int(input_data.duration_minutes or 60), MAX_MUTE_MINUTES))
        expires_at = now + mins * 60
        reason = " ".join(str(input_data.reason or "تدخل بشري مؤقت").split()).strip()[:160]
        _MUTED_CONVERSATIONS[key] = {
            "muted_at": now,
            "expires_at": expires_at,
            "duration_minutes": mins,
            "reason": reason,
        }
        _MUTED_CONVERSATIONS.move_to_end(key)
        while len(_MUTED_CONVERSATIONS) > MAX_MUTED_THREADS:
            _MUTED_CONVERSATIONS.popitem(last=False)
        return {
            "success": True,
            "action": "mute",
            "conversation_id": tid,
            "duration_minutes": mins,
            "reason": reason,
            "message": f"تم كتم الرد التلقائي مؤقتًا على المحادثة ({tid}) لمدة {mins} دقيقة دون التأثير على باقي العملاء.",
        }

    if input_data.action == "unmute":
        existed = _MUTED_CONVERSATIONS.pop(key, None) is not None
        return {
            "success": True,
            "action": "unmute",
            "conversation_id": tid,
            "was_muted": existed,
            "message": f"تم إلغاء الكتم وإعادة تفعيل الرد التلقائي على المحادثة ({tid})."
            if existed
            else f"المحادثة ({tid}) ليست مكتومة حاليًا.",
        }

    # status
    rec = _MUTED_CONVERSATIONS.get(key)
    if not rec:
        return {"success": True, "action": "status", "conversation_id": tid, "muted": False}
    rem = max(0, int((float(rec["expires_at"]) - now) / 60))
    return {
        "success": True,
        "action": "status",
        "conversation_id": tid,
        "muted": True,
        "remaining_minutes": rem,
        "reason": rec.get("reason") or "",
    }


chat_mute_tool = FunctionTool(
    name="manage_chat_mute",
    description=(
        "Temporarily mute or unmute AI auto-replies on a single customer conversation (5..1440 minutes) "
        "when a human staff member steps in, without pausing the agent for other customers."
    ),
    func=manage_chat_mute_handler,
    input_model=ManageChatMuteInput,
    facts=ToolFacts("كتم المحادثة مؤقتًا", "light"),
)

# This file exports no tools on purpose, so no agent is offered this one: nothing in the reply path asks
# is_conversation_muted, and the tool would answer "muted" while the customer keeps getting automatic replies.
# The list of muted conversations also lives in one process and is lost on a restart. Once both are solved, export
# the tool like the other definition files do and add it to MANAGER_CHAT_SELF_TOOLS.
