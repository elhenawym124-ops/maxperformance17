"""Read-only LLM tool for inspecting or searching oversized spilled tool outputs."""

from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.output_spill import read_spilled_output as _read_spilled_output
from src.tools.facts import ToolFacts


class ReadSpilledOutputInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    spill_id: str = Field(description="The spillId returned inside a spilled tool result (e.g. 'spill_a1b2c3d4e5f6')")
    query: str | None = Field(
        default=None,
        description="Optional case-insensitive substring to filter matching lines inside the spilled file",
    )
    offset: int = Field(
        default=0,
        ge=0,
        description="Character offset to start reading from when browsing sequentially without a query",
    )
    length: int = Field(
        default=4000,
        ge=200,
        le=12000,
        description="Maximum number of characters to return (200..12000)",
    )


async def read_spilled_output_handler(input_data: ReadSpilledOutputInput) -> dict[str, Any]:
    return _read_spilled_output(
        input_data.spill_id,
        offset=input_data.offset,
        length=input_data.length,
        query=input_data.query,
    )


read_spilled_output_tool = FunctionTool(
    name="read_spilled_output",
    description=(
        "Read a slice or search matching lines inside a large tool output that was spilled to disk "
        "(identified by spillId such as 'spill_...'). Use query to find specific SKUs, orders, or rows "
        "without loading the entire oversized payload."
    ),
    func=read_spilled_output_handler,
    input_model=ReadSpilledOutputInput,
    facts=ToolFacts("قراءة نتيجة طويلة", "read", basic=True),
)

__all_tools__ = [read_spilled_output_tool]
