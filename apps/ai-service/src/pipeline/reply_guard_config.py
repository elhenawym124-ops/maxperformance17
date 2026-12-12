"""DB-backed reply-guard phrase lists.

The honesty gate used to keep its phrase lists as module constants in
``validate_reply.py``. They now live here as code DEFAULTS and are overridden
by the single platform row in ``ai.reply_guard_patterns`` (``id = 'default'``,
``patterns`` JSONB) that the super admin edits through the Node backend.
The ai-service is READ-ONLY for that table.

``load_guard_config()`` refreshes a 300s module cache and NEVER raises into the
pipeline: a missing row, a missing table, or an unreadable DB all fall back to
the code defaults.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass
from typing import Any

import structlog

from src.pipeline import reply_policy

logger = structlog.get_logger(__name__)

CACHE_TTL_SECONDS = 300.0
DEFAULT_ROW_ID = "default"

# JSON shape (also the shape stored in ai.reply_guard_patterns.patterns):
#   {"proactiveFollowup": [regex...], "scheduling": [...], "toolCreation": [...],
#    "dataAudit": [...], "hallucinationPhrases": [literal...]}
# There are deliberately NO canned reply texts here: a blocked claim is either
# rewritten by the model or becomes a hard error — never a template sent to a user.
_REGEX_KEYS = ("proactiveFollowup", "scheduling", "toolCreation", "dataAudit")

DEFAULT_PATTERNS: dict[str, Any] = {
    # Single source of truth for the phrase lists: src/pipeline/reply_policy.py.
    # The DB row can still override them; the families used to verify claims are
    # declared next to the phrases so the two can never drift apart.
    "toolCreation": list(reply_policy.TOOL_CREATION_PATTERNS),
    "scheduling": list(reply_policy.SCHEDULING_PATTERNS),
    "dataAudit": list(reply_policy.DATA_AUDIT_PATTERNS),
    "proactiveFollowup": list(reply_policy.PROACTIVE_FOLLOWUP_PATTERNS),
    "hallucinationPhrases": [
        phrase
        for _family, phrases in reply_policy.SUCCESS_CLAIM_GROUPS
        for phrase in phrases
    ],
}


@dataclass(frozen=True)
class GuardConfig:
    """Compiled guard lists for one gate pass."""

    proactive_followup: tuple[re.Pattern[str], ...]
    scheduling: tuple[re.Pattern[str], ...]
    tool_creation: tuple[re.Pattern[str], ...]
    data_audit: tuple[re.Pattern[str], ...]
    hallucination_phrases: tuple[str, ...]
    patterns: dict[str, Any]
    updated_at: str | None = None
    is_default: bool = True


def compile_patterns(sources: Any) -> tuple[re.Pattern[str], ...]:
    """Compile regex sources, skipping (and warning about) invalid ones."""
    if not isinstance(sources, (list, tuple)):
        return ()
    compiled: list[re.Pattern[str]] = []
    for source in sources:
        if not isinstance(source, str) or not source.strip():
            continue
        try:
            compiled.append(re.compile(source, re.IGNORECASE))
        except re.error as exc:
            logger.warning(
                "reply_guard_config.invalid_regex_skipped",
                pattern=source[:120],
                error=str(exc),
            )
    return tuple(compiled)


def _normalized_patterns(raw: Any) -> dict[str, Any]:
    stored = raw if isinstance(raw, dict) else {}
    normalized: dict[str, Any] = {}
    for key in _REGEX_KEYS:
        value = stored.get(key)
        usable = [p for p in value if isinstance(p, str) and p.strip()] if isinstance(value, list) else []
        normalized[key] = usable or list(DEFAULT_PATTERNS[key])
    value = stored.get("hallucinationPhrases")
    phrases = [p for p in value if isinstance(p, str) and p.strip()] if isinstance(value, list) else []
    normalized["hallucinationPhrases"] = phrases or list(DEFAULT_PATTERNS["hallucinationPhrases"])
    return normalized


def build_guard_config(
    raw: Any,
    *,
    updated_at: str | None = None,
    is_default: bool = True,
) -> GuardConfig:
    """Build a config from stored JSON. Empty/missing keys fall back to defaults."""
    patterns = _normalized_patterns(raw)
    return GuardConfig(
        proactive_followup=compile_patterns(patterns["proactiveFollowup"]),
        scheduling=compile_patterns(patterns["scheduling"]),
        tool_creation=compile_patterns(patterns["toolCreation"]),
        data_audit=compile_patterns(patterns["dataAudit"]),
        hallucination_phrases=tuple(patterns["hallucinationPhrases"]),
        patterns=patterns,
        updated_at=updated_at,
        is_default=is_default,
    )


DEFAULT_CONFIG = build_guard_config(None)

_cache: GuardConfig | None = None
_cached_at: float = 0.0


def get_guard_config() -> GuardConfig:
    """Sync read for the gate: fresh cache if available, else code defaults."""
    if _cache is not None and (time.monotonic() - _cached_at) < CACHE_TTL_SECONDS:
        return _cache
    return DEFAULT_CONFIG


def reset_cache() -> None:
    global _cache, _cached_at
    _cache = None
    _cached_at = 0.0


async def _fetch_row() -> dict[str, Any] | None:
    """Read the platform row. Raises on DB problems — the caller swallows them."""
    from sqlalchemy import select

    from src.db import session as db_session
    from src.db.models.reply_guard_pattern import ReplyGuardPattern

    if db_session.async_session is None:
        await db_session.init_db()
    session_factory = db_session.async_session
    if session_factory is None:
        return None
    async with session_factory() as session:
        result = await session.execute(
            select(ReplyGuardPattern).where(ReplyGuardPattern.id == DEFAULT_ROW_ID)
        )
        row = result.scalar_one_or_none()
        if row is None:
            return None
        updated = getattr(row, "updated_at", None)
        return {
            "patterns": row.patterns or {},
            "updated_at": updated.isoformat() if hasattr(updated, "isoformat") else None,
        }


async def load_guard_config(force: bool = False) -> GuardConfig:
    """Load the platform row with a 300s TTL. Never raises into the pipeline."""
    global _cache, _cached_at
    now = time.monotonic()
    if not force and _cache is not None and (now - _cached_at) < CACHE_TTL_SECONDS:
        return _cache
    config = DEFAULT_CONFIG
    try:
        row = await _fetch_row()
        if row is not None:
            config = build_guard_config(
                row.get("patterns"),
                updated_at=row.get("updated_at"),
                is_default=False,
            )
    except Exception as exc:  # missing table / DB down / driver missing
        logger.warning("reply_guard_config.load_failed", error=str(exc)[:200])
    _cache = config
    _cached_at = now
    return config
