import type { SheetRow } from "./invoiceSheet";

/** Which cases a doctor's sheet lists. Empty: the issued invoices, whatever stage their cases are in. */
export type DeliveryChoice = "" | "DELIVERED" | "PENDING" | "ALL";

export const DELIVERY_LABELS: Record<DeliveryChoice, string> = {
  "": "الفواتير الصادرة",
  DELIVERED: "المتسلم بس",
  PENDING: "غير المتسلم بس",
  ALL: "المتسلم وغير المتسلم",
};

export const deliveryLabel = (row: SheetRow) =>
  row.delivered === undefined ? "-" : row.delivered ? "متسلم" : "غير متسلم";

/** With both kinds, the delivered cases come first so each kind has its own total. */
export function chooseRows(rows: SheetRow[], choice: DeliveryChoice): SheetRow[] {
  if (!choice) return rows;
  const pending = rows.filter((row) => row.delivered === false);
  if (choice === "PENDING") return pending;
  if (choice === "DELIVERED") return rows.filter((row) => row.delivered);
  return [...rows.filter((row) => row.delivered !== false), ...pending];
}

export interface SheetTotal {
  label: string;
  start: number;
  end: number;
  total: number;
}

export function getSheetTotals(rows: SheetRow[], choice: DeliveryChoice = ""): SheetTotal[] {
  const part = (label: string, start: number, end: number) => ({
    label,
    start,
    end,
    total: rows.slice(start, end).reduce((sum, row) => sum + row.total, 0),
  });
  if (choice !== "ALL") return [part("الإجمالي", 0, rows.length)];
  const split = rows.length - rows.filter((row) => row.delivered === false).length;
  return [part("إجمالي المتسلم", 0, split), part("إجمالي غير المتسلم", split, rows.length)];
}
