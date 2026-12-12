from __future__ import annotations

import json

import pytest
from src.agents.compactor import ToolResultCompactor


def test_compactor_preserves_small_results():
    small_data = {"status": "ACTIVE", "campaign_id": "123", "spend": 100}
    compacted = ToolResultCompactor.compact(small_data, tool_name="facebook_ad.get_decision")
    assert compacted == small_data


def test_compactor_truncates_long_string():
    long_text = "A" * 2000
    compacted = ToolResultCompactor.compact(long_text, tool_name="terminal", threshold_chars=500)
    assert isinstance(compacted, str)
    assert len(compacted) < 2000
    assert "[Micro-Compacted:" in compacted


def test_compactor_compacts_large_list_of_records():
    large_list = [
        {
            "id": f"camp_{i}",
            "name": f"Campaign {i}",
            "spend": 100 * i,
            "roas": 2.5,
            "raw_data": "x" * 500,
            # Survives sanitisation, so the list itself is genuinely oversized.
            "insights": "y" * 900,
        }
        for i in range(20)
    ]
    compacted = ToolResultCompactor.compact(large_list, tool_name="facebook_ads.list")
    assert isinstance(compacted, dict)
    assert compacted["_compacted"] is True
    assert compacted["total_count"] == 20
    assert len(compacted["top_items"]) == 3
    # Check that droppable raw_data is stripped
    assert "raw_data" not in compacted["top_items"][0]
    # Check that identifiers are preserved for all items
    assert len(compacted["all_identifiers"]) == 20
    assert compacted["all_identifiers"][0]["id"] == "camp_0"


def test_compactor_keeps_a_small_sanitised_list_whole():
    """16 price rows must not become 3 rows — the 2026-12-12 live incident."""
    demo_rows = [
        {"level": f"Level {i} - مهاري", "ages": "6-9", "price": 800, "hours": 8}
        for i in range(16)
    ]
    payload = {
        "response_format": "concise",
        "note": "كل سعر هنا = أرخص باقة في المستوى." * 12,
        "levels": demo_rows,
        "price_range": {"from": 800, "to": 1000},
    }
    assert len(json.dumps(payload, ensure_ascii=False)) > 1200
    compacted = ToolResultCompactor.compact(payload, tool_name="education_info")
    assert compacted["levels"]["_compacted"] is True
    assert len(compacted["levels"]["items"]) == 16
    assert compacted["levels"]["items"][15]["price"] == 800


def test_truncated_items_keep_price_and_date_for_every_row():
    """Beyond the head, prices/dates/ages must survive — not just ids."""
    events = [
        {
            "id": f"evt_{i}",
            "title": f"ديمو داي {i}",
            "scheduledAtCairo": f"2026-12-{10 + (i % 10):02d} 07:00 PM",
            "ages": "6-9",
            "capacity": 100,
            "spotsLeft": 97,
            "description": "z" * 900,
        }
        for i in range(30)
    ]
    compacted = ToolResultCompactor.compact({"events": events}, tool_name="education_demo_day_list")
    identifiers = compacted["events"]["all_identifiers"]
    assert len(identifiers) == 30
    assert identifiers[29]["spotsLeft"] == 97
    assert identifiers[29]["scheduledAtCairo"] == "2026-12-19 07:00 PM"
    assert identifiers[29]["ages"] == "6-9"


def test_enforce_budget_caps_in_tokens_and_states_how_to_narrow():
    payload = {"items": [{"id": f"i_{i}", "notes": "n" * 2000} for i in range(40)]}
    capped = ToolResultCompactor.enforce_budget(payload, tool_name="orders_list", max_tokens=500)
    assert capped["truncated"] is True
    assert capped["budget_tokens"] == 500
    assert "limit" in capped["note"]


def test_enforce_budget_leaves_small_payloads_alone():
    payload = {"ok": True, "total": 1}
    assert ToolResultCompactor.enforce_budget(payload, tool_name="x") == payload


def test_compactor_compacts_nested_dict_list():
    nested = {
        "success": True,
        "company_id": "comp_101",
        "campaigns": [
            {
                "id": f"c_{i}",
                "name": f"Ad {i}",
                "roas": 3.0,
                "asset_feed_spec": "blob" * 100,
                "insights": "y" * 900,
            }
            for i in range(15)
        ],
    }
    compacted = ToolResultCompactor.compact(nested, tool_name="facebook_insights")
    assert compacted["_micro_compacted"] is True
    assert compacted["campaigns"]["_compacted"] is True
    assert compacted["campaigns"]["total_count"] == 15
    assert len(compacted["campaigns"]["top_items"]) == 3
