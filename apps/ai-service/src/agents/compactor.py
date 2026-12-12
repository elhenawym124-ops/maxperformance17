from __future__ import annotations

import json
import os
from typing import Any
import structlog

logger = structlog.get_logger(__name__)

DEFAULT_COMPACTION_THRESHOLD_CHARS = 1200
DEFAULT_HEAD_ITEMS_TO_KEEP = 3

# Hard ceiling for whatever still reaches the model, in tokens (not chars).
# Claude Code ships 25k as its default; 8k is deliberately tighter for chat
# agents on WhatsApp/Facebook and can be raised per deployment.
DEFAULT_MAX_RESULT_TOKENS = int(os.getenv("MAXP_TOOL_RESULT_MAX_TOKENS", "8000"))
PREVIEW_CHARS = 8000
# Lists that fit inside this post-sanitisation budget are returned whole.
DEFAULT_COMPACT_FIT_CHARS = 12000

# High-value keys to prioritize when compacting individual records.
# Anything here survives on EVERY item, not just the first three — a catalog
# whose prices sit one level deep (education_info → packages[].price) is what
# made an agent answer "مش عارف السعر" while the data was in the result.
KEY_IDENTIFIER_FIELDS = {
    "id", "campaign_id", "ad_id", "adset_id", "name", "title", "level",
    "status", "effective_status", "roas", "cpa", "spend", "revenue",
    "price", "comparePrice", "discountSummary", "quantityOffers", "offersSummary",
    "stock", "quantity", "sku", "phone", "currency",
    # Dates/ages/capacities: dropping these for items 4+ turned real demo days
    # into nameless slots and made schedule answers timezone-guesswork.
    "ages", "date", "time", "scheduledAt", "scheduledAtCairo", "startsAt",
    "weekday", "capacity", "spotsLeft", "registered", "total", "amount", "hours",
}

# Low-value / verbose keys that can be dropped during compaction
DROPPABLE_VERBOSE_FIELDS = {
    "raw_data", "raw_response", "payload", "debug", "spec",
    "access_token", "hash", "asset_feed_spec", "adlabels"
}


