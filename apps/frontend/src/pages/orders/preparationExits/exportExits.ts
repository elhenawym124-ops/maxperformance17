import type { TFunction } from "i18next";
import {
  getActorDisplay,
  getRowBadgeText,
  getRowDestination,
  getStatusInfo,
  toLocalDateString,
  type PreparationExitRow,
} from "./preparationExitsApi";

const WHEN_COL_INDEX = 9;
const DATE_FORMAT = "yyyy-mm-dd hh:mm";
const COLUMN_WIDTHS = [16, 22, 16, 18, 22, 18, 18, 20, 28, 20, 18, 18];

export type ExitExportRow = Record<string, string | Date>;

const parseExitDate = (iso: string | null): Date | "" => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date;
};

export const buildExitsExportRows = (
  rows: PreparationExitRow[],
  statusNames: Record<string, string>,
  t: TFunction,
): ExitExportRow[] =>
  rows.map((row) => {
    const actor = getActorDisplay(row.by, t);
    const movedBy = actor.isAuto
      ? `${actor.label} (${t("preparationExits.autoTag")})`
      : actor.label;
    return {
      [t("preparationExits.export.orderNumber")]: row.orderNumber,
      [t("preparationExits.export.customerName")]: row.customerName || "",
      [t("preparationExits.export.customerPhone")]: row.customerPhone || "",
      [t("preparationExits.export.wasIn")]: row.fromStage
        ? getStatusInfo(row.fromStage, statusNames).label
        : "",
      [t("preparationExits.export.wentTo")]: getRowDestination(
        row,
        statusNames,
        t,
      ),
      [t("preparationExits.export.toStatus")]: row.toStatus
        ? getStatusInfo(row.toStatus, statusNames).label
        : "",
      [t("preparationExits.export.note")]: getRowBadgeText(row, t),
      [t("preparationExits.export.movedBy")]: movedBy,
      [t("preparationExits.export.reason")]: row.reason || "",
      [t("preparationExits.export.when")]: parseExitDate(row.at),
      [t("preparationExits.export.now")]: getStatusInfo(
        row.nowStatus,
        statusNames,
      ).label,
      [t("preparationExits.export.trackingNumber")]: row.trackingNumber || "",
    };
  });

export const createExitsWorkbook = async (
  rows: PreparationExitRow[],
  statusNames: Record<string, string>,
  t: TFunction,
) => {
  const XLSX = await import("xlsx");
  const exportRows = buildExitsExportRows(rows, statusNames, t);
  const sheet = XLSX.utils.json_to_sheet(exportRows, { cellDates: true });

  for (let rowIdx = 1; rowIdx <= exportRows.length; rowIdx += 1) {
    const addr = XLSX.utils.encode_cell({ r: rowIdx, c: WHEN_COL_INDEX });
    const cell = sheet[addr];
    if (cell && cell.t === "d") {
      cell.z = DATE_FORMAT;
    }
  }

  sheet["!cols"] = COLUMN_WIDTHS.map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, t("preparationExits.export.sheetName"));
  book.Workbook = { Views: [{ RTL: true }] };
  return { XLSX, book };
};

export const downloadExitsWorkbook = async (
  rows: PreparationExitRow[],
  statusNames: Record<string, string>,
  t: TFunction,
) => {
  const { XLSX, book } = await createExitsWorkbook(rows, statusNames, t);
  XLSX.writeFile(
    book,
    `preparation-exits-${toLocalDateString(new Date())}.xlsx`,
  );
};
