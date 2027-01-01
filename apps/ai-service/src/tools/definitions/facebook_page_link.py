"""Read a Facebook page from its link (read-only)."""

from __future__ import annotations

from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


class FacebookPageReadLinkInput(BaseModel):
    url: str = Field(description="Facebook page link copied from the browser.")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def facebook_page_read_link(input_data: FacebookPageReadLinkInput) -> dict[str, Any]:
    """Read a Facebook page from the link a person copied from the browser."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    url = (input_data.url or "").strip()
    if not url:
        return {"success": False, "error": "url is required"}

    client = get_backend_client()
    try:
        res = await client._request(
            "GET",
            "/api/v1/facebook-ads/pages/by-link",
            params={"url": url, "companyId": company_id},
        )
        data = res.get("data") if isinstance(res, dict) else None
        return {"success": True, **(data if isinstance(data, dict) else {})}
    except Exception as exc:
        logger.error("facebook_page_read_link_failed", company_id=company_id, error=str(exc))
        return {
            "success": False,
            "error": str(exc),
            "message": f"تعذر قراءة صفحة فيسبوك من اللينك: {exc}",
        }


facebook_page_read_link_tool = FunctionTool(
    name="facebook_page_read_link",
    description=(
        "Read a Facebook page from the link a person copied from the browser: name, about, website, phone, "
        "category, followers and latest posts when the page is connected to the company. "
        "The number in a profile.php?id= link is NOT the Page ID, so never compare the two or say it is "
        "another page: this tool is what tells. On status UNKNOWN say you could not identify the page and "
        "give the returned message; never claim it is a different page or missing permissions."
    ),
    func=facebook_page_read_link,
    input_model=FacebookPageReadLinkInput,
    facts=ToolFacts("قراءة صفحة فيسبوك من اللينك", "read", only=("staff",)),
)

__all_tools__ = [facebook_page_read_link_tool]
