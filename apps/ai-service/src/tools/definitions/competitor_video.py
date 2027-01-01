"""Competitor video transcript, spoken-hook extractor, and Voice-of-Customer pain-point miner.

Inspired by Agent-Reach (`youtube.py` + `transcribe.py`):
- Extracts YouTube timedtext captions natively with zero YouTube Data API quota (and optional
  `yt-dlp` + Whisper transcription fallback when enabled in the deployment).
- Pulls the opening ~15-second spoken Hook, spoken prices/offers (EGP/SAR/AED/USD/خصم/عرض)
  that are often omitted from written captions, and clusters customer pain points for battlecards.
"""

from __future__ import annotations

import asyncio
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.facts import ToolFacts
from src.web.safety import BOT_USER_AGENT, FetchBlockedError, check_url

_YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_CAPTION_TRACKS_RE = re.compile(r'"captionTracks"\s*:\s*(\[.*?\])', re.DOTALL)
_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)

_OFFER_SIGNAL_RE = re.compile(
    r"(?:"
    r"(?:\d{1,3}(?:,\d{3})+|\d{2,6})\s*(?:جنيه|ج\.م|ريال|درهم|دولار|EGP|SAR|AED|USD|\$)"
    r"|خصم\s*\d{1,2}\s*%"
    r"|شحن\s+مجاني|توصيل\s+مجاني|ضمان\s+\S+|كاش\s*باك|عرض\s+\S+|باقة\s+\S+"
    r"|\b\d{1,2}%\s*off\b|\bfree\s+shipping\b"
    r")",
    re.IGNORECASE,
)

_PAIN_POINT_CLUSTERS: tuple[tuple[str, str, re.Pattern[str]], ...] = (
    (
        "shipping_delay",
        "تأخير الشحن أو مشاكل التوصيل",
        re.compile(r"تأخير|اتأخر|تأخر|شحن|توصيل|مندوب|بوسطة|شحنة|لم يصل|وصل متأخر|late delivery|delayed|shipping", re.I),
    ),
    (
        "quality_material",
        "شكاوى الخامة أو الجودة مقارنة بالصور",
        re.compile(r"خامة|خامه|جودة|رديء|رديئة|مش زي الصورة|غير الصورة|اتقطع|مقطوع|بلاستيك|خفيف|poor quality|cheap|damaged", re.I),
    ),
    (
        "sizing_fit",
        "مشاكل المقاسات والتلبيس",
        re.compile(r"مقاس|مقاسات|ضيق|واسع|صغير|كبير|التلبيس|تلبيس|size|sizing|too small|too big|tight", re.I),
    ),
    (
        "customer_service",
        "ضعف خدمة العملاء أو صعوبة الاستبدال والاسترجاع",
        re.compile(r"مبيردوش|مش بيردوا|خدمة عملاء|رد بطيء|استبدال|استرجاع|رفضوا|بلوك|نصب|customer service|no reply|refund|return", re.I),
    ),
    (
        "pricing_value",
        "ارتفاع السعر مقارنة بالقيمة",
        re.compile(r"غالي|غالية|سعر مبالغ|أسعار عالية|مكلف|أوفر|overpriced|expensive|too much", re.I),
    ),
)

_MAX_TRANSCRIPT_CHARS = 12_000
_WHISPER_SIZE_CAP = 24 * 1024 * 1024


def extract_youtube_video_id(target: str) -> str | None:
    """Return the 11-char YouTube video ID from a URL or raw ID, else None."""
    raw = (target or "").strip()
    if not raw:
        return None
    if _YOUTUBE_ID_RE.match(raw):
        return raw
    candidate = raw if "://" in raw else f"https://{raw}"
    parsed = urlparse(candidate)
    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host == "youtu.be":
        vid = parsed.path.strip("/").split("/")[0]
        return vid if _YOUTUBE_ID_RE.match(vid) else None
    if host in {"youtube.com", "m.youtube.com", "music.youtube.com"}:
        if parsed.path == "/watch":
            vid = (parse_qs(parsed.query).get("v") or [""])[0]
            return vid if _YOUTUBE_ID_RE.match(vid) else None
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) >= 2 and parts[0] in {"shorts", "embed", "live", "v"}:
            return parts[1] if _YOUTUBE_ID_RE.match(parts[1]) else None
    return None


