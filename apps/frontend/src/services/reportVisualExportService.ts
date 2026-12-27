import { apiClient } from "./apiClient";

export interface VisualReportTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface VisualReportKpi {
  label: string;
  value: string | number;
  unit?: string;
  delta?: string;
}

export interface ExportVisualReportInput {
  reportId?: string;
  markdown?: string;
  title?: string;
  subtitle?: string;
  periodLabel?: string;
  summary?: string;
  kpis?: VisualReportKpi[];
  tables?: VisualReportTable[];
  highlights?: string[];
  format?: "png" | "pdf" | "both";
  shareToInbox?: boolean;
  whatsappPhone?: string;
}

export interface ExportVisualReportResult {
  title: string;
  periodLabel?: string;
  generatedAt?: string;
  pngUrl?: string | null;
  pdfUrl?: string | null;
  pngRelativeUrl?: string | null;
  pdfRelativeUrl?: string | null;
  sharedInbox?: boolean;
  whatsapp?: { sent?: boolean; error?: string | null; phone?: string };
}

export function triggerFileDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Check if an agent chat message looks like a data report (has a table, maxp-card,
 * or structured KPI bullets) so export buttons stay focused on report replies.
 */
export function isExportableReportMessage(text: string): boolean {
  if (!text || text.length < 40) return false;
  if (text.includes("```maxp-card") || text.includes("```a2ui-card")) return true;
  if (/\|[^\n]+\|\s*\n\s*\|?\s*:?-{2,}:?\s*\|/.test(text)) return true;
  if (/^#{1,3}\s+.*(?:تقرير|ملخص|أداء|حملات|أوردرات|مبيعات)/m.test(text)) return true;
  return false;
}

export async function exportVisualReport(
  input: ExportVisualReportInput,
): Promise<ExportVisualReportResult> {
  const res = await apiClient.post<{ success: boolean; data: ExportVisualReportResult }>(
    "/reports/export-visual",
    input,
  );
  return res.data?.data;
}

export async function exportVisualReportBinary(
  input: ExportVisualReportInput & { format: "png" | "pdf" },
  filename: string,
): Promise<void> {
  const res = await apiClient.post("/reports/export-visual", { ...input, download: true }, {
    responseType: "blob",
  });
  const mime = input.format === "png" ? "image/png" : "application/pdf";
  triggerBlobDownload(new Blob([res.data], { type: mime }), filename);
}
