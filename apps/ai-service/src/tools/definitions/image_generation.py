from __future__ import annotations

from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.config import get_settings
from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

ALLOWED_MODELS = [
    "google/gemini-3.1-flash-image",
    "google/gemini-3.1-flash-lite-image",
    "google/gemini-3-pro-image",
    "openai/gpt-image-2",
    "openai/gpt-image-1-mini",
    "openai/gpt-5.4-image-2",
    "x-ai/grok-imagine-image-quality",
]

ASPECT_RATIOS = ("1:1", "16:9", "9:16", "4:3", "3:4", "3:2")


class GenerateSocialImageInput(BaseModel):
    prompt: str = Field(description="Detailed description of the image to generate")
    model: str | None = Field(default=None, description=f"Leave empty to use the company's own quality plan. Options: {', '.join(ALLOWED_MODELS)}")
    aspect_ratio: str = Field(default="1:1", description=f"Aspect ratio. Options: {', '.join(ASPECT_RATIOS)}")
    style: str | None = Field(default=None, description="Visual style (photorealistic, cinematic, illustration, vector, minimalist, vibrant, dark moody, vintage)")
    negative_prompt: str | None = Field(default=None, description="Things to exclude from the image")
    source_image_url: str | None = Field(default=None, description="Optional product or source image URL (/uploads/..., https://..., or data:image/...) to preserve or edit")
    reference_image_url: str | None = Field(default=None, description="Optional style reference image URL (/uploads/..., https://..., or data:image/...)")
    edit_mode: bool = Field(default=False, description="Set True when editing an existing creative/product image (e.g. removing an external brand logo, watermark, or changing background)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class EditSocialImageInput(BaseModel):
    source_image_url: str = Field(description="Source product or ad creative image URL to edit (/uploads/..., https://..., or data:image/...)")
    edit_instructions: str = Field(description="Exact edit instructions, e.g. 'Remove the Nike logo on the side of the shoe cleanly while preserving the exact shoe shape, texture, and lighting' or 'Replace background with clean studio white'")
    aspect_ratio: str = Field(default="1:1", description=f"Output aspect ratio. Options: {', '.join(ASPECT_RATIOS)}")
    model: str | None = Field(default=None, description=f"Leave empty to use the company's own quality plan. Options: {', '.join(ALLOWED_MODELS)}")
    negative_prompt: str | None = Field(default=None, description="Things to exclude from the edited image")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _run_image_generation(
    company_id: str | None,
    *,
    prompt: str,
    model: str | None = None,
    aspect_ratio: str = "1:1",
    style: str | None = None,
    negative_prompt: str | None = None,
    source_image_url: str | None = None,
    reference_image_url: str | None = None,
    edit_mode: bool = False,
) -> dict[str, Any]:
    if model and model not in ALLOWED_MODELS:
        return {"status": "error", "message": f"Unsupported model. Choose from: {', '.join(ALLOWED_MODELS)}"}
    if not company_id:
        return {"status": "error", "message": "company_id is required"}
    extra_kwargs: dict[str, Any] = {}
    if source_image_url:
        extra_kwargs["productImage"] = source_image_url
    if reference_image_url:
        extra_kwargs["referenceImage"] = reference_image_url
    if edit_mode:
        extra_kwargs["editMode"] = True
    try:
        answer = await get_backend_client().generate_image(
            company_id,
            prompt=prompt,
            model=model,
            aspectRatio=aspect_ratio,
            style=style,
            negativePrompt=negative_prompt,
            **extra_kwargs,
        )
    except BackendAPIError as exc:
        # 403: images are off for this company. 429: today's limit is used up.
        logger.warning("image_generation_refused", company=company_id, status=exc.status_code)
        return {"status": "error", "message": str(exc)}

    data = answer.get("data") or {}
    url = str(data.get("imageUrl") or "")
    if not url:
        return {"status": "error", "message": "The model returned no image. Try a clearer description."}
    if url.startswith("/"):
        url = f"{get_settings().maxp_api_url.rstrip('/')}{url}"
    return {
        "status": "success",
        "image_url": url,
        "attachments": [{"type": "image", "url": url}],
        "model": data.get("model"),
        "aspect_ratio": aspect_ratio,
        "style": style,
    }


async def generate_social_image(input_data: GenerateSocialImageInput) -> dict[str, Any]:
    """Make or edit an image through the backend, the one place that knows the company's plan and daily limit."""
    return await _run_image_generation(
        input_data.company_id,
        prompt=input_data.prompt,
        model=input_data.model,
        aspect_ratio=input_data.aspect_ratio,
        style=input_data.style,
        negative_prompt=input_data.negative_prompt,
        source_image_url=input_data.source_image_url,
        reference_image_url=input_data.reference_image_url,
        edit_mode=input_data.edit_mode,
    )


async def edit_social_image(input_data: EditSocialImageInput) -> dict[str, Any]:
    """Edit an existing product photo or ad creative (e.g. remove logos/watermarks, retouch, change background)."""
    if not (input_data.source_image_url or "").strip():
        return {"status": "error", "message": "source_image_url is required"}
    if not (input_data.edit_instructions or "").strip():
        return {"status": "error", "message": "edit_instructions is required"}
    return await _run_image_generation(
        input_data.company_id,
        prompt=input_data.edit_instructions,
        model=input_data.model,
        aspect_ratio=input_data.aspect_ratio,
        negative_prompt=input_data.negative_prompt,
        source_image_url=input_data.source_image_url.strip(),
        edit_mode=True,
    )


generate_social_image_tool = FunctionTool(
    name="generate_social_image",
    description=(
        "Generate a social media or ad creative image using AI (optionally conditioned on source_image_url / reference_image_url or with edit_mode=True). "
        "The image is attached to your reply by itself and returned as image_url for use in ad drafts or product updates."
    ),
    func=generate_social_image,
    input_model=GenerateSocialImageInput,
    facts=ToolFacts("إنشاء صورة", "light"),
)

edit_social_image_tool = FunctionTool(
    name="edit_social_image",
    description=(
        "Edit an existing product photo or ad creative image (e.g., remove third-party brand logos/watermarks, clean or replace background, adjust lighting/text) while keeping the product intact. "
        "Accepts /uploads/... chat image paths, https://... URLs, or data:image/... URLs, and returns the edited image_url ready for facebook_ad_create_full_draft or product_update."
    ),
    func=edit_social_image,
    input_model=EditSocialImageInput,
    facts=ToolFacts("تعديل صورة أو كرياتيف", "light"),
)

__all_tools__ = [generate_social_image_tool, edit_social_image_tool]
