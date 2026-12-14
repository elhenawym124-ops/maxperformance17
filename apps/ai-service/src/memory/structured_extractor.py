"""Domain-agnostic Pydantic structured memory extractor for background consolidation.

Replaces brittle Arabic/fashion Regex extractors with strict Pydantic-validated
LLM structured output that adapts to any MaxP vertical via optional ``memory_fields``.
"""

from __future__ import annotations

import json
from typing import Any, Literal

import structlog
from pydantic import BaseModel, Field

logger = structlog.get_logger(__name__)

DEFAULT_MEMORY_FIELDS: tuple[str, ...] = (
    "name",
    "contact_preference",
    "location",
    "preference",
    "requirement",
    "constraint",
    "other",
)


class ExtractedMemoryFact(BaseModel):
    type: Literal["FACT", "PREFERENCE"] = "FACT"
    content: str = Field(min_length=1, max_length=400)
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)
    field: str = Field(default="other", max_length=64)
    source: Literal["EXPLICIT_CHAT", "INFERRED"] = "EXPLICIT_CHAT"

    def to_storage_dict(self) -> dict[str, Any]:
        return {
            "type": self.type,
            "content": self.content.strip(),
            "confidence": self.confidence,
            "metadata": {
                "source": self.source,
                "field": self.field,
            },
        }


class ConversationConsolidationResult(BaseModel):
    facts: list[ExtractedMemoryFact] = Field(default_factory=list)
    summary: str = Field(default="", max_length=600)
    keyTopics: list[str] = Field(default_factory=list)
    sentiment: Literal["POSITIVE", "NEGATIVE", "NEUTRAL"] = "NEUTRAL"


def _strip_json_code_fence(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        parts = text.split("```")
        if len(parts) >= 3:
            body = parts[1].strip()
            if body.lower().startswith("json"):
                body = body[4:].strip()
            return body
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


def _normalize_raw_payload(parsed: dict[str, Any]) -> dict[str, Any]:
    """Accept both flat ``field``/``source`` and nested ``metadata`` from LLM JSON."""
    raw_facts = parsed.get("facts") or []
    normalized_facts: list[dict[str, Any]] = []
    for item in raw_facts:
        if not isinstance(item, dict):
            continue
        meta = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
        fact_type = str(item.get("type", "FACT")).upper()
        if fact_type not in ("FACT", "PREFERENCE"):
            fact_type = "FACT"
        source = str(item.get("source") or meta.get("source") or "EXPLICIT_CHAT").upper()
        if source not in ("EXPLICIT_CHAT", "INFERRED"):
            source = "EXPLICIT_CHAT"
        content = str(item.get("content") or "").strip()
        if not content:
            continue
        normalized_facts.append(
            {
                "type": fact_type,
                "content": content[:400],
                "confidence": max(0.0, min(1.0, float(item.get("confidence", 0.8)))),
                "field": str(item.get("field") or meta.get("field") or "other")[:64],
                "source": source,
            }
        )

    sentiment = str(parsed.get("sentiment", "NEUTRAL")).upper()
    if sentiment not in ("POSITIVE", "NEGATIVE", "NEUTRAL"):
        sentiment = "NEUTRAL"

    topics = [str(t).strip() for t in (parsed.get("keyTopics") or []) if str(t).strip()][:8]
    return {
        "facts": normalized_facts,
        "summary": str(parsed.get("summary") or "").strip()[:600],
        "keyTopics": topics,
        "sentiment": sentiment,
    }


async def extract_structured_memory(
    provider: Any,
    messages: list[dict[str, Any]],
    *,
    memory_fields: tuple[str, ...] | list[str] | None = None,
) -> ConversationConsolidationResult | None:
    """Extract validated long-term memory facts and summary via LLM structured JSON."""
    if not provider or not messages:
        return None

    fields = tuple(memory_fields) if memory_fields else DEFAULT_MEMORY_FIELDS
    field_list = ", ".join(f'"{f}"' for f in fields)

    messages_text = "\n".join(
        f"{'Customer' if m.get('isFromCustomer') else 'Agent'}: {m.get('content', '')}"
        for m in messages
        if m.get("content")
    )
    if not messages_text.strip():
        return ConversationConsolidationResult(summary="Empty conversation")

    prompt = (
        "You are a domain-agnostic background memory consolidation worker.\n"
        "Review the conversation history below and return ONLY valid JSON matching the schema.\n"
        "---\n"
        f"{messages_text}\n"
        "---\n"
        "Tasks:\n"
        "1. Extract concrete, explicit customer facts or durable preferences stated in the conversation.\n"
        "2. Write a concise summary (max 2 sentences).\n"
        "3. List up to 5 key topics.\n"
        "4. Classify customer sentiment as POSITIVE, NEGATIVE, or NEUTRAL.\n\n"
        "JSON Schema:\n"
        "{\n"
        '  "facts": [\n'
        "    {\n"
        '      "type": "FACT" | "PREFERENCE",\n'
        '      "content": "Specific factual detail",\n'
        '      "confidence": 0.0 to 1.0,\n'
        f'      "field": one of [{field_list}],\n'
        '      "source": "EXPLICIT_CHAT" | "INFERRED"\n'
        "    }\n"
        "  ],\n"
        '  "summary": "Short 1-2 sentence summary",\n'
        '  "keyTopics": ["topic1", "topic2"],\n'
        '  "sentiment": "POSITIVE" | "NEGATIVE" | "NEUTRAL"\n'
        "}\n"
        "Return raw JSON only."
    )

    try:
        response = await provider.generate(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )
        raw_reply = getattr(response, "text", "") or ""
        cleaned = _strip_json_code_fence(raw_reply)
        parsed = json.loads(cleaned)
        if not isinstance(parsed, dict):
            return None
        return ConversationConsolidationResult.model_validate(_normalize_raw_payload(parsed))
    except Exception as exc:
        logger.warning("structured_memory_extraction_failed", error=str(exc))
        return None
