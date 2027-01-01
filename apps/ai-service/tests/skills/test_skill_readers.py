"""load_skill and read_skill_resource, run the way a chat runs them."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _compact_for_llm, _execute_one_tool
from src.skills.integration import _SKILLS_ROOT, SKILL_TOOLS
from src.skills.scope import skill_scope
from src.tools.registry import get_all_tools, get_skill_registry


async def _run(name, **arguments):
    agent = SimpleNamespace(
        id="a", name="n", role="CHANNEL_LISTER", template_slug="channel-listing-agent", config={},
        allowed_tools=["load_skill", "read_skill_resource"], allowed_skills=["channel-listing"],
    )
    ctx = PipelineContext(message="x", thread_id="t", company_id="c", customer_id="u", agent=agent, channel="dashboard")
    with skill_scope("c", agent.allowed_skills):
        return await _execute_one_tool(ctx, get_skill_registry(), {"function": {"name": name, "arguments": json.dumps(arguments)}})


def test_the_chat_can_build_the_input_of_every_tool():
    assert [tool.name for tool in [*get_all_tools(), *SKILL_TOOLS] if tool.input_model is None] == []


@pytest.mark.asyncio
async def test_an_agent_opens_its_own_skill_and_its_files():
    assert "# Skill:" in (await _run("load_skill", skill_id="channel-listing"))["result"]
    assert "ممنوع بيعه" in (await _run("read_skill_resource", skill_id="channel-listing", resource_name="amazon.md"))["result"]


@pytest.mark.asyncio
async def test_the_model_reads_the_whole_file_and_the_whole_skill():
    """Long text answers are cut to their two ends, and the image rules of noon are in the middle of its file."""
    opened = await _run("read_skill_resource", skill_id="channel-listing", resource_name="noon.md")
    assert _compact_for_llm(opened["result"], tool_name="read_skill_resource") == opened["result"]
    assert "JPEG/JPG" in opened["result"]
    skill = (await _run("load_skill", skill_id="channel-listing"))["result"]
    assert _compact_for_llm(skill, tool_name="load_skill") == skill
    assert len(_compact_for_llm("x" * 5000, tool_name="web_search")) < 1200  # the others are still cut


def test_no_skill_file_is_too_big_to_be_read_whole():
    for file in _SKILLS_ROOT.glob("*/**/*.md"):
        text = file.read_text(encoding="utf-8")
        assert _compact_for_llm(text, tool_name="read_skill_resource") == text, f"{file} is over the limit: split it"


@pytest.mark.asyncio
@pytest.mark.parametrize(("name", "more"), [("load_skill", {}), ("read_skill_resource", {"resource_name": "code-map.md"})])
async def test_another_agents_skill_stays_closed(name, more):
    assert "not available to this agent" in (await _run(name, skill_id="public-store-builder", **more))["result"]


@pytest.mark.asyncio
async def test_a_missing_file_name_is_explained_to_the_agent():
    result = await _run("read_skill_resource", skill_id="channel-listing")
    assert result["status"] == "error" and "resource_name" in result["error"]
