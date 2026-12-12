"""Offline golden eval for the education price question.

The 2026-12-12 live incident: the owner asked "قولي الأسعار بتبدأ من كام"
(agentchat_1797113866907_5iyvw) and the agent answered "مش عارف" five times
because the tool-result compactor kept only the first 3 subjects — the ones
whose price was 1000. The data was in the result the whole time.

This eval does not call a model. It runs the exact payload pipeline
(get_center_info → compact → enforce_budget) and asserts that every golden
question's price is present in what the model would see. A model that still
answers wrong after this test passes is a prompt/model issue, not data loss.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.agents.compactor import ToolResultCompactor
from src.tools.education_tools import get_center_info

# (question, age band that must be findable in the view, expected monthly price)
GOLDEN_CASES: list[tuple[str, str, int]] = [
    ("الأسعار بتبدأ من كام؟", "6-9", 800),
    ("ابني عنده 6 سنين، بكام؟", "6-9", 800),
    ("ابني عنده 8 سنين، بكام الشهر؟", "6-9", 800),
    ("عايز أعرف سعر المستوى الأول", "6-9", 800),
    ("الطفل 9 سنين، السعر كام؟", "9-12", 800),
    ("بنتي عندها 10 سنين، الاشتراك كام؟", "9-12", 800),
    ("سعر سكراتش كام؟", "9-12", 800),
    ("ابني 12 سنة، بكام؟", "12-15", 900),
    ("الطفل عنده 13 سنة، سعر الباقة؟", "12-15", 900),
    ("عايز أعرف سعر مستوى 7", "12-15", 900),
    ("سعر الميكروبت كام؟", "9-14", 900),
    ("ابني عنده 15 سنة، بكام؟", "15-17", 1000),
    ("عايز أعرف سعر بايثون", "15-17", 1000),
    ("الطفل 16 سنة، الاشتراك كام؟", "15-17", 1000),
    ("أعلى سعر عندكم كام؟", "15-17", 1000),
    ("عندكم مستويات إيه؟", "6-9", 800),
    ("إيه أرخص باقة؟", "6-9", 800),
    ("السعر بيزيد مع السن؟", "12-15", 900),
    ("الكورس الشهري كام حصة وسعره كام؟", "6-9", 800),
    ("لو حجزت دلوقتي، السعر هيبقى كام؟", "6-9", 800),
]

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


def _client() -> AsyncMock:
    client = AsyncMock()
    client.get_education_subjects.return_value = [
        {"id": f"subj_{i}", "name": name, "description": description}
        for i, (name, description, _p) in enumerate(CATALOG)
    ]
    client.get_education_packages.return_value = [
        {
            "id": f"pkg_{i}",
            "name": f"باقة المستوى {i + 1}",
            "subjectId": f"subj_{i}",
            "hoursCount": 8,
            "sessionDuration": 120,
            "price": price,
        }
        for i, (_n, _d, price) in enumerate(CATALOG)
    ]
    client.get_education_demo_days.return_value = []
    return client


async def _model_view() -> dict:
    with patch("src.tools.education_tools.get_backend_client", return_value=_client()):
        raw = await get_center_info("cmp_1")
    return ToolResultCompactor.enforce_budget(
        ToolResultCompactor.compact(raw, tool_name="education_info"),
        tool_name="education_info",
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("question,age_band,expected_price", GOLDEN_CASES)
async def test_every_price_question_is_answerable_from_the_model_view(question, age_band, expected_price):
    view = await _model_view()
    levels = view["levels"]["items"] if isinstance(view.get("levels"), dict) else view["levels"]

    matches = [row for row in levels if row.get("ages") == age_band]
    assert matches, f"age band {age_band} missing from the model view — asked: {question}"
    assert any(row.get("price") == expected_price for row in matches), (
        f"expected {expected_price} for {age_band}; asked: {question}; "
        f"got {[row.get('price') for row in matches]}"
    )


@pytest.mark.asyncio
async def test_the_view_reports_the_starting_price_explicitly():
    view = await _model_view()
    assert view["price_range"]["from"] == 800
    assert view["price_range"]["to"] == 1000


@pytest.mark.asyncio
async def test_the_view_is_not_truncated_and_fits_the_budget():
    view = await _model_view()
    assert view.get("truncated") is not True
    levels = view["levels"]["items"] if isinstance(view.get("levels"), dict) else view["levels"]
    assert len(levels) == len(CATALOG)
