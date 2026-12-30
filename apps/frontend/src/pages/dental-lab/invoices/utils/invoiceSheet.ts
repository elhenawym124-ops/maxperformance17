import type { DentalInvoice } from "../../shared";
import type { ConsolidatedData, ConsolidatedItem } from "../modals/detail-modal/types";

/** The invoice table, the same on screen and in Excel: one row per case. */
export const SHEET_COLUMNS = ["التاريخ", "العيادة", "الدكتور", "المريض", "العدد", "النوع", "السعر", "الإجمالي"];

export interface SheetRow {
  date?: string;
  clinic: string;
  doctor: string;
  patient: string;
  units: number;
  type: string;
  price: number;
  total: number;
  discountPercent: number;
  /** Unknown for an amount entered by hand, which has no case */
  delivered?: boolean;
}

export function parseConsolidated(notes?: string): ConsolidatedData | null {
  if (!notes?.startsWith("{") || !notes.includes('"items"')) return null;
  try {
    const parsed = JSON.parse(notes);
    return parsed && (parsed.isConsolidated || Array.isArray(parsed.items)) ? parsed : null;
  } catch {
    return null;
  }
}

export function getInvoiceItems(invoice: DentalInvoice, data = parseConsolidated(invoice.notes)): ConsolidatedItem[] {
  if (data) {
    return (data.items || []).map((it) => ({
      ...it,
      receivedDate: it.caseId ? invoice.caseDates?.[it.caseId] : undefined,
      status: it.caseId ? invoice.caseStatuses?.[it.caseId] : undefined,
    }));
  }
  const single = invoice.case;
  return single ? [{ ...single, caseId: single.id, total: invoice.total, discount: invoice.discount }] : [];
}

export function toSheetRow(invoice: DentalInvoice, item: ConsolidatedItem): SheetRow {
  const customer = invoice.doctor;
  const total = item.total || 0;
  const discount = item.discount || 0;
  return {
    date: item.receivedDate,
    // A customer with no clinic name is itself the clinic when another doctor treated the case
    clinic:
      customer?.clinicName ||
      (item.doctorName && item.doctorName !== customer?.name ? customer?.name : "") ||
      "-",
    doctor: item.doctorName || invoice.doctorName || "-",
    patient: item.patientName || "-",
    units: item.unitsCount || 1,
    type: item.workTypeName || "-",
    price: item.unitPrice || 0,
    total,
    discountPercent: discount > 0 ? Math.round((discount / (total + discount)) * 100) : 0,
    delivered: item.status ? item.status === "DELIVERED" || item.status === "CLOSED" : undefined,
  };
}
