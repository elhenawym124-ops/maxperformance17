from __future__ import annotations

import json
import re
from typing import Any, ClassVar

import structlog
from sqlalchemy import text

from src.context.conversation_identity import (
    build_conversation_context_block,
    fetch_channel_account_label as _fetch_channel_account_label,
    fetch_customer_channels as _fetch_customer_channels,
)
from src.context.compressor import compress_history, count_tokens
from src.context.multimodal import OFFICE_TEXT_LIMIT, build_user_content
from src.context.public_comment import answers_in_public, public_comment_block
from src.memory.working_memory import working_memory_service
from src.pipeline.context import PipelineContext

logger = structlog.get_logger(__name__)

_FEMALE_ARABIC_AGENT_NAMES = frozenset({
    "مها", "سارة", "ساره", "ريم", "ليلى", "ليلي", "تالا", "مروة", "مروه",
    "ندى", "ندي", "نور", "دينا", "هبة", "هبه", "سلمى", "سلمي", "ياسمين",
    "أميرة", "اميرة", "اميره", "أميره", "منى", "مني", "آية", "اية", "ايه",
    "فاطمة", "فاطمه", "مريم", "نورا", "هدى", "هدي", "يمنى", "شهد", "ملك",
    "لينا", "جنى", "رنا", "مي", "نهى", "شروق", "إيمان", "ايمان", "خلود",
    "أمل", "امل", "سمر", "داليا", "عبير", "نورهان", "بسنت", "يارا", "دانا",
    "حبيبة", "حبيبه", "رحمة", "رحمه", "إسراء", "اسراء", "آلاء", "الاء",
})


def _arabic_gender_guidance(agent_name: Any) -> str:
    """Align Arabic self-reference gender with female agent names even when a role template is masculine."""
    raw = str(agent_name or "").strip()
    if not raw:
        return ""
    first_token = re.split(r"[\s\-—–|()]+", raw, maxsplit=1)[0].strip()
    if first_token in _FEMALE_ARABIC_AGENT_NAMES:
        return (
            f"<voice_gender>\n"
            f"اسمك «{first_token}» (اسم مؤنث) — تحدثي عن نفسك دائماً بصيغة المؤنث العربية "
            f"(مثل: «أنا جاهزة»، «مش قادرة»، «أكون جاهزة»، «مستنية»، «فحصتلك») "
            f"حتى لو وردت صيغ مذكر عامة في القالب.\n"
            f"</voice_gender>"
        )
    return ""


