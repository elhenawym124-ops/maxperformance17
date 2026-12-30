import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { DentalInvoice } from "../../../shared";
import { chooseRows } from "../deliveryChoice";
import { buildInvoicesSheet, getInvoicesPageRows, getInvoicesSheetRows } from "../exportInvoicesSheet";

const doctor = { id: "d-1", name: "د. سارة", clinicName: "مركز الشروق" };
const consolidated: DentalInvoice = {
  id: "inv-1",
  status: "OPEN",
  total: 2700,
  paid: 0,
  remaining: 2700,
  doctorName: "د. سارة",
  doctor,
  caseDates: { "c-1": "2026-11-14T10:00:00Z", "c-2": "2026-11-02T22:30:00Z" },
  notes: JSON.stringify({
    isConsolidated: true,
    items: [
      { caseId: "c-1", patientName: "منى", doctorName: "د. رحاب", workTypeName: "PFM", unitsCount: 14, unitPrice: 300, discount: 2100, total: 2100 },
      { caseId: "c-2", patientName: "يوسف", doctorName: "د. سارة", workTypeName: "Zirconia <A&B>", unitsCount: 2, unitPrice: 300, discount: 0, total: 600 },
    ],
  }),
};
const single: DentalInvoice = {
  id: "inv-2",
  status: "PAID",
  total: 900,
  paid: 900,
  remaining: 0,
  doctorName: "د. سارة",
  doctor,
  case: { id: "c-3", patientName: "علي", doctorName: "د. سارة", receivedDate: "2026-11-20T10:00:00Z", workTypeName: "زيركون", unitsCount: 3, unitPrice: 300 },
};
const manual: DentalInvoice = { id: "inv-3", status: "OPEN", total: 150, paid: 0, remaining: 150, doctorName: "د. سارة", doctor, createdAt: "2026-11-25T10:00:00Z" };
const cancelled: DentalInvoice = { ...single, id: "inv-4", status: "VOID" };

describe("invoices Excel sheet", () => {
  const rows = getInvoicesSheetRows([single, cancelled, manual, consolidated]);
  const bytes = buildInvoicesSheet(rows);
  const book = XLSX.read(bytes, { type: "array", cellNF: true, cellFormula: true });
  const sheet = book.Sheets["الفواتير"];

  it("writes one row per case by date, without cancelled invoices, and the total last", () => {
    expect(XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" })).toEqual([
      ["التاريخ", "العيادة", "الدكتور", "المريض", "العدد", "النوع", "السعر", "الإجمالي"],
      // 22:30 UTC is already the next day in Cairo
      ["11/3/26", "مركز الشروق", "د. سارة", "يوسف", "2", "Zirconia <A&B>", "300", "600"],
      ["11/14/26", "مركز الشروق", "د. رحاب", "منى", "14", "PFM", "300", "2100 %50"],
      ["11/20/26", "مركز الشروق", "د. سارة", "علي", "3", "زيركون", "300", "900"],
      ["11/25/26", "مركز الشروق", "د. سارة", "-", "1", "-", "150", "150"],
      ["", "", "", "", "", "", "الإجمالي", "3750"],
    ]);
  });

  it("gives the invoices page file the dates and the order of its table, not the dates the cases came in", () => {
    const rows = getInvoicesPageRows([
      { ...single, createdAt: "2026-12-27T10:00:00Z" },
      { ...cancelled, createdAt: "2026-12-22T10:00:00Z" },
      { ...consolidated, createdAt: "2026-12-01T10:00:00Z" },
      manual,
    ]);
    expect(rows.map((r) => [r.date?.slice(0, 10), r.patient, r.total])).toEqual([
      ["2026-12-27", "علي", 900],
      ["2026-12-01", "يوسف", 600],
      ["2026-12-01", "منى", 2100],
      ["2026-11-25", "-", 150],
    ]);
  });

  it("lists the chosen cases with their delivery state, and a total for each kind", () => {
    const read = (choice: "DELIVERED" | "PENDING" | "ALL") => {
      const chosen = chooseRows(
        getInvoicesPageRows([
          { ...single, case: { ...single.case!, status: "READY" } },
          { ...consolidated, caseStatuses: { "c-1": "DELIVERED", "c-2": "DESIGN" } },
          manual,
        ]),
        choice
      );
      return XLSX.read(buildInvoicesSheet(chosen, choice), { type: "array", cellFormula: true }).Sheets["الفواتير"];
    };
    const lines = (sheet: XLSX.WorkSheet) =>
      (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as unknown[][]).map((r) => [r[3], r[6], r[7], r[8]]);

    expect(lines(read("DELIVERED"))).toEqual([
      ["المريض", "السعر", "الإجمالي", "التسليم"],
      ["منى", 300, 2100, "متسلم"],
      ["", "الإجمالي", 2100, ""],
    ]);
    expect(lines(read("PENDING")).slice(1)).toEqual([
      ["علي", 300, 900, "غير متسلم"],
      ["يوسف", 300, 600, "غير متسلم"],
      ["", "الإجمالي", 1500, ""],
    ]);
    const both = read("ALL");
    expect(lines(both).slice(1)).toEqual([
      ["منى", 300, 2100, "متسلم"],
      ["-", 150, 150, "-"],
      ["علي", 300, 900, "غير متسلم"],
      ["يوسف", 300, 600, "غير متسلم"],
      ["", "إجمالي المتسلم", 2250, ""],
      ["", "إجمالي غير المتسلم", 1500, ""],
    ]);
    expect([both.H6.f, both.H7.f]).toEqual(["SUM(H2:H3)", "SUM(H4:H5)"]);
  });

  it("keeps amounts as numbers so the total follows edits, right to left", () => {
    expect(sheet.H3).toMatchObject({ t: "n", v: 2100 });
    expect(sheet.H6).toMatchObject({ t: "n", v: 3750, f: "SUM(H2:H5)" });
    expect(book.Workbook?.Views?.[0]?.RTL).toBe(true);
  });

  it("looks like the lab's own sheet: yellow header and total, no grid lines", () => {
    const zip = XLSX.CFB.read(bytes, { type: "array" });
    const xml = (path: string) => new TextDecoder().decode(new Uint8Array(XLSX.CFB.find(zip, path).content));
    const sheetXml = xml("/xl/worksheets/sheet1.xml");
    expect(sheetXml).toContain('<c r="A1" s="1"');
    expect(sheetXml).toContain('<c r="H6" s="5"');
    expect(xml("/xl/styles.xml")).toContain("FFFFFF00");
    expect(sheetXml).toContain('showGridLines="0"');
    expect(sheetXml).toContain('rightToLeft="1"');
  });
});
