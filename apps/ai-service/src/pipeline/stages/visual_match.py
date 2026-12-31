"""Stage 0: Match product by image BEFORE LLM sees the message.
Uses hybrid search (image_embedding + text_embedding with RRF) for higher accuracy.
"""

from __future__ import annotations

from typing import Any

from src.pipeline.context import PipelineContext
from src.tools.vector_product_search import vector_product_search


def _build_candidates_block(results: list[dict[str, Any]]) -> str:
    lines = []
    for i, r in enumerate(results[:3], 1):
        score = float(r.get("score", 0))
        name = r.get("name", "منتج")
        price = r.get("price", "")
        img = r.get("image_url", "")
        if img:
            lines.append(f"{i}. ![{name}]({img}) — سعر {price} جنيه, تشابه {score:.0%}")
        else:
            lines.append(f"{i}. {name} (سعر {price} جنيه, تشابه {score:.0%})")
    return "\n".join(lines)


async def match_product_by_image(ctx: PipelineContext) -> PipelineContext:
    if not ctx.attachments:
        return ctx

    sources = _extract_image_sources(ctx.attachments)
    if not sources:
        return ctx

    try:
        import base64
        import httpx
        from src.config import get_settings

        maxp_base = (get_settings().maxp_api_url or "").rstrip("/")
        all_results: list[dict[str, Any]] = []

        for src in sources:
            img_bytes: bytes | None = None
            ct = src.get("mime_type") or "image/jpeg"
            if src.get("raw_bytes"):
                img_bytes = src["raw_bytes"]
            elif src.get("data_url"):
                header, _, b64_part = str(src["data_url"]).partition(",")
                if b64_part:
                    if ";" in header and header.lower().startswith("data:"):
                        ct = header[5:].split(";", 1)[0].strip() or ct
                    img_bytes = base64.b64decode(b64_part)
            elif src.get("base64_data"):
                img_bytes = base64.b64decode(str(src["base64_data"]))
            elif src.get("url"):
                img_url = str(src["url"]).strip()
                if img_url.startswith("/") and maxp_base:
                    img_url = f"{maxp_base}{img_url}"
                if not img_url.startswith(("http://", "https://")):
                    continue
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(img_url)
                    if resp.status_code != 200:
                        continue
                    img_bytes = resp.content
                    ct = resp.headers.get("content-type", ct)

            if not img_bytes:
                continue

            results = await vector_product_search(
                company_id=ctx.company_id,
                query=ctx.message or "",
                limit=5,
                image_bytes=img_bytes,
                mime_type=ct,
            )
            # Merge results from this image, keeping highest scores
            existing = {r.get("name", ""): r for r in all_results}
            for r in results:
                name = r.get("name", "")
                if name and float(r.get("score", 0)) > float(existing.get(name, {}).get("score", 0)):
                    existing[name] = r
            all_results = sorted(existing.values(), key=lambda x: -float(x.get("score", 0)))[:5]

        base = ctx.message or ""
        if all_results:
            candidates = _build_candidates_block(all_results)
            attached_candidates = _attach_candidate_images(ctx, all_results)
            visual_note = (
                "الصور المرفقة بعد صورة العميل هي صور المنتجات المرشحة أعلاه بالترتيب — قارنها بصرياً مع صورة العميل واختر الأنسب."
                if attached_candidates
                else "قارن صور المنتجات أعلاه مع صورة العميل واختر الأنسب."
            )
            ctx.message = f"""{base}

[🔍 تم البحث بالصورة — أقرب المنتجات المطابقة:
{candidates}

{visual_note}
- تطابق: أخبر العميل باسم المنتج وسعره واسأله عن رغبته في الشراء
- تطابق تقريبي: اشرح للعميل الفرق واسأله عن رأيه]
"""
        else:
            ctx.message = f"{base}\n\n[العميل أرسل صورة. استخدم أداة product_search للبحث عن منتجات مشابهة بناءً على وصف الصورة.]"

    except Exception:
        ctx.message = f"{ctx.message}\n\n[العميل أرسل صورة مع الرسالة.]"

    return ctx


def _parse_bool_flag(val: Any) -> bool | None:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes", "on"):
            return True
        if low in ("false", "0", "no", "off"):
            return False
    return None


def _visual_match_vision_enabled(ctx: PipelineContext) -> bool:
    agent = getattr(ctx, "agent", None)
    if agent is None:
        return True
    cfg = getattr(agent, "config", None)
    nested = getattr(cfg, "config", None) if cfg is not None and not isinstance(cfg, dict) else cfg
    mp = (getattr(agent, "policies", None) or {}).get("model_policy") or getattr(agent, "model_policy", None) or {}
    for src in (nested, mp):
        if isinstance(src, dict):
            for key in ("visual_match_vision", "visualMatchVision"):
                if key in src and src[key] is not None:
                    parsed = _parse_bool_flag(src[key])
                    if parsed is not None:
                        return parsed
    return True


def _attach_candidate_images(ctx: PipelineContext, results: list[dict[str, Any]]) -> int:
    """Attach top candidate product images so native-vision models (e.g. DeepSeek V4.1 Flash)
    visually compare the customer's photo against catalog photos side-by-side."""
    from src.llm.model_capabilities import supports_vision

    if not _visual_match_vision_enabled(ctx):
        return 0
    agent_model = getattr(getattr(ctx, "agent", None), "model", None) or "deepseek-flash"
    agent_provider = getattr(getattr(getattr(ctx, "agent", None), "config", None), "provider", None)
    if not supports_vision(agent_model, agent_provider):
        return 0

    existing_urls = {
        str(a.get("url") or a.get("persisted_url") or "").strip()
        for a in (ctx.attachments or [])
        if isinstance(a, dict)
    }
    added = 0
    for r in results[:3]:
        img = str(r.get("image_url") or "").strip()
        if not img or not img.startswith(("http://", "https://")) or img in existing_urls:
            continue
        ctx.attachments.append(
            {
                "type": "image",
                "url": img,
                "persisted_url": img,
                "detail": "low",
                "visual_match_candidate": True,
                "label": str(r.get("name") or ""),
            }
        )
        existing_urls.add(img)
        added += 1
    return added


def _extract_image_sources(attachments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sources: list[dict[str, Any]] = []
    for a in attachments or []:
        if not isinstance(a, dict) or a.get("visual_match_candidate"):
            continue
        kind = str(a.get("type") or a.get("kind") or "").strip().lower()
        mime = str(a.get("mime_type") or a.get("mimeType") or "").strip().lower()
        if kind not in ("image", "photo", "picture") and not mime.startswith("image/"):
            continue
        url = str(a.get("persisted_url") or a.get("url") or "").strip()
        data_url = str(a.get("data_url") or a.get("dataUrl") or "").strip()
        b64 = str(a.get("base64_data") or a.get("base64Data") or "").strip()
        if url or data_url.startswith("data:image/") or b64:
            sources.append({
                "url": url,
                "data_url": data_url if data_url.startswith("data:image/") else "",
                "base64_data": b64,
                "mime_type": mime or "image/jpeg",
            })
    return sources


def _all_image_urls(attachments: list[dict[str, Any]]) -> list[str]:
    urls = []
    for a in attachments or []:
        if a.get("visual_match_candidate"):
            continue
        if a.get("type") in ("image", "photo"):
            url = a.get("persisted_url") or a.get("url", "")
            if url:
                urls.append(url)
    return urls
