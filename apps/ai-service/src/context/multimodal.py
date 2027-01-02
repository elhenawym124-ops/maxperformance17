from __future__ import annotations

import base64
import ipaddress
import re
import socket
from contextvars import ContextVar
from typing import Any, NamedTuple
from urllib.parse import urlparse

from src.context.office_extract import OfficeExtractError, extract_office


class ExcelAttachment(NamedTuple):
    name: str
    data: bytes


# Raw Excel files of the current chat turn. Only the tools read this; the bytes never reach logs or the model.
excel_attachments: ContextVar[tuple[ExcelAttachment, ...]] = ContextVar(
    "excel_attachments", default=()
)

DATA_URL_RE = re.compile(r"^data:(?P<mime>[^;,]+);base64,(?P<data>.+)$", re.IGNORECASE | re.DOTALL)
IMAGE_MIME_PREFIX = "image/"
DEFAULT_IMAGE_MIME = "image/jpeg"
SUPPORTED_DETAIL = {"low", "high", "auto", "original"}
MAX_REMOTE_MEDIA_BYTES = 10 * 1024 * 1024  # 10 MB safety cap
MAX_OFFICE_BYTES = 12 * 1024 * 1024  # 12 MB decoded safety cap
OFFICE_TEXT_LIMIT = 16000

EXCEL_MIME_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel.sheet.macroenabled.12",
    "application/vnd.ms-excel",
    "application/vnd.ms-excel.sheet.binary.macroenabled.12",
    "text/csv",
    "application/csv",
    "text/comma-separated-values",
}
WORD_MIME_TYPES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-word.document.macroenabled.12",
    "application/msword",
}
EXCEL_EXTENSIONS = (".xlsx", ".xlsm", ".xltx", ".xltm", ".xls", ".xlsb", ".csv", ".tsv")
WORD_EXTENSIONS = (".docx", ".docm", ".dotx", ".dotm", ".doc")


def _is_safe_public_url(url: str) -> bool:
    """Validate URL scheme and resolved IPs to block SSRF against internal/private networks."""
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            return False
        host = (parsed.hostname or "").strip().lower()
        if not host or host in {"localhost", "metadata.google.internal"} or host.endswith((".local", ".internal")):
            return False
        try:
            ip = ipaddress.ip_address(host)
            return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified)
        except ValueError:
            pass
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
        if not infos:
            return False
        for _, _, _, _, sockaddr in infos:
            ip = ipaddress.ip_address(sockaddr[0])
            if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
                ip = ip.ipv4_mapped
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
                return False
        return True
    except Exception:
        return False


def _safe_fetch_public_bytes(url: str, timeout: float = 10.0) -> tuple[str, bytes] | None:
    """Fetch remote media safely with SSRF guard, TLS verification, redirect check, and size limit."""
    if not _is_safe_public_url(url):
        return None
    import httpx
    try:
        with httpx.Client(timeout=timeout, verify=True, follow_redirects=False) as client:
            current = url
            for _ in range(3):
                resp = client.get(current)
                if resp.status_code in (301, 302, 303, 307, 308):
                    loc = resp.headers.get("location", "").strip()
                    if not loc or not _is_safe_public_url(loc):
                        return None
                    current = loc
                    continue
                if resp.status_code == 200 and resp.content and len(resp.content) <= MAX_REMOTE_MEDIA_BYTES:
                    ct = resp.headers.get("content-type", DEFAULT_IMAGE_MIME).split(";")[0].strip()
                    return ct, resp.content
                return None
    except Exception:
        return None
    return None


def _is_video_attachment(attachment: dict[str, Any]) -> bool:
    kind = str(attachment.get("type") or attachment.get("kind") or "").strip().lower()
    mime = str(
        attachment.get("mime_type")
        or attachment.get("mimeType")
        or attachment.get("content_type")
        or attachment.get("contentType")
        or ""
    ).strip().lower()
    return kind in {"video", "reel"} or mime.startswith("video/")


def _extract_attachment_url(attachment: dict[str, Any]) -> str:
    for key in ("persisted_url", "url", "file_url", "fileUrl", "data_url", "dataUrl"):
        val = str(attachment.get(key) or "").strip()
        if val.startswith(("http://", "https://", "/uploads/")):
            return val
    return ""