def parse_timedtext_xml(xml_body: str) -> list[dict[str, Any]]:
    """Parse YouTube timedtext XML (`<text start=... dur=...>` or `<p t=... d=...>`) into segments."""
    segments: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_body)
    except ET.ParseError:
        return segments

    for node in root.iter():
        tag = node.tag.split("}")[-1]
        if tag == "text":
            raw_text = "".join(node.itertext())
            clean = " ".join(html.unescape(raw_text).split()).strip()
            if not clean:
                continue
            try:
                start = float(node.attrib.get("start") or 0.0)
            except ValueError:
                start = 0.0
            segments.append({"startSec": round(start, 1), "text": clean})
        elif tag == "p":
            raw_text = "".join(node.itertext())
            clean = " ".join(html.unescape(raw_text).split()).strip()
            if not clean:
                continue
            try:
                start = float(node.attrib.get("t") or 0.0) / 1000.0
            except ValueError:
                start = 0.0
            segments.append({"startSec": round(start, 1), "text": clean})
    return segments


def _select_caption_track(tracks: list[dict[str, Any]], preferred_langs: tuple[str, ...]) -> dict[str, Any] | None:
    if not tracks:
        return None
    for lang in preferred_langs:
        # Prefer human-written captions over auto-generated (`kind == 'asr'`) for the same language.
        for kind_filter in (False, True):
            for track in tracks:
                code = str(track.get("languageCode") or "").lower()
                is_asr = str(track.get("kind") or "").lower() == "asr"
                if (code == lang or code.startswith(f"{lang}-")) and is_asr == kind_filter and track.get("baseUrl"):
                    return track
    for track in tracks:
        if track.get("baseUrl"):
            return track
    return None


def analyze_spoken_transcript(
    segments: list[dict[str, Any]] | None = None,
    plain_text: str = "",
) -> dict[str, Any]:
    """Extract opening ~15s spoken hook and spoken price/offer signals from a video transcript."""
    segs = segments or []
    full_text = plain_text.strip() if plain_text else " ".join(s.get("text", "") for s in segs).strip()

    hook_parts = [s["text"] for s in segs if float(s.get("startSec") or 0.0) <= 15.0 and s.get("text")]
    opening_hook = " ".join(hook_parts).strip() if hook_parts else full_text[:280].strip()
    if len(opening_hook) > 360:
        opening_hook = opening_hook[:357].rstrip() + "…"

    offers: list[str] = []
    seen: set[str] = set()
    for match in _OFFER_SIGNAL_RE.finditer(full_text):
        token = " ".join(match.group(0).split()).strip()
        key = token.casefold()
        if token and key not in seen:
            seen.add(key)
            offers.append(token)
            if len(offers) >= 12:
                break

    return {
        "openingHook": opening_hook,
        "spokenOffers": offers,
        "transcript": full_text[:_MAX_TRANSCRIPT_CHARS],
        "truncated": len(full_text) > _MAX_TRANSCRIPT_CHARS,
        "totalChars": len(full_text),
    }


def extract_competitor_pain_points(texts: list[str], *, max_examples: int = 3) -> list[dict[str, Any]]:
    """Cluster recurring customer complaints from competitor reviews/comments into battlecard points."""
    cleaned = [" ".join(str(t or "").split()).strip() for t in (texts or []) if str(t or "").strip()]
    if not cleaned:
        return []

    results: list[dict[str, Any]] = []
    for key, label, pattern in _PAIN_POINT_CLUSTERS:
        hits = [t for t in cleaned if pattern.search(t)]
        if hits:
            results.append(
                {
                    "category": key,
                    "label": label,
                    "mentions": len(hits),
                    "examples": [h[:180] for h in hits[:max_examples]],
                }
            )
    results.sort(key=lambda item: item["mentions"], reverse=True)
    return results


