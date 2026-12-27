from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.definitions.report_export import (
    ExportReportVisualInput,
    export_report_visual,
)
from src.tools.registry import (
    ADVANCED_TOOL_NAMES,
    READ_TOOL_NAMES,
    get_tools_for_role,
    unclassified_mutating_tools,
)


def test_export_report_visual_registered_and_role_exposed():
    assert "export_report_visual" in ADVANCED_TOOL_NAMES
    assert "export_report_visual" in READ_TOOL_NAMES
    assert unclassified_mutating_tools() == []

    for role in ("MEDIA_BUYER", "EXECUTIVE_ASSISTANT", "CEO", "STORE_MANAGER", "MARKETING"):
        names = {t.name for t in get_tools_for_role(role)}
        assert "export_report_visual" in names, f"export_report_visual missing from {role}"


@pytest.mark.asyncio
async def test_export_report_visual_calls_backend_and_returns_markdown_links():
    fake_backend = AsyncMock()
    fake_backend._request.return_value = {
        "success": True,
        "data": {
            "title": "تقرير سوان الأسبوعي",
            "periodLabel": "16 - 22 ديسمبر 2026",
            "generatedAt": "27/12/2026, 13:30",
            "pngUrl": "https://maxp.online/uploads/reports/c1/rep.png",
            "pdfUrl": "https://maxp.online/uploads/reports/c1/rep.pdf",
            "sharedInbox": True,
            "whatsapp": {"sent": True, "phone": "201000000000"},
        },
    }

    with patch("src.tools.definitions.report_export.get_backend_client", return_value=fake_backend):
        result = await export_report_visual(
            ExportReportVisualInput(
                company_id="c1",
                title="تقرير سوان الأسبوعي",
                period_label="16 - 22 ديسمبر 2026",
                format="both",
                kpis=[{"label": "المبيعات", "value": "184,500 ج.م", "delta": "+14%"}],
                tables=[
                    {
                        "title": "جدول الأهداف مقابل الفعلي",
                        "columns": ["المؤشر", "المستهدف", "الفعلي"],
                        "rows": [["المبيعات", "160,000 ج.م", "184,500 ج.م"]],
                    }
                ],
                share_to_inbox=True,
                whatsapp_phone="201000000000",
            )
        )

    assert result["success"] is True
    assert result["png_url"] == "https://maxp.online/uploads/reports/c1/rep.png"
    assert result["pdf_url"] == "https://maxp.online/uploads/reports/c1/rep.pdf"
    assert result["shared_inbox"] is True
    assert "![تقرير سوان الأسبوعي](https://maxp.online/uploads/reports/c1/rep.png)" in result["markdown_links"]
    assert "[تحميل التقرير كملف PDF](https://maxp.online/uploads/reports/c1/rep.pdf)" in result["markdown_links"]

    fake_backend._request.assert_awaited_once()
    method, path = fake_backend._request.call_args.args[:2]
    assert method == "POST"
    assert path == "/api/v1/internal/reports/export-visual"