def build_user_content(message: str, attachments: list[dict[str, Any]] | None) -> str | list[dict[str, Any]]:
    """Build chat-completion content parts for text plus image/video attachments."""
    items = attachments or []
    image_parts = [_part for item in items if (_part := image_attachment_to_openai_part(item))]

    text_content = message
    seen_image_urls: set[str] = set()
    seen_video_urls: set[str] = set()

    for item in items:
        if not isinstance(item, dict):
            continue
        persisted = _extract_attachment_url(item)
        if not persisted:
            continue
        if _is_video_attachment(item):
            if persisted not in seen_video_urls:
                seen_video_urls.add(persisted)
                name = str(item.get("name") or item.get("filename") or "").strip()
                label = f" ({name})" if name else ""
                text_content = f"{text_content}\n[video_url{label}: {persisted}]".strip() if text_content else f"[video_url{label}: {persisted}]"
        elif _is_image_attachment(item) or item.get("type") == "image_url":
            if persisted not in seen_image_urls:
                seen_image_urls.add(persisted)
                text_content = text_content + "\n[image_url: " + persisted + "]"

    if not image_parts:
        return text_content

    for part in image_parts:
        if part.get("type") == "image_url":
            url = (part.get("image_url") or {}).get("url", "")
            if url and url.startswith(("http://", "https://")) and url not in seen_image_urls:
                seen_image_urls.add(url)
                text_content = text_content + "\n[image_url: " + url + "]"
    return [{"type": "text", "text": text_content}, *image_parts]


def image_attachment_to_openai_part(attachment: dict[str, Any]) -> dict[str, Any] | None:
    if not isinstance(attachment, dict):
        return None
    # Pass-through: already in OpenAI image_url format
    if attachment.get("type") == "image_url" and isinstance(attachment.get("image_url"), dict):
        url = str(attachment["image_url"].get("url") or "").strip()
        if url.startswith("data:image/"):
            return attachment
        if url.startswith(("http://", "https://")):
            converted = _image_url({"url": url})
            if converted:
                return {"type": "image_url", "image_url": {"url": converted}}
        if url:
            return attachment
    if not _is_image_attachment(attachment):
        return None

    image_url = _image_url(attachment)
    if not image_url:
        return None

    image_payload: dict[str, Any] = {"url": image_url}
    detail = str(attachment.get("detail") or "").strip().lower()
    if detail in SUPPORTED_DETAIL:
        image_payload["detail"] = detail

    return {
        "type": "image_url",
        "image_url": image_payload,
    }


def _is_image_attachment(attachment: dict[str, Any]) -> bool:
    kind = str(attachment.get("type") or attachment.get("kind") or "").strip().lower()
    mime = str(
        attachment.get("mime_type")
        or attachment.get("mimeType")
        or attachment.get("content_type")
        or attachment.get("contentType")
        or ""
    ).strip().lower()
    return kind in {"image", "photo", "picture"} or mime.startswith(IMAGE_MIME_PREFIX)


def _image_url(attachment: dict[str, Any]) -> str | None:
    data_url = str(attachment.get("data_url") or attachment.get("dataUrl") or "").strip()
    if data_url.startswith("data:image/"):
        return data_url

    base64_data = str(
        attachment.get("base64_data")
        or attachment.get("base64Data")
        or attachment.get("image_bytes")
        or attachment.get("imageBytes")
        or ""
    ).strip()
    if base64_data:
        mime = str(
            attachment.get("mime_type")
            or attachment.get("mimeType")
            or attachment.get("content_type")
            or attachment.get("contentType")
            or DEFAULT_IMAGE_MIME
        ).strip() or DEFAULT_IMAGE_MIME
        return f"data:{mime};base64,{base64_data}"

    url = str(
        attachment.get("url")
        or attachment.get("image_url")
        or attachment.get("imageUrl")
        or attachment.get("file_url")
        or attachment.get("fileUrl")
        or ""
    ).strip()
    if url.startswith("data:image/"):
        return url

    if url.startswith(("http://", "https://")):
        # Auto-convert external HTTP/CDN URLs to inline Base64 data URLs with SSRF & TLS checks!
        import base64
        fetched = _safe_fetch_public_bytes(url, timeout=10.0)
        if fetched:
            ct, raw_bytes = fetched
            if not ct.startswith("image/"):
                ct = DEFAULT_IMAGE_MIME
            b64_str = base64.b64encode(raw_bytes).decode("utf-8")
            b64_url = f"data:{ct};base64,{b64_str}"
            attachment["data_url"] = b64_url
            return b64_url
        return url

    return None


