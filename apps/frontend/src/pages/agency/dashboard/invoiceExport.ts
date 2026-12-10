import { apiClient } from "../../../services/apiClient";
import type { ClientInvoiceStatement } from "./types";

export type InvoiceExportFormat = "pdf" | "xlsx";

const sanitizeFilePart = (value: string) => String(value || "").replace(/[^\w-]/g, "");

/** اسم الملف بنفس ترقيم الفاتورة الظاهر على الشاشة. */
export const invoiceFileName = (statement: ClientInvoiceStatement) =>
    `INV-${String(statement.month || "").replace("-", "")}-${sanitizeFilePart(
        String(statement.clientId || "").slice(-4).toUpperCase()
    )}`;

/**
 * طباعة عنصر معيّن في نافذة مستقلة.
 * السبب: الطباعة من داخل المودال بتتقص عند حدود الـ Dialog (max-height/overflow)
 * وبتطلع صفحة فاضية أو نصها مقطوع. النافذة المستقلة بتطبع المحتوى كامل بأي عدد صفحات.
 */
export const printElement = (elementId: string, title: string) => {
    const element = document.getElementById(elementId);
    if (!element) return;

    const printWindow = window.open("", "_blank", "width=1000,height=780");
    if (!printWindow) {
        window.print();
        return;
    }

    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
        .map((node) => node.outerHTML)
        .join("\n");
    const rootStyle = document.documentElement.getAttribute("style") || "";
    const visualTheme = document.documentElement.getAttribute("data-visual-theme");
    const themeAttr = visualTheme ? ` data-visual-theme="${visualTheme}"` : "";

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html dir="rtl" lang="ar" class="light"${themeAttr} style="${rootStyle}">
<head>
<meta charset="utf-8" />
<base href="${document.baseURI}" />
<title>${title}</title>
${styles}
<style>
  @page { size: A4; margin: 10mm; }
  html, body { background: #ffffff !important; }
  body { margin: 0 !important; padding: 0 !important; }
  .invoice-print-root { padding: 0 !important; max-width: 100% !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style>
</head>
<body><div class="invoice-print-root">${element.outerHTML}</div></body>
</html>`);
    printWindow.document.close();

    const runPrint = () => {
        printWindow.focus();
        printWindow.print();
    };

    // اقفل النافذة بعد الطباعة/الإلغاء عشان مافضلش نوافذ مفتوحة
    printWindow.onafterprint = () => {
        try {
            printWindow.close();
        } catch {
            /* ignore */
        }
    };

    if (printWindow.document.readyState === "complete") {
        window.setTimeout(runPrint, 400);
    } else {
        printWindow.addEventListener("load", () => window.setTimeout(runPrint, 400));
    }
};

const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};

/** تنزيل فاتورة عميل واحدة PDF أو Excel من السيرفر. */
export const downloadInvoiceFile = async (
    statement: ClientInvoiceStatement,
    format: InvoiceExportFormat
) => {
    const month = statement.month;
    const response = await apiClient.get<Blob>(
        `/agency/invoices/${statement.clientId}/export/${format}?month=${month}`,
        { responseType: "blob" } as any
    );
    triggerDownload(new Blob([response.data]), `${invoiceFileName(statement)}.${format}`);
};

/** تنزيل كل فواتير الشهر PDF أو Excel. */
export const downloadInvoicesFile = async (format: InvoiceExportFormat, month: string) => {
    const response = await apiClient.get<Blob>(`/agency/invoices/export/${format}?month=${month}`, {
        responseType: "blob",
    } as any);
    triggerDownload(new Blob([response.data]), `agency-invoices-${month}.${format}`);
};

/** توليد رابط HTML عام (بدون تسجيل دخول) لفاتورة العميل على دومين الشركة. */
export const createInvoiceShareLink = async (clientId: string, month: string) => {
    const response = await apiClient.post<{
        success: boolean;
        data: { token: string; path: string; host?: string; url?: string; expiresAt: string };
    }>("/agency/invoices/share-link", { clientId, month });
    const data = response.data?.data;
    if (!data?.path) throw new Error("لم يرجع السيرفر رابطًا صالحًا");

    // محليًا مفيش دومين شركة، فبنستخدم أوريجن الفرونت الحالي.
    const hostname = window.location.hostname;
    const isLocalHost =
        hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname.endsWith(".localhost") ||
        hostname.endsWith(".lvh.me") ||
        /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);

    if (!isLocalHost && data.url) return data.url;
    return `${window.location.origin}${data.path}`;
};
