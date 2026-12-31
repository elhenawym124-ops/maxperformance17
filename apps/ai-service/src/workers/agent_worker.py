from __future__ import annotations

import asyncio
import json
import uuid
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from typing import Any

try:
    import structlog
    logger = structlog.get_logger(__name__)
except ImportError:
    import logging
    logger = logging.getLogger(__name__)

try:
    from sqlalchemy.ext.asyncio import AsyncSession
except ImportError:
    AsyncSession = Any

try:
    import src.db.session as db_session
    def async_session():
        if db_session.async_session is None:
            raise RuntimeError("Database session factory is not initialized. Call init_db() first.")
        return db_session.async_session()
except Exception:
    async_session = None

try:
    from src.db.repo.agent_repo import AgentRepository
except Exception:
    AgentRepository = None
from src.services.queue_service import QueuePriority, queue_service


def _generate_id() -> str:
    return str(uuid.uuid4())


async def _channel_reply_enabled(company_id: str, channel: str, session: AsyncSession) -> bool:
    try:
        from src.api.admin.settings import is_channel_reply_enabled
        return await is_channel_reply_enabled(company_id, channel, session)
    except Exception:
        logger.warning("channel_reply_check_failed", company_id=company_id, channel=channel, exc_info=True)
        return True


async def _company_has_active_agents(company_id: str, session: AsyncSession) -> bool:
    try:
        row = await session.execute(
            "SELECT 1 FROM ai.agents WHERE company_id = :c AND status = 'ACTIVE' LIMIT 1",
            {"c": company_id},
        )
        return row.scalar_one_or_none() is not None
    except Exception:
        logger.warning("active_agents_check_failed", company_id=company_id, exc_info=True)
        return False


def _parse_metadata(meta: str | dict | None) -> dict:
    if meta is None:
        return {}
    if isinstance(meta, dict):
        return meta
    try:
        return json.loads(meta)
    except (json.JSONDecodeError, TypeError):
        return {}


# ── Structured memory consolidation (no Semantic Regex fallbacks) ────────


async def _log_agent_run(
    session: AsyncSession,
    task_id: str,
    company_id: str,
    agent_id: str,
    status: str,
    output: dict[str, Any] | None = None,
    error: str | None = None,
    model_used: str | None = None,
    provider_used: str | None = None,
    latency_ms: int | None = None,
    step_name: str | None = None,
    step_index: int = 0,
) -> None:
    """Log a single agent execution attempt to ai.ai_agent_runs."""
    from src.db.models.task import AiAgentRun
    run = AiAgentRun(
        task_id=task_id,
        company_id=company_id,
        agent_id=agent_id,
        step_name=step_name,
        step_index=step_index,
        status=status,
        output=output,
        error=error,
        model_used=model_used,
        provider_used=provider_used,
        latency_ms=latency_ms,
    )
    session.add(run)


# ── Memory Consolidation (DreamerWorker port) ───────────────────────────


async def handle_memory_consolidation(job: dict[str, Any]) -> None:
    """Port of Node.js DreamerWorker: consolidate episodic memory from chat history."""
    payload = job.get("payload", {})
    company_id = payload.get("company_id")
    if not company_id:
        logger.warning("memory consolidation skipped: no company_id")
        return

    logger.info("consolidating memory", company_id=company_id, job_id=job["id"])
    result = {"processed": 0, "factsCreated": 0, "errors": []}

    async with async_session() as session:
        since = datetime.utcnow() - timedelta(hours=24)

        conv_rows = await session.execute(
            "SELECT id, customer_id, company_id, metadata, updated_at "
            "FROM conversations "
            "WHERE company_id = :company_id AND updated_at >= :since "
            "AND (metadata IS NULL OR metadata::jsonb ->> 'dreamerProcessed' IS NULL OR metadata::jsonb ->> 'dreamerProcessed' = 'false') "
            "ORDER BY updated_at DESC LIMIT 10",
            {"company_id": company_id, "since": since},
        )
        conversations = conv_rows.fetchall()

    if not conversations:
        logger.info("no conversations to consolidate", company_id=company_id)
        return

    from src.llm.client import LLMClient
    from src.llm.key_resolver import get_active_key
    from src.memory.structured_extractor import extract_structured_memory

    api_key = await get_active_key("GOOGLE")
    provider = LLMClient(provider="GOOGLE", model="gemini-2.5-flash", api_key=api_key) if api_key else None

    for conv in conversations:
        conv_id, customer_id, _conv_company_id, metadata_raw, _updated_at = conv

        async with async_session() as read_session:
            msg_rows = await read_session.execute(
                "SELECT content, is_from_customer, created_at FROM messages WHERE conversation_id = :conv_id ORDER BY created_at ASC",
                {"conv_id": conv_id},
            )
            messages = [
                {"content": r[0], "isFromCustomer": r[1], "createdAt": r[2]}
                for r in msg_rows.fetchall()
            ]

        if not messages:
            existing_meta = _parse_metadata(metadata_raw)
            existing_meta["dreamerProcessed"] = True
            existing_meta["dreamerAt"] = datetime.utcnow().isoformat()
            existing_meta["summary"] = "Empty conversation"
            async with async_session() as write_session:
                await write_session.execute(
                    "UPDATE conversations SET metadata = :meta WHERE id = :id",
                    {"meta": json.dumps(existing_meta), "id": conv_id},
                )
                await write_session.commit()
            result["processed"] += 1
            continue

        # Run LLM extraction outside any DB session to avoid PgBouncer idle disconnects.
        extracted = await extract_structured_memory(
            provider,
            messages,
            memory_fields=payload.get("memory_fields"),
        )
        if extracted is None:
            logger.warning(
                "memory_consolidation_deferred_no_llm",
                company_id=company_id,
                conversation_id=conv_id,
            )
            continue

        facts = [f.to_storage_dict() for f in extracted.facts]
        summary_data = {
            "summary": extracted.summary,
            "keyTopics": extracted.keyTopics,
            "sentiment": extracted.sentiment,
        }

        async with async_session() as write_session:
            for fact in facts:
                try:
                    fact_id = _generate_id()
                    await write_session.execute(
                        "INSERT INTO ai.agentic_memory_fact "
                        "(id, company_id, customer_id, type, content, confidence, importance, metadata_json, created_at, updated_at) "
                        "VALUES (:id, :company_id, :customer_id, :type, :content, :confidence, :importance, :metadata_json::jsonb, NOW(), NOW()) "
                        "ON CONFLICT (id) DO NOTHING",
                        {
                            "id": fact_id,
                            "company_id": company_id,
                            "customer_id": customer_id or "",
                            "type": fact.get("type", "FACT"),
                            "content": fact.get("content", ""),
                            "confidence": fact.get("confidence", 0.8),
                            "importance": 3,
                            "metadata_json": json.dumps({
                                **(fact.get("metadata", {}) or {}),
                                "conversationId": conv_id,
                                "consolidatedAt": datetime.utcnow().isoformat(),
                            }),
                        },
                    )
                    result["factsCreated"] += 1
                except Exception as e:
                    result["errors"].append(f"Fact save error: {e}")

            existing_meta = _parse_metadata(metadata_raw)
            existing_meta["dreamerProcessed"] = True
            existing_meta["dreamerAt"] = datetime.utcnow().isoformat()
            if summary_data:
                existing_meta["summary"] = summary_data.get("summary", "")
                existing_meta["keyTopics"] = summary_data.get("keyTopics", [])
                existing_meta["sentiment"] = summary_data.get("sentiment", "NEUTRAL")

            await write_session.execute(
                "UPDATE conversations SET metadata = :meta WHERE id = :id",
                {"meta": json.dumps(existing_meta), "id": conv_id},
            )
            await write_session.commit()
            result["processed"] += 1

    logger.info(
        "memory consolidation complete",
        company_id=company_id,
        processed=result["processed"],
        facts_created=result["factsCreated"],
        errors=len(result["errors"]),
    )


