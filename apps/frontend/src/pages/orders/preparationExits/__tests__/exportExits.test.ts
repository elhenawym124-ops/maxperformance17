import * as XLSX from "xlsx";
import type { TFunction } from "i18next";
import arDict from "../../../../locales/ar/sections/preparationExits.json";
import { createExitsWorkbook } from "../exportExits";
import type { PreparationExitRow } from "../preparationExitsApi";

jest.mock("../../../../services/apiClient", () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

const t = ((key: string, params?: Record<string, unknown>) => {
  let cur: unknown = arDict;
  for (const part of key.replace(/^preparationExits\./, "").split(".")) {
    if (cur && typeof cur === "object" && part in cur) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  if (typeof cur !== "string") return key;
  return cur.replace(/\{\{(\w+)\}\}/g, (_m, n: string) =>
    params && n in params ? String(params[n]) : "",
  );
}) as TFunction;

const pad2 = (n: number) => String(n).padStart(2, "0");

const expectedLocalFormatted = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

describe("exportExits", () => {
  it("writes a real Excel date cell with local time, note, tracking number, and custom status names", async () => {
    const iso = "2026-12-28T16:40:00.000Z";
    const rows: PreparationExitRow[] = [
      {
        id: "r1",
        orderNumber: "ORD-201",
        customerName: "منى",
        customerPhone: "01012345678",
        group: "cancelled",
        flag: "cancelled_shipped",
        early: false,
        customerAsked: false,
        wasPacked: true,
        fromStage: "PREPARING",
        toStatus: "CANCELLED",
        at: iso,
        by: { name: "أحمد", kind: "person" },
        reason: "تجربة",
        nowStatus: "WITH_CAPTAIN",
        trackingNumber: "TRK-55",
        canReturn: false,
        moves: [],
      },
      {
        id: "r2",
        orderNumber: "ORD-202",
        customerName: "علي",
        customerPhone: "01099999999",
        group: "inside",
        flag: null,
        early: false,
        customerAsked: false,
        wasPacked: false,
        fromStage: "PREPARING",
        toStatus: "READY",
        at: null,
        by: null,
        reason: null,
        nowStatus: "READY",
        trackingNumber: null,
        canReturn: false,
        moves: [],
      },
    ];

    const { book } = await createExitsWorkbook(
      rows,
      { PREPARING: "بيتحضّر", WITH_CAPTAIN: "مع الكابتن" },
      t,
    );

    const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const parsed = XLSX.read(buffer, {
      type: "buffer",
      cellDates: true,
      cellNF: true,
    });

    const sheetName = arDict.export.sheetName;
    const sheet = parsed.Sheets[sheetName];
    expect(sheet).toBeDefined();
    if (!sheet) return;

    const dateCell = sheet["J2"];
    expect(dateCell).toBeDefined();
    expect(dateCell?.t).toBe("d");
    expect(dateCell?.v).toBeInstanceOf(Date);
    expect(dateCell?.z).toBe("yyyy-mm-dd hh:mm");
    expect(dateCell?.w).toBe(expectedLocalFormatted(iso));

    expect(sheet["J3"]?.v ?? "").toBe("");
    expect(sheet["D2"]?.v).toBe("بيتحضّر");
    expect(sheet["E3"]?.v).toBe("جاهز للشحن");
    expect(sheet["G2"]?.v).toBe("اتشحنت برضه");
    expect(sheet["K2"]?.v).toBe("مع الكابتن");
    expect(sheet["L2"]?.v).toBe("TRK-55");
  });
});
