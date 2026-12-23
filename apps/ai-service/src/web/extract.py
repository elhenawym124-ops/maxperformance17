"""HTML → readable Markdown extraction shared by every web consumer.

Optional `trafilatura` wins when installed (F1 0.926 vs 0.69 for naive tag
stripping, see its 2026 benchmark); the stdlib path below is the always-available
fallback and preserves headings/lists/line breaks.
"""

from __future__ import annotations

import html as html_lib
import json
import re
from typing import Any

import structlog

logger = structlog.get_logger(__name__)

MIN_READABLE_CHARS = 400
MAX_FETCH_CHARS = 7000


def strip_noise_blocks(raw_html: str) -> str:
    return re.sub(
        r"<(script|style|svg|nav|footer|header|aside|form|noscript|iframe|template)[^>]*>.*?</\1>",
        " ",
        raw_html,
        flags=re.DOTALL | re.IGNORECASE,
    )


def pick_main_html(raw_html: str) -> str:
    """Prefer <article>/<main> when it carries the bulk of the text (kills menus)."""
    best = ""
    for match in re.finditer(
        r"<(article|main)\b[^>]*>(.*?)</\1>", raw_html, flags=re.DOTALL | re.IGNORECASE
    ):
        block = match.group(2)
        if len(block) > len(best):
            best = block
    return best or raw_html


_STRUCK_OPEN_RE = re.compile(
    r"""<(?:(del|s|strike)\b[^<>]*|(\w+)\b[^<>]*(?:["'\s]|text-decoration(?:-line)?:)line-through\b[^<>]*)>""",
    re.IGNORECASE,
)


def mark_struck_prices(raw_html: str) -> str:
    """Say in the text that a price is crossed out; plain text would show it as a current one."""
    out: list[str] = []
    pos = 0
    while match := _STRUCK_OPEN_RE.search(raw_html, pos):
        tag = match.group(1) or match.group(2)
        depth, end = 1, match.end()
        for other in re.finditer(rf"<(/?){tag}\b[^<>]*>", raw_html[match.end() : match.end() + 2000], re.IGNORECASE):
            depth += -1 if other.group(1) else 1
            if depth == 0:
                end = match.end() + other.start()
                break
        inner = raw_html[match.end() : end]
        out.append(raw_html[pos : match.end()])
        out.append(f"[مشطوب: {inner}]" if re.search(r"\d", re.sub(r"<[^>]+>", "", inner)) else inner)
        pos = end
    return "".join(out) + raw_html[pos:]


def html_to_markdown_text(raw_html: str) -> str:
    """Structure-preserving stdlib extractor (headings, lists, paragraphs)."""
    text = mark_struck_prices(strip_noise_blocks(pick_main_html(raw_html)))
    text = re.sub(
        r"<h([1-6])[^>]*>(.*?)</h\1>",
        lambda m: "\n" + "#" * int(m.group(1)) + " " + m.group(2) + "\n",
        text,
        flags=re.DOTALL | re.IGNORECASE,
    )
    text = re.sub(r"<li[^>]*>", "\n- ", text, flags=re.IGNORECASE)
    text = re.sub(
        r"<(p|div|section|br|tr|blockquote|table|ul|ol)[^>]*>", "\n", text, flags=re.IGNORECASE
    )
    text = re.sub(r"<[^>]+>", " ", text)
    text = html_lib.unescape(text)
    text = re.sub(r"[ \t\xa0]+", " ", text)
    text = re.sub(r"\n[ ]+", "\n", text)

    kept: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped in {"", "-", "#", "|", "*"} or re.fullmatch(r"#+", stripped):
            kept.append("")
            continue
        kept.append(stripped)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()


def extract_meta(raw_html: str) -> dict[str, Any]:
    """OpenGraph/description/canonical + JSON-LD @types (Product/FAQPage = gold)."""

    def _first(pattern: str) -> str | None:
        match = re.search(pattern, raw_html, flags=re.IGNORECASE | re.DOTALL)
        return html_lib.unescape(match.group(1).strip()) if match else None

    meta: dict[str, Any] = {
        "description": _first(r'<meta[^>]+name=["\']description["\'][^>]+content=["\'](.*?)["\']')
        or _first(r'<meta[^>]+property=["\']og:description["\'][^>]+content=["\'](.*?)["\']'),
        "site_name": _first(r'<meta[^>]+property=["\']og:site_name["\'][^>]+content=["\'](.*?)["\']'),
        "canonical": _first(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\'](.*?)["\']'),
    }

    jsonld_types: list[str] = []
    for block in re.findall(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        raw_html,
        flags=re.DOTALL | re.IGNORECASE,
    ):
        try:
            data = json.loads(block.strip())
        except (json.JSONDecodeError, ValueError):
            continue
        for item in data if isinstance(data, list) else [data]:
            if isinstance(item, dict) and item.get("@type"):
                value = item["@type"]
                jsonld_types.extend(str(t) for t in (value if isinstance(value, list) else [value]))
    if jsonld_types:
        meta["jsonld_types"] = jsonld_types[:10]

    return {k: v for k, v in meta.items() if v}


def extract_readable(raw_html: str, url: str) -> tuple[str, str]:
    """Return (content, extractor). Optional trafilatura wins when installed."""
    try:  # optional dependency — the stdlib fallback below always works
        import trafilatura  # type: ignore[import-not-found]
    except ImportError:
        trafilatura = None  # type: ignore[assignment]

    if trafilatura is not None:
        try:
            markdown = trafilatura.extract(
                raw_html,
                url=url,
                output_format="markdown",
                include_comments=False,
                include_tables=True,
                favor_recall=True,
            )
            if markdown and len(markdown.strip()) >= MIN_READABLE_CHARS:
                return markdown.strip(), "trafilatura"
        except Exception as exc:  # pragma: no cover - extractor is best-effort
            logger.warning("web.trafilatura_failed", url=url, error=str(exc)[:120])

    return html_to_markdown_text(raw_html), "stdlib"


def clean_reader_output(markdown: str) -> str:
    """Drop the reader gateway's own header block (Title/URL Source/Published Time…)."""
    keep: list[str] = []
    for line in markdown.splitlines():
        head = line.strip().lower()
        if head.startswith(("title:", "url source:", "published time:", "warning:", "markdown content:")):
            continue
        keep.append(line)
    return "\n".join(keep).strip()


_UNTRUSTED_OPEN = '<untrusted_web_content url="{url}">'
_UNTRUSTED_CLOSE = "</untrusted_web_content>"


def wrap_untrusted(url: str, text: str) -> str:
    return f"{_UNTRUSTED_OPEN.format(url=url)}\n{text}\n{_UNTRUSTED_CLOSE}"


def build_fetch_payload(
    doc: dict[str, Any], max_chars: int, latency_ms: int, cached: bool = False
) -> dict[str, Any]:
    """Cap a (cached) document to this caller's budget and shape the tool result."""
    full = str(doc.get("content") or "")
    capped = full[:max_chars]
    url = str(doc.get("url") or "")
    return {
        "success": True,
        "url": url,
        "title": doc.get("title", ""),
        "content": wrap_untrusted(url, capped),
        "untrusted": True,
        "extractor": doc.get("extractor", "stdlib"),
        "render": doc.get("render", "static"),
        "cached": cached,
        "truncated": len(full) > len(capped),
        "length": len(capped),
        "source_length": len(full),
        "word_count": len(capped.split()),
        "meta": doc.get("meta") or {},
        "latency_ms": latency_ms,
    }
