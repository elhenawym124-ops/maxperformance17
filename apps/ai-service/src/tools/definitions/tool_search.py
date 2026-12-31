"""Dynamic Tool Search (2026 Deferred Tool Discovery).

Allows heavy agents (Store Manager, Executive Assistant, Manager CEO) to search
authorized capabilities by Arabic or English keywords without stuffing 80+
verbose schemas into Turn 1 context.
"""
from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field


class SearchToolsInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    query: str = Field(..., min_length=1, description="Keyword or capability description in Arabic or English (e.g. 'shipping', 'خصم', 'inventory', 'ads')")
    limit: int = Field(default=8, ge=1, le=20, description="Maximum number of matching tools to return")


async def search_tools(input_data: SearchToolsInput) -> dict[str, Any]:
    """Search registered tools by keyword and return concise names, descriptions, and required params."""
    from src.skills.registry import get_skill_registry

    q = (input_data.query or "").strip().lower()
    terms = [t for t in q.split() if len(t) >= 2]
    registry = get_skill_registry()
    all_tools = registry.get_all_tools()

    scored: list[tuple[int, dict[str, Any]]] = []
    for tool in all_tools:
        name = str(getattr(tool, "name", "") or "")
        if not name or name == "search_tools":
            continue
        desc = str(getattr(tool, "description", "") or "")
        haystack = f"{name.lower()} {desc.lower()}"
        score = 0
        if q in name.lower():
            score += 5
        if q in desc.lower():
            score += 3
        for term in terms:
            if term in name.lower():
                score += 2
            elif term in haystack:
                score += 1
        if score <= 0:
            continue

        schema = {}
        im = getattr(tool, "input_model", None)
        if im is not None and hasattr(im, "model_json_schema"):
            try:
                raw_schema = im.model_json_schema()
                props = raw_schema.get("properties", {})
                schema = {
                    "required": raw_schema.get("required", []),
                    "params": [k for k in props.keys() if k != "company_id"],
                }
            except Exception:
                schema = {}

        scored.append((
            score,
            {
                "name": name,
                "description": desc[:180],
                "approval_mode": getattr(tool, "approval_mode", "never_require"),
                **schema,
            },
        ))

    scored.sort(key=lambda item: (-item[0], item[1]["name"]))
    matches = [item[1] for item in scored[: input_data.limit]]
    return {
        "success": True,
        "query": input_data.query,
        "count": len(matches),
        "tools": matches,
    }


search_tools_tool = FunctionTool(
    name="search_tools",
    description="Search available platform tools by keyword (Arabic or English) to discover exact tool names and required parameters before calling them.",
    func=search_tools,
    input_model=SearchToolsInput,
    approval_mode="never_require",
)

TOOLS = [search_tools_tool]

__all_tools__ = [search_tools_tool]