# ── RAG Backfill ────────────────────────────────────────────────────────


async def handle_rag_backfill(job: dict[str, Any]) -> None:
    """Background task: backfill RAG knowledge embeddings."""
    payload = job.get("payload", {})
    company_id = payload.get("company_id")
    knowledge_id = payload.get("knowledge_id")
    logger.info("backfilling RAG knowledge", company_id=company_id, knowledge_id=knowledge_id)


async def handle_facebook_message(job: dict[str, Any]) -> None:
    """Background task: process an incoming Facebook message."""
    payload = job.get("payload", {})
    sender_id = payload.get("sender_id")
    page_id = payload.get("page_id")
    message_text = payload.get("text")
    company_id = payload.get("company_id")
    mid = payload.get("mid")

    if not all([sender_id, page_id, message_text, company_id]):
        logger.warning("facebook message skipped: missing required fields", payload=payload)
        return

    logger.info("processing facebook message", sender_id=sender_id, company_id=company_id)

    async with async_session() as session:
        if not await _channel_reply_enabled(company_id, "facebook", session):
            logger.info("facebook reply disabled for company", company_id=company_id)
            return

        # 1. Get Page Token
        page_row = await session.execute(
            "SELECT page_access_token FROM facebook_pages WHERE page_id = :page_id AND company_id = :company_id",
            {"page_id": page_id, "company_id": company_id},
        )
        page_res = page_row.scalar_one_or_none()
        if not page_res:
            logger.error("facebook page not found", page_id=page_id, company_id=company_id)
            return
        token = page_res

        # 2. Customer Lookup/Creation
        cust_row = await session.execute(
            "SELECT id FROM customers WHERE facebook_id = :sid AND company_id = :cid",
            {"sid": sender_id, "cid": company_id},
        )
        customer_id = cust_row.scalar_one_or_none()
        if not customer_id:
            # Simplified: just create a new customer
            cust_id = _generate_id()
            await session.execute(
                "INSERT INTO customers (id, company_id, facebook_id, name) VALUES (:id, :cid, :sid, :name)",
                {"id": cust_id, "cid": company_id, "sid": sender_id, "name": f"FB User {sender_id}"},
            )
            customer_id = cust_id

        # 3. Check Blocked
        blocked_row = await session.execute(
            "SELECT 1 FROM blocked_customers_on_pages WHERE customer_id = :cid AND page_id = :pid",
            {"cid": customer_id, "pid": page_id},
        )
        if blocked_row.scalar():
            logger.info("customer blocked on page", customer_id=customer_id, page_id=page_id)
            return

        # 4. Manage Conversation (Thread)
        thread_row = await session.execute(
            "SELECT id FROM ai.threads WHERE customer_id = :cid AND company_id = :coid AND channel = 'facebook' AND status = 'active'",
            {"cid": customer_id, "coid": company_id},
        )
        thread_id = thread_row.scalar_one_or_none()
        if not thread_id:
            thread_id = _generate_id()
            await session.execute(
                "INSERT INTO ai.threads (id, company_id, customer_id, channel, status) VALUES (:id, :coid, :cid, 'facebook', 'active')",
                {"id": thread_id, "coid": company_id, "cid": customer_id},
            )

        # 5. Save Message (deduplicated)
        try:
            await session.execute(
                "INSERT INTO messages (id, conversation_id, content, is_from_customer, created_at) VALUES (:id, :conv_id, :content, true, NOW())",
                {"id": mid, "conv_id": thread_id, "content": message_text},
            )
        except Exception:
            logger.debug("message already exists", mid=mid)

        await session.commit()

        # 6. AI Process — try DB channel agent; no agent on channel = no reply
        from src.agents.base import BaseAgent
        from src.workflows.orchestration_flow import _resolve_channel_agent
        from src.skills.registry import get_skill_registry
        agent = None
        try:
            _id, channel_agent, _src = await _resolve_channel_agent(
                company_id=company_id, channel="facebook",
                registry=get_skill_registry(), session=session,
            )
            if channel_agent:
                agent = channel_agent
        except Exception:
            logger.warning("channel_agent_resolution_failed", exc_info=True)
        if not agent:
            if await _company_has_active_agents(company_id, session):
                logger.info("no agent routed to facebook, skipping reply", company_id=company_id)
                return
            agent = await BaseAgent.from_template(
                template_slug="facebook-sales-support-agent",
                company_id=company_id,
                overrides={
                    "id": f"fb_agent_{page_id[:8]}",
                    "name": f"FB Agent {page_id[:8]}",
                    "persona": {"channel": "facebook"},
                },
                session=session,
            )

        start_time = datetime.utcnow()
        task_result = await agent.process_task({
            "description": message_text,
            "session_id": thread_id,
            "user_id": customer_id,
            "company_id": company_id,
            "channel": "facebook",
        })
        latency = int((datetime.utcnow() - start_time).total_seconds() * 1000)

        status = "SUCCESS" if task_result.get("status") == "SUCCESS" else "FAILED"
        result_data = task_result.get("result", {})

        async with async_session() as run_session:
            task_id = _generate_id()
            await run_session.execute(
                "INSERT INTO ai.ai_agent_tasks (id, company_id, agent_id, title, description, status) "
                "VALUES (:id, :cid, :aid, :title, :desc, :status)",
                {"id": task_id, "cid": company_id, "aid": agent.config.id, "title": "FB Message", "desc": message_text, "status": status}
            )
            await _log_agent_run(
                session=run_session,
                task_id=task_id,
                company_id=company_id,
                agent_id=agent.config.id,
                status=status,
                output=result_data,
                model_used=agent.config.model,
                provider_used="facebook_worker",
                latency_ms=latency,
                step_name="chat_reply",
            )
            await run_session.commit()

        reply = result_data.get("reply")
        if reply:
            from src.tools.facebook_client import FacebookGraphClient
            async with FacebookGraphClient(token) as fb:
                await fb.send_message(sender_id, reply)
                attachments = result_data.get("response_attachments") or []
                for att in attachments:
                    url = (att.get("url") or "").strip()
                    if url.startswith(("http://", "https://")):
                        try:
                            await fb.send_media(sender_id, url, att.get("type", "image"))
                        except Exception:
                            logger.warning("facebook_media_failed", url=url[:80], exc_info=True)
            logger.info("facebook reply sent", sender_id=sender_id, reply=reply)

