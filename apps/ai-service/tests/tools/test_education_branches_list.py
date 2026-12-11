from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import list_branches

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "education-center-agent"


def _branch_rows() -> list[dict]:
    return [
        {
            "id": "br_1",
            "name": "فرع سموحة",
            "city": "الإسكندرية",
            "address": "١٢ شارع فؤاد",
            "phone": "01000000000",
            "workingHours": "10:00–20:00",
            "isActive": True,
            "googleMapsUrl": "https://maps.app.goo.gl/abc123",
            "classrooms": [
                {"id": "room_1", "name": "قاعة A1", "capacity": 20, "type": "theory", "isActive": True},
                {"id": "room_2", "name": "معمل B", "capacity": 12, "type": "LAB", "isActive": False},
            ],
        },
        {"id": "br_2", "name": "فرع المندرة", "isActive": False},
    ]


def _client(rows: list[dict] | None = None) -> AsyncMock:
    client = AsyncMock()
    client.get_education_branches.return_value = _branch_rows() if rows is None else rows
    return client


@pytest.mark.asyncio
async def test_branches_list_returns_halls_with_active_capacity():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await list_branches("cmp_1")

    assert result["total_branches"] == 2
    assert result["total_active_rooms"] == 1
    first = result["branches"][0]
    assert first["name"] == "فرع سموحة"
    assert first["address"] == "١٢ شارع فؤاد"
    assert [room["name"] for room in first["classrooms"]] == ["قاعة A1", "معمل B"]
    # The hall type is normalised and a closed hall never inflates the capacity
    # the agent is allowed to promise.
    assert first["classrooms"][0]["type"] == "THEORY"
    assert first["activeRooms"] == 1
    assert first["totalCapacity"] == 20
    # A branch row without classrooms must not break the shape.
    assert result["branches"][1]["classrooms"] == []
    assert result["branches"][1]["isActive"] is False


@pytest.mark.asyncio
async def test_branches_list_always_returns_a_shareable_map_link():
    """The merchant's saved pin wins; a branch with only an address still gets one.

    "ابعتلي اللوكيشن" used to dead-end because the agent had no link to send.
    """
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await list_branches("cmp_1")

    saved = result["branches"][0]
    assert saved["mapUrl"] == "https://maps.app.goo.gl/abc123"

    generated = result["branches"][1]["mapUrl"]
    assert generated.startswith("https://www.google.com/maps/search/?api=1&query=")
    assert "%D9%81%D8%B1%D8%B9" in generated  # branch name is URL-encoded Arabic


@pytest.mark.asyncio
async def test_branches_list_uses_a_maps_link_pasted_into_the_address():
    rows = [
        {
            "id": "br_4",
            "name": "فرع المندرة",
            "address": "https://maps.app.goo.gl/pasted-in-address",
            "classrooms": [],
        }
    ]
    with patch("src.tools.education_tools.get_backend_client", return_value=_client(rows)):
        result = await list_branches("cmp_1")

    assert result["branches"][0]["mapUrl"] == "https://maps.app.goo.gl/pasted-in-address"


@pytest.mark.asyncio
async def test_branches_list_has_no_map_link_when_there_is_nothing_to_locate():
    rows = [{"id": "br_3", "name": "", "address": "", "city": "", "classrooms": []}]
    with patch("src.tools.education_tools.get_backend_client", return_value=_client(rows)):
        result = await list_branches("cmp_1")

    assert result["branches"][0]["mapUrl"] == ""


@pytest.mark.asyncio
async def test_branches_list_needs_a_tenant():
    assert await list_branches("") == {"error": "no company_id"}


@pytest.mark.asyncio
async def test_branches_list_surfaces_backend_error_without_crashing():
    client = AsyncMock()
    client.get_education_branches.side_effect = BackendAPIError(
        "الفروع مش متاحة دلوقتي", status_code=503, error_code="EDU_DOWN"
    )
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await list_branches("cmp_1")

    assert result["error"] == "الفروع مش متاحة دلوقتي"
    assert result["error_code"] == "EDU_DOWN"


def test_branches_tool_is_registered_read_only_and_reaches_the_education_role():
    pytest.importorskip("agent_framework")
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, ROLE_TOOLS, WRITE_TOOL_NAMES, get_tool

    tool = get_tool("education_branches_list")
    assert tool is not None, "education_branches_list must be registered"
    assert tool.approval_mode == "never_require"
    assert "education_branches_list" not in WRITE_TOOL_NAMES
    assert "education_branches_list" not in DIRECT_WRITE_TOOL_NAMES
    assert "education_branches_list" in ROLE_TOOLS["EDUCATION_CENTER"]


def test_education_agent_contract_and_docs_expose_the_tool():
    manifest = json.loads((AGENT_DIR / "agent.json").read_text(encoding="utf-8"))
    assert "education_branches_list" in manifest["allowedTools"]
    assert "education_branches_list" in (AGENT_DIR / "TOOLS.md").read_text(encoding="utf-8")


def test_center_info_skill_carries_the_tool_for_existing_agents():
    """Agents already in the DB get the tool through their allowed_skills.

    ``skills/seed.py`` upserts this manifest into ``ai.skills`` at service
    startup, and the pipeline unions skill tools with the agent's own list —
    so the education agents do not need their row rewritten by hand.
    """
    skill = json.loads(
        (
            Path(__file__).resolve().parents[2]
            / "skills"
            / "education-center-info"
            / "skill.json"
        ).read_text(encoding="utf-8")
    )
    assert "education_branches_list" in skill["allowedTools"]
    assert skill["appSlug"] == "education-app"
