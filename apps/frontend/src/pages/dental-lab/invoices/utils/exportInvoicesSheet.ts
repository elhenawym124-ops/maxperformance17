import * as XLSX from "xlsx";
import type { DentalInvoice } from "../../shared";
import { deliveryLabel, getSheetTotals, type DeliveryChoice } from "./deliveryChoice";
import { getInvoiceItems, SHEET_COLUMNS, toSheetRow, type SheetRow } from "./invoiceSheet";

const HEADER = 1;
const TEXT = 2;
const DATE = 3;
const NUMBER = 4;
const TOTAL = 5;
const FIRST_DISCOUNT = 6;

const LAST_COLUMN = SHEET_COLUMNS.length - 1;

/** Excel day number of the date in Cairo, the same day the PDF prints. */
const excelDay = (iso: string) =>
  Date.parse(new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" })) / 86400000 + 25569;

/** Shows the discount beside the amount, which stays a number: 2100 %50. */
const discountFormat = (row?: SheetRow) =>
  row && row.discountPercent > 0 ? `${Number.isInteger(row.total) ? "0" : "0.00"} "%${row.discountPercent}"` : "";

/** Cancelled invoices are left out: the sheet has no status column, so their amounts would be summed unnoticed. */
export function getInvoicesSheetRows(invoices: DentalInvoice[]): SheetRow[] {
  return invoices
    .filter((inv) => inv.status !== "VOID")
    .flatMap((inv) => {
      const items = getInvoiceItems(inv);
      // An invoice entered by hand has no case, only an amount
      return (items.length ? items : [{ total: inv.total, unitPrice: inv.total, receivedDate: inv.createdAt }]).map(
        (item) => toSheetRow(inv, item)
      );
    })
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

/** The invoices page lists invoices by their own date: its file has the same dates in the same order. */
export function getInvoicesPageRows(invoices: DentalInvoice[]): SheetRow[] {
  return invoices.flatMap((inv) => getInvoicesSheetRows([inv]).map((row) => ({ ...row, date: inv.createdAt })));
}

// The free build of xlsx writes no colours, so the file gets its own style list. The look is the
// lab's own paper sheet: yellow header and total, italic text, no lines.
function stylesXml(discountFormats: string[]): string {
  const SHORT_DATE = 14; // built in: each computer shows its own short date
  const xf = (numFmt: number, font: "italic" | "bold", yellow: boolean, order: "rtl" | "ltr") =>
    `<xf numFmtId="${numFmt}" fontId="${font === "bold" ? 2 : 1}" fillId="${yellow ? 2 : 0}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="${order === "rtl" ? 2 : 1}"/></xf>`;
  const formats = discountFormats.map(
    (f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${f.replace(/"/g, "&quot;")}"/>`
  );
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    xf(0, "bold", true, "rtl"),
    xf(0, "italic", false, "rtl"),
    xf(SHORT_DATE, "bold", false, "ltr"),
    xf(0, "bold", false, "ltr"),
    xf(0, "bold", true, "ltr"),
    ...discountFormats.map((_, i) => xf(164 + i, "bold", false, "ltr")),
  ];
  const font = (look: string) => `<font>${look}<sz val="11"/><name val="Calibri"/></font>`;
  const numFmts = formats.length ? `<numFmts count="${formats.length}">${formats.join("")}</numFmts>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts}<fonts count="3">${font("")}${font("<i/>")}${font("<b/><i/>")}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

export function buildInvoicesSheet(rows: SheetRow[], delivery: DeliveryChoice = ""): Uint8Array {
  const discountFormats = [...new Set(rows.map(discountFormat).filter(Boolean))];
  const sheet = XLSX.utils.aoa_to_sheet([
    delivery ? [...SHEET_COLUMNS, "التسليم"] : SHEET_COLUMNS,
    ...rows.map((r) => [
      r.date ? excelDay(r.date) : "-",
      r.clinic,
      r.doctor,
      r.patient,
      r.units,
      r.type,
      r.price,
      r.total,
      ...(delivery ? [deliveryLabel(r)] : []),
    ]),
  ]);
  const firstTotalRow = rows.length + 1;
  const column = XLSX.utils.encode_col(LAST_COLUMN);
  getSheetTotals(rows, delivery).forEach(({ label, start, end, total }, i) => {
    XLSX.utils.sheet_add_aoa(sheet, [[label, total]], { origin: { r: firstTotalRow + i, c: LAST_COLUMN - 1 } });
    if (end > start) sheet[`${column}${firstTotalRow + i + 1}`].f = `SUM(${column}${start + 2}:${column}${end + 1})`;
  });
  sheet["!cols"] = [12, 22, 22, 26, 8, 22, delivery === "ALL" ? 20 : 10, 16, 12].map((wch) => ({ wch }));

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "الفواتير");
  book.Workbook = { Views: [{ RTL: true }] };

  const styleOf = (r: number, c: number) => {
    if (r === 0) return HEADER;
    if (r >= firstTotalRow) return TOTAL;
    if (c === 0) return DATE;
    const discount = c === LAST_COLUMN && discountFormat(rows[r - 1]);
    if (discount) return FIRST_DISCOUNT + discountFormats.indexOf(discount);
    return c === 4 || c === LAST_COLUMN - 1 || c === LAST_COLUMN ? NUMBER : TEXT;
  };
  const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })), { type: "array" });
  const sheetPath = "/xl/worksheets/sheet1.xml";
  const sheetXml = new TextDecoder()
    .decode(new Uint8Array(XLSX.CFB.find(zip, sheetPath).content))
    .replace("<sheetView ", '<sheetView showGridLines="0" ')
    .replace(/<c r="([A-Z]+\d+)"(?: s="\d+")?/g, (_, ref: string) => {
      const { r, c } = XLSX.utils.decode_cell(ref);
      return `<c r="${ref}" s="${styleOf(r, c)}"`;
    });
  XLSX.CFB.utils.cfb_add(zip, sheetPath, new TextEncoder().encode(sheetXml));
  XLSX.CFB.utils.cfb_add(zip, "/xl/styles.xml", new TextEncoder().encode(stylesXml(discountFormats)));
  return new Uint8Array(XLSX.CFB.write(zip, { type: "array", fileType: "zip", compression: true }));
}

export function downloadInvoicesSheet(rows: SheetRow[], filename: string, delivery: DeliveryChoice = ""): void {
  const url = URL.createObjectURL(
    new Blob([buildInvoicesSheet(rows, delivery) as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
