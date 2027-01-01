"""Hermes-grade Large Tool-Result Spill to Disk with Head/Tail Preview.

When a tool returns an oversized payload (e.g. a giant CSV, order dump, or HTML page
exceeding ``DEFAULT_SPILL_THRESHOLD_CHARS``), writing the full text to a temporary
spill file and returning a bounded Head + Tail preview keeps the LLM context window
clean while preserving both the opening schema/headers and closing summary rows.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

# Balanced threshold: read_spilled_output is registered as an LLM tool so the model can paginate
# or search the middle of spilled payloads on demand without bloating prompt context.
DEFAULT_SPILL_THRESHOLD_CHARS = 24_000
DEFAULT_HEAD_CHARS = 4_500
DEFAULT_TAIL_CHARS = 2_500
DEFAULT_SPILL_TTL_SECONDS = 2 * 60 * 60  # 2 hours


def get_spill_dir() -> Path:
    root = Path(tempfile.gettempdir()) / "maxp_tool_spills"
    root.mkdir(parents=True, exist_ok=True)
    return root


def cleanup_expired_spills(max_age_seconds: int = DEFAULT_SPILL_TTL_SECONDS) -> int:
    """Remove spill files and SQLite FTS5 indexes older than *max_age_seconds* so disk usage stays bounded."""
    removed = 0
    cutoff = time.time() - max(60, max_age_seconds)
    try:
        for pattern in ("spill_*.txt", "spill_*.fts.db"):
            for entry in get_spill_dir().glob(pattern):
                try:
                    if entry.stat().st_mtime < cutoff:
                        entry.unlink(missing_ok=True)
                        removed += 1
                except OSError:
                    continue
    except OSError:
        pass
    return removed


_FTS_TOKEN_RE = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)


def _index_spill_fts5(spill_id: str, raw_text: str) -> bool:
    """Index spilled lines into a local SQLite FTS5 DB for BM25-ranked low-token retrieval (`context-mode` pattern)."""
    db_path = get_spill_dir() / f"{spill_id}.fts.db"
    conn: sqlite3.Connection | None = None
    try:
        conn = sqlite3.connect(str(db_path), timeout=2.0)
        conn.execute("CREATE VIRTUAL TABLE lines USING fts5(line_no UNINDEXED, content, tokenize='unicode61')")
        rows = [(idx, line) for idx, line in enumerate(raw_text.splitlines(), start=1) if line.strip()]
        if rows:
            conn.executemany("INSERT INTO lines(line_no, content) VALUES (?, ?)", rows)
        conn.commit()
        return True
    except sqlite3.Error:
        try:
            db_path.unlink(missing_ok=True)
        except OSError:
            pass
        return False
    finally:
        if conn is not None:
            try:
                conn.close()
            except sqlite3.Error:
                pass


def _search_spill_fts5(spill_id: str, query: str, max_chars: int) -> list[str] | None:
    """Run BM25-ranked FTS5 search over a spilled payload; returns None if FTS index is absent/unusable."""
    db_path = get_spill_dir() / f"{spill_id}.fts.db"
    if not db_path.exists():
        return None
    tokens = _FTS_TOKEN_RE.findall(query)
    if not tokens:
        return None
    # 3-tier FTS5 cascade: (1) adjacent phrase for exact IDs like "SKU-321",
    # (2) AND intersection for multi-term queries, (3) OR union fallback.
    phrase_query = '"' + " ".join(tokens[:8]) + '"' if len(tokens) > 1 else None
    and_query = " AND ".join(f'"{tok}"*' for tok in tokens[:8])
    or_query = " OR ".join(f'"{tok}"*' for tok in tokens[:8])
    conn: sqlite3.Connection | None = None
    try:
        conn = sqlite3.connect(str(db_path), timeout=2.0)
        rows = []
        if phrase_query:
            rows = conn.execute(
                "SELECT line_no, content FROM lines WHERE lines MATCH ? ORDER BY bm25(lines) LIMIT 80",
                (phrase_query,),
            ).fetchall()
        if not rows:
            rows = conn.execute(
                "SELECT line_no, content FROM lines WHERE lines MATCH ? ORDER BY bm25(lines) LIMIT 80",
                (and_query,),
            ).fetchall()
        if not rows and len(tokens) > 1:
            rows = conn.execute(
                "SELECT line_no, content FROM lines WHERE lines MATCH ? ORDER BY bm25(lines) LIMIT 80",
                (or_query,),
            ).fetchall()
        matches: list[str] = []
        used = 0
        for line_no, line in rows:
            entry = f"L{line_no}: {line}"
            if used + len(entry) + 1 > max_chars and matches:
                break
            matches.append(entry)
            used += len(entry) + 1
        return matches
    except sqlite3.Error:
        return None
    finally:
        if conn is not None:
            try:
                conn.close()
            except sqlite3.Error:
                pass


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

    fts_indexed = False
    try:
        spill_path.write_text(raw, encoding="utf-8")
        fts_indexed = _index_spill_fts5(spill_id, raw)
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
        "ftsIndexed": fts_indexed,
        "totalChars": total_chars,
        "totalLines": total_lines,
        "omittedChars": omitted_chars,
        "notice": (
            f"[ناتج أداة ضخم من {tool_name}: تم تفريغ النص الكامل ({total_chars:,} حرف / {total_lines:,} سطر) "
            f"وفهرسته للبحث السريع (FTS5) في {spill_id}. يمكنك البحث أو القراءة باستخدام "
            f"read_spilled_output(spill_id='{spill_id}', query=..., offset=...)]"
        ),
        "headPreview": head,
        "tailPreview": tail,
    }


def read_spilled_output(
    spill_id: str,
    *,
    offset: int = 0,
    length: int = 4_000,
    query: str | None = None,
) -> dict[str, Any]:
    """Read a safe slice or search matching lines inside a previously spilled tool output by ID."""
    clean_id = os.path.basename(str(spill_id or "").strip())
    if not clean_id.startswith("spill_") or not clean_id.replace("_", "").isalnum():
        return {"success": False, "error": "INVALID_SPILL_ID"}
    target = get_spill_dir() / f"{clean_id}.txt"
    if not target.exists():
        return {"success": False, "error": "SPILL_NOT_FOUND"}
    text = target.read_text(encoding="utf-8")
    safe_len = max(100, min(int(length or 4_000), 12_000))

    needle = (query or "").strip()
    if needle:
        fts_matches = _search_spill_fts5(clean_id, needle, safe_len)
        if fts_matches:
            return {
                "success": True,
                "spillId": clean_id,
                "query": needle,
                "searchEngine": "sqlite_fts5_bm25",
                "matchCount": len(fts_matches),
                "totalChars": len(text),
                "content": "\n".join(fts_matches),
            }

        needle_lower = needle.lower()
        matches: list[str] = []
        used = 0
        for idx, line in enumerate(text.splitlines(), start=1):
            if needle_lower in line.lower():
                entry = f"L{idx}: {line}"
                if used + len(entry) + 1 > safe_len and matches:
                    break
                matches.append(entry)
                used += len(entry) + 1
        return {
            "success": True,
            "spillId": clean_id,
            "query": needle,
            "searchEngine": "substring",
            "matchCount": len(matches),
            "totalChars": len(text),
            "content": "\n".join(matches),
        }

    safe_offset = max(0, min(int(offset or 0), len(text)))
    chunk = text[safe_offset : safe_offset + safe_len]
    return {
        "success": True,
        "spillId": clean_id,
        "offset": safe_offset,
        "nextOffset": safe_offset + len(chunk),
        "totalChars": len(text),
        "hasMore": safe_offset + len(chunk) < len(text),
        "content": chunk,
    }