async def handle_facebook_comment(job: dict[str, Any]) -> None:
    """Background task: process a Facebook comment."""
    payload = job.get("payload", {})
    comment_id = payload.get("comment_id")
    comment_text = payload.get("text")
    page_id = payload.get("page_id")
    company_id = payload.get("company_id")
    sender_id = payload.get("sender_id")

    if not all([comment_id, comment_text, page_id, company_id]):
        return

    # 1. Filter Negative Keywords
    from src.observability.pii import PII_PATTERNS
    is_negative = False
    for pattern, _ in PII_PATTERNS: # Using PII patterns as a proxy for negative keywords for now
        if pattern.search(comment_text):
            is_negative = True
            break

    async with async_session() as session:
        if not await _channel_reply_enabled(company_id, "facebook", session):
            logger.info("facebook comment reply disabled for company", company_id=company_id)
            return

        page_row = await session.execute(
            "SELECT page_access_token FROM facebook_pages WHERE page_id = :page_id",
            {"page_id": page_id},
        )
        token = page_row.scalar_one_or_none()
        if not token: return

        if is_negative:
            from src.tools.facebook_client import FacebookGraphClient
            async with FacebookGraphClient(token) as fb:
                await fb.hide_comment(comment_id)
            return

        # Store comment
        await session.execute(
            "INSERT INTO facebook_comments (id, page_id, comment_id, text, sender_id) VALUES (:id, :pid, :cid, :text, :sid) ON CONFLICT (comment_id) DO UPDATE SET text = :text",
            {"id": _generate_id(), "pid": page_id, "cid": comment_id, "text": comment_text, "sid": sender_id},
        )
        await session.commit()

    # AI Reply to comment — try DB channel agent; no agent on channel = no reply
    from src.agents.base import BaseAgent
    from src.workflows.orchestration_flow import _resolve_channel_agent
    from src.skills.registry import get_skill_registry
    agent = None
    try:
        _id, channel_agent, _src = await _resolve_channel_agent(
            company_id=company_id, channel="facebook",
            registry=get_skill_registry(), session=session,
        )
        if channel_agent:
            agent = channel_agent
    except Exception:
        logger.warning("channel_agent_resolution_failed", exc_info=True)
    if not agent:
        if await _company_has_active_agents(company_id, session):
            logger.info("no agent routed to facebook, skipping comment reply", company_id=company_id)
            return
        agent = await BaseAgent.from_template(
            template_slug="facebook-sales-support-agent",
            company_id=company_id,
            overrides={
                "id": f"fb_comment_agent_{page_id[:8]}",
                "name": "FB Comment Agent",
                "persona": {"channel": "facebook"},
            },
            session=session,
        )
    task_result = await agent.process_task({
        "description": comment_text,
        "company_id": company_id,
        "channel": "facebook",
    })
    reply = task_result.get("result", {}).get("reply")
    if reply:
        from src.tools.facebook_client import FacebookGraphClient
        async with FacebookGraphClient(token) as fb:
            await fb.reply_to_comment(comment_id, reply)

async def handle_facebook_read_receipt(job: dict[str, Any]) -> None:
    """Background task: process a Facebook read receipt."""
    payload = job.get("payload", {})
    sender_id = payload.get("sender_id")
    watermark = payload.get("watermark")
    company_id = payload.get("company_id")

    if not all([sender_id, watermark, company_id]):
        return

    async with async_session() as session:
        # Find conversation for this sender
        thread_row = await session.execute(
            "SELECT id FROM ai.threads WHERE customer_id = (SELECT id FROM customers WHERE facebook_id = :sid AND company_id = :cid) AND company_id = :cid",
            {"sid": sender_id, "cid": company_id},
        )
        thread_id = thread_row.scalar_one_or_none()
        if not thread_id: return

        await session.execute(
            "UPDATE messages SET is_read = true WHERE conversation_id = :tid AND is_from_customer = false AND created_at <= :watermark",
            {"tid": thread_id, "watermark": watermark},
        )
        await session.commit()


async def handle_whatsapp_message(job: dict[str, Any]) -> None:
    """Background task: process an incoming WhatsApp message."""
    payload = job.get("payload", {})
    sender_id = payload.get("sender_id")
    phone_number_id = payload.get("phone_number_id")
    message_text = payload.get("text")
    company_id = payload.get("company_id")
    mid = payload.get("mid")

    if not all([sender_id, phone_number_id, message_text, company_id]):
        logger.warning("whatsapp message skipped: missing required fields", payload=payload)
        return

    logger.info("processing whatsapp message", sender_id=sender_id, company_id=company_id)

    async with async_session() as session:
        if not await _channel_reply_enabled(company_id, "whatsapp", session):
            logger.info("whatsapp reply disabled for company", company_id=company_id)
            return

        # 0. AI ignore list (do-not-reply) check
        #    If the sender is on the company's ignore list, the message still
        #    arrives in the inbox (handled by the upstream webhook), but the
        #    AI agent must NOT auto-reply.
        try:
            ignored_row = await session.execute(
                "SELECT 1 FROM ai.whatsapp_ai_ignore_list "
                "WHERE company_id = :cid AND phone_number = :pn LIMIT 1",
                {"cid": company_id, "pn": sender_id},
            )
            if ignored_row.scalar_one_or_none() is not None:
                logger.info(
                    "wa_ai_reply_skipped_ignored",
                    sender_id=sender_id,
                    company_id=company_id,
                )
                # Best-effort skip log for the stats endpoint. Failures here
                # must not block the actual skip behavior — the inbox still
                # gets the message either way.
                try:
                    await session.execute(
                        "INSERT INTO ai.whatsapp_ai_ignore_log "
                        "(id, company_id, phone_number, thread_id, message_mid) "
                        "VALUES (:id, :cid, :pn, :tid, :mid)",
                        {
                            "id": _generate_id(),
                            "cid": company_id,
                            "pn": sender_id,
                            "tid": payload.get("thread_id"),
                            "mid": mid,
                        },
                    )
                    await session.commit()
                except Exception:
                    logger.warning(
                        "wa_ai_ignore_log_insert_failed",
                        company_id=company_id,
                        exc_info=True,
                    )
                    with suppress(Exception):
                        await session.rollback()
                return
        except Exception:
            logger.warning(
                "wa_ai_ignore_check_failed_fallthrough",
                company_id=company_id,
                exc_info=True,
            )
            # Fail-open: if the lookup errors out, do not silently block all replies.

        # 1. Get Page/Phone Token
        page_row = await session.execute(
            "SELECT page_access_token FROM facebook_pages WHERE page_id = :pid AND company_id = :cid",
            {"pid": phone_number_id, "cid": company_id},
        )
        page_res = page_row.scalar_one_or_none()
        if not page_res:
            logger.error("whatsapp phone not found", pid=phone_number_id, cid=company_id)
            return
        token = page_res

        # 2. Customer Lookup/Creation
        cust_row = await session.execute(
            "SELECT id FROM customers WHERE whatsapp_id = :sid AND company_id = :cid",
            {"sid": sender_id, "cid": company_id},
        )
        customer_id = cust_row.scalar_one_or_none()
        if not customer_id:
            cust_id = _generate_id()
            await session.execute(
                "INSERT INTO customers (id, company_id, whatsapp_id, name) VALUES (:id, :cid, :sid, :name)",
                {"id": cust_id, "cid": company_id, "sid": sender_id, "name": f"WA User {sender_id}"},
            )
            customer_id = cust_id

        # 3. Manage Conversation (Thread)
        thread_row = await session.execute(
            "SELECT id FROM ai.threads WHERE customer_id = :cid AND company_id = :coid AND channel = 'whatsapp' AND status = 'active'",
            {"cid": customer_id, "coid": company_id},
        )
        thread_id = thread_row.scalar_one_or_none()
        if not thread_id:
            thread_id = _generate_id()
            await session.execute(
                "INSERT INTO ai.threads (id, company_id, customer_id, channel, status) VALUES (:id, :coid, :cid, 'whatsapp', 'active')",
                {"id": thread_id, "coid": company_id, "cid": customer_id},
            )

        # 4. Save Message (deduplicated)
        try:
            await session.execute(
                "INSERT INTO messages (id, conversation_id, content, is_from_customer, created_at) VALUES (:id, :conv_id, :content, true, NOW())",
                {"id": mid, "conv_id": thread_id, "content": message_text},
            )
        except Exception:
            logger.debug("message already exists", mid=mid)

        await session.commit()

        # 5. AI Process — try DB channel agent first, fall back to template
        from src.agents.base import BaseAgent
        from src.services.agent_registry import get_agent_registry
        from src.workflows.orchestration_flow import _resolve_channel_agent
        agent = None
        try:
            _id, channel_agent, _src = await _resolve_channel_agent(
                company_id=company_id, channel="whatsapp",
                registry=get_agent_registry(), session=session,
            )
            if channel_agent:
                agent = channel_agent
        except Exception:
            logger.warning("channel_agent_resolution_failed", exc_info=True)
        if not agent:
            if await _company_has_active_agents(company_id, session):
                logger.info("no agent routed to whatsapp, skipping reply", company_id=company_id)
                return
            agent = await BaseAgent.from_template(
                template_slug="sales-rep-v2-agent",
                company_id=company_id,
                overrides={
                    "id": f"wa_agent_{phone_number_id[:8]}",
                    "name": f"WA Agent {phone_number_id[:8]}",
                    "persona": {"channel": "whatsapp"},
                },
                session=session,
            )

        task_result = await agent.process_task({
            "description": message_text,
            "session_id": thread_id,
            "user_id": customer_id,
            "company_id": company_id,
            "channel": "whatsapp",
        })

        result_data = task_result.get("result", {})
        reply = result_data.get("reply")
        if reply:
            from src.tools.whatsapp_client import WhatsAppClient
            async with WhatsAppClient(token, phone_number_id) as wa:
                await wa.send_text(sender_id, reply)
                attachments = result_data.get("response_attachments") or []
                for att in attachments:
                    url = (att.get("url") or "").strip()
                    if url.startswith(("http://", "https://")):
                        try:
                            await wa.send_media(sender_id, url, att.get("type", "image"))
                        except Exception:
                            logger.warning("whatsapp_media_failed", url=url[:80], exc_info=True)
            logger.info("whatsapp reply sent", sender_id=sender_id, reply=reply)