def data_url_to_inline_data(url: str) -> tuple[str, str] | None:
    match = DATA_URL_RE.match(str(url or "").strip())
    if match:
        return match.group("mime"), match.group("data")
    if url.startswith(("http://", "https://")):
        import base64
        fetched = _safe_fetch_public_bytes(url, timeout=10.0)
        if fetched:
            ct, raw_bytes = fetched
            return ct, base64.b64encode(raw_bytes).decode()
    return None


def _is_audio_attachment(attachment: dict[str, Any]) -> bool:
    kind = str(attachment.get("type") or attachment.get("kind") or "").strip().lower()
    mime = str(
        attachment.get("mime_type")
        or attachment.get("mimeType")
        or attachment.get("content_type")
        or attachment.get("contentType")
        or ""
    ).strip().lower()
    return kind in {"audio", "voice", "voice_note"} or mime.startswith("audio/")


def _attachment_triplet(attachment: dict[str, Any]) -> tuple[str, str, str]:
    kind = str(attachment.get("type") or attachment.get("kind") or "").strip().lower()
    mime = str(
        attachment.get("mime_type")
        or attachment.get("mimeType")
        or attachment.get("content_type")
        or attachment.get("contentType")
        or ""
    ).strip().lower()
    filename = str(
        attachment.get("filename") or attachment.get("fileName") or attachment.get("name") or ""
    ).strip().lower()
    return kind, mime, filename


def _is_excel_attachment(attachment: dict[str, Any]) -> bool:
    kind, mime, filename = _attachment_triplet(attachment)
    return (
        kind in {"excel", "spreadsheet", "xlsx", "xls", "xlsm", "csv"}
        or mime in EXCEL_MIME_TYPES
        or filename.endswith(EXCEL_EXTENSIONS)
    )


def _is_word_attachment(attachment: dict[str, Any]) -> bool:
    kind, mime, filename = _attachment_triplet(attachment)
    return (
        kind in {"word", "docx", "doc"}
        or mime in WORD_MIME_TYPES
        or filename.endswith(WORD_EXTENSIONS)
    )


def _is_pdf_attachment(attachment: dict[str, Any]) -> bool:
    kind, mime, filename = _attachment_triplet(attachment)
    if kind == "pdf" or mime == "application/pdf" or filename.endswith(".pdf"):
        return True
    if kind in {"document", "file"}:
        # WhatsApp/Telegram documents arrive as a generic `document`; only
        # treat them as PDF when they are not an Excel/Word file.
        return not (_is_excel_attachment(attachment) or _is_word_attachment(attachment))
    return False


def _extract_raw_media(attachment: dict[str, Any], default_mime: str) -> tuple[str, str] | None:
    """Resolve an attachment to (mime_type, base64_data) using safe inline/SSRF-checked fetch."""
    import base64

    data_url = str(attachment.get("data_url") or attachment.get("dataUrl") or "").strip()
    if data_url:
        m = DATA_URL_RE.match(data_url)
        if m:
            return m.group("mime"), m.group("data")

    b64 = str(attachment.get("base64_data") or attachment.get("base64Data") or "").strip()
    if b64:
        mime = str(
            attachment.get("mime_type")
            or attachment.get("mimeType")
            or attachment.get("content_type")
            or default_mime
        ).strip() or default_mime
        return mime, b64

    url = str(attachment.get("url") or attachment.get("file_url") or attachment.get("fileUrl") or "").strip()
    if url.startswith(("http://", "https://")):
        fetched = _safe_fetch_public_bytes(url, timeout=15.0)
        if fetched:
            ct, raw_bytes = fetched
            return ct or default_mime, base64.b64encode(raw_bytes).decode("utf-8")
    return None


def _cut_note() -> str:
    return f"[تم اقتطاع بقية المحتوى عند الحد الأقصى ({OFFICE_TEXT_LIMIT} حرف)]"


def _within_text_limit(text: str) -> str:
    note = _cut_note()
    if text.endswith(note):
        body = text[: -len(note)].rstrip("\n")
        if len(body) <= OFFICE_TEXT_LIMIT:
            return text
        return f"{body[:OFFICE_TEXT_LIMIT]}\n{note}"
    if len(text) <= OFFICE_TEXT_LIMIT:
        return text
    return f"{text[:OFFICE_TEXT_LIMIT]}\n{note}"


