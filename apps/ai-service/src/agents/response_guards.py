"""Hermes-grade reliability & token-efficiency guards for MaxP AI Service.

Covers four high-impact failure modes observed in production multi-turn e-commerce chats:
1. Repetition Guard: breaks degenerate streaming/final verbatim repetition loops before they
   bloat responses or poison conversation history.
2. Deterministic Empty-Response Guard: skips wasteful retries on repeated zero-token empties
   or oversized prompts (>= 50k input tokens) so fallback engages immediately.
3. Intent-Ack Auto-Continue ("said it would act, then stopped"): detects when the model
   promises to inspect/check something with 0 tools called, while strictly withholding any
   nudge when the reply asks the merchant a question or awaits approval.
4. Batch Image Eviction: leaves history untouched below the threshold (preserving prompt cache)
   and retires a batch of oldest image parts at once when crossing the limit.
"""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

# ── 1. Repetition Guard ──────────────────────────────────────────────────────
MIN_REPETITION_FRAGMENT_CHARS = 400
_REPEAT_WINDOW = 60
_MIN_REPEAT_COUNT = 5
_DOMINANCE_RATIO = 0.5
_MAX_ANCHOR_SAMPLES = 32
_RUNAWAY_DISTINCT_LINE_RATIO = 0.5

REPETITION_INTERRUPTED_NOTICE = (
    "\n\n[تم إيقاف التكرار التلقائي في الرد للحفاظ على وضوح الإجابة — اطلب الاستكمال إذا لزم الأمر.]"
)


