"""Hermes-grade Large Tool-Result Spill to Disk with Head/Tail Preview.

When a tool returns an oversized payload (e.g. a giant CSV, order dump, or HTML page
exceeding ``DEFAULT_SPILL_THRESHOLD_CHARS``), writing the full text to a temporary
spill file and returning a bounded Head + Tail preview keeps the LLM context window
clean while preserving both the opening schema/headers and closing summary rows.
"""

from __future__ import annotations

import json
import os
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

# Same limit as ToolResultCompactor (8,000 tokens x 4). Lower would drop the middle of results
# the model reads today: read_spilled_output is not registered as a tool yet.
DEFAULT_SPILL_THRESHOLD_CHARS = 32_000
DEFAULT_HEAD_CHARS = 4_500
DEFAULT_TAIL_CHARS = 2_500
DEFAULT_SPILL_TTL_SECONDS = 2 * 60 * 60  # 2 hours


def get_spill_dir() -> Path:
    root = Path(tempfile.gettempdir()) / "maxp_tool_spills"
    root.mkdir(parents=True, exist_ok=True)
    return root


def cleanup_expired_spills(max_age_seconds: int = DEFAULT_SPILL_TTL_SECONDS) -> int:
    """Remove spill files older than *max_age_seconds* so disk usage stays bounded."""
    removed = 0
    cutoff = time.time() - max(60, max_age_seconds)
    try:
        for entry in get_spill_dir().glob("spill_*.txt"):
            try:
                if entry.stat().st_mtime < cutoff:
                    entry.unlink(missing_ok=True)
                    removed += 1
            except OSError:
                continue
    except OSError:
        pass
    return removed


def serialize_tool_result(result: Any) -> str:
    if isinstance(result, str):
        return result
    try:
        return json.dumps(result, ensure_ascii=False, default=str)
    except Exception:
        return str(result)


def spill_large_tool_output(
    tool_name: str,
    result: Any,
    *,
    threshold_chars: int = DEFAULT_SPILL_THRESHOLD_CHARS,
    head_chars: int = DEFAULT_HEAD_CHARS,
    tail_chars: int = DEFAULT_TAIL_CHARS,
) -> Any:
    """Return *result* untouched when within budget, else spill full output to disk with Head+Tail preview."""
    raw = serialize_tool_result(result)
    if len(raw) <= threshold_chars:
        return result

    cleanup_expired_spills()
    spill_id = f"spill_{uuid.uuid4().hex[:12]}"
    spill_path = get_spill_dir() / f"{spill_id}.txt"

    try:
        spill_path.write_text(raw, encoding="utf-8")
    except OSError:
        spill_path = None  # Still protect context window even if temp dir is read-only.

    total_chars = len(raw)
    total_lines = raw.count("\n") + 1
    head = raw[:head_chars].rstrip()
    tail = raw[-tail_chars:].lstrip() if tail_chars > 0 else ""
    omitted_chars = max(0, total_chars - len(head) - len(tail))

    return {
        "spilled": True,
        "tool": tool_name,
        "spillId": spill_id,
        "spillPath": str(spill_path) if spill_path else None,
        "totalChars": total_chars,
        "totalLines": total_lines,
        "omittedChars": omitted_chars,
        "notice": (
            f"[ناتج أداة ضخم من {tool_name}: تم تفريغ النص الكامل ({total_chars:,} حرف / {total_lines:,} سطر) "
            f"إلى ملف مؤقت لحماية نافذة السياق؛ إليك معاينة البداية والنهاية]"
        ),
        "headPreview": head,
        "tailPreview": tail,
    }


def read_spilled_output(spill_id: str, *, offset: int = 0, length: int = 4_000) -> dict[str, Any]:
    """Read a safe slice of a previously spilled tool output by ID."""
    clean_id = os.path.basename(str(spill_id or "").strip())
    if not clean_id.startswith("spill_") or not clean_id.replace("_", "").isalnum():
        return {"success": False, "error": "INVALID_SPILL_ID"}
    target = get_spill_dir() / f"{clean_id}.txt"
    if not target.exists():
        return {"success": False, "error": "SPILL_NOT_FOUND"}
    text = target.read_text(encoding="utf-8")
    safe_offset = max(0, min(offset, len(text)))
    safe_len = max(100, min(length, 12_000))
    chunk = text[safe_offset : safe_offset + safe_len]
    return {
        "success": True,
        "spillId": clean_id,
        "offset": safe_offset,
        "totalChars": len(text),
        "hasMore": safe_offset + len(chunk) < len(text),
        "content": chunk,
    }