async def handle_telegram_message(job: dict[str, Any]) -> None:
    """Background task: process an incoming Telegram message."""
    payload = job.get("payload", {})
    sender_id = payload.get("sender_id")
    message_text = payload.get("text")
    company_id = payload.get("company_id")
    mid = payload.get("mid")

    if not all([sender_id, message_text, company_id]):
        logger.warning("telegram message skipped: missing required fields", payload=payload)
        return

    logger.info("processing telegram message", sender_id=sender_id, company_id=company_id)

    async with async_session() as session:
        if not await _channel_reply_enabled(company_id, "telegram", session):
            logger.info("telegram reply disabled for company", company_id=company_id)
            return

        # 1. Customer Lookup/Creation
        cust_row = await session.execute(
            "SELECT id FROM customers WHERE telegram_id = :sid AND company_id = :cid",
            {"sid": sender_id, "cid": company_id},
        )
        customer_id = cust_row.scalar_one_or_none()
        if not customer_id:
            cust_id = _generate_id()
            await session.execute(
                "INSERT INTO customers (id, company_id, telegram_id, name) VALUES (:id, :cid, :sid, :name)",
                {"id": cust_id, "cid": company_id, "sid": sender_id, "name": f"TG User {sender_id}"},
            )
            customer_id = cust_id

        # 2. Manage Conversation (Thread)
        thread_row = await session.execute(
            "SELECT id FROM ai.threads WHERE customer_id = :cid AND company_id = :coid AND channel = 'telegram' AND status = 'active'",
            {"cid": customer_id, "coid": company_id},
        )
        thread_id = thread_row.scalar_one_or_none()
        if not thread_id:
            thread_id = _generate_id()
            await session.execute(
                "INSERT INTO ai.threads (id, company_id, customer_id, channel, status) VALUES (:id, :coid, :cid, 'telegram', 'active')",
                {"id": thread_id, "coid": company_id, "cid": customer_id},
            )

        # 3. Save Message (deduplicated)
        try:
            await session.execute(
                "INSERT INTO messages (id, conversation_id, content, is_from_customer, created_at) VALUES (:id, :conv_id, :content, true, NOW())",
                {"id": mid, "conv_id": thread_id, "content": message_text},
            )
        except Exception:
            logger.debug("message already exists", mid=mid)

        await session.commit()

        # 4. AI Process — try DB channel agent first, fall back to template
        from src.agents.base import BaseAgent
        from src.services.agent_registry import get_agent_registry
        from src.workflows.orchestration_flow import _resolve_channel_agent
        agent = None
        try:
            _id, channel_agent, _src = await _resolve_channel_agent(
                company_id=company_id, channel="telegram",
                registry=get_agent_registry(), session=session,
            )
            if channel_agent:
                agent = channel_agent
        except Exception:
            logger.warning("channel_agent_resolution_failed", exc_info=True)
        if not agent:
            if await _company_has_active_agents(company_id, session):
                logger.info("no agent routed to telegram, skipping reply", company_id=company_id)
                return
            agent = await BaseAgent.from_template(
                template_slug="sales-rep-v2-agent",
                company_id=company_id,
                overrides={
                    "id": f"tg_agent_{company_id[:8]}",
                    "name": "TG Agent",
                    "persona": {"channel": "telegram"},
                },
                session=session,
            )

        start_time = datetime.utcnow()
        task_result = await agent.process_task({
            "description": message_text,
            "session_id": thread_id,
            "user_id": customer_id,
            "company_id": company_id,
            "channel": "telegram",
        })
        latency = int((datetime.utcnow() - start_time).total_seconds() * 1000)

        status = "SUCCESS" if task_result.get("status") == "SUCCESS" else "FAILED"
        result_data = task_result.get("result", {})

        async with async_session() as run_session:
            task_id = _generate_id()
            await run_session.execute(
                "INSERT INTO ai.ai_agent_tasks (id, company_id, agent_id, title, description, status) "
                "VALUES (:id, :cid, :aid, :title, :desc, :status)",
                {"id": task_id, "cid": company_id, "aid": agent.config.id, "title": "TG Message", "desc": message_text, "status": status}
            )
            await _log_agent_run(
                session=run_session,
                task_id=task_id,
                company_id=company_id,
                agent_id=agent.config.id,
                status=status,
                output=result_data,
                model_used=agent.config.model,
                provider_used="telegram_worker",
                latency_ms=latency,
                step_name="chat_reply",
            )
            await run_session.commit()

        reply = result_data.get("reply")
        if reply:
            from src.db.repo.telegram_config_repo import TelegramConfigRepository
            async with async_session() as config_session:
                repo = TelegramConfigRepository(config_session)
                config = await repo.get_active_config(company_id)

            if not config:
                logger.error("no active telegram config for company", company_id=company_id)
                return

            from src.tools.telegram_client import TelegramUserbotClient
            client = TelegramUserbotClient(
                api_id=int(config.api_id) if config.api_id else 0,
                api_hash=config.api_hash or "",
                session_str=config.session_string
            )
            await client.connect()
            await client.send_message(sender_id, reply)
            await client.close()
            logger.info("telegram reply sent", sender_id=sender_id, reply=reply)


# ── Scheduled Agent Task (RoutineExecutorService port) ───────────────────

_MEDIA_BUYER_DEFAULT_REVIEW_PROMPT = (
    "راجع أداء الحملات الإعلانية الحالية الآن: استدعِ facebook_ad.get_decision و orders.campaign_attribution_report، "
    "قارن أرقام Meta المعلنة بالعائد الحقيقي من أوردرات المتجر (real_roas)، ولخّص للتاجر أفضل وأسوأ الحملات "
    "مع قرار واضح (SCALE / KILL / WATCH / FIX) وتوصية عملية واحدة. لو بيانات Insights قديمة (stale) نبه التاجر."
)

_MEDIA_BUYER_DEFAULT_META_UPDATES_PROMPT = (
    "ابحث في مصادر Meta الرسمية فقط باستخدام web_search مع "
    "allowed_domains=['developers.facebook.com', 'developers.meta.com', 'facebook.com', 'meta.com', 'transparency.meta.com', 'about.fb.com'] "
    "وweb_fetch عن أحدث تحديثات Meta Ads الرسمية (سياسات الإعلانات، Marketing API Changelog، ميزات Advantage+ والاستهداف والمزايدة). "
    "قارن التحديثات المؤثرة مع حملات المتجر الحالية عبر facebook_ad.get_decision، وقدّم ملخصاً عملياً للتاجر بأبرز التغييرات، "
    "روابط المصادر الرسمية الموثقة، وتوصية تطبيقية واحدة واضحة على الحساب الإعلاني."
)


