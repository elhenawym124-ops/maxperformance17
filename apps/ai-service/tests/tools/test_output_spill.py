from __future__ import annotations

import asyncio

from src.tools.definitions.spill_reader import ReadSpilledOutputInput, read_spilled_output_handler
from src.tools.output_spill import read_spilled_output, spill_large_tool_output
from src.tools.registry import CORE_TOOL_NAMES, _ALL_DOMAIN_TOOLS
from src.tools.runtime_inventory import MANAGER_CHAT_SELF_TOOLS


def test_small_tool_output_passes_through_untouched():
    payload = {"success": True, "orders": [{"id": 1, "total": 450}]}
    out = spill_large_tool_output("orders_list", payload, threshold_chars=500)
    assert out is payload


def test_large_tool_output_spills_to_disk_with_head_tail_and_is_searchable():
    rows = [f"row-{i},SKU-{i},price={100 + i}" for i in range(600)]
    giant_text = "HEADER:id,sku,price\n" + "\n".join(rows) + "\nFOOTER:TOTAL=600"

    spilled = spill_large_tool_output(
        "desktop_workspace_read",
        giant_text,
        threshold_chars=1_000,
        head_chars=250,
        tail_chars=180,
    )
    assert isinstance(spilled, dict)
    assert spilled["spilled"] is True
    assert spilled["tool"] == "desktop_workspace_read"
    assert spilled["totalChars"] == len(giant_text)
    assert spilled["totalLines"] == 602
    assert "HEADER:id,sku,price" in spilled["headPreview"]
    assert "FOOTER:TOTAL=600" in spilled["tailPreview"]
    assert "read_spilled_output" in spilled["notice"]
    assert spilled["omittedChars"] > 0

    chunk = read_spilled_output(spilled["spillId"], offset=0, length=200)
    assert chunk["success"] is True
    assert chunk["content"].startswith("HEADER:id,sku,price")
    assert chunk["hasMore"] is True
    assert chunk["nextOffset"] == 200

    found = asyncio.run(
        read_spilled_output_handler(
            ReadSpilledOutputInput(spill_id=spilled["spillId"], query="SKU-321", length=500)
        )
    )
    assert found["success"] is True
    assert found["matchCount"] == 1
    assert "SKU-321,price=421" in found["content"]


def test_read_spilled_output_is_registered_in_core_and_manager_inventory():
    tool_names = {t.name for t in _ALL_DOMAIN_TOOLS}
    assert "read_spilled_output" in tool_names
    assert "read_spilled_output" in CORE_TOOL_NAMES
    assert "read_spilled_output" in MANAGER_CHAT_SELF_TOOLS


def test_read_spilled_output_rejects_path_traversal():
    res = read_spilled_output("../../etc/passwd")
    assert res["success"] is False
    assert res["error"] == "INVALID_SPILL_ID"
