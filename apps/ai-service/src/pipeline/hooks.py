from __future__ import annotations

import json
import os
import re
from typing import Any, Protocol

import structlog

from src.pipeline.context import PipelineContext

logger = structlog.get_logger(__name__)

# Protocol-level URL patterns (Deterministic Perimeter — strips raw CDN links from customer text).
_IMAGE_URL_RE = re.compile(
    r'(?:https?://[^\s)\]<>"\'`]+|/uploads/[^\s)\]<>"\'`]+)\.(?:jpe?g|png|webp|gif)(?:\?[^\s)\]<>"\'`]*)?',
    re.IGNORECASE,
)
_MD_IMAGE_RE = re.compile(r"!\[.*?\]\([^\)]+\)")
_MD_IMAGE_LINK_RE = re.compile(
    r"\[.*?\]\((?:https?://|/uploads/)[^\)]+\.(?:jpe?g|png|webp|gif)[^\)]*\)",
    re.IGNORECASE,
)
_MULTI_BLANK_LINES_RE = re.compile(r"\n\s*\n\s*\n+")
_PUNCTUATION_TABLE = str.maketrans({ch: " " for ch in ".,!?;:()[]{}<>\"'`~*_#-—–|/\\،؛؟"})


def _normalize_image_key(url: str) -> str:
    """Extract canonical path/key to deduplicate across domain/protocol variations."""
    if not url:
        return ""
    clean = str(url).strip()
    if "://" in clean:
        parts = clean.split("://", 1)[1]
        if "/" in parts:
            clean = "/" + parts.split("/", 1)[1]
    return clean.split("?")[0].rstrip("/").lower()


def _is_image_already_sent(url: str, already_sent_urls: set[str] | None) -> bool:
    """Return True if image URL or its canonical path was already sent to customer."""
    if not already_sent_urls:
        return False
    if url in already_sent_urls:
        return True
    key = _normalize_image_key(url)
    if key:
        for u in already_sent_urls:
            if _normalize_image_key(u) == key:
                return True
    return False


def _tokenize_plain(text: str) -> list[str]:
    """Language-agnostic whitespace tokenizer after stripping punctuation (zero Regex)."""
    if not text:
        return []
    return [tok for tok in text.lower().translate(_PUNCTUATION_TABLE).split() if len(tok) >= 3]


def _extract_product_images(product: dict[str, Any]) -> list[str]:
    raw_images: list[str] = []
    images_val = product.get("images")
    if isinstance(images_val, list):
        raw_images.extend(str(u) for u in images_val if u)
    elif isinstance(images_val, str) and images_val.strip():
        try:
            parsed = json.loads(images_val)
            if isinstance(parsed, list):
                raw_images.extend(str(u) for u in parsed if u)
            else:
                raw_images.append(images_val)
        except Exception:
            raw_images.append(images_val)

    for field_name in ("mainImage", "image", "productImage"):
        val = product.get(field_name)
        if val and isinstance(val, str):
            raw_images.append(val)
    return raw_images


class AgentHook(Protocol):
    """Hook into pipeline stages without modifying the core runtime."""

    async def before_llm(
        self,
        ctx: PipelineContext,
        system_prompt: str,
        skills: list[Any],
    ) -> str:
        return system_prompt

    async def after_tools(
        self,
        ctx: PipelineContext,
        executed: list[dict[str, Any]],
    ) -> list[dict[str, Any]] | None:
        return None

    async def before_reply(
        self,
        ctx: PipelineContext,
        executed: list[dict[str, Any]],
    ) -> None:
        ...