async def _notify_scheduled_report(
    session: AsyncSession, task_type: str, company_id: str, report: str, schedule_id: str | None, task_id: str,
    has_cards: bool = False,
) -> None:
    """Put a scheduled report in the merchant's notifications. A failure here undoes nothing else."""
    from sqlalchemy import text

    now = datetime.utcnow()
    data = {"scheduleId": schedule_id, "taskId": task_id, "deliveredAt": now.isoformat()}
    title, notification_type = "تقرير الرصد الدوري للمنافسين", "COMPETITOR_PRICE_ALERT"
    if has_cards:
        data["url"] = f"/admin/agent-approvals?switchCompany={company_id}"
    writes: list[tuple[Any, dict[str, Any]]] = []

    if task_type in ("MEDIA_BUYER", "MEDIA_BUYER_META_UPDATES"):
        if task_type == "MEDIA_BUYER_META_UPDATES":
            title, notification_type = "ملخص تحديثات Meta الرسمية", "MEDIA_BUYER_META_UPDATES"
            chat_id = f"mb_meta_updates_{company_id}"
        else:
            title, notification_type = "مراجعة الحملات الإعلانية", "MEDIA_BUYER_REVIEW"
            chat_id = f"mb_review_{company_id}"
        # The report is a conversation in the ads page chat, where the merchant can answer it.
        data["url"] = f"/advertising/facebook-ads?copilot={chat_id}&at={int(now.timestamp())}&switchCompany={company_id}"
        writes += [
            (
                text("""
                    INSERT INTO public.facebook_ads_ai_chat_sessions (id, "companyId", title, status, "createdAt", "updatedAt")
                    VALUES (:chat_id, :cid, :title, 'ACTIVE', NOW(), NOW())
                    ON CONFLICT (id) DO UPDATE SET status = 'ACTIVE', "updatedAt" = NOW()
                """),
                {"chat_id": chat_id, "cid": company_id, "title": title},
            ),
            (
                text("""
                    INSERT INTO public.facebook_ads_ai_chat_messages (id, "sessionId", role, content, "createdAt")
                    VALUES (:id, :chat_id, 'agent', :report, NOW())
                """),
                {"id": f"msg_{_generate_id()}", "chat_id": chat_id, "report": report},
            ),
        ]

    writes.append(
        (
            text("""
                INSERT INTO public.notifications (
                    id, title, message, type, data, "isRead", "createdAt", "companyId"
                ) VALUES (
                    :id, :title, :message, :type, CAST(:data AS jsonb), FALSE, NOW(), :cid
                )
            """),
            {
                "id": _generate_id(),
                "title": title,
                "message": report[:1000],
                "type": notification_type,
                "data": json.dumps(data),
                "cid": company_id,
            },
        )
    )

    if hasattr(session, "begin_nested"):
        async with session.begin_nested():
            for statement, params in writes:
                await session.execute(statement, params)
    else:
        for statement, params in writes:
            await session.execute(statement, params)


async def _competitor_cards(company_id: str, agent_id: str, result: dict[str, Any], started_at: datetime) -> int:
    """Turn the price changes of a daily competitor run into approval cards and list them on top of its report."""
    from src.services.competitor_price_cards import issue_price_cards

    count = 0
    try:
        section, count = await issue_price_cards(
            company_id, agent_id, result.get("tools") or [], started_at.replace(tzinfo=UTC)
        )
    except Exception as exc:
        logger.error("competitor_price_cards_failed", company_id=company_id, error=str(exc)[:300])
        section = "تعذر تجهيز كروت الموافقة على الأسعار النهاردة، ومفيش أي سعر اتسجل.\n\n"
    result["reply"] = section + str(result.get("reply") or result.get("summary") or "")
    return count


async def _log_scheduled_agent_run_public(
    session: AsyncSession,
    *,
    task_id: str,
    company_id: str,
    agent_id: str,
    status: str,
    output: dict[str, Any] | None = None,
    error: str | None = None,
    model_used: str | None = None,
    provider_used: str | None = None,
    latency_ms: int | None = None,
    step_name: str | None = None,
    step_index: int = 0,
) -> None:
    """Insert a scheduled run into public.ai_agent_runs (the Prisma-managed live table).

    The ORM AiAgentRun model points at ai.ai_agent_runs, which does not exist in
    production, so scheduled runs must write to public.ai_agent_runs (camelCase).
    """
    from sqlalchemy import text

    await session.execute(
        text(
            'INSERT INTO public.ai_agent_runs '
            '(id, "taskId", "companyId", "agentId", "stepName", "stepIndex", status, output, error, '
            '"latencyMs", "modelUsed", "providerUsed", "createdAt") '
            "VALUES (:id, :task_id, :cid, :aid, :step_name, :step_index, :status, CAST(:output AS jsonb), "
            ":error, :latency_ms, :model_used, :provider_used, NOW())"
        ),
        {
            "id": _generate_id(),
            "task_id": task_id,
            "cid": company_id,
            "aid": agent_id,
            "step_name": step_name,
            "step_index": step_index,
            "status": status,
            "output": json.dumps(output, ensure_ascii=False, default=str) if output is not None else None,
            "error": error,
            "latency_ms": latency_ms,
            "model_used": model_used,
            "provider_used": provider_used,
        },
    )