async def _transcribe_or_parse_via_gemini(
    mime_type: str,
    b64_data: str,
    instruction: str,
    *,
    max_output_tokens: int = 1024,
    timeout: float = 30.0,
) -> str | None:
    """Use Gemini 2.5 Flash via public.ai_keys to transcribe audio or extract PDF text."""
    from src.llm.key_resolver import get_active_key
    import httpx

    api_key = await get_active_key("GOOGLE")
    if not api_key:
        return None
    generation_config: dict[str, Any] = {"temperature": 0.1, "maxOutputTokens": max_output_tokens}
    if max_output_tokens > 1024:
        # Disable thinking on long extractions so it does not consume the output budget.
        generation_config["thinkingConfig"] = {"thinkingBudget": 0}
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
                headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                json={
                    "contents": [{
                        "role": "user",
                        "parts": [
                            {"inlineData": {"mimeType": mime_type, "data": b64_data}},
                            {"text": instruction},
                        ],
                    }],
                    "generationConfig": generation_config,
                },
            )
            if not resp.is_success:
                return None
            data = resp.json()
            candidate = (data.get("candidates") or [{}])[0]
            parts = candidate.get("content", {}).get("parts") or []
            text = "".join(str(p.get("text") or "") for p in parts).strip()
            if text and max_output_tokens > 1024 and candidate.get("finishReason") == "MAX_TOKENS":
                text = f"{text}\n{_cut_note()}"
            return text or None
    except Exception:
        return None


