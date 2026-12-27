from __future__ import annotations

import json
import re as _re
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from src.llm.agent_client_factory import build_provider_client_async

logger = structlog.get_logger(__name__)
router = APIRouter(prefix="/dreamer", tags=["admin-dreamer"])


class DreamerRequest(BaseModel):
    company_id: str
    conversations: list[dict]
    consolidation_type: str = "summary"
    provider: str | None = None
    model: str | None = None


class DreamerResponse(BaseModel):
    success: bool
    result: dict | None = None
    error: str | None = None


SUMMARY_PROMPT_TEMPLATE = """You are a conversation analyst. Summarize the following conversations into a structured JSON object.

For EACH conversation, extract:
- "summary": a 2-3 sentence summary of the conversation
- "key_points": a list of the most important facts or outcomes
- "sentiment": one of "positive", "negative", "neutral"
- "intent": the primary customer intent (e.g. "product_inquiry", "support_request", "order_status", "complaint")

Return ONLY a JSON object with a "conversations" key containing an array of these objects, and an "overall" key with:
- "total_conversations": number of conversations
- "dominant_sentiment": the most common sentiment
- "common_intents": the top 3 most frequent intents

Conversations:
{conversations}
"""

FACTS_PROMPT_TEMPLATE = """You are a fact extractor. Extract factual claims and structured data from the following conversations.

For EACH conversation, extract:
- "entities": objects with names and types (person, product, order, location, etc.)
- "facts": a list of factual statements derived from the conversation
- "actions": any actions taken or requested (e.g. "order placed", "refund requested", "information provided")

Return ONLY a JSON object with a "conversations" key containing an array of these objects, and an "overall" key with:
- "total_conversations": number of conversations
- "total_facts": total number of facts extracted
- "unique_entity_types": list of unique entity types found

Conversations:
{conversations}
"""

CUSTOMER_FACTS_PROMPT_TEMPLATE = """You maintain the long-term customer memory of a customer-service agent.
From each conversation below, keep only durable facts about the CUSTOMER that will still help in a new conversation weeks later.

Keep: the customer's name, city or address, sizes, colours or products they prefer, standing delivery or contact preferences, constraints (allergies, budget, working hours), a complaint they repeat, family or business details they stated.
Do NOT keep: greetings, questions the customer asked, prices, stock, shipping or order status, one-off requests that were handled, anything the agent said, guesses.
NEVER keep: phone numbers, e-mail addresses, national ID, card or bank numbers, passwords or codes.

Use only what the customer wrote (messages with "is_from_customer": true). Most conversations hold nothing durable: return an empty "facts" list for them.
Write each fact as one short sentence in the customer's own language, at most 150 characters.

Each conversation may carry "known_facts": what is already remembered about this customer, each with an "id".
- Do not repeat a known fact, even in other words.
- When the customer now says something that replaces a known fact (moved to another city, a different size, changed their mind), put the new fact in "facts" and the id of the old one in "outdated_ids".

For EACH conversation return an object with:
- "conversation_id": copied exactly from the input
- "facts": a list of objects {{"type": "FACT" or "PREFERENCE", "content": "..."}} with new facts only
- "outdated_ids": ids of known facts that are no longer true (usually empty)
- "summary": 1-2 sentences, in the customer's language, on what the customer wanted and how it ended (ordered, asked and left, complained, waiting for something)
- "sentiment": "POSITIVE", "NEGATIVE" or "NEUTRAL"

Return ONLY a JSON object with a "conversations" key holding these objects, one per input conversation, in the same order.

Conversations:
{conversations}
"""


def _build_prompt(conversations: list[dict], consolidation_type: str) -> str:
    conversations_json = json.dumps(conversations, ensure_ascii=False, default=str, indent=2)
    if consolidation_type == "facts":
        return FACTS_PROMPT_TEMPLATE.format(conversations=conversations_json)
    if consolidation_type == "customer_facts":
        return CUSTOMER_FACTS_PROMPT_TEMPLATE.format(conversations=conversations_json)
    return SUMMARY_PROMPT_TEMPLATE.format(conversations=conversations_json)


def _normalize_consolidation_type(consolidation_type: str) -> str:
    normalized = consolidation_type.strip().lower()
    if normalized in {"fact_extraction", "fact-extraction", "facts_extraction"}:
        return "facts"
    return normalized


def _extract_json(text: str) -> dict[str, Any] | None:
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    match = _re.search(r"\{[\s\S]*\}", text)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return None


@router.post("/consolidate", response_model=DreamerResponse)
async def consolidate_conversations(body: DreamerRequest) -> DreamerResponse:
    """Consolidate conversations into summaries or fact extractions."""
    if not body.conversations:
        raise HTTPException(status_code=400, detail="At least one conversation is required")

    consolidation_type = _normalize_consolidation_type(body.consolidation_type)
    if consolidation_type not in {"summary", "facts", "customer_facts"}:
        raise HTTPException(status_code=400, detail="consolidation_type must be 'summary', 'facts' or 'customer_facts'")

    prompt = _build_prompt(body.conversations, consolidation_type)

    providers_to_try: list[tuple[str, str]] = []
    if body.provider and body.model:
        providers_to_try.append((body.provider, body.model))
    
    defaults = [
        ("DEEPSEEK", "deepseek-flash"),
        ("GOOGLE", "gemini-2.5-flash"),
        ("OLLAMA", "gemma4:31b-cloud"),
    ]
    for p, m in defaults:
        if (p, m) not in providers_to_try:
            providers_to_try.append((p, m))

    response = None
    last_error = None
    for prov, mdl in providers_to_try:
        try:
            client = await build_provider_client_async(
                provider_type=prov,
                model=mdl,
                company_id=body.company_id,
            )
            response = await client.get_response(
                [{"role": "user", "content": prompt}],
                {"temperature": 0.2, "max_tokens": 4096, "tools_enabled": False},
            )
            if response and getattr(response, "text", None):
                break
        except Exception as exc:
            last_error = exc
            logger.warning("dreamer_provider_failed_trying_fallback", provider=prov, model=mdl, error=str(exc))
            continue

    if not response or not getattr(response, "text", None):
        logger.error("dreamer_consolidation_all_providers_failed", error=str(last_error), company_id=body.company_id)
        raise HTTPException(status_code=502, detail=f"LLM request failed across all providers: {last_error}")


    text = str(getattr(response, "text", "") or "")
    parsed = _extract_json(text)

    if not parsed:
        logger.warning(
            "dreamer_consolidation_parse_failed",
            company_id=body.company_id,
            consolidation_type=consolidation_type,
            raw_text_preview=text[:200],
        )
        return DreamerResponse(
            success=True,
            result={"raw": text, "conversations": [], "overall": {}},
        )

    logger.info(
        "dreamer_consolidation_ok",
        company_id=body.company_id,
        consolidation_type=consolidation_type,
        conversation_count=len(body.conversations),
    )
    return DreamerResponse(success=True, result=parsed)
