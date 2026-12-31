from __future__ import annotations

from src.tools.output_spill import read_spilled_output, spill_large_tool_output


def test_small_tool_output_passes_through_untouched():
    payload = {"success": True, "orders": [{"id": 1, "total": 450}]}
    out = spill_large_tool_output("orders_list", payload, threshold_chars=500)
    assert out is payload


def test_large_tool_output_spills_to_disk_with_head_tail_and_is_readable():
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
    assert spilled["omittedChars"] > 0

    chunk = read_spilled_output(spilled["spillId"], offset=0, length=200)
    assert chunk["success"] is True
    assert chunk["content"].startswith("HEADER:id,sku,price")
    assert chunk["hasMore"] is True


def test_read_spilled_output_rejects_path_traversal():
    res = read_spilled_output("../../etc/passwd")
    assert res["success"] is False
    assert res["error"] == "INVALID_SPILL_ID"