class ToolResultCompactor:
    """In-flight Micro-Compaction Engine for Agent Tool Execution.
    
    Inspired by Nous Research Hermes Agent (agent/micro_compaction.py).
    Prunes verbose, repetitive, and bloated tool outputs (e.g. Meta Graph API
    campaign lists, e-commerce catalog dumps, shipping tracking logs) while
    preserving critical identifiers, numerical telemetry, and decision facts.
    """

    @classmethod
    def compact(
        cls,
        result: Any,
        tool_name: str = "",
        threshold_chars: int = DEFAULT_COMPACTION_THRESHOLD_CHARS,
    ) -> Any:
        if result is None:
            return result

        # 1. Handle string outputs
        if isinstance(result, str):
            if len(result) <= threshold_chars:
                return result
            head_len = min(500, threshold_chars // 2)
            tail_len = min(300, threshold_chars // 4)
            omitted = len(result) - (head_len + tail_len)
            logger.debug("micro_compacted_string_tool_result", tool=tool_name, original_len=len(result), omitted=omitted)
            return f"{result[:head_len]}\n... [Micro-Compacted: {omitted} characters omitted] ...\n{result[-tail_len:]}"

        # 2. Handle list outputs
        if isinstance(result, list):
            try:
                serialized = json.dumps(result, ensure_ascii=False)
                if len(serialized) <= threshold_chars:
                    return result
            except Exception:
                pass
            return cls._compact_list(result, tool_name)

        # 3. Handle dict outputs
        if isinstance(result, dict):
            try:
                serialized = json.dumps(result, ensure_ascii=False)
                if len(serialized) <= threshold_chars:
                    return result
            except Exception:
                return result
            return cls._compact_dict(result, tool_name, threshold_chars)

        return result

    @classmethod
    def enforce_budget(
        cls,
        compacted: Any,
        tool_name: str = "",
        max_tokens: int | None = None,
    ) -> Any:
        """Cap whatever still reaches the model in TOKENS, and say how to narrow.

        A silent chop is what turned a live price question into "مش عارف":
        the truncation note must name the way back in (filters / limit).
        """
        limit = max_tokens or DEFAULT_MAX_RESULT_TOKENS
        try:
            serialized = json.dumps(compacted, ensure_ascii=False, default=str)
        except Exception:
            return compacted
        approx_tokens = max(1, len(serialized) // 4)
        if approx_tokens <= limit:
            return compacted

        logger.info(
            "tool_result_budget_exceeded",
            tool=tool_name,
            approx_tokens=approx_tokens,
            budget_tokens=limit,
        )
        return {
            "truncated": True,
            "approx_tokens": approx_tokens,
            "budget_tokens": limit,
            "note": (
                f"النتيجة أكبر من ميزانية السياق ({approx_tokens} توكن تقديري) — اللي تحت جزء فقط. "
                "نادي الأداة تاني بطلب أضيق (limit أو فرع/مستوى/فترة محددة) بدل الاعتماد على ده كمرجع كامل."
            ),
            "preview": serialized[:PREVIEW_CHARS],
        }

    @classmethod
    def _sanitize_record(cls, item: Any) -> Any:
        """Strip bloated nested fields from a single dictionary record."""
        if not isinstance(item, dict):
            return item
        return {
            k: v for k, v in item.items()
            if k not in DROPPABLE_VERBOSE_FIELDS
        }

    @classmethod
    def _extract_identifiers(cls, items: list[Any]) -> list[dict[str, Any]]:
        """Extract essential keys for every item in a list so the agent knows every entity exists."""
        identifiers = []
        for it in items:
            if isinstance(it, dict):
                extracted = {k: it[k] for k in KEY_IDENTIFIER_FIELDS if k in it}
                if extracted:
                    identifiers.append(extracted)
                else:
                    first_two = dict(list(it.items())[:2])
                    identifiers.append(first_two)
            else:
                identifiers.append({"value": str(it)[:60]})
        return identifiers

    @classmethod
    def _compact_list(cls, items: list[Any], tool_name: str) -> dict[str, Any]:
        total = len(items)
        sanitized = [cls._sanitize_record(it) for it in items]
        # Fit-first: a small list is kept WHOLE even when the payload tripped the
        # 1200-char compaction threshold. The head-3 cut exists to stop giant
        # record dumps, not to chop a 16-row price table into 3 rows.
        try:
            if len(json.dumps(sanitized, ensure_ascii=False, default=str)) <= DEFAULT_COMPACT_FIT_CHARS:
                return {
                    "_compacted": True,
                    "total_count": total,
                    "items": sanitized,
                }
        except Exception:
            pass

        head = sanitized[:DEFAULT_HEAD_ITEMS_TO_KEEP]
        identifiers = cls._extract_identifiers(items)

        logger.debug(
            "micro_compacted_list_tool_result",
            tool=tool_name,
            total_items=total,
            preserved_head=len(head),
        )
        return {
            "_compacted": True,
            "total_count": total,
            "summary": f"إجمالي العناصر: {total}. تم الاحتفاظ بأول {len(head)} عناصر كاملة، مع تلخيص المعرفات لبقية العناصر.",
            "top_items": head,
            "all_identifiers": identifiers,
        }

    @classmethod
    def _compact_dict(cls, data: dict[str, Any], tool_name: str, threshold: int) -> dict[str, Any]:
        compacted = {}
        candidate_list_keys = [
            "data", "items", "campaigns", "ads", "adsets",
            "products", "orders", "results", "records", "insights"
        ]

        found_large_list = False
        for k, v in data.items():
            if k in DROPPABLE_VERBOSE_FIELDS:
                continue

            if isinstance(v, list) and (k in candidate_list_keys or len(v) > DEFAULT_HEAD_ITEMS_TO_KEEP):
                try:
                    ser = json.dumps(v, ensure_ascii=False)
                    if len(ser) > 400:
                        compacted[k] = cls._compact_list(v, f"{tool_name}.{k}")
                        found_large_list = True
                        continue
                except Exception:
                    pass
            compacted[k] = v

        if found_large_list:
            compacted["_micro_compacted"] = True
            return compacted

        # If no specific large list was found but overall dict is still huge
        compacted["_micro_compacted"] = True
        return compacted
