import type { DentalLabCase } from "../../shared";
import { CASE_STATUS_MAP, fmtDate, PRIORITY_CONFIG } from "../../shared";

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const num = (n: number): string => n.toLocaleString("ar-EG");

export interface PrintCasesListOptions {
  /** e.g. "تاريخ التسليم: ..." when a date filter is active */
  filterLabel?: string;
  /** Days late, 0 when the case is not overdue */
  daysOverdue: (c: DentalLabCase) => number;
}

/** Printable cases list. Dues and row actions are left out on purpose. */
export function buildCasesListHtml(
  cases: DentalLabCase[],
  { filterLabel, daysOverdue }: PrintCasesListOptions
): string {
  const headers = [
    "رقم الحالة",
    "المريض",
    "الطبيب / العيادة",
    "نوع الشغل",
    "الوحدات",
    "الأولوية",
    "الفني",
    "الحالة",
    "تاريخ الدخول",
    "تاريخ الاستحقاق",
  ];
  const rows = cases
    .map((c) => {
      const late = daysOverdue(c);
      const status = CASE_STATUS_MAP[c.status]?.label ?? c.status;
      const cells = [
        c.caseNumber || c.id.slice(0, 8),
        c.patientName,
        c.doctorName || "-",
        c.workTypeName || "-",
        num(c.unitsCount || 1),
        PRIORITY_CONFIG[c.priority]?.label ?? c.priority,
        (c.assignments ?? []).map((a) => a.technician?.name).filter(Boolean).join("، ") || "-",
        late > 0 ? `${status} (متأخر ${num(late)} يوم)` : status,
        fmtDate(c.receivedDate),
        fmtDate(c.dueDate),
      ];
      return `<tr${late > 0 ? ' class="late"' : ""}>${cells
        .map((v) => `<td>${escapeHtml(v)}</td>`)
        .join("")}</tr>`;
    })
    .join("");
  const units = cases.reduce((sum, c) => sum + (c.unitsCount || 1), 0);
  const summary = [filterLabel, `الحالات: ${num(cases.length)}`, `الوحدات: ${num(units)}`]
    .filter(Boolean)
    .map((s) => `<span>${escapeHtml(s)}</span>`)
    .join("");

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>حالات معمل الأسنان</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif; font-size: 11px; margin: 0; color: black; }
h1 { font-size: 16px; margin: 0 0 4px; }
p { display: flex; gap: 20px; margin: 0 0 8px; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 1px solid silver; padding: 4px 6px; text-align: start; }
th { font-weight: 700; border-bottom: 2px solid black; }
.late td { font-weight: 700; }
</style></head><body><h1>حالات معمل الأسنان</h1><p>${summary}</p><table><thead><tr>${headers
    .map((h) => `<th>${h}</th>`)
    .join("")}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

/** Prints through a hidden iframe, so popup blockers cannot stop it. */
export function printCasesList(cases: DentalLabCase[], options: PrintCasesListOptions): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.onafterprint = () => frame.remove();
    win.focus();
    win.print();
  };
  frame.srcdoc = buildCasesListHtml(cases, options);
  document.body.appendChild(frame);
}