def _fetch_youtube_captions_sync(video_id: str, preferred_langs: tuple[str, ...]) -> dict[str, Any]:
    watch_url = f"https://www.youtube.com/watch?v={video_id}&hl=ar"
    req = urllib.request.Request(
        watch_url,
        headers={
            "User-Agent": BOT_USER_AGENT,
            "Accept-Language": "ar,en;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=12.0) as resp:
        page_html = resp.read(2 * 1024 * 1024).decode("utf-8", errors="ignore")

    title_m = _TITLE_RE.search(page_html)
    title = html.unescape(title_m.group(1)).replace(" - YouTube", "").strip() if title_m else f"YouTube {video_id}"

    match = _CAPTION_TRACKS_RE.search(page_html)
    if not match:
        return {"found": False, "title": title, "reason": "NO_CAPTION_TRACKS"}

    try:
        tracks = json.loads(match.group(1))
    except json.JSONDecodeError:
        return {"found": False, "title": title, "reason": "MALFORMED_CAPTION_TRACKS"}

    chosen = _select_caption_track(tracks if isinstance(tracks, list) else [], preferred_langs)
    if not chosen:
        return {"found": False, "title": title, "reason": "NO_MATCHING_CAPTION_TRACK"}

    caption_url = str(chosen["baseUrl"]).replace("\\u0026", "&")
    cap_req = urllib.request.Request(caption_url, headers={"User-Agent": BOT_USER_AGENT})
    with urllib.request.urlopen(cap_req, timeout=12.0) as cap_resp:
        xml_body = cap_resp.read(2 * 1024 * 1024).decode("utf-8", errors="ignore")

    segments = parse_timedtext_xml(xml_body)
    if not segments:
        return {"found": False, "title": title, "reason": "EMPTY_CAPTION_BODY"}

    return {
        "found": True,
        "title": title,
        "language": chosen.get("languageCode") or "",
        "autoGenerated": str(chosen.get("kind") or "").lower() == "asr",
        "source": "youtube_timedtext",
        "segments": segments,
    }


def _whisper_fallback_sync(url: str) -> dict[str, Any]:
    """Optional yt-dlp + Whisper API fallback when captions are unavailable and keys exist."""
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not groq_key and not openai_key:
        return {"found": False, "reason": "NO_WHISPER_API_KEY"}
    ytdlp = shutil.which("yt-dlp")
    if not ytdlp:
        return {"found": False, "reason": "YTDLP_NOT_INSTALLED"}

    endpoint = (
        "https://api.groq.com/openai/v1/audio/transcriptions"
        if groq_key
        else "https://api.openai.com/v1/audio/transcriptions"
    )
    model = "whisper-large-v3" if groq_key else "whisper-1"
    api_key = groq_key or openai_key

    with tempfile.TemporaryDirectory(prefix="maxp_vid_") as tmpdir:
        out_tmpl = str(Path(tmpdir) / "audio.%(ext)s")
        cmd = [
            ytdlp,
            "--no-warnings",
            "--no-playlist",
            "--max-filesize",
            "24M",
            "-f",
            "bestaudio[ext=m4a]/bestaudio/worst",
            "-o",
            out_tmpl,
            url,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if proc.returncode != 0:
            return {"found": False, "reason": f"YTDLP_FAILED: {(proc.stderr or '')[:160]}"}
        files = [p for p in Path(tmpdir).iterdir() if p.is_file() and p.stat().st_size <= _WHISPER_SIZE_CAP]
        if not files:
            return {"found": False, "reason": "AUDIO_TOO_LARGE_OR_MISSING"}

        import httpx

        audio_path = files[0]
        with audio_path.open("rb") as fh:
            resp = httpx.post(
                endpoint,
                headers={"Authorization": f"Bearer {api_key}"},
                data={"model": model, "response_format": "text"},
                files={"file": (audio_path.name, fh, "application/octet-stream")},
                timeout=90.0,
            )
        if resp.status_code >= 400:
            return {"found": False, "reason": f"WHISPER_HTTP_{resp.status_code}"}
        text = resp.text.strip()
        if not text:
            return {"found": False, "reason": "WHISPER_EMPTY"}
        return {"found": True, "source": "whisper_audio", "plainText": text}


class CompetitorTranscribeVideoInput(BaseModel):
    url: str = Field(
        min_length=4,
        description="Public YouTube video URL (or 11-char ID) or public competitor ad/reel video URL to transcribe.",
    )
    preferred_languages: list[str] = Field(
        default_factory=lambda: ["ar", "en"],
        description="Ordered caption language preference (default: ['ar', 'en']).",
    )
    allow_audio_fallback: bool = Field(
        default=True,
        description="If captions are missing and Whisper/yt-dlp are configured, fall back to audio transcription.",
    )


async def competitor_transcribe_video_handler(input_data: CompetitorTranscribeVideoInput) -> dict[str, Any]:
    """Extract spoken transcript, opening 15s Hook, and spoken prices/offers from a competitor video."""
    raw = (input_data.url or "").strip()
    video_id = extract_youtube_video_id(raw)
    target_url = f"https://www.youtube.com/watch?v={video_id}" if video_id else raw

    try:
        check_url(target_url)
    except FetchBlockedError as exc:
        return {
            "success": False,
            "error": exc.code,
            "message": f"رابط الفيديو غير مسموح به أمنيًا: {exc.message}",
        }

    langs = tuple(str(x).strip().lower() for x in (input_data.preferred_languages or ["ar", "en"]) if str(x).strip()) or ("ar", "en")

    caption_res: dict[str, Any] = {"found": False, "title": "", "reason": "NON_YOUTUBE"}
    if video_id:
        try:
            caption_res = await asyncio.to_thread(_fetch_youtube_captions_sync, video_id, langs)
        except Exception as exc:
            caption_res = {"found": False, "title": f"YouTube {video_id}", "reason": str(exc)[:160]}

    if caption_res.get("found"):
        analysis = analyze_spoken_transcript(segments=caption_res.get("segments"))
        return {
            "success": True,
            "url": target_url,
            "videoId": video_id,
            "title": caption_res.get("title") or "",
            "language": caption_res.get("language") or "",
            "autoGenerated": bool(caption_res.get("autoGenerated")),
            "source": caption_res.get("source"),
            "untrusted": True,
            **analysis,
        }

    if input_data.allow_audio_fallback:
        try:
            whisper_res = await asyncio.to_thread(_whisper_fallback_sync, target_url)
        except Exception as exc:
            whisper_res = {"found": False, "reason": str(exc)[:160]}
        if whisper_res.get("found"):
            analysis = analyze_spoken_transcript(plain_text=whisper_res.get("plainText", ""))
            return {
                "success": True,
                "url": target_url,
                "videoId": video_id,
                "title": caption_res.get("title") or "",
                "source": whisper_res.get("source"),
                "untrusted": True,
                **analysis,
            }

    return {
        "success": False,
        "url": target_url,
        "videoId": video_id,
        "title": caption_res.get("title") or "",
        "error": caption_res.get("reason") or "TRANSCRIPT_UNAVAILABLE",
        "message": (
            "لم تتوفر ترجمة نصية لهذا الفيديو حاليًا. لا تخمّن محتوى الفيديو؛ "
            "يمكنك مراجعة الوصف والتعليقات عبر competitor_youtube_analyze أو تشغيل الفيديو في المتصفح المدمج."
        ),
    }


competitor_transcribe_video_tool = FunctionTool(
    name="competitor_transcribe_video",
    description=(
        "Extract the spoken transcript, opening 15-second Hook, and spoken prices/offers from a competitor's "
        "YouTube video or public ad/reel video without consuming YouTube Data API quota."
    ),
    func=competitor_transcribe_video_handler,
    input_model=CompetitorTranscribeVideoInput,
    facts=ToolFacts("تفريغ نص فيديو منافس", "light"),
)

__all_tools__ = [competitor_transcribe_video_tool]
