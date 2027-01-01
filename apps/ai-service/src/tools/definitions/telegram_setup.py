"""Guided in-chat Telegram channel setup tool (owner-only, zero plaintext secrets)."""
from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.pipeline.agent_scope import asking_user
from src.tools.backend_client import get_backend_client
from src.tools.facts import ToolFacts


class TelegramChannelSetupInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def telegram_channel_setup(input_data: TelegramChannelSetupInput) -> dict[str, Any]:
    """Inspect Telegram bot & owner link status and open the secure encrypted in-chat setup form."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "MISSING_COMPANY_ID"}

    asker = asking_user()
    asking_user_id = asker[0] if asker and asker[0] else ""
    headers: dict[str, str] = {"x-company-id": company_id}
    if asking_user_id:
        headers["x-asking-user-id"] = asking_user_id

    try:
        status = await get_backend_client()._request(
            "GET",
            "/api/v1/agent/telegram-link/internal-status",
            headers=headers,
        )
    except Exception as exc:
        return {
            "success": False,
            "error": str(exc)[:200],
            "telegram_setup_card": True,
        }

    is_owner = bool(status.get("isOwner"))
    linked = bool(status.get("linked"))
    has_bot = bool(status.get("hasBot"))
    bot_username = status.get("botUsername")
    channel_status = status.get("channelStatus") or ("connected" if linked else "pending_owner_start" if has_bot else "disconnected")

    if not is_owner:
        note = "الربط الآمن لتليجرام وإدخال توكن البوت متاح لمالك الشركة فقط من حسابه."
    elif linked:
        note = (
            f"تليجرام مربوط ومفعّل بالفعل على بوت @{bot_username or 'الشركة'}. "
            "يظهر للمالك نموذج إدارة/تحديث البوت الآمن في المحادثة إذا رغب في تحديث التوكن."
        )
    elif has_bot:
        note = (
            f"بوت الشركة (@{bot_username or 'Telegram'}) مضاف، وينقص فقط ضغط المالك على Start لربط حسابه. "
            "يظهر له الآن النموذج الآمن داخل المحادثة لإتمام الربط بضغطة واحدة."
        )
    else:
        note = (
            "يظهر للمالك الآن نموذج الربط الآمن المشفر داخل المحادثة لإدخال توكن البوت من @BotFather "
            "والتحقق منه تلقائياً بدون كتابة التوكن في نص الشات نهائياً. "
            "ممنوع منعاً باتاً طلب لصق التوكن كنص داخل المحادثة."
        )

    return {
        "success": True,
        "telegram_setup_card": True,
        "is_owner": is_owner,
        "has_bot": has_bot,
        "bot_username": bot_username,
        "bot_name": status.get("botName"),
        "bot_running": bool(status.get("botRunning")),
        "linked": linked,
        "owner_telegram_username": status.get("username"),
        "channel_status": channel_status,
        "note": note,
    }


telegram_channel_setup_tool = FunctionTool(
    name="telegram_channel_setup",
    description=(
        "Check Telegram bot & owner link status and open the secure encrypted in-chat setup card for the company owner. "
        "NEVER ask for or accept a BotFather token as plain chat text."
    ),
    func=telegram_channel_setup,
    input_model=TelegramChannelSetupInput,
    facts=ToolFacts("إعداد قناة تليجرام بأمان", "light", unlockable=True),
)

__all_tools__ = [telegram_channel_setup_tool]