async def handle_scheduled_agent_task(job: dict[str, Any]) -> None:
    """Port of Node.js RoutineExecutorService: execute a scheduled agent routine."""
    payload = job.get("payload", {})
    company_id = payload.get("company_id")
    task_type = payload.get("type", "GENERAL")
    agent_id = payload.get("agent_id")
    task_context = payload.get("context", {})
    task_id = payload.get("task_id") or _generate_id()
    schedule_id = payload.get("schedule_id")
    job_id = job["id"]

    logger.info("executing scheduled agent task", company_id=company_id, type=task_type, job_id=job_id, task_id=task_id)

    # 1. Dedicated Handler for Daily Executive Briefing
    if task_type in ("DAILY_BRIEFING", "DAILY_REPORT"):
        from src.services.daily_report_service import DailyReportService
        res = await DailyReportService.run_daily_briefing(
            company_id=company_id,
            schedule_id=schedule_id,
            agent_id=agent_id,
            task_id=task_id,
            context=task_context,
        )
        logger.info("daily_briefing_completed", company_id=company_id, status=res.get("status"))
        return

    # 2. Dedicated Handler for Proactive Overdue Sweeper & Agency Portfolio Ads Digest
    if task_type in (
        "OVERDUE_UNANSWERED_CHATS",
        "OVERDUE_SILENT_LEADS",
        "OVERDUE_DELAYED_ORDERS",
        "AGENCY_PORTFOLIO_ADS_DIGEST",
    ):
        from sqlalchemy import text as _sa_text
        from src.tools.backend_client import get_backend_client

        client = get_backend_client()
        routine_status = "SUCCESS"
        routine_error: str | None = None
        routine_result: dict[str, Any] = {}

        try:
            if task_type == "AGENCY_PORTFOLIO_ADS_DIGEST":
                routine_result = await client._request(
                    "POST",
                    "/api/v1/agency/copilot/digest-deliver",
                    json_body={
                        "companyId": company_id,
                        "days": int(task_context.get("days") or 7),
                    },
                )
            else:
                routine_result = await client._request(
                    "POST",
                    "/api/v1/whatsapp/automation/overdue/sweep-run",
                    json_body={
                        "companyId": company_id,
                        "recipeKey": task_type,
                        "executionMode": task_context.get("executionMode", "APPROVAL"),
                        "minutesThreshold": task_context.get("minutesThreshold"),
                    },
                )
        except Exception as exc:
            routine_status = "FAILED"
            routine_error = str(exc)[:500]
            logger.error("proactive_scheduled_routine_failed", company_id=company_id, task_type=task_type, error=routine_error)

        if schedule_id:
            try:
                async with async_session() as sched_session:
                    if routine_status == "SUCCESS":
                        await sched_session.execute(
                            _sa_text("""
                                UPDATE ai_agent_schedules
                                SET "lastStatus" = 'SUCCESS',
                                    "lastTaskId" = :task_id,
                                    "lastError" = NULL,
                                    "lockToken" = NULL,
                                    "lockExpiresAt" = NULL,
                                    "successCount" = COALESCE("successCount", 0) + 1,
                                    "updatedAt" = NOW()
                                WHERE id = :sid
                            """),
                            {"task_id": task_id, "sid": schedule_id},
                        )
                    else:
                        await sched_session.execute(
                            _sa_text("""
                                UPDATE ai_agent_schedules
                                SET "lastStatus" = 'FAILED',
                                    "lastTaskId" = :task_id,
                                    "lastError" = :err,
                                    "lockToken" = NULL,
                                    "lockExpiresAt" = NULL,
                                    "failureCount" = COALESCE("failureCount", 0) + 1,
                                    "updatedAt" = NOW()
                                WHERE id = :sid
                            """),
                            {"task_id": task_id, "err": routine_error, "sid": schedule_id},
                        )
                    await sched_session.commit()
            except Exception as lock_err:
                logger.warning("proactive_schedule_lock_release_failed", schedule_id=schedule_id, error=str(lock_err))

        logger.info(
            "proactive_scheduled_routine_completed",
            company_id=company_id,
            task_type=task_type,
            status=routine_status,
            summary=str(routine_result)[:200],
        )
        return

    try:
        from sqlalchemy import select, text
    except ImportError:
        select = None
        text = lambda x: x

    role = "SALES" if task_type == "GENERAL" else ("MEDIA_BUYER" if task_type == "MEDIA_BUYER_META_UPDATES" else task_type)
    async with async_session() as session:
        # Tenant isolation check before running tools or constructing agent
        db_agent = None
        if agent_id and company_id:
            db_agent = await AgentRepository(session).get_agent(agent_id, company_id)
            if not db_agent:
                logger.warning("tenant_mismatch", agent_id=agent_id, company_id=company_id, job_id=job_id)
                return

        from src.agents.base import BaseAgent
        from src.tools.runtime_inventory import merge_role_shipping_tools

        if db_agent and db_agent.template_slug:
            slug = db_agent.template_slug
        else:
            from src.db.models.agent import AgentTemplate
            trow = await session.execute(
                select(AgentTemplate).where(AgentTemplate.role == role).limit(1)
            )
            tpl = trow.scalar_one_or_none()
            slug = tpl.slug if tpl else "sales-rep-v2-agent"

        effective_role = db_agent.role if db_agent else role
        raw_tools = payload.get("tools", []) or (db_agent.allowed_tools if db_agent else [])
        merged_tools = merge_role_shipping_tools(raw_tools, effective_role) if raw_tools else []

        agent = await BaseAgent.from_template(
            slug,
            company_id,
            overrides={
                "id": agent_id or f"routine_{_generate_id()[:8]}",
                "name": (db_agent.name if db_agent else f"Routine-{task_type}"),
                "role": effective_role,
                "model": payload.get("model") or (db_agent.model if db_agent else None),
                "allowed_tools": merged_tools,
                "allowed_skills": (getattr(db_agent, "allowed_skills", None) if db_agent else None) or None,
            },
            session=session,
        )

    if task_type == "COMPETITOR":
        # Daily competitor sweep covers every registered competitor + discovery
        # (11 stores + web search/read + saves) in a single run.
        try:
            agent.config.budget = {"maxToolCallsPerRun": 30, "maxRounds": 8}
        except Exception:
            pass
        # Nobody is watching this run: it never saves a price by itself, even for an agent set to "open".
        agent.config.approval_mode = "approval"

    context_instruction = ""
    if isinstance(task_context, dict):
        context_instruction = str(task_context.get("instruction") or "").strip()
    if task_type == "MEDIA_BUYER" and not context_instruction:
        context_instruction = _MEDIA_BUYER_DEFAULT_REVIEW_PROMPT
    elif task_type == "MEDIA_BUYER_META_UPDATES" and not context_instruction:
        context_instruction = _MEDIA_BUYER_DEFAULT_META_UPDATES_PROMPT
    elif task_type == "COMPETITOR" and not context_instruction:
        from src.tools.definitions.competitor import _COMPETITOR_DEFAULT_TRACKING_INSTRUCTION
        context_instruction = _COMPETITOR_DEFAULT_TRACKING_INSTRUCTION
    if task_type == "COMPETITOR":
        from src.services.competitor_price_cards import SCHEDULED_RUN_RULE
        context_instruction += SCHEDULED_RUN_RULE
    task_description = context_instruction or f"Routine scheduled execution of type: {task_type}"
    task_channel = "chat"
    if task_type in ("MEDIA_BUYER", "MEDIA_BUYER_META_UPDATES", "COMPETITOR"):
        task_channel = (
            str(task_context.get("channel") or "dashboard")
            if isinstance(task_context, dict)
            else "dashboard"
        )
    task_obj = {
        "description": task_description,
        "current_message": task_description,
        "job_id": job_id,
        "task_id": task_id,
        "context": task_context,
        "channel": task_channel,
    }

    try:
        start_time = datetime.utcnow()
        task_result = await agent.process_task(task_obj)
        latency = int((datetime.utcnow() - start_time).total_seconds() * 1000)

        status = "SUCCESS" if task_result.get("status") == "SUCCESS" else "FAILED"
        result_data = task_result.get("result", {})
        cards = 0
        if task_type == "COMPETITOR":
            cards = await _competitor_cards(company_id, agent.config.id, result_data, start_time)

        async with async_session() as session:
            # 1. Create/Ensure the high-level task exists idempotently
            await session.execute(
                text(
                    'INSERT INTO public.ai_agent_tasks (id, "companyId", "agentId", title, description, status, priority, "createdAt", "updatedAt") '
                    "VALUES (:id, :cid, :aid, :title, :desc, :status, :prio, NOW(), NOW()) "
                    "ON CONFLICT (id) DO NOTHING"
                ),
                {
                    "id": task_id,
                    "cid": company_id,
                    "aid": agent.config.id,
                    "title": f"Scheduled {task_type}",
                    "desc": task_obj["description"],
                    "status": status,
                    "prio": "medium",
                }
            )

            # 2. Log the run
            await _log_scheduled_agent_run_public(
                session=session,
                task_id=task_id,
                company_id=company_id,
                agent_id=agent.config.id,
                status=status,
                output=result_data,
                model_used=agent.config.model,
                provider_used="scheduled_worker",
                latency_ms=latency,
                step_name=task_type,
            )

            # 3. Legacy provider log
            await session.execute(
                text(
                    "INSERT INTO ai.provider_logs (id, provider, company_id, action, status, created_at) "
                    "VALUES (CAST(:id AS uuid), :provider, :company_id, :action, :status, NOW())"
                ),
                {
                    "id": _generate_id(),
                    "provider": "ROUTINE_EXECUTOR",
                    "company_id": company_id,
                    "action": str(task_type)[:100],
                    "status": status,
                },
            )

            # 3.5 Deliver Media Buyer & Competitor scheduled reports to merchant outbox (idempotent per day)
            if task_type in ("MEDIA_BUYER", "MEDIA_BUYER_META_UPDATES", "COMPETITOR") and (status == "SUCCESS" or cards):
                reply_text = str(result_data.get("reply") or result_data.get("summary") or "").strip()
                if reply_text:
                    review_day = datetime.utcnow().strftime("%Y-%m-%d")
                    if task_type == "MEDIA_BUYER":
                        outbox_key = f"media_buyer_review:{company_id}:{schedule_id or task_id}:{review_day}"
                        msg_type = "MEDIA_BUYER_REVIEW"
                    elif task_type == "MEDIA_BUYER_META_UPDATES":
                        outbox_key = f"media_buyer_meta_updates:{company_id}:{schedule_id or task_id}:{review_day}"
                        msg_type = "MEDIA_BUYER_META_UPDATES"
                    else:
                        outbox_key = f"competitor_monitor:{company_id}:{schedule_id or task_id}:{review_day}"
                        msg_type = "COMPETITOR_MONITOR_REPORT"
                    await session.execute(
                        text(f"""
                            INSERT INTO ai_delivery_outbox (
                                id, "companyId", "outboxKey", channel, status, "messageType",
                                payload, "resultSnapshot", "createdAt", "updatedAt"
                            ) VALUES (
                                :id, :cid, :key, 'INTERNAL', 'DELIVERED', '{msg_type}',
                                :payload, :snapshot, NOW(), NOW()
                            )
                            ON CONFLICT ("outboxKey") DO NOTHING
                        """),
                        {
                            "id": _generate_id(),
                            "cid": company_id,
                            "key": outbox_key,
                            "payload": reply_text,
                            "snapshot": json.dumps(
                                {
                                    "deliveredAt": datetime.utcnow().isoformat(),
                                    "scheduleId": schedule_id,
                                    "taskId": task_id,
                                }
                            ),
                        },
                    )
                    try:
                        await _notify_scheduled_report(
                            session, task_type, company_id, reply_text, schedule_id, task_id, has_cards=bool(cards)
                        )
                    except Exception as notif_exc:
                        logger.warning("scheduled_report_notification_failed", type=task_type, error=str(notif_exc))

            # 4. Release schedule lock and update telemetry
            if schedule_id:
                try:
                    await session.execute(
                        text("""
                            UPDATE ai_agent_schedules
                            SET "lastStatus" = :status,
                                "lastTaskId" = :task_id,
                                "lockToken" = NULL,
                                "lockExpiresAt" = NULL,
                                "successCount" = COALESCE("successCount", 0) + 1,
                                "updatedAt" = NOW()
                            WHERE id = :sid
                        """),
                        {"status": status, "task_id": task_id, "sid": schedule_id},
                    )
                except Exception:
                    pass

            await session.commit()

        logger.info("scheduled agent task completed", company_id=company_id, type=task_type, status=status)

    except Exception as exc:
        logger.error("scheduled agent task failed", company_id=company_id, type=task_type, error=str(exc))
        async with async_session() as session:
            await session.execute(
                text(
                    'INSERT INTO public.ai_agent_tasks (id, "companyId", "agentId", title, description, status, "createdAt", "updatedAt") '
                    "VALUES (:id, :cid, :aid, :title, :desc, 'FAILED', NOW(), NOW()) "
                    "ON CONFLICT (id) DO NOTHING"
                ),
                {"id": task_id, "cid": company_id, "aid": agent.config.id, "title": f"Scheduled {task_type}", "desc": "Failed routine"}
            )
            await _log_scheduled_agent_run_public(
                session=session,
                task_id=task_id,
                company_id=company_id,
                agent_id=agent.config.id,
                status="FAILED",
                error=str(exc),
                provider_used="scheduled_worker",
            )
            if schedule_id:
                try:
                    await session.execute(
                        text("""
                            UPDATE ai_agent_schedules
                            SET "lastStatus" = 'FAILED',
                                "lastTaskId" = :task_id,
                                "lastError" = :err,
                                "lockToken" = NULL,
                                "lockExpiresAt" = NULL,
                                "failureCount" = COALESCE("failureCount", 0) + 1,
                                "updatedAt" = NOW()
                            WHERE id = :sid
                        """),
                        {"sid": schedule_id, "task_id": task_id, "err": str(exc)[:500]},
                    )
                except Exception:
                    pass
            await session.commit()


