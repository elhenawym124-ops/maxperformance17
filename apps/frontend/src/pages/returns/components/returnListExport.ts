import type { ReturnRequest } from "../../../services/returnService";
import { formatReturnDate } from "./returnDateFormat";
import { WHATSAPP_STATUS_CONFIG } from "./returnWhatsappUtils";

/** Arabic column headers are part of the export format, independent of UI language. */
export const buildReturnExportRows = (
  requests: ReturnRequest[],
  responsiblePartyLabel: (role?: string | null) => string,
) =>
  requests.map((r) => {
    const money = (value?: number | null) =>
      value === undefined || value === null ? "" : Number(value);
    const status = r.whatsappSummary?.status || "NOT_SENT";
    return {
      "رقم الطلب": r.order?.orderNumber || "",
      "العميل": `${r.customer?.firstName ?? ""} ${r.customer?.lastName ?? ""}`.trim(),
      "الهاتف": r.customer?.phone || "",
      "السبب": r.reason?.reason || "",
      "المسؤول": r.responsibleParty ? responsiblePartyLabel(r.responsibleParty) : "",
      "كود الشحنة": r.trackingNumber || r.order?.turboTrackingNumber || "",
      "نوع المرتجع": r.returnType?.name || "",
      "تكلفة الشحن الراجع": money(r.shippingReturnCost),
      "صافي التسوية": money(r.settlementAmount),
      "حالة الواتساب": (WHATSAPP_STATUS_CONFIG[status] || WHATSAPP_STATUS_CONFIG.NOT_SENT).label,
      "التاريخ": formatReturnDate(r.createdAt),
    };
  });

/** Writes an RTL workbook; xlsx is loaded on demand to keep it out of the route chunk. */
export const downloadReturnsWorkbook = async (
  rows: ReturnType<typeof buildReturnExportRows>,
) => {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [14, 22, 14, 24, 14, 18, 16, 16, 14, 14, 12].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "المرتجعات");
  book.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(book, `returns-${new Date().toISOString().slice(0, 10)}.xlsx`);
};
