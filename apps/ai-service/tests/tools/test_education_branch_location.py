from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.education_tools import send_branch_location

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "education-center-agent"


def _branch(**overrides) -> dict:
    branch = {
        "id": "br_1",
        "name": "فرع فؤاد",
        "address": "٦٨ شارع فؤاد",
        "city": "الإسكندرية",
        "latitude": 31.200123,
        "longitude": 29.918745,
        "classrooms": [],
    }
    branch.update(overrides)
    return branch


def _client(branches: list[dict] | None = None) -> AsyncMock:
    client = AsyncMock()
    client.get_education_branches.return_value = [_branch()] if branches is None else branches
    client.send_whatsapp_location.return_value = {"success": True, "data": {"messageId": "wamid_1"}}
    return client


@pytest.mark.asyncio
async def test_sends_a_real_whatsapp_pin_with_the_branch_coordinates():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await send_branch_location(
            company_id="cmp_1", branch_id="br_1", phone="01000000000", message="تحت أمرك"
        )

    kwargs = client.send_whatsapp_location.await_args.kwargs
    assert kwargs["latitude"] == 31.200123
    assert kwargs["longitude"] == 29.918745
    assert kwargs["name"] == "فرع فؤاد"
    assert kwargs["address"] == "٦٨ شارع فؤاد الإسكندرية"
    assert kwargs["message"] == "تحت أمرك"
    assert result["success"] is True
    assert result["sent"] is True


@pytest.mark.asyncio
async def test_branch_without_coordinates_is_refused_instead_of_sending_a_bad_pin():
    client = _client([_branch(latitude=None, longitude=None)])
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await send_branch_location(company_id="cmp_1", branch_id="br_1", phone="01000000000")

    assert result["missing_coordinates"] is True
    assert "خط العرض" in result["error"]
    client.send_whatsapp_location.assert_not_awaited()


@pytest.mark.asyncio
async def test_unknown_branch_lists_the_real_ids_for_the_agent():
    client = _client([_branch(), _branch(id="br_2", name="فرع المندرة")])
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await send_branch_location(company_id="cmp_1", branch_id="br_9", phone="01000000000")

    assert result["error"].startswith("الفرع مش موجود")
    assert {b["id"] for b in result["available_branches"]} == {"br_1", "br_2"}
    client.send_whatsapp_location.assert_not_awaited()


@pytest.mark.asyncio
async def test_missing_phone_or_branch_is_rejected_before_any_lookup():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        assert "error" in await send_branch_location(company_id="cmp_1", branch_id="", phone="01000000000")
        assert "error" in await send_branch_location(company_id="cmp_1", branch_id="br_1", phone="  ")

    client.get_education_branches.assert_not_awaited()


@pytest.mark.asyncio
async def test_bridge_rejection_is_surfaced_verbatim():
    client = _client()
    client.send_whatsapp_location.side_effect = BackendAPIError(
        "No active WhatsApp session available for the requested company", status_code=503
    )
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await send_branch_location(company_id="cmp_1", branch_id="br_1", phone="01000000000")

    assert "No active WhatsApp session" in result["error"]
    assert "sent" not in result


def test_location_tool_is_direct_write_and_reaches_every_education_surface():
    pytest.importorskip("agent_framework")
    from src.tools.registry import (
        DIRECT_WRITE_TOOL_NAMES,
        ROLE_TOOLS,
        WRITE_TOOL_NAMES,
        get_tool,
    )

    tool = get_tool("education_branch_location")
    assert tool is not None, "education_branch_location must be registered"
    assert tool.approval_mode == "never_require"
    assert "education_branch_location" in DIRECT_WRITE_TOOL_NAMES
    assert "education_branch_location" not in WRITE_TOOL_NAMES
    assert "education_branch_location" in ROLE_TOOLS["EDUCATION_CENTER"]

    contract = json.loads((AGENT_DIR / "agent.json").read_text(encoding="utf-8"))
    assert "education_branch_location" in contract["allowedTools"]
    assert "education_branch_location" in (AGENT_DIR / "TOOLS.md").read_text(encoding="utf-8")

    skill = json.loads(
        (Path(__file__).resolve().parents[2] / "skills" / "education-center-info" / "skill.json").read_text(
            encoding="utf-8"
        )
    )
    assert "education_branch_location" in skill["allowedTools"]
