import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download as ArrowDownTrayIcon, Image as ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { useCurrency } from "../../../hooks/useCurrency";
import { exportVisualReportBinary, triggerBlobDownload } from "../../../services/reportVisualExportService";
import { ReportData } from "./types";

interface ReportDetailsViewerProps {
  selectedReport: ReportData | null;
}

export const ReportDetailsViewer: React.FC<ReportDetailsViewerProps> = ({
  selectedReport,
}) => {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const { formatPrice } = useCurrency();
  const [exporting, setExporting] = useState<"png" | "pdf" | null>(null);

  if (!selectedReport) return null;

  const buildReportExportTable = (report: ReportData) => {
    if (report.type === "sales") {
      return {
        title: report.name,
        columns: ["التاريخ", "المبيعات", "الطلبات", "متوسط الطلب"],
        rows: (report.data || []).map((r) => [
          formatDate(r.date),
          formatPrice(r.sales),
          String(r.orders ?? 0),
          formatPrice(r.avgOrder),
        ]),
      };
    }
    if (report.type === "customers") {
      return {
        title: report.name,
        columns: ["الأسبوع", "عملاء جدد", "تحويلات", "معدل التحويل"],
        rows: (report.data || []).map((r) => [
          String(r.week ?? "—"),
          String(r.newCustomers ?? 0),
          String(r.conversions ?? 0),
          `${r.rate ?? 0}%`,
        ]),
      };
    }
    if (report.type === "moderators") {
      return {
        title: report.name,
        columns: ["الموظف", "الرسائل المرسلة", "المحادثات المكتملة"],
        rows: (report.data || []).map((r) => [
          String(r.name ?? "—"),
          `${r.messagesCount ?? 0} رسالة`,
          `${r.conversationsCount ?? 0} محادثة`,
        ]),
      };
    }
    const first = report.data?.[0];
    const cols = first && typeof first === "object" ? Object.keys(first).slice(0, 6) : ["البيان"];
    return {
      title: report.name,
      columns: cols,
      rows: (report.data || []).map((r) => cols.map((c) => String((r as Record<string, unknown>)?.[c] ?? "—"))),
    };
  };

  const handleVisualExport = async (format: "png" | "pdf") => {
    if (exporting) return;
    setExporting(format);
    try {
      const table = buildReportExportTable(selectedReport);
      await exportVisualReportBinary(
        {
          title: selectedReport.name,
          subtitle: selectedReport.description,
          periodLabel: `آخر تحديث: ${formatDate(selectedReport.lastUpdated)}`,
          tables: [table],
          format,
        },
        `report-${selectedReport.type}-${new Date().toISOString().slice(0, 10)}.${format}`,
      );
      toast.success(format === "png" ? "تم تنزيل صورة التقرير (PNG)" : "تم تنزيل التقرير (PDF)");
    } catch {
      toast.error("تعذر تصدير التقرير حالياً");
    } finally {
      setExporting(null);
    }
  };

  const handleCsvExport = () => {
    const table = buildReportExportTable(selectedReport);
    const esc = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
    const csv = `\uFEFF${[table.columns, ...table.rows].map((r) => r.map((c) => esc(String(c ?? ""))).join(",")).join("\r\n")}`;
    triggerBlobDownload(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `report-${selectedReport.type}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast.success("تم تنزيل ملف Excel (CSV)");
  };

  const renderReportData = (report: ReportData) => {
    switch (report.type) {
      case "sales":
        return (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border dark:divide-border">
              <thead className="bg-muted/30 dark:bg-muted">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    التاريخ
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    المبيعات
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    الطلبات
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    متوسط الطلب
                  </th>
                </tr>
              </thead>
              <tbody className="bg-card divide-y divide-border dark:divide-border">
                {report.data.map((row, index) => (
                  <tr key={index} className="hover:bg-muted/30/50 dark:hover:bg-muted">
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground tabular-nums">
                      {formatDate(row.date)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-success dark:text-success tabular-nums">
                      {formatPrice(row.sales)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground tabular-nums">
                      {row.orders}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground tabular-nums">
                      {formatPrice(row.avgOrder)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "customers":
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {report.data.map((item, index) => (
              <div
                key={index}
                className="bg-muted/30 dark:bg-muted rounded-lg p-4 border border-border dark:border-border"
              >
                <h4 className="font-medium text-foreground mb-2">
                  {item.week}
                </h4>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-sm text-foreground dark:text-muted-foreground">
                      عملاء جدد:
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {item.newCustomers}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-foreground dark:text-muted-foreground">
                      تحويلات:
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {item.conversions}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-foreground dark:text-muted-foreground">
                      معدل التحويل:
                    </span>
                    <span className="font-medium text-success dark:text-success tabular-nums">
                      {item.rate}%
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        );

      case "moderators":
        return (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border dark:divide-border">
              <thead className="bg-muted/30 dark:bg-muted">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    الموظف
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    الرسائل المرسلة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                    المحادثات المكتملة
                  </th>
                </tr>
              </thead>
              <tbody className="bg-card divide-y divide-border dark:divide-border">
                {report.data.map((row, index) => (
                  <tr key={index} className="hover:bg-muted/30/50 dark:hover:bg-muted">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
                      {row.name}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground font-bold tabular-nums">
                      {row.messagesCount} رسالة
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground tabular-nums">
                      {row.conversationsCount} محادثة
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      default:
        return (
          <div className="text-center py-8 text-muted-foreground">
            {t("reports.noDataAvailable", "لا توجد بيانات متاحة لهذا التقرير")}
          </div>
        );
    }
  };

  return (
    <div className="bg-white shadow rounded-lg dark:bg-muted border border-border dark:border-border overflow-hidden">
      <div className="border-b border-border px-6 py-4 dark:border-border">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold">
              {t("reports.selectedReport", "التقرير المحدد")}
            </p>
            <h2 className="mt-2 text-xl font-semibold text-foreground">
              {selectedReport.name}
            </h2>
            <p className="mt-1 text-sm text-foreground dark:text-muted-foreground">
              {t(
                "reports.selectedReportHint",
                "تفاصيل وسجلات التقرير للفترة الزمنية المحددة",
              )}
            </p>
            <p className="mt-2 text-sm text-muted-foreground tabular-nums">
              آخر تحديث: {formatDate(selectedReport.lastUpdated)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleVisualExport("png")}
              className="inline-flex items-center rounded-md border border-border bg-card px-3 py-2 text-sm font-medium leading-4 text-foreground shadow-sm hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              {exporting === "png" ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <ImageIcon className="me-2 h-4 w-4 text-primary" />
              )}
              {t("reports.exportPng", "تصدير PNG")}
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleVisualExport("pdf")}
              className="inline-flex items-center rounded-md border border-border bg-card px-3 py-2 text-sm font-medium leading-4 text-foreground shadow-sm hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              {exporting === "pdf" ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <ArrowDownTrayIcon className="me-2 h-4 w-4 text-primary" />
              )}
              {t("reports.exportPdf", "تصدير PDF")}
            </button>
            <button
              type="button"
              onClick={handleCsvExport}
              className="inline-flex items-center rounded-md border border-border bg-card px-3 py-2 text-sm font-medium leading-4 text-foreground shadow-sm hover:bg-muted cursor-pointer"
            >
              <ArrowDownTrayIcon className="me-2 h-4 w-4 text-primary" />
              {t("reports.exportExcel", "تصدير Excel")}
            </button>
          </div>
        </div>
      </div>

      <div className="px-6 py-6">{renderReportData(selectedReport)}</div>
    </div>
  );
};