class AttachmentHook:
    """Populate structured response_attachments from tool results and strip raw image URLs.

    Domain- and language-agnostic: relies strictly on structured tool outputs,
    deterministic cross-item token distinctiveness, and protocol-level URL stripping.
    """

    async def before_llm(
        self,
        ctx: PipelineContext,
        system_prompt: str,
        skills: list[Any],
    ) -> str:
        return system_prompt

    async def after_tools(
        self,
        ctx: PipelineContext,
        executed: list[dict[str, Any]],
    ) -> list[dict[str, Any]] | None:
        return None

    async def _get_already_sent_image_urls(self, ctx: PipelineContext) -> set[str]:
        sent_urls: set[str] = set()
        if getattr(ctx, "session_state", None):
            for u in (ctx.session_state.get("sent_image_urls") or []):
                if u:
                    sent_urls.add(str(u).strip())

        lookup_id = ctx.conversation_id or ctx.thread_id
        if lookup_id and getattr(ctx, "session", None):
            try:
                from sqlalchemy import text
                from src.db.session import fresh_session

                async with fresh_session(fallback=ctx.session) as db:
                    res = await db.execute(
                        text(
                            'SELECT attachments, metadata FROM public.messages '
                            'WHERE "conversationId" = :cid AND "isFromCustomer" = FALSE '
                            'ORDER BY "createdAt" DESC LIMIT 25'
                        ),
                        {"cid": str(lookup_id)},
                    )
                    rows = res.fetchall()
                for row in rows:
                    for val in (row[0], row[1]):
                        if not val:
                            continue
                        parsed = json.loads(val) if isinstance(val, str) else val
                        if isinstance(parsed, dict) and "attachments" in parsed:
                            parsed = parsed["attachments"]
                        if isinstance(parsed, list):
                            for item in parsed:
                                if isinstance(item, dict) and item.get("url"):
                                    sent_urls.add(str(item["url"]).strip())
            except Exception as e:
                logger.debug("failed_to_fetch_sent_image_urls", error=str(e))
        return sent_urls

    def _append_attachment(
        self,
        ctx: PipelineContext,
        raw_url: str,
        base_url: str,
        *,
        source: str,
        tool_name: str,
        already_sent_urls: set[str] | None,
        force_resend: bool = False,
        max_total: int = 4,
    ) -> bool:
        if len(ctx.response_attachments) >= max_total:
            return False
        img_clean = str(raw_url or "").strip()
        if not img_clean:
            return False
        full_url = f"{base_url}{img_clean}" if img_clean.startswith("/") else img_clean
        if not full_url.startswith(("http://", "https://", "data:")):
            return False
        if not force_resend and _is_image_already_sent(full_url, already_sent_urls):
            logger.debug("skipping_duplicate_sent_image", url=full_url[:80])
            return False
        if any(a.get("url") == full_url for a in ctx.response_attachments):
            return False
        ctx.response_attachments.append(
            {
                "type": "image",
                "url": full_url,
                "source": source,
                "tool": tool_name,
            }
        )
        return True

    async def before_reply(
        self,
        ctx: PipelineContext,
        executed: list[dict[str, Any]],
    ) -> None:
        maxp_api_url = os.getenv("MAXP_API_URL", "https://maxp.online").rstrip("/")
        session_state = getattr(ctx, "session_state", None) or {}
        allow_resend_global = bool(session_state.get("allow_image_resend", False))
        already_sent_urls = await self._get_already_sent_image_urls(ctx)

        for evidence in ctx.tool_evidence:
            result = evidence.get("result", {})
            if not isinstance(result, dict):
                continue
            tool_force_resend = allow_resend_global or bool(result.get("force_resend", False))
            self._populate_explicit_attachments(
                ctx,
                result,
                evidence,
                maxp_api_url,
                already_sent_urls=already_sent_urls,
                force_resend=tool_force_resend,
            )
            self._populate_landmark_images(
                ctx,
                result,
                evidence,
                maxp_api_url,
                already_sent_urls=already_sent_urls,
                force_resend=tool_force_resend,
            )
            self._populate_entity_images(
                ctx,
                result,
                evidence,
                maxp_api_url,
                already_sent_urls=already_sent_urls,
                force_resend=tool_force_resend,
            )

        self._extract_and_strip_reply_images(
            ctx,
            maxp_api_url,
            already_sent_urls=already_sent_urls,
            force_resend=allow_resend_global,
        )

        if ctx.response_attachments and getattr(ctx, "session_state", None) is not None:
            existing_sent = list(ctx.session_state.get("sent_image_urls") or [])
            for a in ctx.response_attachments:
                u = a.get("url")
                if u and u not in existing_sent:
                    existing_sent.append(u)
            ctx.session_state["sent_image_urls"] = existing_sent

        if ctx.response_attachments:
            logger.info(
                "response_attachments_auto_populated",
                count=len(ctx.response_attachments),
                urls=[a.get("url", "")[:120] for a in ctx.response_attachments],
            )

    def _populate_explicit_attachments(
        self,
        ctx: PipelineContext,
        result: dict[str, Any],
        evidence: dict[str, Any],
        base_url: str,
        *,
        already_sent_urls: set[str] | None,
        force_resend: bool,
    ) -> None:
        """Priority 1: Explicit structured `attachments` or `selected_images` returned by tools."""
        tool_name = str(evidence.get("tool") or "tool")
        explicit = result.get("attachments") or result.get("selected_images") or []
        if not isinstance(explicit, list):
            return
        for item in explicit:
            url = item.get("url") if isinstance(item, dict) else (item if isinstance(item, str) else "")
            if url:
                self._append_attachment(
                    ctx,
                    url,
                    base_url,
                    source="structured_tool_attachment",
                    tool_name=tool_name,
                    already_sent_urls=already_sent_urls,
                    force_resend=force_resend,
                )

    def _populate_landmark_images(
        self,
        ctx: PipelineContext,
        result: dict[str, Any],
        evidence: dict[str, Any],
        base_url: str,
        *,
        already_sent_urls: set[str] | None,
        force_resend: bool,
    ) -> None:
        reply = ctx.final_reply or ""
        reply_lower = reply.lower()
        branches = result.get("branches") or []
        if not isinstance(branches, list):
            return
        for branch in branches:
            if not isinstance(branch, dict):
                continue
            img = (branch.get("landmarkImage") or "").strip()
            if not img:
                continue
            branch_name = (branch.get("name") or "").strip().lower()
            name_match = bool(branch_name and branch_name in reply_lower)
            img_match = img in reply or os.path.basename(img) in reply
            single_match = len(branches) == 1 and bool(reply)
            if not (name_match or img_match or single_match):
                continue
            self._append_attachment(
                ctx,
                img,
                base_url,
                source="tool_result",
                tool_name=str(evidence.get("tool") or "booking_info"),
                already_sent_urls=already_sent_urls,
                force_resend=force_resend,
            )

    def _populate_entity_images(
        self,
        ctx: PipelineContext,
        result: dict[str, Any],
        evidence: dict[str, Any],
        base_url: str,
        *,
        already_sent_urls: set[str] | None,
        force_resend: bool,
    ) -> None:
        """Priority 2: Language-agnostic structured matching against `results`/`products`."""
        reply = ctx.final_reply or ""
        reply_lower = reply.lower()
        if not reply_lower:
            return

        selected_ids_raw = (
            result.get("selected_product_ids")
            or (getattr(ctx, "session_state", None) or {}).get("selected_product_ids")
            or []
        )
        selected_ids = {str(pid) for pid in selected_ids_raw if pid}
        reply_tokens = set(_tokenize_plain(reply_lower))
        tool_name = str(evidence.get("tool") or "product_search")

        for key in ("results", "products", "alternatives"):
            items = result.get(key) or []
            if not isinstance(items, list) or not items:
                continue

            # Compute per-item tokens and document frequency within this result set.
            # Tokens shared across multiple returned items are automatically generic
            # in any language and any vertical without hardcoded dictionaries.
            item_tokens_list: list[set[str]] = []
            doc_freq: dict[str, int] = {}
            for prod in items:
                toks = set(_tokenize_plain(str(prod.get("name") or ""))) if isinstance(prod, dict) else set()
                item_tokens_list.append(toks)
                for t in toks:
                    doc_freq[t] = doc_freq.get(t, 0) + 1

            for idx, product in enumerate(items):
                if not isinstance(product, dict):
                    continue
                raw_images = _extract_product_images(product)
                if not raw_images:
                    continue

                prod_id = str(product.get("id") or "")
                prod_sku = str(product.get("sku") or "").strip().lower()
                prod_name = str(product.get("name") or "").strip().lower()

                if selected_ids:
                    matched = bool(prod_id and prod_id in selected_ids)
                else:
                    exact_ref = bool(
                        (prod_name and prod_name in reply_lower)
                        or (prod_sku and prod_sku in reply_lower)
                        or any(os.path.basename(str(img)).strip() in reply for img in raw_images if img)
                    )
                    if exact_ref:
                        matched = True
                    else:
                        toks = item_tokens_list[idx]
                        distinctive = (
                            {t for t in toks if doc_freq.get(t, 0) == 1}
                            if len(items) > 1
                            else toks
                        )
                        matched = bool(distinctive and (distinctive & reply_tokens))

                if not matched:
                    continue

                # One product image per turn by default (live UX contract);
                # up to 2 gallery images when the caller explicitly requested photos (force_resend=True).
                img_cap = 2 if force_resend else 1
                for img in reversed(raw_images):
                    self._append_attachment(
                        ctx,
                        img,
                        base_url,
                        source="tool_result",
                        tool_name=tool_name,
                        already_sent_urls=already_sent_urls,
                        force_resend=force_resend,
                        max_total=img_cap,
                    )
                    if len(ctx.response_attachments) >= img_cap:
                        break
                if len(ctx.response_attachments) >= img_cap:
                    break

    def _extract_and_strip_reply_images(
        self,
        ctx: PipelineContext,
        base_url: str,
        already_sent_urls: set[str] | None = None,
        force_resend: bool = False,
    ) -> None:
        if not ctx.final_reply:
            return
        # The dashboard draws pictures where the agent put them, and shows no attachments of its replies.
        if str(ctx.channel or "").strip().lower() == "dashboard":
            return

        resolved_base = (base_url or os.getenv("MAXP_API_URL", "https://maxp.online")).rstrip("/")

        for match in _IMAGE_URL_RE.finditer(ctx.final_reply):
            if len(ctx.response_attachments) >= 2:
                break
            self._append_attachment(
                ctx,
                match.group(0),
                resolved_base,
                source="reply_extraction",
                tool_name="attachment_extractor",
                already_sent_urls=already_sent_urls,
                force_resend=force_resend,
                max_total=2,
            )

        cleaned = _MD_IMAGE_RE.sub("", ctx.final_reply)
        cleaned = _MD_IMAGE_LINK_RE.sub("", cleaned)
        cleaned = _IMAGE_URL_RE.sub("", cleaned)

        lines = [
            line
            for line in cleaned.split("\n")
            if line.strip() not in ("👇", "⬇️", "👇🏻", "👇🏼", "👇🏽")
        ]
        cleaned = _MULTI_BLANK_LINES_RE.sub("\n\n", "\n".join(lines)).strip()

        ctx.final_reply = cleaned
        ctx.llm_response = cleaned