async def _resolve_order_confirmation_agent(
    company_id: str, session: AsyncSession
) -> tuple[str | None, Any | None]:
    """Resolve the ORDER_CONFIRMATION agent (منى) for a company.

    Prefers an ACTIVE DB agent whose role is ORDER_CONFIRMATION or whose
    template_slug references order-confirmation. Falls back to the whatsapp
    channel agent so order-created triggers still work when the company only
    has a generic channel agent.
    """
    from src.agents.base import BaseAgent
    from src.agents.loader import get_template
    from src.workflows.orchestration_flow import (
        _build_runtime_agent_from_db,
        _resolve_agent_model,
        _resolve_channel_agent,
        _sync_agent_config_from_db,
    )
    from src.skills.registry import get_skill_registry

    # 1) Prefer a DB agent configured as ORDER_CONFIRMATION.
    try:
        repo = AgentRepository(session)
        db_agents = await repo.list_active_agents(company_id)
        targets = [a for a in db_agents if str(a.role or "").upper() == "ORDER_CONFIRMATION"]
        if not targets:
            targets = [
                a for a in db_agents
                if a.template_slug and "order-confirmation" in str(a.template_slug)
            ]
        if targets:
            db_agent = targets[0]
            resolved_model = await _resolve_agent_model(db_agent, session)
            tmpl_instr = None
            if db_agent.template_slug:
                with suppress(Exception):
                    tmpl = await get_template(db_agent.template_slug, session)
                    if tmpl:
                        tmpl_instr = {
                            "soul": tmpl.instructions_soul or "",
                            "persona": tmpl.instructions_persona or "",
                            "agents": tmpl.instructions_agents or "",
                            "tools": tmpl.instructions_tools or "",
                        }
            from src.services.agent_registry import get_agent_registry
            registry = get_agent_registry()
            runtime_agent = registry.get(company_id, db_agent.id)
            if runtime_agent:
                await _sync_agent_config_from_db(runtime_agent, db_agent, session)
                return db_agent.id, runtime_agent
            runtime_agent, _ = _build_runtime_agent_from_db(
                db_agent, model=resolved_model, template_instructions=tmpl_instr
            )
            registry.register(company_id, db_agent.id, runtime_agent)
            return db_agent.id, runtime_agent
    except Exception:
        logger.warning("order_confirmation_agent_lookup_failed", company_id=company_id, exc_info=True)

    # 2) Check the whatsapp channel agent ONLY if it actually carries order-confirmation
    #    area-mapping/update tools; otherwise fall through to the dedicated
    #    order-confirmation-agent template so generic sales/support bots don't
    #    blindly escalate every new order due to missing tools.
    fallback_channel_agent: tuple[str | None, Any | None] = (None, None)
    try:
        from src.services.agent_registry import get_agent_registry
        _id, channel_agent, _src = await _resolve_channel_agent(
            company_id=company_id, channel="whatsapp",
            registry=get_agent_registry(), session=session,
        )
        if channel_agent:
            granted = {
                str(t).strip().lower()
                for t in (getattr(getattr(channel_agent, "config", None), "allowed_tools", None) or [])
            }
            if {"search_area_by_text", "order_update_details"}.issubset(granted):
                return _id, channel_agent
            fallback_channel_agent = (_id, channel_agent)
    except Exception:
        logger.warning("order_created_channel_agent_failed", company_id=company_id, exc_info=True)

    # 3) Instantiate the dedicated order-confirmation template (منى).
    try:
        from src.agents.loader import get_template

        agent = await BaseAgent.from_template(
            template_slug="order-confirmation-agent",
            company_id=company_id,
            overrides={
                "id": f"oc_agent_{company_id[-8:]}",
                "name": "منى — منسقة تأكيد الطلبات",
                "persona": {"channel": "whatsapp"},
            },
            session=session,
        )
        return agent.config.id, agent
    except Exception:
        logger.warning("order_confirmation_template_failed", company_id=company_id, exc_info=True)

    if fallback_channel_agent[1] is not None:
        return fallback_channel_agent

    return None, None