async def ingest_audio_and_pdf_attachments(
    message: str,
    attachments: list[dict[str, Any]] | None,
) -> tuple[str, list[dict[str, Any]]]:
    """Transcribe voice notes and extract text from PDF, Excel and Word attachments.

    Returns (enriched_message, remaining_attachments) so customer voice notes
    and merchant documents work seamlessly across WhatsApp and chat studios.
    Images stay in ``remaining_attachments`` for the vision path; Office files
    are parsed deterministically with the stdlib and removed from the list.
    """
    # Start every call from an empty turn: files from a previous turn or tenant must never leak in.
    excel_attachments.set(())
    if not attachments:
        return message, []

    enriched_blocks: list[str] = []
    remaining: list[dict[str, Any]] = []
    captured_excel: list[ExcelAttachment] = []

    for att in attachments:
        if not isinstance(att, dict):
            continue
        if _is_audio_attachment(att):
            # Support pre-transcribed text if upstream channel already transcribed
            pre = str(att.get("transcript") or att.get("transcription") or "").strip()
            if pre:
                enriched_blocks.append(f"[رسالة صوتية مفرّغة]: {pre}")
                continue
            media = _extract_raw_media(att, "audio/ogg")
            if media:
                mime, b64 = media
                transcript = await _transcribe_or_parse_via_gemini(
                    mime,
                    b64,
                    "فرّغ هذه الرسالة الصوتية حرفياً بنفس اللهجة (عربي مصري/خليجي/إنجليزي) بدون أي مقدمات أو تعليقات إضافية.",
                )
                if transcript:
                    enriched_blocks.append(f"[رسالة صوتية مفرّغة]: {transcript}")
                    continue
            remaining.append(att)
        elif _is_excel_attachment(att) or _is_word_attachment(att):
            is_excel = _is_excel_attachment(att)
            label = "Excel" if is_excel else "Word"
            default_ext = ".xlsx" if is_excel else ".docx"
            filename = str(att.get("filename") or att.get("name") or f"document{default_ext}")
            default_mime = (
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                if is_excel
                else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            )
            pre_text = str(att.get("extracted_text") or att.get("text") or "").strip()
            if pre_text:
                if is_excel:
                    media = _extract_raw_media(att, default_mime)
                    raw_bytes: bytes | None = None
                    if media:
                        try:
                            raw_bytes = base64.b64decode(media[1], validate=False)
                        except Exception:
                            raw_bytes = None
                    if raw_bytes and len(raw_bytes) <= MAX_OFFICE_BYTES:
                        captured_excel.append(ExcelAttachment(filename, raw_bytes))
                limited = _within_text_limit(pre_text)
                att["extracted_text"] = limited
                enriched_blocks.append(f"[محتوى ملف {label} ({filename})]:\n{limited}")
                continue
            media = _extract_raw_media(att, default_mime)
            raw_bytes: bytes | None = None
            if media:
                try:
                    raw_bytes = base64.b64decode(media[1], validate=False)
                except Exception:
                    raw_bytes = None
            if not raw_bytes:
                enriched_blocks.append(
                    f"[تعذر قراءة الملف المرفق ({filename}) — لم يصل محتوى صالح للملف. "
                    "اعتذر للمستخدم بلطف واطلب إعادة إرسال الملف.]"
                )
                continue
            if len(raw_bytes) > MAX_OFFICE_BYTES:
                enriched_blocks.append(
                    f"[تعذر قراءة الملف المرفق ({filename}) — حجم الملف أكبر من الحد المسموح. "
                    "اعتذر للمستخدم بلطف.]"
                )
                continue
            if is_excel:
                captured_excel.append(ExcelAttachment(filename, raw_bytes))
            try:
                extracted = extract_office("excel" if is_excel else "word", filename, raw_bytes)
            except OfficeExtractError as exc:
                if exc.code in {"legacy_excel", "legacy_word"}:
                    target_ext = "xlsx" if is_excel else "docx"
                    enriched_blocks.append(
                        f"[تعذر قراءة الملف المرفق ({filename}): الملف بصيغة {label} قديمة أو محمي بكلمة مرور. "
                        f"اعتذر للمستخدم بلطف واطلب منه حفظ الملف بصيغة {target_ext} غير محمية ثم إعادة إرساله.]"
                    )
                elif exc.code == "file_too_large":
                    enriched_blocks.append(
                        f"[تعذر قراءة الملف المرفق ({filename}) — الملف أكبر من الحد المسموح للقراءة. "
                        "اعتذر للمستخدم بلطف.]"
                    )
                else:
                    enriched_blocks.append(
                        f"[تعذر قراءة الملف المرفق ({filename}) — الملف تالف أو غير صالح. "
                        "اعتذر للمستخدم بلطف واطلب إعادة إرساله.]"
                    )
                continue
            except Exception:
                enriched_blocks.append(
                    f"[تعذر قراءة الملف المرفق ({filename}) — حدث خطأ أثناء فتح الملف. "
                    "اعتذر للمستخدم بلطف واطلب إعادة إرساله.]"
                )
                continue
            extracted = extracted.strip()
            if not extracted:
                enriched_blocks.append(
                    f"[ملف {label} ({filename})]: الملف لا يحتوي على نص قابل للقراءة (قد يكون صوراً فقط). "
                    "اعتذر للمستخدم بلطف ووضّح ذلك.]"
                )
                continue
            limited = _within_text_limit(extracted)
            att["extracted_text"] = limited
            enriched_blocks.append(f"[محتوى ملف {label} ({filename})]:\n{limited}")
        elif _is_pdf_attachment(att):
            filename = str(att.get("filename") or att.get("name") or "document.pdf")
            pre_text = str(att.get("extracted_text") or att.get("text") or "").strip()
            if pre_text:
                limited = _within_text_limit(pre_text)
                att["extracted_text"] = limited
                enriched_blocks.append(f"[محتوى ملف PDF ({filename})]:\n{limited}")
                continue
            media = _extract_raw_media(att, "application/pdf")
            if media:
                mime, b64 = media
                extracted = await _transcribe_or_parse_via_gemini(
                    mime,
                    b64,
                    "استخرج كل النصوص من ملف الـ PDF هذا كاملةً وبنفس ترتيبها، حرفياً كلمة بكلمة بدون اختصار أو تلخيص (أسماء، أرقام طلبات، أسعار، كميات، تواريخ)، واكتب الجداول كسطور. لا تضف أي شيء من عندك ولا أي مقدمات أو تعليقات.",
                    max_output_tokens=12288,
                    timeout=90.0,
                )
                if extracted:
                    limited = _within_text_limit(extracted)
                    att["extracted_text"] = limited
                    enriched_blocks.append(f"[محتوى ملف PDF ({filename})]:\n{limited}")
                    continue
            # Nothing else reads a PDF, so without this line the agent never learns that a file came.
            enriched_blocks.append(
                f"[تعذر قراءة الملف المرفق ({filename}). اعتذر للمستخدم بلطف واطلب إعادة إرسال الملف أو نسخ النص في الرسالة.]"
            )
        else:
            remaining.append(att)

    excel_attachments.set(tuple(captured_excel))
    if not enriched_blocks:
        return message, remaining

    prefix = "\n\n".join(enriched_blocks)
    combined = f"{message}\n\n{prefix}".strip() if (message or "").strip() else prefix
    return combined, remaining