def _content_text(content: Any) -> str:
    """Extract the text part of a message whose content may be multimodal parts."""
    if isinstance(content, list):
        return " ".join(
            str(part.get("text") or "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        ).strip()
    return str(content or "").strip()


def _has_image_part(content: Any) -> bool:
    return isinstance(content, list) and any(
        isinstance(part, dict) and part.get("type") == "image_url" for part in content
    )


def _stored_chat_images(raw: Any) -> list[dict[str, Any]]:
    """Read the images JSONB written by agent-profile chat (legacy values are URLs)."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            return []
    if not isinstance(raw, list):
        return []
    images: list[dict[str, Any]] = []
    for item in raw:
        if isinstance(item, str) and item.strip():
            url = item.strip()
            images.append(
                {"type": "image", "data_url": url}
                if url.startswith("data:image/")
                else {"type": "image", "url": url}
            )
            continue
        if not isinstance(item, dict):
            continue
        if str(item.get("type") or "image").lower() not in {"image", "photo", "image_url"}:
            continue
        data_url = item.get("dataUrl") or item.get("data_url")
        url = item.get("url") or item.get("image_url")
        if data_url and not str(data_url).startswith("data:"):
            url = url or data_url
            data_url = None
        if not data_url and not url:
            continue
        images.append({
            "type": "image",
            "mime_type": item.get("mimeType") or item.get("mime_type") or "",
            "data_url": data_url,
            "url": url,
        })
    return images


def _with_file_texts(content: str, raw: Any, room: int) -> tuple[str, int]:
    """Put the text read from a message's files back under it, within `room` characters.

    The text was kept by `keep_file_texts` when the message arrived. Returns what is left of the room.
    """
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            return content, room
    for item in raw if isinstance(raw, list) else []:
        file_text = str(item.get("text") or "") if isinstance(item, dict) else ""
        if not file_text:
            continue
        name = item.get("name") or "ملف"
        if len(file_text) <= room:
            room -= len(file_text)
            content += f"\n\n[محتوى ملف ({name})]:\n{file_text}"
        else:
            content += f"\n\n[ملف ({name}) اتبعت هنا قبل كده ونصه مش معروض. لو محتاجه اطلبه تاني.]"
    return content.strip(), room


async def keep_file_texts(session: Any, company_id: str, thread_id: str, attachments: list[dict[str, Any]]) -> None:
    """Keep the text read from the files of the message just sent, for the next turns of the same chat.

    The chat stores only the name of a file, so the agent forgot its content right after the first answer.
    """
    texts = [(str(a.get("name") or "ملف"), str(a["extracted_text"])) for a in attachments if a.get("extracted_text")]
    if not texts:
        return
    row = (
        await session.execute(
            text(
                'SELECT m.id, m.images FROM public.agent_studio_messages m '
                'JOIN public.agent_studio_sessions s ON s.id = m."sessionId" '
                'WHERE m."sessionId" = :thread_id AND s."companyId" = :company_id AND m.role = \'user\' '
                'ORDER BY m."createdAt" DESC LIMIT 1'
            ),
            {"thread_id": thread_id, "company_id": company_id},
        )
    ).fetchone()
    stored = row[1] if row else None
    if isinstance(stored, str):
        stored = json.loads(stored)
    if not isinstance(stored, list):
        return
    for name, file_text in texts:
        entry = next(
            (i for i in stored if isinstance(i, dict) and i.get("type") != "image" and not i.get("text") and i.get("name") == name),
            None,
        )
        if entry is not None:
            entry["text"] = file_text.replace("\0", "")
    await session.execute(
        text("UPDATE public.agent_studio_messages SET images = CAST(:images AS jsonb) WHERE id = :id"),
        {"images": json.dumps(stored, ensure_ascii=False), "id": row[0]},
    )
    await session.commit()


async def resolve_company_timezone(ctx: PipelineContext) -> str:
    """Thin wrapper — the implementation lives in src.tools.company_timezone."""
    from src.tools.company_timezone import resolve_company_timezone as _resolve

    return await _resolve(ctx)


class ContextAssembler:
    """SOTA 2026 Context Assembler.

    Dynamically compiles the system prompt and chat history list:
    1. Queries database for customer profiles and recent messages.
    2. Fetches working memory session state (cart, filters, etc.).
    3. Injects RAG evidence as structured <company_knowledge> block.
    4. Injects episodic memories as <relevant_memories> block.
    5. Compresses older conversation turns into a summary block.
    6. Enforces a hard token budget, truncating/dropping sections as needed.
    """

    # ─── Section priority (lower = more important, dropped last) ───
    SECTION_PRIORITY: ClassVar[dict[str, int]] = {
        "base_prompt": 0,
        "customer_profile": 1,
        "conversation_context": 2,
        "session_state": 2,
        "company_knowledge": 3,
        "relevant_memories": 4,
        "conversation_summary": 5,
    }

    @staticmethod
    def _sanitize_content(content: str) -> str:
        """Escapes XML special characters to prevent structure-breaking prompt injection."""
        return content.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    @staticmethod
    def _dedupe_adjacent_messages(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Collapse adjacent duplicate role/content pairs created by sync echoes."""
        deduped: list[dict[str, Any]] = []
        for message in messages:
            role = str(message.get("role") or "").strip().lower()
            content = message.get("content")
            if isinstance(content, list):
                # Multimodal history keeps its image parts instead of being stringified.
                if not role or (not _content_text(content) and not _has_image_part(content)):
                    continue
            else:
                content = str(content or "").strip()
                if not role or not content:
                    continue
            if deduped and deduped[-1]["role"] == role and deduped[-1]["content"] == content:
                continue
            deduped.append({"role": role, "content": content})
        return deduped

    # ─── Data Fetchers ────────────────────────────────────────────

    async def fetch_customer_profile(self, ctx: PipelineContext) -> dict[str, Any] | None:
        """Fetch customer profile from public.customers."""
        if not ctx.customer_id or not ctx.session:
            return None

        try:
            params = {"id": ctx.customer_id}
            if ctx.company_id:
                query = text(
                    'SELECT "firstName", "lastName", phone, email, metadata '
                    'FROM public.customers WHERE id = :id AND "companyId" = :cid LIMIT 1'
                )
                params["cid"] = ctx.company_id
            else:
                query = text(
                    'SELECT "firstName", "lastName", phone, email, metadata '
                    'FROM public.customers WHERE id = :id LIMIT 1'
                )
            result = await ctx.session.execute(query, params)
            row = result.fetchone()
            if row:
                return {
                    "first_name": row[0] or "",
                    "last_name": row[1] or "",
                    "phone": row[2] or "",
                    "email": row[3] or "",
                    "metadata": row[4] or ""
                }
        except Exception as e:
            logger.warning("failed to fetch customer profile from DB", error=str(e))

        return None

    async def fetch_customer_channels(self, ctx: PipelineContext) -> list[str]:
        """Channels this person has already used with this company."""
        return await _fetch_customer_channels(
            ctx.session, company_id=ctx.company_id, customer_id=ctx.customer_id
        )

    async def fetch_channel_account_label(self, ctx: PipelineContext) -> str | None:
        """Label of the exact account the customer wrote to."""
        return await _fetch_channel_account_label(
            ctx.session,
            company_id=ctx.company_id,
            channel=ctx.channel,
            account_id=getattr(ctx, "channel_account_id", None),
        )

    async def fetch_message_history(self, ctx: PipelineContext, limit: int = 30) -> list[dict[str, Any]]:
        """Fetch recent message history for the active conversation from public.messages or external memory."""
        if answers_in_public(ctx):
            return []
        external_memory = getattr(ctx, "external_memory_context", None) or {}
        memory_history = external_memory.get("recentMessages")
        if isinstance(memory_history, list):
            history_messages = []
            for message in memory_history[-limit:]:
                if not isinstance(message, dict):
                    continue
                role = str(message.get("role") or "user").lower()
                content = str(message.get("content") or "").strip()
                if role in {"user", "assistant"} and content:
                    history_messages.append({"role": role, "content": content})
            if history_messages:
                res = self._dedupe_adjacent_messages(history_messages)
                current_clean = (ctx.message or "").strip()
                if res and res[-1].get("role") == "user" and res[-1].get("content", "").strip() == current_clean:
                    res.pop()
                return res


        lookup_id = ctx.conversation_id or ctx.thread_id
        if not lookup_id or not ctx.session:
            return []

        history_messages = []
        try:
            # Check for dashboard marketing copilot sessions
            clean_session_id = str(lookup_id)
            if "mb_sess_" in clean_session_id:
                parts = clean_session_id.split("_")
                if len(parts) >= 4 and parts[0] == "mb" and parts[1] == "sess":
                    clean_session_id = f"{parts[0]}_{parts[1]}_{parts[2]}_{parts[3]}"

            # 1. Marketing copilot session table
            if str(lookup_id).startswith("mb_sess_") or clean_session_id.startswith("mb_sess_"):
                try:
                    fb_query = text(
                        'SELECT content, role FROM public.facebook_ads_ai_chat_messages '
                        'WHERE ("sessionId" = :clean_id OR "sessionId" = :raw_id) '
                        'ORDER BY "createdAt" DESC LIMIT :limit'
                    )
                    fb_result = await ctx.session.execute(
                        fb_query,
                        {"clean_id": clean_session_id, "raw_id": str(lookup_id), "limit": limit}
                    )
                    fb_rows = fb_result.fetchall()
                    if fb_rows:
                        for row in reversed(fb_rows):
                            content = row[0] or ""
                            r = str(row[1] or "assistant").lower()
                            role = "user" if r == "user" else "assistant"
                            if content:
                                history_messages.append({"role": role, "content": content})
                        if history_messages:
                            deduped = self._dedupe_adjacent_messages(history_messages)
                            current_clean = (ctx.message or "").strip()
                            if deduped and deduped[-1].get("role") == "user" and _content_text(deduped[-1].get("content")) == current_clean:
                                deduped.pop()
                            return deduped
                except Exception as fb_err:
                    try:
                        await ctx.session.rollback()
                    except Exception:
                        pass
                    logger.warning("failed to fetch marketing message history from DB", error=str(fb_err))

            # 2. General Agent Studio sessions table (Merchant Copilot, Specialist Agents, Operations, Inventory, etc.)
            try:
                studio_query = text(
                    'SELECT content, role, images FROM public.agent_studio_messages '
                    'WHERE ("sessionId" = :clean_id OR "sessionId" = :raw_id) AND ("isDeleted" IS FALSE OR "isDeleted" IS NULL) '
                    'ORDER BY "createdAt" DESC LIMIT :limit'
                )
                studio_result = await ctx.session.execute(
                    studio_query,
                    {"clean_id": clean_session_id, "raw_id": str(lookup_id), "limit": limit}
                )
                studio_rows = list(studio_result.fetchall())
                if studio_rows:
                    # The message being answered is stored already, without the text of its files that
                    # `ctx.message` carries: one copy is enough.
                    newest = studio_rows[0]
                    if str(newest[1]).lower() == "user" and (ctx.message or "").strip().startswith(
                        f"{str(newest[0] or '').strip()}\n\n["
                    ):
                        studio_rows.pop(0)
                        if not studio_rows:
                            return []
                    file_room = OFFICE_TEXT_LIMIT + 200  # one whole file with its cut note
                    contents: list[str] = []
                    # Newest first: the latest file is the one the chat is about.
                    for row in studio_rows:
                        content = row[0] or ""
                        if len(row) > 2 and row[2] and str(row[1]).lower() == "user":
                            content, file_room = _with_file_texts(content, row[2], file_room)
                        contents.append(content)
                    for row, content in zip(reversed(studio_rows), reversed(contents), strict=True):
                        r = str(row[1] or "assistant").lower()
                        role = "user" if r == "user" else "assistant"
                        stored_images = row[2] if len(row) > 2 else None
                        if role == "user" and stored_images:
                            image_atts = _stored_chat_images(stored_images)
                            if image_atts:
                                content = build_user_content(content, image_atts)
                        if content:
                            history_messages.append({"role": role, "content": content})
                    if history_messages:
                        deduped = self._dedupe_adjacent_messages(history_messages)
                        current_clean = (ctx.message or "").strip()
                        if deduped and deduped[-1].get("role") == "user" and _content_text(deduped[-1].get("content")) == current_clean:
                            deduped.pop()
                        return deduped
            except Exception as studio_err:
                try:
                    await ctx.session.rollback()
                except Exception:
                    pass
                logger.warning("failed to fetch agent studio message history from DB", error=str(studio_err))

            # 3. Fallback to facebook_ads_ai_chat_messages if not checked above
            if not (str(lookup_id).startswith("mb_sess_") or clean_session_id.startswith("mb_sess_")):
                try:
                    fb_query = text(
                        'SELECT content, role FROM public.facebook_ads_ai_chat_messages '
                        'WHERE ("sessionId" = :clean_id OR "sessionId" = :raw_id) '
                        'ORDER BY "createdAt" DESC LIMIT :limit'
                    )
                    fb_result = await ctx.session.execute(
                        fb_query,
                        {"clean_id": clean_session_id, "raw_id": str(lookup_id), "limit": limit}
                    )
                    fb_rows = fb_result.fetchall()
                    if fb_rows:
                        for row in reversed(fb_rows):
                            content = row[0] or ""
                            r = str(row[1] or "assistant").lower()
                            role = "user" if r == "user" else "assistant"
                            if content:
                                history_messages.append({"role": role, "content": content})
                        if history_messages:
                            deduped = self._dedupe_adjacent_messages(history_messages)
                            current_clean = (ctx.message or "").strip()
                            if deduped and deduped[-1].get("role") == "user" and deduped[-1].get("content", "").strip() == current_clean:
                                deduped.pop()
                            return deduped
                except Exception as fb_err:
                    try:
                        await ctx.session.rollback()
                    except Exception:
                        pass
                    logger.warning("failed to fetch dashboard message history from DB", error=str(fb_err))

            query = text(
                'SELECT m.content, m."isFromCustomer", m.type, m.attachments, m.metadata FROM public.messages m '
                'JOIN public.conversations c ON c.id = m."conversationId" '
                'WHERE m."conversationId" = :conversation_id AND c."companyId" = :company_id '
                'ORDER BY m."createdAt" DESC LIMIT :limit'
            )
            result = await ctx.session.execute(
                query,
                {"conversation_id": lookup_id, "company_id": ctx.company_id, "limit": limit}
            )
            rows = result.fetchall()

            for row in reversed(rows):
                content = row[0] or ""
                is_from_customer = bool(row[1])
                msg_type = str(row[2] or "TEXT").upper()
                attachments_json = row[3] if len(row) > 3 else None
                metadata_raw = row[4] if len(row) > 4 else None

                role = "user" if is_from_customer else "assistant"

                # Replace raw audio CDN/upload URLs with the stored STT transcript so LLM
                # multi-turn memory sees spoken words instead of opaque .ogg/.mp4 URLs.
                if msg_type in ("AUDIO", "VOICE") and is_from_customer:
                    transcript = ""
                    if metadata_raw:
                        try:
                            import json as _json
                            meta_obj = (
                                _json.loads(metadata_raw)
                                if isinstance(metadata_raw, str)
                                else metadata_raw
                            )
                            if isinstance(meta_obj, dict):
                                transcript = str(
                                    meta_obj.get("transcript")
                                    or meta_obj.get("customerTranscript")
                                    or ""
                                ).strip()
                        except Exception:
                            pass
                    if transcript:
                        content = f"[رسالة صوتية]: {transcript}"
                    elif content.strip().startswith(("http://", "https://", "/uploads/")):
                        content = "[رسالة صوتية]"

                if not content and msg_type != "TEXT":
                    if attachments_json:
                        try:
                            import json as _json
                            parsed = _json.loads(attachments_json) if isinstance(attachments_json, str) else attachments_json
                            urls = []
                            if isinstance(parsed, list):
                                for a in parsed:
                                    u = a.get("url") or a.get("image_url") or ""
                                    if u:
                                        urls.append(u)
                            if urls:
                                content = f"[{msg_type}: {', '.join(urls[:3])}]"
                        except Exception:
                            pass
                    if not content:
                        content = f"[{msg_type} Attachment]"

                if content:
                    history_messages.append({
                        "role": role,
                        "content": content
                    })
        except Exception as e:
            logger.warning("failed to fetch message history from DB", error=str(e))

        deduped = self._dedupe_adjacent_messages(history_messages)
        current_clean = (ctx.message or "").strip()
        if deduped and deduped[-1].get("role") == "user":
            last_content = _content_text(deduped[-1].get("content"))
            is_voice_turn = bool(external_memory.get("isVoiceInput"))
            normalized_last = (
                last_content.removeprefix("[رسالة صوتية]:").strip()
                if last_content.startswith("[رسالة صوتية]:")
                else last_content
            )
            if last_content == current_clean or normalized_last == current_clean or (
                is_voice_turn and current_clean and last_content == "[رسالة صوتية]"
            ):
                deduped.pop()
        return deduped


    async def fetch_session_state(self, ctx: PipelineContext) -> dict[str, Any] | None:
        """Fetch current working memory session state (cart, search filters, etc.)."""
        if getattr(ctx, "session_state", None):
            return ctx.session_state
        external_memory = getattr(ctx, "external_memory_context", None) or {}
        session_state = {}
        if external_memory:
            session_state = {k: v for k, v in external_memory.items() if v}

        # Check if active product is present in external_memory
        has_active_prod = (
            session_state.get("activeProduct")
            or session_state.get("active_product")
            or session_state.get("active_product_context")
            or session_state.get("referredProduct")
        )

        # Automatic DB fallback: recover activeProduct from public.agent_studio_sessions or public.facebook_ads_ai_chat_sessions if missing
        lookup_id = ctx.conversation_id or ctx.thread_id
        if not has_active_prod and lookup_id and ctx.session:
            clean_session_id = str(lookup_id)
            if "mb_sess_" in clean_session_id:
                parts = clean_session_id.split("_")
                if len(parts) >= 4 and parts[0] == "mb" and parts[1] == "sess":
                    clean_session_id = f"{parts[0]}_{parts[1]}_{parts[2]}_{parts[3]}"
            try:
                import json as _json
                # Check agent_studio_sessions first
                if ctx.company_id:
                    sess_res = await ctx.session.execute(
                        text('SELECT context FROM public.agent_studio_sessions WHERE (id = :clean_id OR id = :raw_id) AND "companyId" = :cid LIMIT 1'),
                        {"clean_id": clean_session_id, "raw_id": str(lookup_id), "cid": ctx.company_id}
                    )
                else:
                    sess_res = await ctx.session.execute(
                        text('SELECT context FROM public.agent_studio_sessions WHERE id = :clean_id OR id = :raw_id LIMIT 1'),
                        {"clean_id": clean_session_id, "raw_id": str(lookup_id)}
                    )
                sess_row = sess_res.fetchone()
                if not sess_row or not sess_row[0]:
                    if ctx.company_id:
                        sess_res = await ctx.session.execute(
                            text('SELECT context FROM public.facebook_ads_ai_chat_sessions WHERE (id = :clean_id OR id = :raw_id) AND "companyId" = :cid LIMIT 1'),
                            {"clean_id": clean_session_id, "raw_id": str(lookup_id), "cid": ctx.company_id}
                        )
                    else:
                        sess_res = await ctx.session.execute(
                            text('SELECT context FROM public.facebook_ads_ai_chat_sessions WHERE id = :clean_id OR id = :raw_id LIMIT 1'),
                            {"clean_id": clean_session_id, "raw_id": str(lookup_id)}
                        )
                    sess_row = sess_res.fetchone()

                if sess_row and sess_row[0]:
                    db_ctx = sess_row[0] if isinstance(sess_row[0], dict) else _json.loads(sess_row[0])
                    db_prod = db_ctx.get("activeProduct") or db_ctx.get("active_product")
                    if db_prod:
                        session_state["activeProduct"] = db_prod
            except Exception as sess_err:
                logger.warning("failed to fetch activeProduct from studio sessions", error=str(sess_err))

        if session_state:
            ctx.session_state = session_state
            return session_state

        if not ctx.company_id or not ctx.thread_id:
            return None

        try:
            lookup_id = ctx.conversation_id or ctx.thread_id
            state = await working_memory_service.get_context(
                company_id=ctx.company_id,
                conversation_id=lookup_id,
            )
            if state:
                # Filter out empty values to reduce token waste
                filtered = {k: v for k, v in state.items() if v}
                if filtered:
                    ctx.session_state = filtered
                    logger.debug(
                        "session_state_fetched",
                        keys=list(filtered.keys()),
                    )
                    return filtered
        except Exception as e:
            logger.warning("failed to fetch session state", error=str(e))

        return None

    # ─── System Prompt Builder ────────────────────────────────────

    async def build_system_prompt(self, ctx: PipelineContext) -> str:
        """Assemble the full system prompt (static cacheable prefix + dynamic tail)."""
        static_prefix, dynamic_tail = await self.build_system_prompt_parts(ctx)
        return static_prefix + dynamic_tail

    async def build_system_prompt_parts(self, ctx: PipelineContext) -> tuple[str, str]:
        """Assemble the system prompt split into (static_prefix, dynamic_tail).

        Static prefix sections are invariant across turns (maximizing KV/Prompt Cache hits).
        Dynamic tail sections are query/turn-dependent.
        """
        from src.pipeline.stages.skills_pipeline import get_agent_instructions
        base_prompt = ctx.system_prompt or (get_agent_instructions(ctx.agent) if ctx.agent else "") or ""

        # Strip manager-only operational blocks on customer channels and customer_preview
        # so customer prompts stay lean and never leak internal admin/ops workflows.
        _ext_mem = getattr(ctx, "external_memory_context", None) or {}
        _is_preview = isinstance(_ext_mem, dict) and str(_ext_mem.get("chatMode") or "").strip().lower() == "customer_preview"
        if getattr(ctx, "is_customer_channel", False) or _is_preview:
            base_prompt = re.sub(
                r"<!--\s*MANAGER_ONLY_START\s*-->[\s\S]*?<!--\s*MANAGER_ONLY_END\s*-->",
                "",
                base_prompt,
                flags=re.IGNORECASE,
            )
        else:
            base_prompt = re.sub(
                r"<!--\s*MANAGER_ONLY_(?:START|END)\s*-->",
                "",
                base_prompt,
                flags=re.IGNORECASE,
            )

        # Inject DB-level rules (only injected here, not inside the contract)
        _agent = ctx.agent
        if _agent:
            _db_rules = (getattr(_agent, "_db_rules", "") or "").strip()
            if _db_rules:
                base_prompt += f"\n\n<rules>\n{_db_rules}\n</rules>"
            _voice_gender = _arabic_gender_guidance(getattr(_agent, "name", None))
            if _voice_gender:
                base_prompt += f"\n\n{_voice_gender}"

        # Mandatory Data Authority Hierarchy & Transaction Numeric Grounding
        base_prompt += """

<data_authority_hierarchy>
قاعدة سلطة البيانات الإلزامية:
1. أرقام المعاملات والحقائق التجارية الحية (سعر المنتج، تكلفة الشحن، مدة الاسترجاع، نسبة الخصم، الحد الأدنى للطلب، كمية المخزون، حالة الطلب، رصيد العميل، العمولة):
   - تؤخذ حصراً ومطلقاً من نتائج الأدوات وبيانات النظام الحية (Live System Data / Tool Results).
   - أي رقم مكتوب في مهارة (Company Skill) أو تعليمات سابقة أو ذاكرة يخالف نتيجة الأداة الحية يُهمل تماماً ولا يُعتد به. الأداة تكسب دائماً في الأرقام.
2. السياسات العامة والنبرة والأسلوب:
   - تؤخذ من نصوص المهارات والسياسات التي حددتها الشركة، ما لم تلغها الأداة بنتيجة حية.
3. الرد النهائي للعميل:
   - يجب ذكر رقم واحد فقط للبند المعني (ممنوع منعاً باتاً ذكر رقمين مختلفين لنفس البند أو ذكر رقم مركب أو المقارنة بين رقمين أمام العميل).
</data_authority_hierarchy>

<date_authority>
قاعدة التواريخ الإلزامية (لكل الوكلاء):
1. أي موعد أو تاريخ أو يوم أسبوع تقوله للعميل لازم ييجي من:
   - نتيجة أداة فيها `weekday` / `relativeDay` / `scheduledAtCairo` / `day_arabic`، أو
   - بلوك `<current_datetime>` لمكان «النهاردة» فقط.
2. ممنوع منعاً باتاً تحسب بنفسك «بكرة / بعد بكرة / النهاردة» أو اسم يوم الأسبوع من تاريخ ISO أو من ساعة الجهاز.
3. لو الأداة رجّعت موعد بدون يوم/تاريخ نسبي، قول الموعد بصيغته الرقمية فقط (YYYY-MM-DD + الساعة) ولا تخمّن اليوم.
4. لو العميل سأل عن يوم لا تعرفه من بيانات، اطلب منه التأكيد أو استخدم الأداة المخصصة — ممنوع التخمين.
</date_authority>"""

        # Inject company-level custom instructions / prompt from public.ai_settings
        if ctx.company_id and ctx.session:
            try:
                ai_set_res = await ctx.session.execute(
                    text('SELECT "promptTemplate", "responsePrompt" FROM public.ai_settings WHERE "companyId" = :cid LIMIT 1'),
                    {"cid": ctx.company_id}
                )
                ai_set_row = ai_set_res.fetchone()
                if ai_set_row:
                    co_prompt = (ai_set_row[1] or ai_set_row[0] or "").strip()
                    if co_prompt:
                        base_prompt += f"\n\n<store_instructions>\n{co_prompt}\n</store_instructions>"
            except Exception as e:
                logger.debug("fetch_ai_settings_prompt_failed", error=str(e))

        # Channel-specific: Facebook continuation instructions
        # Prevents the agent from introducing itself or changing direction when
        # the customer was already talking to a human agent before AI activation.
        if (ctx.channel or "").lower() in ("facebook", "messenger"):
            base_prompt += """
<continuation>
You are continuing an existing conversation on Facebook Messenger that was previously handled by a human agent.

- Do NOT introduce yourself as if starting a new conversation
- Do NOT apologize for being an AI or mention that you are an AI
- Do NOT change the topic or direction of the conversation
- Continue naturally in the same tone, language, and style as the human agent's previous replies
- The human agent's replies are in the message history — follow their lead on formality, length, and approach
- If images or products were discussed previously, reference them contextually when relevant
- Your role is to provide seamless continuity so the customer does not notice any transition
</continuation>"""

        # ─── Context Caching Optimized Prompt Assembly ───
        # Static sections (Prefix): Invariant across turns -> Maximize KV Cache Hits (DeepSeek/OpenAI/Gemini)
        static_sections: list[tuple[str, str]] = []
        # Dynamic sections (Tail): Query/turn-dependent -> Appended at the end
        dynamic_sections: list[tuple[str, str]] = []

        # 1. Skills Instructions (Static per agent — largest block, high cache priority)
        # Always inject full skill instructions right after base instructions so this large block
        # is part of the fixed cacheable prefix across all turns.
        company_id = getattr(ctx, "company_id", None)
        if company_id and ctx.session:
            try:
                from src.skills.integration import hydrate_tenant_skills_from_db
                await hydrate_tenant_skills_from_db(company_id, ctx.session)
            except Exception as exc:
                logger.warning("hydrate_tenant_skills_failed", company_id=company_id, error=str(exc))

        agent = ctx.agent
        allowed_skills = getattr(agent, "allowed_skills", set()) if agent else set()
        agent_role = getattr(agent, "role", None) or getattr(agent, "name", None)
        raw_user_msg = getattr(ctx, "user_message", None)
        if not isinstance(raw_user_msg, str):
            raw_user_msg = getattr(ctx, "message", None)
        user_msg = raw_user_msg if isinstance(raw_user_msg, str) else None

        # App-bound skills follow the tenant's active apps. Unknown lookup ->
        # empty set (hide app-bound, keep core skills).
        active_app_slugs: set[str] | None = None
        if company_id:
            from src.tools.app_scope import get_company_app_slugs

            _apps = await get_company_app_slugs(company_id)
            active_app_slugs = _apps if _apps is not None else set()

        jit_tenant_skills_block = ""
        if allowed_skills or company_id:
            from src.skills.integration import get_skills_block_parts
            static_skills_block, jit_tenant_skills_block = get_skills_block_parts(
                allowed_skills=allowed_skills,
                company_id=company_id,
                agent_role=agent_role,
                user_message=user_msg,
                active_app_slugs=active_app_slugs,
            )
            if static_skills_block:
                static_sections.append(("skills", static_skills_block))
                logger.info(
                    "injected_full_skills",
                    skill_count=len(allowed_skills) if allowed_skills else 0,
                    company_id=company_id,
                )

        # 1b. Static Company Knowledge (CAG — invariant across turns & customers of the tenant)
        static_knowledge = getattr(ctx, "static_company_knowledge", "")
        if isinstance(static_knowledge, str) and static_knowledge.strip():
            sanitized_static_k = self._sanitize_content(static_knowledge)
            static_sections.append((
                "company_knowledge_static",
                f'\n<company_knowledge mode="cag">\n{sanitized_static_k}\n</company_knowledge>',
            ))

        # 2. Current Date (Prefix-stable: date only, avoids minute-by-minute cache
        #    invalidation). Rendered in the COMPANY's timezone: a UTC clock reads
        #    as "yesterday" for Egypt/Saudi tenants between 22:00 and 00:00 local.
        from src.tools.datetime_labels import now_in, weekday_ar

        _tz_name = await resolve_company_timezone(ctx)
        _now_local = now_in(_tz_name)
        static_sections.append(("current_datetime",
            f"\n<current_datetime>\n"
            f"  Today: {weekday_ar(_now_local)} — {_now_local.strftime('%Y-%m-%d')}\n"
            f"  Timezone: {_tz_name}\n"
            f"</current_datetime>"
        ))

        # 2b. Unified Platform Support & Triage Loop (owner/training chat ONLY — never customer/preview)
        try:
            from src.tools.runtime_inventory import is_manager_training_session

            is_training_turn = (
                not getattr(ctx, "is_customer_channel", False)
                and is_manager_training_session(
                    ctx.channel, getattr(ctx, "external_memory_context", None)
                )
            )
            if is_training_turn:
                from src.services.platform_escalation_service import (
                    PLATFORM_SUPPORT_POLICY_BLOCK,
                    build_merchant_escalation_status_block,
                    build_merchant_updates_prompt_block,
                    fetch_pending_merchant_updates,
                    fetch_recent_escalations_for_context,
                )

                from src.pipeline.staff_execution import open_plan_block, serves_staff, staff_execution_block

                if serves_staff(ctx):
                    static_sections.append(("staff_execution", f"\n{staff_execution_block(ctx.agent)}"))
                    open_plan = await open_plan_block(ctx)
                    if open_plan:
                        dynamic_sections.append(("open_plan", open_plan))

                static_sections.append(("platform_support_policy", f"\n{PLATFORM_SUPPORT_POLICY_BLOCK}"))
                _agent_id = getattr(getattr(ctx, "agent", None), "id", None)
                pending_updates = await fetch_pending_merchant_updates(
                    ctx.session,
                    ctx.company_id,
                    thread_id=ctx.thread_id,
                    agent_id=_agent_id,
                    channel=ctx.channel,
                )
                if pending_updates:
                    updates_block = build_merchant_updates_prompt_block(pending_updates)
                    if updates_block:
                        dynamic_sections.append(("platform_support_updates", f"\n{updates_block}"))
                        update_rows = [u for u in pending_updates if u.get("id")]
                        ctx.pending_platform_update_ids = [str(u["id"]) for u in update_rows]
                        ctx.pending_platform_updates = update_rows

                recent_escalations = await fetch_recent_escalations_for_context(
                    ctx.session,
                    ctx.company_id,
                    thread_id=ctx.thread_id,
                    agent_id=_agent_id,
                    exclude_ids=ctx.pending_platform_update_ids,
                )
                if recent_escalations:
                    status_block = build_merchant_escalation_status_block(recent_escalations)
                    if status_block:
                        dynamic_sections.append(("platform_support_status", f"\n{status_block}"))
        except Exception as exc:
            logger.debug("platform_support_context_skipped", error=str(exc))

        # 2b. Session-frozen curated memory snapshot (prefix-cache safe across turns)
        frozen_mem = getattr(ctx, "memory_frozen_snapshot", None)
        if frozen_mem:
            static_sections.append(("curated_memory", f"\n{frozen_mem}"))

        # ─── Per-Customer / Dynamic Sections (Tail) ───
        # Placed AFTER tenant-invariant static_sections so ALL customers of the same
        # company share 100% of the company-level KV cache prefix (DeepSeek & Gemini),
        # while multi-turn chats of the same customer also reuse <customer_profile>
        # and <conversation_context>.

        # 3. Customer Profile (Static per customer conversation, dynamic across customers)
        customer = await self.fetch_customer_profile(ctx)
        if customer:
            full_name = f"{customer['first_name']} {customer['last_name']}".strip()
            # A public comment is answered in front of everybody: no contact details to repeat.
            contact = "" if answers_in_public(ctx) else (
                f"  Phone: {customer['phone'] or 'N/A'}\n"
                f"  Email: {customer['email'] or 'N/A'}\n"
            )
            profile_xml = (
                "\n<customer_profile>\n"
                f"  Name: {full_name or 'Unknown'}\n"
                f"{contact}"
                "</customer_profile>"
            )
            dynamic_sections.append(("customer_profile", profile_xml))

        # 3b. Conversation identity — which channel/account reached the agent,
        #     and whether this person is known from another channel too.
        try:
            account_label = await self.fetch_channel_account_label(ctx)
            known_channels = await self.fetch_customer_channels(ctx)
            dynamic_sections.append((
                "conversation_context",
                build_conversation_context_block(
                    channel=ctx.channel,
                    account_label=account_label,
                    is_customer_channel=bool(ctx.is_customer_channel),
                    known_channels=known_channels,
                ),
            ))
        except Exception as exc:
            logger.warning("conversation_context_build_failed", error=str(exc))

        if jit_tenant_skills_block:
            dynamic_sections.append(("jit_tenant_skills", jit_tenant_skills_block))

        # 4. Session State (Working Memory — Cart, active filters, last shown products)
        # Note: recentMessages is omitted here because message history is already passed
        # in the messages array. Omitting it prevents mutating the system prompt on every turn.
        session_state = await self.fetch_session_state(ctx)
        if session_state:
            state_lines = []
            if session_state.get("genderInstruction"):
                state_lines.append(f"  Customer Pronoun Rule: {session_state['genderInstruction']}")
            elif session_state.get("customerGender"):
                g = str(session_state["customerGender"]).upper()
                if g == "MALE":
                    state_lines.append("  Customer Gender: MALE. You MUST address the customer using masculine respectful Arabic pronouns only (like حضرتك، ممكن توضحلي) and NEVER address him as female (never say تقوليلي/توضحيلي).")
                elif g == "FEMALE":
                    state_lines.append("  Customer Gender: FEMALE. Address the customer using feminine respectful Arabic pronouns (like حضرتك، ممكن توضحيلي).")
            if session_state.get("companyBranchInfo"):
                state_lines.append(f"  Company Official Branches & Locations: {session_state['companyBranchInfo']}")
            if session_state.get("cart"):
                state_lines.append(f"  Cart: {session_state['cart']}")
            if session_state.get("lastShownProductIds"):
                state_lines.append(f"  Last Shown Products: {', '.join(session_state['lastShownProductIds'][:10])}")
            if session_state.get("activeSearchFilters"):
                state_lines.append(f"  Active Filters: {session_state['activeSearchFilters']}")
            if session_state.get("queriedProducts"):
                recent = session_state["queriedProducts"][-5:]
                state_lines.append(f"  Recently Queried: {recent}")
            if session_state.get("referredProduct"):
                prod = session_state["referredProduct"]
                name = prod.get("name", prod.get("id", ""))
                state_lines.append(f"  Referred Product: {name}")
                price = prod.get("price")
                if price:
                    state_lines.append(f"  Referred Product Price: {price}")
                desc = prod.get("description", "")
                if desc:
                    state_lines.append(f"  Referred Product Description: {desc[:240]}")

            # SOTA 2026 Working Memory Scratchpad:
            # Anchors active focus entity, current objective, and context resolution
            active_prod = (
                session_state.get("activeProduct")
                or session_state.get("active_product")
                or session_state.get("active_product_context")
                or session_state.get("referredProduct")
            )
            ap_name = ""
            ap_id = ""
            ap_sku = ""
            ap_stock = None
            ap_price = None
            ap_url = None
            if active_prod:
                if isinstance(active_prod, dict):
                    ap_name = active_prod.get("name") or active_prod.get("title") or ""
                    ap_id = str(active_prod.get("id") or "")
                    ap_sku = active_prod.get("sku") or ""
                    ap_stock = active_prod.get("stock")
                    ap_price = active_prod.get("price")
                    ap_url = active_prod.get("url") or active_prod.get("product_url")
                elif isinstance(active_prod, str):
                    ap_name = active_prod

            working_memory_lines = ["<session_working_memory>"]
            if ap_name or ap_id:
                working_memory_lines.append("  <active_focus_entity>")
                if ap_name:
                    working_memory_lines.append(f"    Name: {ap_name}")
                if ap_id:
                    working_memory_lines.append(f"    ID: {ap_id}")
                if ap_sku:
                    working_memory_lines.append(f"    SKU: {ap_sku}")
                if ap_stock is not None:
                    working_memory_lines.append(f"    Stock: {ap_stock}")
                if ap_price is not None:
                    working_memory_lines.append(f"    Price: {ap_price}")
                if ap_url:
                    working_memory_lines.append(f"    URL: {ap_url}")
                is_customer = getattr(ctx, "is_customer_channel", False) or (ctx.channel or "").lower() in ("whatsapp", "facebook", "messenger", "telegram", "instagram")
                if is_customer:
                    working_memory_lines.append(
                        f"    Context: The customer may have arrived from an ad or link referring to '{ap_name or ap_id}'. "
                        f"If the customer says 'المنتج ده' or asks about the advertised item, reference '{ap_name or ap_id}'. "
                        "IMPORTANT: If the customer asks about a different product, different model, or general questions, answer their request directly and do NOT force this product onto them!"
                    )
                else:
                    working_memory_lines.append(
                        f"    Directive: When merchant says 'المنتج ده' (this product), 'إعلانه', 'سعره', 'مخزونه', "
                        f"or asks 'شايف المنتج المحدد ؟' / 'المنتج المختار', they strictly refer to '{ap_name or ap_id}'. "
                        f"Confirm immediately that you see '{ap_name or ap_id}' and provide its details directly without asking for the product name again! "
                        "IMPORTANT: If the merchant asks a general, analytical, or administrative question, treat this entity only as background context."
                    )
                working_memory_lines.append("  </active_focus_entity>")

            active_obj = session_state.get("activeObjective") or session_state.get("current_objective")
            if active_obj:
                working_memory_lines.append(f"  <current_objective>{active_obj}</current_objective>")

            # Anchor Merchant Screen & Executive Context (2026 Global Copilot)
            exec_ctx = session_state.get("executiveContext") or session_state.get("pageContext")
            if isinstance(exec_ctx, dict):
                working_memory_lines.append("  <merchant_screen_context>")
                r_path = exec_ctx.get("pathname") or exec_ctx.get("currentRoute")
                if r_path:
                    working_memory_lines.append(f"    Current Route: {r_path}")
                if exec_ctx.get("pageTitle"):
                    working_memory_lines.append(f"    Page Title: {exec_ctx.get('pageTitle')}")
                if exec_ctx.get("businessType"):
                    working_memory_lines.append(f"    Business Vertical: {exec_ctx.get('businessType')}")
                if exec_ctx.get("activeApps"):
                    working_memory_lines.append(f"    Active Apps: {', '.join(str(a) for a in exec_ctx.get('activeApps'))}")
                if exec_ctx.get("entityId"):
                    working_memory_lines.append(f"    Screen Entity ID: {exec_ctx.get('entityId')} (Type: {exec_ctx.get('entityType', 'item')})")
                working_memory_lines.append(
                    "    Directive: The merchant is actively on this page. When they say 'الأوردر ده', 'شايف الشاشة دي؟', 'الطلب المعروض', "
                    "or ask for summary/actions on the current page, use this context immediately without asking for the entity ID or URL again."
                )
                working_memory_lines.append("  </merchant_screen_context>")

            # Anchor Past Sessions Summary (Cross-Session Historical Awareness)
            past_sessions = session_state.get("pastSessionsSummary")
            import re as _re_hist
            _is_querying_history = bool(_re_hist.search(r'(محادث|جلس|سابق|قديم|اتكلم|حوار)', getattr(ctx, 'message', '') or ''))
            if isinstance(past_sessions, list) and past_sessions and _is_querying_history:
                working_memory_lines.append("  <merchant_past_sessions>")
                for p_idx, p_text in enumerate(past_sessions, 1):
                    working_memory_lines.append(f"    {p_idx}. {p_text}")
                working_memory_lines.append(
                    "    Directive: These are recent prior chat sessions with the merchant. "
                    "When the merchant asks about previous conversations ('المحادثات السابقة', 'الجلسات القديمة', 'اتكلمنا في ايه قبل كده'), "
                    "summarize them using this information or invoke 'session_search' for deeper message logs. "
                    "Never say 'ليس لدي وصول للمحادثات السابقة'!"
                )
                working_memory_lines.append(
                    "    CRITICAL ISOLATION DIRECTIVE: The user's current message MUST be answered based ONLY on the current query. "
                    "DO NOT execute tools or repeat actions from these past sessions unless the user explicitly requests to review or resume them. "
                    "Never confuse past session topics with the current user message."
                )
                working_memory_lines.append("  </merchant_past_sessions>")

            # Anchor Manager / Workbench Framing in System Context (keeps user prompt clean & cache-friendly)
            manager_ctx = session_state.get("managerContext")
            runtime_instr = session_state.get("runtimeInstructions")
            chat_mode = str(session_state.get("chatMode") or "").strip().lower()
            if chat_mode == "customer_preview":
                working_memory_lines.append("  <simulation_mode>")
                working_memory_lines.append(
                    "    Mode: customer_preview — Treat the user strictly as an external customer messaging your store/agency. "
                    "Reply naturally in your customer-facing persona. Do NOT mention internal dashboards, tools, or manager workflows."
                )
                working_memory_lines.append("  </simulation_mode>")
            elif isinstance(manager_ctx, dict) and manager_ctx.get("isManager"):
                working_memory_lines.append("  <manager_chat_context>")
                mgr_name = str(manager_ctx.get("name") or "المدير")
                mgr_role = str(manager_ctx.get("roleLabel") or "مدير")
                mgr_company = str(manager_ctx.get("companyName") or "")
                working_memory_lines.append(
                    f"    Speaker: {mgr_name} ({mgr_role}"
                    + (f" في «{mgr_company}»" if mgr_company else "")
                    + "). This is the internal agent management workspace — address them directly as your manager, NOT as a customer."
                )
                working_memory_lines.append(
                    "    Communication Style: Speak in clear, executive Arabic. Translate capabilities into human Arabic names "
                    "(e.g. 'ملخص الوكالة', 'متابعة التحصيل', 'إدارة المهارات') and NEVER expose raw snake_case/dotted tool codes "
                    "(like agency.overview, AGENCY_MANAGER, manage_agent_skill) unless the manager explicitly asks for technical IDs. "
                    "Customer-channel formatting caps (such as 1-2 line WhatsApp brevity or no-table/no-markdown rules) do NOT apply here: "
                    "give the manager thorough, structured analysis, clear numbers, and clean tables or action steps whenever helpful. "
                    "Customer-facing greeting/courtesy templates in PERSONA.md apply to external customers only — do NOT repeat welcome greetings on every turn with your manager."
                )
                if isinstance(runtime_instr, str) and runtime_instr.strip():
                    working_memory_lines.append(f"    Capability Inventory: {self._sanitize_content(runtime_instr.strip())}")
                working_memory_lines.append("  </manager_chat_context>")

            working_memory_lines.append("</session_working_memory>")

            scratchpad_xml = "\n" + "\n".join(working_memory_lines)
            if state_lines:
                scratchpad_xml += "\n<session_state>\n" + "\n".join(state_lines) + "\n</session_state>"
            dynamic_sections.append(("session_state", scratchpad_xml))

            if isinstance(session_state.get("publicComment"), dict):
                dynamic_sections.append(("public_comment", public_comment_block(session_state["publicComment"])))

            # Pre-connection Facebook history guard (Legacy Chat Orders Protection)
            cached_legacy_order = session_state.get("legacyChatOrderSummary")
            has_cached_legacy_order = isinstance(cached_legacy_order, dict) and bool(
                cached_legacy_order.get("productName") or cached_legacy_order.get("items")
            )
            if (
                session_state.get("hasPreConnectionHistory")
                or session_state.get("historySyncInProgress")
                or has_cached_legacy_order
            ):
                connected_at_str = str(session_state.get("pageConnectedAt") or "").strip()
                extracted_phone_str = str(session_state.get("extractedPhone") or "").strip()
                sync_in_progress = bool(session_state.get("historySyncInProgress"))
                legacy_lines = [
                    "\n<legacy_history_guard>",
                    "  هذا العميل قديم وله محادثات سابقة على صفحة فيسبوك قبل ربط الصفحة بالنظام"
                    + (f" (تاريخ ربط الصفحة: {connected_at_str})" if connected_at_str else "")
                    + ".",
                ]
                if extracted_phone_str:
                    legacy_lines.append(
                        f"  رقم الموبايل المستخرج من محادثته القديمة: {extracted_phone_str} "
                        "(استخدميه مع أداة order_lookup_by_phone للبحث عن طلباته قبل أن تسأليه عن رقمه)."
                    )
                if sync_in_progress:
                    legacy_lines.append(
                        "  ملاحظة: جاري استكمال تحميل باقي الرسائل الأقدم في الخلفية؛ قد توجد تفاصيل إضافية أقدم من آخر 50 رسالة."
                    )
                if has_cached_legacy_order:
                    lo_status = str(cached_legacy_order.get("orderStatus") or "confirmed_or_active").strip()
                    lo_items = cached_legacy_order.get("items")
                    if isinstance(lo_items, list) and len(lo_items) > 1:
                        items_desc = " + ".join(
                            f"{it.get('quantity', 1)}× {it.get('productName', '')}"
                            + (
                                f" ({' / '.join(p for p in [it.get('productColor'), it.get('productSize')] if p)})"
                                if (it.get("productColor") or it.get("productSize"))
                                else ""
                            )
                            + (f" [{it.get('productPrice')} ج.م]" if it.get("productPrice") else "")
                            for it in lo_items[:5]
                            if isinstance(it, dict)
                        )
                    else:
                        qty_val = cached_legacy_order.get("quantity") or 1
                        variant_parts = [
                            str(cached_legacy_order.get("productColor") or "").strip(),
                            str(cached_legacy_order.get("productSize") or "").strip(),
                        ]
                        variant_str = " / ".join(p for p in variant_parts if p)
                        price_val = cached_legacy_order.get("productPrice")
                        items_desc = (
                            f"{qty_val}× {cached_legacy_order.get('productName', '')}"
                            + (f" ({variant_str})" if variant_str else "")
                            + (f" بسعر {price_val} ج.م للقطعة" if price_val else "")
                        )
                    ship_val = cached_legacy_order.get("shippingCost")
                    addr_val = str(cached_legacy_order.get("customerAddress") or "").strip()
                    note_val = str(cached_legacy_order.get("statusNote") or "").strip()
                    legacy_lines.append(
                        "  ملخص طلب سابق مستخرج من الشات (لم يُسجّل في قاعدة البيانات بعد — للاستدلال فقط):"
                    )
                    legacy_lines.append(
                        f"    - التفاصيل: {self._sanitize_content(items_desc)}"
                        + (f" + شحن {ship_val} ج.م" if ship_val is not None else "")
                    )
                    if addr_val:
                        legacy_lines.append(f"    - العنوان: {self._sanitize_content(addr_val)}")
                    legacy_lines.append(f"    - الحالة في الشات: {lo_status}" + (f" ({self._sanitize_content(note_val)})" if note_val else ""))
                    if lo_status == "waitlist_or_preorder":
                        legacy_lines.append(
                            "    - تنبيه حجز انتظار (Waitlist): هذا المنتج/اللون لم يكن متوفراً وقت المحادثة وتم أخذ بيانات العميل لحجزه عند التوفر — لا تَعِدي بشحنه فوراً بل راجعي التوفر مع فريق المتابعة."
                        )
                legacy_lines.extend([
                    "  قواعد إلزامية لحماية تجربة العميل:",
                    "  1. لا ترحّبي به كأنه عميل يتواصل لأول مرة؛ استكملي الحديث بسلاسة بناءً على تاريخ المحادثة.",
                    "  2. إذا سأل عن طلب أو شحنة أو تبديل أو استرجاع ولم يظهر له طلب في <active_order>:",
                    "     - ابحثي أولاً بأداة order_lookup_by_phone برقم موبايله (المستخرج أو اسأليه عن رقم موبايله بلطف — لا تطلبي رقم الأوردر).",
                    "     - إذا ظهر كود شحن/تتبع في المحادثة القديمة، جربي shipment_track.",
                    "  3. إذا لم تجدي الطلب في النظام بعد البحث، لكن يوجد ذكر لطلب في الرسائل القديمة أو يؤكد العميل أنه طلب سابقاً:",
                    "     - يُمنع منعاً باتاً إنكار وجود الطلب أو قول 'لا يوجد لك طلب مسجل'.",
                    "     - يُمنع منعاً باتاً افتراض أو تأليف حالة الشحن من كلام الشات القديم فقط (فربما تم تعديله أو إلغاؤه هاتفياً).",
                    "     - طمئني العميل بلطف بأنك ستراجعين تفاصيل طلبه من السجل مع فريق المتابعة حالاً، واستدعي escalate_to_human أو handoff_to_agent مع ملخص واضح لكل تفاصيل الطلب الظاهرة في الشات القديم (المنتج، المقاس/اللون، الموبايل، العنوان، السعر).",
                    "</legacy_history_guard>",
                ])
                dynamic_sections.append(("legacy_history_guard", "\n".join(legacy_lines)))

        # 5. Merchant Guardrails (Dynamic rules matching current user query)
        _agent = ctx.agent
        if _agent and ctx.session:
            try:
                from src.guardrails.merchant_rules import MerchantRuleGuardrail
                guardrail = MerchantRuleGuardrail()
                matched_rules = await guardrail.get_relevant_rules(
                    session=ctx.session,
                    agent_id=_agent.id,
                    message=ctx.message,
                    top_k=5,
                )
                if matched_rules:
                    guardrails_block = guardrail.format_as_prompt_block(matched_rules)
                    dynamic_sections.append(("merchant_guardrails", f"\n{guardrails_block}"))
                    
                    if ctx.session_state is None:
                        ctx.session_state = {}
                    ctx.session_state["applied_guardrail_ids"] = [r["id"] for r in matched_rules]
            except Exception as e:
                logger.warning("failed to fetch merchant guardrails", error=str(e))

        # 6. RAG evidence (Company Knowledge — query dependent)
        if ctx.rag_evidence:
            sanitized_knowledge = self._sanitize_content(ctx.rag_evidence)
            knowledge_xml = f"\n<company_knowledge>\n{sanitized_knowledge}\n</company_knowledge>"
            dynamic_sections.append(("company_knowledge", knowledge_xml))

        # 7. Episodic memories (Customer specific & query matched)
        if ctx.episodic_memories:
            memory_lines = []
            # Stored customer facts (up to 20), notes on earlier conversations (5) and
            # query-matched memories (5), in the order retrieve_episodic.py loads them.
            headers = {
                "customer_facts": (
                    "  What this customer told us in earlier conversations. These are facts about the "
                    "customer, not about the store. They come before any script or question order in your "
                    "instructions: before you ask the customer anything, check this list, and if the answer "
                    "is here, use it or confirm it in a few words (\"نفس مقاس 38؟\") instead of asking again. "
                    "When your instructions say to collect details (a name, an age, a size, an address, a branch) "
                    "and ask only for what is missing, these count as already given: ask only for the rest. "
                    "Use them when you suggest products, branches or plans, and say so when a choice clashes "
                    "with them. If the customer says something different now, the customer is right. "
                    "If a fact gives the customer's name, call them by it."
                ),
                "conversation_summary": "  What happened in earlier conversations with this customer, oldest first:",
            }
            last_source = None
            for mem in ctx.episodic_memories[:30]:
                sanitized_content = self._sanitize_content(mem.get("content", ""))
                source = (mem.get("metadata") or {}).get("source")
                if source in headers:
                    if source != last_source:
                        memory_lines.append(headers[source])
                    memory_lines.append(f"  - {sanitized_content}")
                else:
                    memory_lines.append(f"  [{mem.get('similarity', 0):.2f}] {sanitized_content}")
                last_source = source

            if memory_lines:
                memories_xml = "\n<relevant_memories>\n" + "\n".join(memory_lines) + "\n</relevant_memories>"
                dynamic_sections.append(("relevant_memories", memories_xml))
        elif ctx.is_customer_channel and (ctx.customer_id or "").strip():
            # Without this the agent tells customers it "cannot reach" earlier chats, which reads as a fault.
            dynamic_sections.append(("relevant_memories", (
                "\n<relevant_memories>\n  No notes from earlier conversations are stored for this customer; "
                "the customer record and this conversation still apply. If they ask what we know about them, "
                "share what the customer record shows (such as their name), say nothing else is recorded yet and "
                "ask what they need; never say you cannot reach or access earlier conversations.\n</relevant_memories>"
            )))

        # 8. Pristine Elliptical Query Resolution & Multi-Turn Blocker Reflection
        raw_msg = (ctx.message or "").strip().lower()
        elliptical_queries = {"؟", "?", "ليه", "ليه؟", "ليه ?", "وقفت ليه", "وقفت ليه ؟", "ها", "وبعدين", "وبعدين ؟", "وبعدين؟", "كمل", "متابعة", "ايه الاخبار", "نفذ", "تمام", "اوك", "ماشى", "ماشي"}
        is_elliptical = raw_msg in elliptical_queries or len(raw_msg) <= 3
        if is_elliptical:
            try:
                history_list = await self.fetch_message_history(ctx, limit=10)
                last_explicit_request = ""
                last_assistant_reply = ""
                has_assistant_blocker = False

                for m in reversed(history_list):
                    role = m.get("role")
                    content = _content_text(m.get("content"))
                    if not last_assistant_reply and role == "assistant" and content:
                        last_assistant_reply = content
                        blocker_keywords = ("فشل", "تعذر", "خطأ", "error", "failed", "invalid parameter", "سقف", "مطلوب مبلغ", "بانتظار", "مشكلة")
                        if any(k in content.lower() for k in blocker_keywords):
                            has_assistant_blocker = True
                    if not last_explicit_request and role == "user":
                        if content and content.lower() not in elliptical_queries and len(content) > 3:
                            last_explicit_request = content

                if has_assistant_blocker and last_assistant_reply and raw_msg in {"؟", "?", "ليه", "ليه؟", "ليه ?", "وقفت ليه", "وقفت ليه ؟", "ها", "وبعدين", "وبعدين ؟"}:
                    resolution_xml = (
                        f"\n<context_resolution>\n"
                        f"تنبيه SOTA 2026: التاجر يستفسر عن سبب التوقف أو العائق الأخير المذكور في رسالتك السابقة برسالة مقتضبة (\"{ctx.message}\").\n"
                        f"آخر إفادة للمساعد تضمنت عائقاً أو تعثراً: \"{last_assistant_reply[:240]}...\"\n"
                        "المطلوب الحتمي: اشرح للتاجر سبب العائق بدقة بلغة أعمال احترافية وودودة باللغة العربية، "
                        "وقدم له الحل المباشر والخطوة التالية لتجاوز هذا العائق فوراً.\n"
                        "يُمنع منعاً باتاً: البدء برسالة ترحيب عامة أو القول 'وصلتني رسالتك فاضية' أو تكرار المحاولة الفاشلة بنفس الطريقة!\n"
                        "</context_resolution>"
                    )
                    dynamic_sections.append(("context_resolution", resolution_xml))
                elif last_explicit_request:
                    resolution_xml = (
                        f"\n<context_resolution>\n"
                        f"التاجر يتابع ويطلب استكمال طلبه السابق: \"{last_explicit_request}\" برسالة مقتضبة (\"{ctx.message}\").\n"
                        "المطلوب: نفذ أو أجب عن هذا الطلب فوراً بالأرقام والتفاصيل وبأسلوبك البشري الودود، "
                        "ويُمنع منعاً باتاً اعتبار الرسالة فارغة أو قول 'وصلتني رسالتك فاضية' أو طلب إعادة تحديد المنتج.\n"
                        "</context_resolution>"
                    )
                    dynamic_sections.append(("context_resolution", resolution_xml))
            except Exception as ell_err:
                logger.warning("elliptical_resolution_failed", error=str(ell_err))

        # Combine base + static prefix and dynamic tail separately for prompt caching
        static_prefix = base_prompt + "".join(xml_content for _name, xml_content in static_sections)
        dynamic_tail = "".join(xml_content for _name, xml_content in dynamic_sections)
        return static_prefix, dynamic_tail

    # ─── Token Budget Enforcement ─────────────────────────────────

    def _enforce_token_budget(
        self,
        system_prompt: str,
        history: list[dict[str, Any]],
        current_message: str,
        budget: int,
    ) -> tuple[str, list[dict[str, Any]]]:
        """Hard-enforce token budget by truncating/dropping sections.

        Priority: base prompt > history > droppable prompt sections.
        Returns (possibly truncated system_prompt, possibly trimmed history).
        """
        system_tokens = count_tokens(system_prompt)
        message_tokens = count_tokens(current_message)
        history_tokens = sum(count_tokens(m.get("content", "")) for m in history)

        total = system_tokens + history_tokens + message_tokens
        if total <= budget:
            return system_prompt, history

        overshoot = total - budget
        logger.warning(
            "token_budget_exceeded",
            total=total,
            budget=budget,
            overshoot=overshoot,
        )

        # Strategy 1: Trim oldest history messages first
        while overshoot > 0 and len(history) > 1:
            removed = history.pop(0)
            freed = count_tokens(removed.get("content", ""))
            overshoot -= freed
            logger.debug("dropped_history_message", freed=freed, remaining_overshoot=overshoot)

        if overshoot <= 0:
            return system_prompt, history

        # Strategy 2: Drop low-priority sections from system prompt
        # Order: least important dropped first, most important preserved
        droppable_tags = [
            ("session_state", "<session_state>", "</session_state>"),
            ("conversation_summary", "<conversation_summary>", "</conversation_summary>"),
            ("company_knowledge", "<company_knowledge", "</company_knowledge>"),
            ("relevant_memories", "<relevant_memories>", "</relevant_memories>"),
        ]

        for tag_name, open_tag, close_tag in droppable_tags:
            if overshoot <= 0:
                break
            start_idx = system_prompt.find(open_tag)
            if start_idx == -1:
                continue
            end_idx = system_prompt.find(close_tag, start_idx)
            if end_idx == -1:
                continue
            end_idx += len(close_tag)
            section = system_prompt[start_idx:end_idx]
            freed = count_tokens(section)
            system_prompt = system_prompt[:start_idx] + system_prompt[end_idx:]
            overshoot -= freed
            logger.info("dropped_section", section=tag_name, freed=freed, remaining_overshoot=overshoot)

        return system_prompt, history

    # ─── Main Assembly ────────────────────────────────────────────

    async def assemble_messages(self, ctx: PipelineContext) -> list[dict[str, Any]]:
        """Fetch history, compress it, and compile the full list of messages for LLM processing."""
        # Retrieve recent history messages from DB
        history = await self.fetch_message_history(ctx, limit=50)

        # Calculate original tokens in history
        ctx.original_history_tokens = sum(count_tokens(m.get("content", "")) for m in history)

        # Compress history if needed
        llm_client = getattr(ctx, "llm_client", None) or (
            ctx.agent.client if (ctx.agent and hasattr(ctx.agent, "client")) else None
        )
        retained_history, summary_text = await compress_history(
            messages=history,
            max_tokens=1000,
            keep_recent=30,
            llm_client=llm_client
        )

        # Calculate compressed tokens
        comp_tokens = sum(count_tokens(m.get("content", "")) for m in retained_history)
        if summary_text:
            comp_tokens += count_tokens(summary_text)
        ctx.compressed_history_tokens = comp_tokens

        # Build system prompt (incorporating all context sources)
        system_prompt = await self.build_system_prompt(ctx)
        if summary_text:
            from src.tools.definitions.todo import format_active_todos_for_injection

            todo_block = format_active_todos_for_injection(
                getattr(ctx, "company_id", None),
                getattr(ctx, "conversation_id", None) or getattr(ctx, "thread_id", None),
            )
            combined_summary = f"{summary_text}\n\n{todo_block}" if todo_block else summary_text
            system_prompt += f"\n\n<conversation_summary>\n{combined_summary}\n</conversation_summary>"

        # Enforce hard token budget
        system_prompt, retained_history = self._enforce_token_budget(
            system_prompt=system_prompt,
            history=retained_history,
            current_message=ctx.message,
            budget=ctx.token_budget,
        )

        # Detect elliptical/punctuation queries (e.g. "؟", "?", "ليه ؟", "وقفت ليه ؟", "ها", "وبعدين")
        # and resolve context against immediate preceding user turn.
        raw_user_msg = (ctx.message or "").strip()
        is_elliptical = (
            raw_user_msg in {"؟", "?", "؟؟", "??", "ليه", "ليه؟", "ليه ؟", "ها", "ها؟", "وبعدين", "وبعدين؟", "وقفت ليه", "وقفت ليه؟", "وقفت ليه ؟", "ايه الاخبار", "ايه الأخبار", "كمل", "تمام؟", "تمام ؟"}
            or (len(raw_user_msg) <= 4 and bool(re.match(r"^[\s\.\?؟!]+$", raw_user_msg)))
        )
        if is_elliptical and retained_history:
            # Find the most recent prior user request in history
            prior_user_turns = [
                _content_text(m.get("content")) for m in reversed(retained_history)
                if m.get("role") == "user" and _content_text(m.get("content")) not in {"؟", "?", "ليه", "ها", "وقفت ليه"}
            ]
            if prior_user_turns:
                last_request = prior_user_turns[0].strip()
                resolution_instruction = (
                    f"\n\n<context_resolution>\n"
                    f"[HERMES CONVERSATIONAL CONTINUITY]:\n"
                    f"The merchant just sent a short elliptical prompt or inquiry ('{raw_user_msg}'). "
                    f"They are specifically following up on and waiting for their prior request: \"{last_request}\".\n"
                    f"Fulfill and address that prior request directly and completely right now. "
                    f"Do NOT treat this as an empty message, do NOT greet or re-introduce yourself, and NEVER say 'وصلتني رسالتك فاضية'.\n"
                    f"</context_resolution>"
                )
                system_prompt += resolution_instruction

        # Update context prompt
        ctx.system_prompt = system_prompt

        # Assemble message list
        compiled = [{"role": "system", "content": system_prompt}]

        # Append history messages (recent turns)
        for msg in retained_history:
            compiled.append({"role": msg["role"], "content": msg["content"]})

        # Append current user message, preserving image attachments as
        # provider-native multimodal content parts.
        compiled.append({
            "role": "user",
            "content": build_user_content(ctx.message, getattr(ctx, "attachments", []) or []),
        })

        return compiled