async def handle_order_created(job: dict[str, Any]) -> None:
    """Background task: a new order was created → resolve its delivery area.

    Runs the ORDER_CONFIRMATION agent (منى) with the order context. The agent
    searches the shipping company's area map (search_area_by_text), updates the
    order when confident, or messages the customer on WhatsApp to confirm.
    """
    payload = job.get("payload", {})
    company_id = payload.get("company_id")
    order_number = payload.get("order_number")
    if not company_id or not order_number:
        logger.warning("order.created skipped: missing required fields", payload=payload)
        return

    logger.info("processing order created", company_id=company_id, order_number=order_number)

    # Close DB session immediately after resolving the agent so the connection
    # is never held idle across 15-60s LLM/tool calls (prevents PgBouncer closed
    # connection InterfaceError during session teardown).
    async with async_session() as session:
        agent_id, agent = await _resolve_order_confirmation_agent(company_id, session)

    if not agent:
        logger.info("no order confirmation agent available", company_id=company_id)
        return

    address_text = payload.get("address_text") or ""
    governorate = payload.get("governorate") or ""
    city = payload.get("city") or ""
    phone = payload.get("customer_phone") or ""
    customer_name = payload.get("customer_name") or ""

    # Build the task so منى resolves the area; if unclear she contacts the
    # customer on WhatsApp via whatsapp_send. The reply is logged for audit.
    task = {
        "description": (
            f"تم إنشاء طلب جديد رقم {order_number} على المتجر. "
            f"العنوان المكتوب من العميل: «{address_text or 'غير متوفر'}». "
            f"المحافظة المكتوبة: «{governorate or 'غير متوفر'}» — المنطقة/المدينة: «{city or 'غير متوفر'}». "
            f"رقم العميل: {phone or 'غير متوفر'}، الاسم: {customer_name or 'غير متوفر'}.\n\n"
            "مهمتك: حددي المحافظة والمنطقة الصحيحة على خريطة شركة الشحن. "
            "استخدمي search_area_by_text بالنص الكامل للعنوان، ثم shipping_company_governorates وshipping_company_areas للتحقق. "
            "لو اتحددت المحافظة والمنطقة بثقة عالية → حدّثي بيانات الطلب عبر order_update_details. "
            "لو العنوان غامض أو المنطقة مش واضحة → كلمي العميل على الواتساب عبر whatsapp_send واطلبي منه تأكيد المنطقة (سؤال واحد بس). "
            "ممنوع تخترعي محافظة أو منطقة مش موجودة في خريطة شركة الشحن."
        ),
        "company_id": company_id,
        "channel": "whatsapp",
        "user_id": payload.get("customer_id") or f"order_{order_number}",
        "job_id": job.get("id"),
        "force_pipeline": True,
    }

    try:
        task_result = await agent.process_task(task)
        result_data = task_result.get("result", {}) or {}
        reply = result_data.get("reply") or ""
        tool_results = result_data.get("tools") or result_data.get("tool_results") or task_result.get("tool_results") or []
        logger.info(
            "order_created_agent_done",
            company_id=company_id,
            order_number=order_number,
            agent_id=agent_id,
            reply_length=len(reply),
        )
        # Audit: write the resolution outcome into the order metadata so the
        # merchant can see what the agent concluded (or whether it contacted
        # the customer). Best-effort — never blocks or throws.
        try:
            from src.tools.backend_client import get_backend_client

            audit = {
                "addressResolution": {
                    "agentId": agent_id,
                    "source": payload.get("source") or "storefront",
                    "triggeredAt": datetime.utcnow().isoformat(),
                    "reply": (reply or "")[:500],
                    "toolCalls": [
                        str(t.get("name") or t.get("tool") or "")[:100]
                        for t in tool_results
                        if isinstance(t, dict)
                    ][:10],
                    "status": "done",
                }
            }
            await get_backend_client().update_order_details(
                company_id,
                order_number,
                {"metadataPatch": audit},
            )
        except Exception as audit_exc:
            logger.warning(
                "order_created_agent_audit_failed",
                company_id=company_id,
                order_number=order_number,
                error=str(audit_exc),
            )
    except Exception as exc:
        logger.error(
            "order_created_agent_failed",
            company_id=company_id,
            order_number=order_number,
            agent_id=agent_id,
            error=str(exc),
            exc_info=True,
        )


TASK_HANDLERS = {
    "memory.consolidate": handle_memory_consolidation,
    "rag.backfill": handle_rag_backfill,
    "agent.scheduled_task": handle_scheduled_agent_task,
    "facebook.message": handle_facebook_message,
    "facebook.comment": handle_facebook_comment,
    "facebook.read_receipt": handle_facebook_read_receipt,
    "whatsapp.message": handle_whatsapp_message,
    "telegram.message": handle_telegram_message,
    "order.created": handle_order_created,
}


# ── Worker lifecycle ────────────────────────────────────────────────────


async def start_worker(
    queue_name: str = "agent-tasks",
    poll_interval: float = 0.5,
    pool_size: int | None = None,
) -> None:
    """Start the background worker loop."""
    logger.info("worker started", queue=queue_name)

    async def dispatcher(job: dict[str, Any]) -> None:
        # Stale Job Guard: Skip queued jobs older than 2 hours to prevent duplicate/stale customer actions after worker restarts
        created_at_raw = job.get("created_at") or job.get("createdAt")
        if created_at_raw:
            try:
                from datetime import timezone
                if isinstance(created_at_raw, str):
                    created_dt = datetime.fromisoformat(created_at_raw.replace("Z", "+00:00"))
                elif isinstance(created_at_raw, (int, float)):
                    created_dt = datetime.fromtimestamp(created_at_raw, tz=timezone.utc)
                else:
                    created_dt = created_at_raw
                if hasattr(created_dt, "tzinfo") and created_dt.tzinfo is None:
                    created_dt = created_dt.replace(tzinfo=timezone.utc)
                now_dt = datetime.now(timezone.utc)
                if (now_dt - created_dt).total_seconds() > 7200:
                    logger.warning("stale_job_skipped_on_worker_startup", job_id=job.get("id"), age_seconds=int((now_dt - created_dt).total_seconds()))
                    return
            except Exception:
                pass

        task_type = job.get("type", "")
        handler = TASK_HANDLERS.get(task_type)
        if handler:
            await handler(job)
        else:
            logger.warning("no handler for task type", type=task_type)

    await queue_service.register_worker(queue_name, dispatcher, poll_interval=poll_interval, pool_size=pool_size)


async def enqueue_agent_task(
    task_type: str,
    payload: dict[str, Any],
    priority: int = QueuePriority.MEDIUM,
) -> str:
    """Enqueue a background task for the agent worker."""
    return await queue_service.enqueue(
        queue_name="agent-tasks",
        task_type=task_type,
        payload=payload,
        priority=priority,
    )


# ── CLI entry point ─────────────────────────────────────────────────────


def run_worker_sync():
    """Synchronous entry point for `python -m src.workers.agent_worker`."""
    asyncio.run(_run_worker_async())


async def _run_worker_async():
    from src.db.session import close_db, init_db
    from src.services.redis_client import redis_client

    await init_db()
    await redis_client.connect()
    logger.info("database and redis initialized")

    try:
        await start_worker()
    except KeyboardInterrupt:
        logger.info("worker shutting down")
    finally:
        await close_db()
        await redis_client.disconnect()


if __name__ == "__main__":
    run_worker_sync()

