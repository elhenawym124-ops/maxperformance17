from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest

from src.agents.compactor import ToolResultCompactor
from src.tools.education_tools import get_center_info

# Mirrors the live codetreps catalog (2026-12-12): 15 levels, prices 800/900/1000.
CATALOG: list[tuple[str, str, int]] = [
    ("Level 1 - Intro to Computers", "المستوى 1 — أعمار 6-9 سنة", 800),
    ("Level 2 - Programming with Code.org", "المستوى 2 — أعمار 6-9 سنة", 800),
    ("Level 3 - Scratch Intro", "المستوى 3 — أعمار 9-12 سنة", 800),
    ("Level 4 - Scratch Games", "المستوى 4 — أعمار 9-12 سنة", 800),
    ("Level 5 - AI with PictoBlox", "المستوى 5 — أعمار 9-12 سنة", 800),
    ("Level 6 - Mobile Apps I", "المستوى 6 — أعمار 12-15 سنة", 900),
    ("Level 7 - AI with MIT", "المستوى 7 — أعمار 12-15 سنة", 900),
    ("Level 8 - Microbit", "المستوى 8 — أعمار 9-14 سنة", 900),
    ("Level 9 - Web with Blocks", "المستوى 9 — أعمار 12-15 سنة", 900),
    ("Level 10 - Intro to Web Dev", "المستوى 10 — أعمار 15-17 سنة", 1000),
    ("Level 11 - Web Dev with JS", "المستوى 11 — أعمار 15-17 سنة", 1000),
    ("Level 12 - Python Blocks", "المستوى 12 — أعمار 15-17 سنة", 1000),
    ("Level 13 - Python Coding", "المستوى 13 — أعمار 15-17 سنة", 1000),
    ("Level 14 - Python Apps GUI", "المستوى 14 — أعمار 15-17 سنة", 1000),
    ("Level 15 - Python Pro", "المستوى 15 — أعمار 15-17 سنة", 1000),
]


def _client(demo_days: list[dict] | None = None) -> AsyncMock:
    client = AsyncMock()
    client.get_education_subjects.return_value = [
        {"id": f"subj_{index}", "name": name, "description": description}
        for index, (name, description, _price) in enumerate(CATALOG)
    ]
    client.get_education_packages.return_value = [
        {
            "id": f"pkg_{index}",
            "name": f"باقة المستوى {index + 1} — 4 حصص شهرياً",
            "subjectId": f"subj_{index}",
            "hoursCount": 8,
            "sessionDuration": 120,
            "price": price,
        }
        for index, (_name, _description, price) in enumerate(CATALOG)
    ]
    client.get_education_demo_days.return_value = demo_days or []
    return client


@pytest.mark.asyncio
async def test_concise_is_the_default_and_carries_every_price():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await get_center_info("cmp_1")

    assert result["response_format"] == "concise"
    assert len(result["levels"]) == len(CATALOG)
    assert result["price_range"] == {"from": 800, "to": 1000, "currency": "EGP"}
    assert result["levels"][0] == {
        "level": "Level 1 - Intro to Computers",
        "ages": "6-9",
        "price": 800,
        "hours": 8,
    }
    # The concise view must not drag package objects (that is what blew the
    # budget and made the compactor keep 3 of 16 rows).
    assert "subjects" not in result
    assert "packages" not in json.dumps(result, ensure_ascii=False)


@pytest.mark.asyncio
async def test_detailed_keeps_packages_and_ids():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await get_center_info("cmp_1", response_format="detailed")

    assert result["response_format"] == "detailed"
    assert result["total_subjects"] == len(CATALOG)
    first = result["subjects"][0]
    assert first["id"] == "subj_0"
    assert first["packages"][0]["id"] == "pkg_0"
    assert first["packages"][0]["price"] == 800


@pytest.mark.asyncio
async def test_unknown_format_falls_back_to_concise():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await get_center_info("cmp_1", response_format="verbose")

    assert result["response_format"] == "concise"


@pytest.mark.asyncio
async def test_limit_caps_rows_without_losing_the_price_range():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        result = await get_center_info("cmp_1", limit=3)

    assert len(result["levels"]) == 3
    assert result["price_range"]["from"] == 800


@pytest.mark.asyncio
async def test_concise_view_survives_the_pipeline_compactor_intact():
    demo_days = [
        {
            "id": "demo_1",
            "title": "ديمو داي فرع جليم",
            "status": "SCHEDULED",
            "scheduledAt": "2026-12-19T17:00:00+00:00",
            "branchName": "فرع جليم",
            "capacity": 100,
            "totalAttendees": 3,
        }
    ]
    with patch("src.tools.education_tools.get_backend_client", return_value=_client(demo_days)):
        raw = await get_center_info("cmp_1")

    seen = ToolResultCompactor.enforce_budget(
        ToolResultCompactor.compact(raw, tool_name="education_info"),
        tool_name="education_info",
    )

    # Exactly what the model would now receive: every level, with its price.
    levels = seen["levels"]["items"] if isinstance(seen.get("levels"), dict) else seen["levels"]
    assert len(levels) == len(CATALOG)
    assert [row["price"] for row in levels] == [price for _n, _d, price in CATALOG]
    assert seen["upcoming_demo_days"][0]["spotsLeft"] == 97
    assert seen.get("truncated") is not True


@pytest.mark.asyncio
async def test_concise_payload_is_smaller_than_detailed():
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        concise = await get_center_info("cmp_1")
        detailed = await get_center_info("cmp_1", response_format="detailed")

    concise_bytes = len(json.dumps(concise, ensure_ascii=False))
    detailed_bytes = len(json.dumps(detailed, ensure_ascii=False))
    assert concise_bytes < detailed_bytes / 2
