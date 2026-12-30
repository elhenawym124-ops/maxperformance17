import type { TFunction } from "i18next";
import { getStatusDisplay } from "../../../utils/statusRegistry";
import {
  formatExitDateTime,
  getActorDisplay,
  getGroupLabel,
  toLocalDateString,
  type PreparationExitRow,
} from "./preparationExitsApi";

export const buildExitsExportRows = (
  rows: PreparationExitRow[],
  t: TFunction,
  lang: string,
) =>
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
        ? getStatusDisplay(row.fromStage).label
        : "",
      [t("preparationExits.export.wentTo")]: getGroupLabel(row.group, t),
      [t("preparationExits.export.toStatus")]: row.toStatus
        ? getStatusDisplay(row.toStatus).label
        : "",
      [t("preparationExits.export.movedBy")]: movedBy,
      [t("preparationExits.export.reason")]: row.reason || "",
      [t("preparationExits.export.when")]: formatExitDateTime(row.at, lang),
      [t("preparationExits.export.now")]: getStatusDisplay(row.nowStatus).label,
      [t("preparationExits.export.trackingNumber")]: row.trackingNumber || "",
    };
  });

export const downloadExitsWorkbook = async (
  rows: ReturnType<typeof buildExitsExportRows>,
  sheetName: string,
) => {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet["!cols"] = [16, 22, 16, 18, 22, 18, 20, 28, 22, 18, 18].map((wch) => ({
    wch,
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  book.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(
    book,
    `preparation-exits-${toLocalDateString(new Date())}.xlsx`,
  );
};
