from __future__ import annotations

import hashlib
import hmac
import os

from fastapi import APIRouter, HTTPException, Query, Request

from src.workers.agent_worker import enqueue_agent_task

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])


def _verify_meta_signature(raw_body: bytes, signature_header: str) -> bool:
    app_secret = os.getenv("META_APP_SECRET", "").strip()
    if not app_secret:
        return True  # Allow dev environments without secret configured
    if not signature_header or not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(
        app_secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


@router.get("/")
async def verify_webhook(
    mode: str = Query(..., alias="hub.mode"),
    token: str = Query(..., alias="hub.verify_token"),
    challenge: str = Query(..., alias="hub.challenge"),
):
    """Verify the WhatsApp webhook for Meta."""
    verify_token = os.getenv("META_WA_WEBHOOK_VERIFY_TOKEN", "").strip()
    if verify_token and mode == "subscribe" and hmac.compare_digest(token or "", verify_token):
        return int(challenge) if challenge.isdigit() else challenge
    raise HTTPException(status_code=403, detail="Verification failed")


@router.post("/")
async def whatsapp_webhook(request: Request):
    """Receive incoming WhatsApp events (text, audio/voice notes, images, documents)."""
    raw_body = await request.body()
    sig = request.headers.get("X-Hub-Signature-256", "")
    if not _verify_meta_signature(raw_body, sig):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    payload = await request.json()

    entries = payload.get("entry", [])
    for entry in entries:
        changes = entry.get("changes", [])
        for change in changes:
            value = change.get("value", {})
            messages = value.get("messages", [])
            phone_number_id = value.get("metadata", {}).get("phone_number_id")

            for msg in messages:
                sender_id = msg.get("from")
                msg_type = (msg.get("type") or "text").lower()
                msg_body = (msg.get("text") or {}).get("body") or ""
                attachments: list[dict] = []

                if msg_type == "audio":
                    audio = msg.get("audio") or {}
                    attachments.append({
                        "type": "audio",
                        "media_id": audio.get("id", ""),
                        "mime_type": audio.get("mime_type", "audio/ogg"),
                        "voice": bool(audio.get("voice", True)),
                    })
                elif msg_type == "image":
                    image = msg.get("image") or {}
                    msg_body = msg_body or image.get("caption") or ""
                    attachments.append({
                        "type": "image",
                        "media_id": image.get("id", ""),
                        "mime_type": image.get("mime_type", "image/jpeg"),
                    })
                elif msg_type == "document":
                    doc = msg.get("document") or {}
                    msg_body = msg_body or doc.get("caption") or ""
                    attachments.append({
                        "type": "document",
                        "media_id": doc.get("id", ""),
                        "mime_type": doc.get("mime_type", "application/pdf"),
                        "filename": doc.get("filename", ""),
                    })

                if sender_id and phone_number_id and (msg_body or attachments):
                    await enqueue_agent_task(
                        task_type="whatsapp.message",
                        payload={
                            "sender_id": sender_id,
                            "text": msg_body,
                            "message_type": msg_type,
                            "attachments": attachments,
                            "phone_number_id": phone_number_id,
                        },
                        priority=1,
                    )

    return {"status": "ok"}
