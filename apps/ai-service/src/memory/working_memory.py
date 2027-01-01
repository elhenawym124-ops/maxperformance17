from __future__ import annotations

import datetime
import json
from dataclasses import dataclass, field
from typing import Any

import structlog

from src.memory.memory_hygiene import (
    build_compaction_correction_block,
    extract_checkpoint_facts,
)
from src.services.redis_client import redis_client

logger = structlog.get_logger(__name__)

MAX_WINDOW_SIZE = 50
SESSION_TTL_SECONDS = 2 * 60 * 60  # 2 hours

@dataclass
class MemorySession:
    company_id: str
    conversation_id: str
    messages: list[dict[str, Any]] = field(default_factory=list)
    summary: str | None = None
    cart: dict[str, Any] = field(default_factory=dict)
    queried_products: list[Any] = field(default_factory=list)
    last_shown_product_ids: list[str] = field(default_factory=list)
    active_search_filters: dict[str, Any] = field(default_factory=dict)
    frozen_memory_snapshot: str | None = None
    turn_count: int = 0
    created_at: str = field(default_factory=lambda: datetime.datetime.utcnow().isoformat())
    last_access: str = field(default_factory=lambda: datetime.datetime.utcnow().isoformat())

class WorkingMemoryService:
    def __init__(self) -> None:
        # L1 cache: { key: MemorySession }
        self._sessions: dict[str, MemorySession] = {}

    def _key(self, company_id: str, conversation_id: str) -> str:
        return f"agent:session:{company_id}:{conversation_id}"

    def _session_to_dict(self, session: MemorySession) -> dict[str, Any]:
        return {
            "company_id": session.company_id,
            "conversation_id": session.conversation_id,
            "messages": session.messages,
            "summary": session.summary,
            "cart": session.cart,
            "queried_products": session.queried_products,
            "last_shown_product_ids": session.last_shown_product_ids,
            "active_search_filters": session.active_search_filters,
            "frozen_memory_snapshot": session.frozen_memory_snapshot,
            "turn_count": session.turn_count,
            "created_at": session.created_at,
            "last_access": session.last_access,
        }

    def _dict_to_session(self, data: dict[str, Any]) -> MemorySession:
        return MemorySession(
            company_id=data["company_id"],
            conversation_id=data["conversation_id"],
            messages=data.get("messages", []),
            summary=data.get("summary"),
            cart=data.get("cart", {}),
            queried_products=data.get("queried_products", []),
            last_shown_product_ids=data.get("last_shown_product_ids", []),
            active_search_filters=data.get("active_search_filters", {}),
            frozen_memory_snapshot=data.get("frozen_memory_snapshot"),
            turn_count=int(data.get("turn_count", 0) or 0),
            created_at=data.get("created_at", datetime.datetime.utcnow().isoformat()),
            last_access=data.get("last_access", datetime.datetime.utcnow().isoformat()),
        )

    async def _redis_save(self, key: str, session: MemorySession) -> None:
        if not redis_client.available:
            return
        try:
            data = self._session_to_dict(session)
            await redis_client.set(f"wm:{key}", data, ttl=SESSION_TTL_SECONDS)
        except Exception as e:
            logger.warning("redis save failed", key=key, error=str(e))

    async def _redis_load(self, key: str) -> MemorySession | None:
        if not redis_client.available:
            return None
        try:
            raw = await redis_client.get(f"wm:{key}")
            if raw:
                data = json.loads(raw)
                return self._dict_to_session(data)
        except Exception as e:
            logger.warning("redis load failed", key=key, error=str(e))
        return None

    async def _redis_delete(self, key: str) -> None:
        if not redis_client.available:
            return
        try:
            await redis_client.delete(f"wm:{key}")
        except Exception as e:
            logger.warning("redis delete failed", key=key, error=str(e))

    async def _get_or_load(self, key: str) -> MemorySession | None:
        # Redis-first when available so multiple uvicorn workers never serve stale L1 dicts
        if redis_client.available:
            redis_session = await self._redis_load(key)
            if redis_session is not None:
                self._sessions[key] = redis_session
                return redis_session
        return self._sessions.get(key)

    async def init_session(self, company_id: str, conversation_id: str) -> MemorySession:
        key = self._key(company_id, conversation_id)
        session = MemorySession(company_id=company_id, conversation_id=conversation_id)
        self._sessions[key] = session
        await self._redis_save(key, session)
        return session

    async def add_message(self, company_id: str, conversation_id: str, message: dict[str, Any] | str) -> MemorySession:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            session = await self.init_session(company_id, conversation_id)

        if isinstance(message, str):
            msg_obj = {"role": "user", "content": message}
        else:
            msg_obj = {
                "role": message.get("role", "user"),
                "content": message.get("content", ""),
            }

        if isinstance(message, dict):
            if "modelSelection" in message:
                msg_obj["modelSelection"] = message["modelSelection"]
            if "intentTrace" in message:
                msg_obj["intentTrace"] = message["intentTrace"]
            if message.get("attachments"):
                msg_obj["attachments"] = message["attachments"]

        msg_obj["timestamp"] = datetime.datetime.utcnow().isoformat()
        session.messages.append(msg_obj)
        if msg_obj.get("role") == "user":
            session.turn_count += 1
        session.last_access = datetime.datetime.utcnow().isoformat()

        if len(session.messages) > MAX_WINDOW_SIZE:
            self._compress_old_messages(session)

        await self._redis_save(key, session)
        return session

    def _compress_old_messages(self, session: MemorySession) -> None:
        overflow = len(session.messages) - MAX_WINDOW_SIZE
        old_messages = session.messages[:overflow]
        session.messages = session.messages[overflow:]
        checkpoint_facts = extract_checkpoint_facts(old_messages)

        # Hermes #181609: carry previously preserved late corrections across repeated lean fallbacks.
        prior_corrections: list[str] = []
        if session.summary and "[تصحيحات وتعديلات المستخدم الأخيرة" in session.summary:
            in_corr = False
            for line in session.summary.splitlines():
                if line.startswith("[تصحيحات وتعديلات المستخدم الأخيرة"):
                    in_corr = True
                    continue
                if in_corr:
                    if line.startswith("- "):
                        prior_corrections.append(line[2:].strip())
                    else:
                        break

        correction_block = build_compaction_correction_block(
            old_messages,
            previous_carried=prior_corrections,
        )
        correction_prefix = f"{correction_block}\n" if correction_block else ""
        old_summary_text = f"{session.summary} | " if session.summary else ""
        checkpoint_block = (
            "[Pre-Compress Checkpoint]\n" + "\n".join(f"- {fact}" for fact in checkpoint_facts) + "\n"
            if checkpoint_facts
            else ""
        )
        pinned_prefix = f"{correction_prefix}{checkpoint_block}"
        compressed_lines = [
            f"[{m.get('role', 'user')}]: {str(m.get('content', ''))[:500]}"
            for m in old_messages
        ]
        header = f"[Earlier conversation - {len(old_messages)} message(s)]"
        combined = f"{pinned_prefix}{old_summary_text}{header}\n" + "\n".join(compressed_lines)
        # Keep late corrections & checkpoint facts pinned at the top while capping rolling tail to 4000 chars.
        if pinned_prefix and len(combined) > 4000:
            tail_budget = max(500, 4000 - len(pinned_prefix))
            tail_only = f"{old_summary_text}{header}\n" + "\n".join(compressed_lines)
            session.summary = pinned_prefix + tail_only[-tail_budget:]
        else:
            session.summary = combined[-4000:]

    async def get_or_freeze_memory_snapshot(
        self,
        company_id: str,
        conversation_id: str,
        snapshot_text: str | None = None,
    ) -> str | None:
        """Return the session's frozen curated-memory block, latching it on first turn so prompt cache stays intact."""
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            session = await self.init_session(company_id, conversation_id)
        if session.frozen_memory_snapshot is None and snapshot_text:
            session.frozen_memory_snapshot = snapshot_text
            await self._redis_save(key, session)
        return session.frozen_memory_snapshot

    async def get_context(self, company_id: str, conversation_id: str) -> dict[str, Any] | None:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            return None
        session.last_access = datetime.datetime.utcnow().isoformat()
        return {
            "summary": session.summary,
            "recentMessages": session.messages,
            "cart": session.cart,
            "queriedProducts": session.queried_products,
            "lastShownProductIds": session.last_shown_product_ids,
            "activeSearchFilters": session.active_search_filters,
        }

    async def update_cart(self, company_id: str, conversation_id: str, cart_data: dict[str, Any]) -> dict[str, Any] | None:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            return None
        session.cart.update(cart_data)
        session.last_access = datetime.datetime.utcnow().isoformat()
        await self._redis_save(key, session)
        return session.cart

    async def add_queried_product(self, company_id: str, conversation_id: str, product: Any) -> list[Any] | None:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            return None
        session.queried_products.append(product)
        session.last_access = datetime.datetime.utcnow().isoformat()
        await self._redis_save(key, session)
        return session.queried_products

    async def update_search_context(self, company_id: str, conversation_id: str, product_ids: list[str] | None = None, filters: dict[str, Any] | None = None) -> dict[str, Any] | None:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            return None

        if product_ids and len(product_ids) > 0:
            session.last_shown_product_ids = product_ids[:20]
        if filters:
            for k, v in filters.items():
                if v is None or v == "":
                    session.active_search_filters.pop(k, None)
                else:
                    session.active_search_filters[k] = v

        session.last_access = datetime.datetime.utcnow().isoformat()
        await self._redis_save(key, session)
        return {
            "lastShownProductIds": session.last_shown_product_ids,
            "activeSearchFilters": session.active_search_filters,
        }

    async def clear_search_context(self, company_id: str, conversation_id: str) -> bool:
        key = self._key(company_id, conversation_id)
        session = await self._get_or_load(key)
        if not session:
            return False
        session.last_shown_product_ids = []
        session.active_search_filters = {}
        session.last_access = datetime.datetime.utcnow().isoformat()
        await self._redis_save(key, session)
        return True

    async def clear_session(self, company_id: str, conversation_id: str) -> bool:
        key = self._key(company_id, conversation_id)
        if key in self._sessions:
            del self._sessions[key]
        await self._redis_delete(key)
        return True

    async def cleanup_expired_sessions(self) -> int:
        now = datetime.datetime.utcnow()
        expired_keys = []
        for key, session in self._sessions.items():
            last_access = datetime.datetime.fromisoformat(session.last_access)
            if (now - last_access).total_seconds() > SESSION_TTL_SECONDS:
                expired_keys.append(key)
        for key in expired_keys:
            self._sessions.pop(key, None)
            await self._redis_delete(key)
        return len(expired_keys)

    def get_active_session_count(self) -> int:
        return len(self._sessions)

working_memory_service = WorkingMemoryService()