def is_repetition_loop(text: str | None) -> bool:
    """Return True only when *text* is dominated by verbatim runaway repetition."""
    raw = text or ""
    n = len(raw)
    if n < MIN_REPETITION_FRAGMENT_CHARS:
        return False

    # Multi-line distinctness check: structured tables/lists have mostly distinct rows.
    non_empty_lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    if len(non_empty_lines) >= 10:
        distinct_ratio = len(set(non_empty_lines)) / len(non_empty_lines)
        if distinct_ratio >= _RUNAWAY_DISTINCT_LINE_RATIO:
            # Even if prefixes repeat, most lines are unique -> not a degenerate loop.
            pass
        elif distinct_ratio < 0.25 and n >= 600:
            return True

    # Evenly-spaced sliding anchor sampling (O(n) bounded)
    stride = max(1, (n - _REPEAT_WINDOW) // _MAX_ANCHOR_SAMPLES)
    sampled_hits = 0
    for start in range(0, n - _REPEAT_WINDOW + 1, stride):
        chunk = raw[start : start + _REPEAT_WINDOW]
        if not chunk.strip():
            continue
        count = raw.count(chunk)
        if count >= _MIN_REPEAT_COUNT and (count * _REPEAT_WINDOW) / n >= _DOMINANCE_RATIO:
            sampled_hits += 1
            if sampled_hits >= 2:
                return True
    return False


def sanitize_repetitive_reply(text: str | None) -> tuple[str, bool]:
    """If *text* degenerated into a repetition loop, trim cleanly to the first unique prefix."""
    raw = text or ""
    if not is_repetition_loop(raw):
        return raw, False

    # Preserve up to the first repeated 60-char block so useful opening context survives.
    seen: dict[str, int] = {}
    cut_at = min(len(raw), 360)
    step = 20
    for idx in range(0, max(0, len(raw) - _REPEAT_WINDOW), step):
        seg = raw[idx : idx + _REPEAT_WINDOW]
        if not seg.strip():
            continue
        if seg in seen:
            cut_at = max(120, idx)
            break
        seen[seg] = idx

    prefix = raw[:cut_at].rstrip()
    return f"{prefix}{REPETITION_INTERRUPTED_NOTICE}".strip(), True


# ── 2. Deterministic Empty-Response Guard ────────────────────────────────────
LARGE_PROMPT_TOKENS = 50_000
DEFAULT_EMPTY_RETRY_BUDGET = 2
REDUCED_EMPTY_RETRY_BUDGET = 1


def should_retry_empty_response(
    *,
    prior_empty_attempts: int,
    prompt_tokens: int = 0,
    same_provider_streak: int = 0,
) -> bool:
    """Decide whether another empty-completion retry on the same model is justified."""
    if same_provider_streak >= 2:
        return False
    budget = REDUCED_EMPTY_RETRY_BUDGET if prompt_tokens >= LARGE_PROMPT_TOKENS else DEFAULT_EMPTY_RETRY_BUDGET
    return prior_empty_attempts < budget


# ── 3. Intent-Ack Auto-Continue ("said it would act, then stopped") ──────────
_FUTURE_ACTION_RE = re.compile(
    r"(?i)(?:"
    r"\b(?:i['’]ll|i will|let me(?! know\b))\s+(?:check|inspect|look|review|fetch|pull|analyze|search|verify|audit)\b"
    r"|(?:سأقوم\s+بـ?|سأراجع|سأفحص|سأتحقق|هراجع|هفحص|هشوف|هشيّك|هجيب|دقيقة\s+(?:أفحص|أراجع|أشيّك)|جاري\s+(?:فحص|مراجعة|جلب|التحقق))"
    r")"
)

_WAITS_ON_USER_RE = re.compile(
    r"(?i)(?:"
    r"[?؟]\s*$"
    r"|\b(?:once|after|when|if|until)\s+you\s+(?:confirm|approve|decide|choose|reply|send|provide|tell|let me know)\b"
    r"|\b(?:please\s+(?:confirm|choose|provide|tell|let me know)|waiting\s+for\s+your)\b"
    r"|(?:لو\s+موافق|بعد\s+موافقتك|بانتظار\s+(?:ردك|موافقتك|تأكيدك|اختيارك)|تؤكد|تحب\s+أبدأ|قولّي|اختر|ابعتلي|وضّحلي|هل\s+تريد)"
    r")"
)


def waits_on_user(reply: str | None) -> bool:
    """True when the reply asks the user a question or waits for explicit confirmation."""
    text = (reply or "").strip()
    if not text:
        return False
    # Check the last 280 chars (where handoffs/questions live) and full text for explicit gates.
    tail = text[-280:]
    return bool(_WAITS_ON_USER_RE.search(tail))


def should_auto_continue_intent_ack(
    reply: str | None,
    *,
    executed_tool_count: int,
    has_available_tools: bool,
) -> bool:
    """Return True only when the model announced tool work with 0 tools run and did not ask the user."""
    if not has_available_tools or executed_tool_count > 0:
        return False
    text = (reply or "").strip()
    if not text or len(text) > 500:
        return False
    if waits_on_user(text):
        return False
    return bool(_FUTURE_ACTION_RE.search(text))


# ── 4. Batch Image Eviction Policy (Prompt-Cache Preserving) ─────────────────
DEFAULT_OUTBOUND_IMAGE_LIMIT = 20
DEFAULT_IMAGE_EVICTION_BATCH = 8
MIN_KEPT_RECENT_IMAGES = 3
EVICTED_IMAGE_PLACEHOLDER = "[صورة سابقة تم أرشفتها لتوفير مساحة السياق والحفاظ على سرعة الرد]"


def _is_image_part(part: Any) -> bool:
    if not isinstance(part, dict):
        return False
    ptype = str(part.get("type") or "").lower()
    return ptype in ("image_url", "image", "input_image")


def evict_stale_images_in_batch(
    messages: list[dict[str, Any]],
    *,
    max_images: int = DEFAULT_OUTBOUND_IMAGE_LIMIT,
    batch_size: int = DEFAULT_IMAGE_EVICTION_BATCH,
    min_keep: int = MIN_KEPT_RECENT_IMAGES,
) -> tuple[list[dict[str, Any]], int]:
    """Retire *batch_size* oldest image parts in one pass only once total images exceed *max_images*.

    Leaving messages untouched below *max_images* keeps exact byte prefixes intact for Prompt Caching.
    """
    locations: list[tuple[int, int]] = []
    for m_idx, msg in enumerate(messages):
        content = msg.get("content")
        if isinstance(content, list):
            for p_idx, part in enumerate(content):
                if _is_image_part(part):
                    locations.append((m_idx, p_idx))

    total = len(locations)
    if total <= max_images:
        return messages, 0

    max_evictable = max(0, total - max(1, min_keep))
    to_evict = min(max_evictable, max(batch_size, total - max_images))
    if to_evict <= 0:
        return messages, 0

    evict_set = set(locations[:to_evict])
    cloned: list[dict[str, Any]] = []
    for m_idx, msg in enumerate(messages):
        content = msg.get("content")
        if not isinstance(content, list):
            cloned.append(msg)
            continue
        new_parts = []
        changed = False
        for p_idx, part in enumerate(content):
            if (m_idx, p_idx) in evict_set:
                new_parts.append({"type": "text", "text": EVICTED_IMAGE_PLACEHOLDER})
                changed = True
            else:
                new_parts.append(part)
        cloned.append({**msg, "content": new_parts} if changed else msg)

    return cloned, to_evict
