from __future__ import annotations

from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.config import get_settings
from src.tools.backend_client import BackendAPIError, get_backend_client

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
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def generate_social_image(input_data: GenerateSocialImageInput) -> dict[str, Any]:
    """Make the image through the backend, the one place that knows the company's plan and daily limit."""
    if input_data.model and input_data.model not in ALLOWED_MODELS:
        return {"status": "error", "message": f"Unsupported model. Choose from: {', '.join(ALLOWED_MODELS)}"}
    if not input_data.company_id:
        return {"status": "error", "message": "company_id is required"}
    try:
        answer = await get_backend_client().generate_image(
            input_data.company_id,
            prompt=input_data.prompt,
            model=input_data.model,
            aspectRatio=input_data.aspect_ratio,
            style=input_data.style,
            negativePrompt=input_data.negative_prompt,
        )
    except BackendAPIError as exc:
        # 403: images are off for this company. 429: today's limit is used up.
        logger.warning("image_generation_refused", company=input_data.company_id, status=exc.status_code)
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
        "aspect_ratio": input_data.aspect_ratio,
        "style": input_data.style,
    }


generate_social_image_tool = FunctionTool(
    name="generate_social_image",
    description=(
        "Generate a social media image using AI. "
        "Ask the user for a detailed prompt describing what they want. "
        "Offer to choose model, aspect ratio, and style if they're unsure. "
        "The image is attached to your reply by itself: ask if they want adjustments."
    ),
    func=generate_social_image,
    input_model=GenerateSocialImageInput,
)

__all_tools__ = [generate_social_image_tool]
