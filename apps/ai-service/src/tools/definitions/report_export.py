from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.backend_client import BackendAPIError, get_backend_client
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


class ReportKpiItem(BaseModel):
    label: str = Field(description="KPI Arabic or English label, e.g. 'إجمالي المبيعات'")
    value: str | float | int = Field(description="Formatted or numeric KPI value, e.g. '125,400 ج.م'")
    unit: str | None = Field(default=None, description="Optional unit suffix")
    delta: str | None = Field(default=None, description="Optional delta badge, e.g. '+12.4%'")


class ReportTableItem(BaseModel):
    title: str = Field(description="Section title for the table, e.g. 'جدول الأهداف مقابل الفعلي'")
    columns: list[str] = Field(description="Ordered table column headers")
    rows: list[list[str | float | int]] = Field(description="Table rows matching the column count")


class ExportReportVisualInput(BaseModel):
    title: str = Field(description="Clear Arabic/English title of the report, e.g. 'تقرير سوان الأسبوعي'")
    period_label: str | None = Field(default=None, description="Date range or period label, e.g. '16 - 22 ديسمبر 2026'")
    summary: str | None = Field(default=None, description="Optional short executive summary")
    format: Literal["png", "pdf", "both"] = Field(
        default="both",
        description="Output format: 'png' (ready visual image), 'pdf' (printable A4 PDF), or 'both' (recommended)",
    )
    kpis: list[ReportKpiItem] | None = Field(
        default=None,
        description="Optional list of KPI cards rendered at the top of the visual report",
    )
    tables: list[ReportTableItem] | None = Field(
        default=None,
        description="Optional list of tables (e.g. targets vs actual, daily summary, daily order statuses)",
    )
    highlights: list[str] | None = Field(
        default=None,
        description="Optional key takeaways or action recommendations shown at the bottom",
    )
    markdown: str | None = Field(
        default=None,
        description="Optional raw Markdown report text (if structured kpis/tables are not passed separately)",
    )
    report_id: str | None = Field(
        default=None,
        description="Optional saved AgentReport ID to render into PNG/PDF",
    )
    share_to_inbox: bool = Field(
        default=True,
        description="When True (default), also posts the exported download links into the merchant notification inbox",
    )
    whatsapp_phone: str | None = Field(
        default=None,
        description="Optional WhatsApp phone number (or 'company' for store phone) to send the exported PNG/PDF directly",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def export_report_visual(input_data: ExportReportVisualInput) -> dict[str, Any]:
    """Render any agent report (weekly store report, campaigns report, daily summary) as a branded Arabic RTL PNG image and/or A4 PDF and return direct download links."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    payload: dict[str, Any] = {
        "companyId": company_id,
        "title": input_data.title,
        "periodLabel": input_data.period_label,
        "summary": input_data.summary,
        "format": input_data.format,
        "shareToInbox": input_data.share_to_inbox,
    }
    if input_data.kpis is not None:
        payload["kpis"] = [k.model_dump(exclude_none=True) for k in input_data.kpis]
    if input_data.tables is not None:
        payload["tables"] = [t.model_dump(exclude_none=True) for t in input_data.tables]
    if input_data.highlights is not None:
        payload["highlights"] = input_data.highlights
    if input_data.markdown:
        payload["markdown"] = input_data.markdown
    if input_data.report_id:
        payload["reportId"] = input_data.report_id
    if input_data.whatsapp_phone:
        payload["whatsappPhone"] = input_data.whatsapp_phone

    client = get_backend_client()
    try:
        res = await client._request(
            "POST",
            "/api/v1/internal/reports/export-visual",
            json_body=payload,
            headers={"x-company-id": company_id},
        )
        data = res.get("data", res) if isinstance(res, dict) else {}
        png_url = data.get("pngUrl")
        pdf_url = data.get("pdfUrl")
        links_md: list[str] = []
        if png_url:
            links_md.append(f"![{input_data.title}]({png_url})")
            links_md.append(f"[تحميل التقرير كصورة PNG]({png_url})")
        if pdf_url:
            links_md.append(f"[تحميل التقرير كملف PDF]({pdf_url})")

        return {
            "success": True,
            "title": data.get("title", input_data.title),
            "period_label": data.get("periodLabel"),
            "generated_at": data.get("generatedAt"),
            "png_url": png_url,
            "pdf_url": pdf_url,
            "shared_inbox": data.get("sharedInbox", False),
            "whatsapp": data.get("whatsapp"),
            "markdown_links": "\n".join(links_md),
            "note": (
                "أعرض للمستخدم معاينة الصورة والروابط المباشرة للتحميل (PNG و PDF) كما هي في markdown_links."
            ),
        }
    except BackendAPIError as exc:
        logger.error("export_report_visual_failed", error=exc.message, status_code=exc.status_code)
        return {"success": False, "error": exc.message}
    except Exception as exc:
        logger.error("export_report_visual_failed", error=str(exc))
        return {"success": False, "error": f"تعذر تصدير التقرير بصرياً: {str(exc)[:200]}"}


export_report_visual_tool = FunctionTool(
    name="export_report_visual",
    description=(
        "Export any report (weekly store report, ad campaigns performance, daily order summary) "
        "as a high-resolution Arabic RTL visual card PNG image and/or A4 PDF document. "
        "Accepts structured KPI cards, multiple tables, highlights, or markdown text, "
        "returns direct download URLs (png_url / pdf_url), optionally posts to the merchant inbox, "
        "and can send directly via WhatsApp."
    ),
    func=export_report_visual,
    input_model=ExportReportVisualInput,
    facts=ToolFacts("تصدير تقرير كصورة أو PDF", "light", unlockable=True),
)

__all_tools__ = [export_report_visual_tool]
