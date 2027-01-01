from __future__ import annotations

import asyncio
import json
import time

import httpx

from src.agents.outbound_webhooks import (
    deliver_outbound_webhook,
    redact_webhook_payload,
    sign_webhook_body,
    validate_webhook_url,
    verify_webhook_signature,
)
from src.tools.definitions.chat_mute import (
    ManageChatMuteInput,
    _MUTED_CONVERSATIONS,
    is_conversation_muted,
    manage_chat_mute_handler,
)
import src.tools.registry  # noqa: F401  (registers every tool)
from src.skills.registry import get_skill_registry
from src.tools.runtime_inventory import MANAGER_CHAT_SELF_TOOLS


def test_webhook_ssrf_guard_redaction_and_hmac_signing():
    assert validate_webhook_url("http://127.0.0.1:8080/hook")[0] is False
    assert validate_webhook_url("http://localhost/hook")[0] is False
    assert validate_webhook_url("http://192.168.1.5/hook")[0] is False
    assert validate_webhook_url("https://hooks.n8n.example.com/maxp")[0] is True

    redacted = redact_webhook_payload(
        {"note": "Bearer sk-secret12345678901234567890", "api_key": "topsecret", "orders": 14}
    )
    assert redacted["api_key"] == "[REDACTED]"
    assert "sk-secret12345678901234567890" not in redacted["note"]
    assert redacted["orders"] == 14

    body = b'{"event":"team_run_completed"}'
    headers = sign_webhook_body(body, "my-secret", timestamp=1700000000)
    assert verify_webhook_signature(body, "my-secret", headers["X-MaxP-Signature-256"]) is True
    assert verify_webhook_signature(body, "wrong-secret", headers["X-MaxP-Signature-256"]) is False


def test_outbound_webhook_delivers_signed_redacted_json():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["headers"] = dict(request.headers)
        captured["body"] = request.content
        return httpx.Response(200, json={"ok": True})

    async def _run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await deliver_outbound_webhook(
                url="https://hooks.example.com/maxp",
                event="team_run_completed",
                payload={"room": "غرفة الصباح", "access_token": "leak-me"},
                secret="whsec_test",
                client=client,
            )

    res = asyncio.run(_run())
    assert res["success"] is True
    assert res["status"] == 200
    assert verify_webhook_signature(captured["body"], "whsec_test", captured["headers"]["x-maxp-signature-256"]) is True
    sent_json = json.loads(captured["body"].decode("utf-8"))
    assert sent_json["data"]["access_token"] == "[REDACTED]"


def test_chat_mute_isolates_conversations_and_respects_ttl_and_unmute():
    _MUTED_CONVERSATIONS.clear()
    muted = asyncio.run(
        manage_chat_mute_handler(
            ManageChatMuteInput(
                company_id="c1",
                action="mute",
                conversation_id="wa_01001234567",
                duration_minutes=30,
                reason="موظف المبيعات بيتكلم مع العميل",
            )
        )
    )
    assert muted["success"] is True
    assert is_conversation_muted("c1", "wa_01001234567") is True
    assert is_conversation_muted("c1", "wa_01009999999") is False
    assert is_conversation_muted("c2", "wa_01001234567") is False
    # After TTL expires
    assert is_conversation_muted("c1", "wa_01001234567", now=time.time() + 31 * 60) is False

    # Re-mute and test list + unmute
    asyncio.run(
        manage_chat_mute_handler(
            ManageChatMuteInput(company_id="c1", action="mute", conversation_id="wa_01001234567", duration_minutes=60)
        )
    )
    listed = asyncio.run(manage_chat_mute_handler(ManageChatMuteInput(company_id="c1", action="list")))
    assert listed["count"] == 1
    unmuted = asyncio.run(
        manage_chat_mute_handler(ManageChatMuteInput(company_id="c1", action="unmute", conversation_id="wa_01001234567"))
    )
    assert unmuted["was_muted"] is True
    assert is_conversation_muted("c1", "wa_01001234567") is False


def test_chat_mute_is_offered_to_no_agent_until_replies_respect_it():
    assert "manage_chat_mute" not in MANAGER_CHAT_SELF_TOOLS
    assert get_skill_registry().resolve("manage_chat_mute") is None
