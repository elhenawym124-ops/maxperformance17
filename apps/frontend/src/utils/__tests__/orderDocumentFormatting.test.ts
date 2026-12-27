import {
  dateModeToFlags,
  expandOrderDocumentItems,
  formatOrderDocumentDate,
  getDocumentDateMode,
  getItemQuantityMode,
  resolveOrderDocumentDates,
} from "../orderDocumentFormatting";

describe("orderDocumentFormatting", () => {
  describe("date mode helpers", () => {
    it("maps between boolean flags and all four date display modes", () => {
      expect(getDocumentDateMode({ showOrderDate: false, showPrintDate: false })).toBe("none");
      expect(getDocumentDateMode({ showOrderDate: true, showPrintDate: false })).toBe("order");
      expect(getDocumentDateMode({ showOrderDate: false, showPrintDate: true })).toBe("print");
      expect(getDocumentDateMode({ showOrderDate: true, showPrintDate: true })).toBe("both");

      expect(dateModeToFlags("none")).toEqual({ showOrderDate: false, showPrintDate: false });
      expect(dateModeToFlags("order")).toEqual({ showOrderDate: true, showPrintDate: false });
      expect(dateModeToFlags("print")).toEqual({ showOrderDate: false, showPrintDate: true });
      expect(dateModeToFlags("both")).toEqual({ showOrderDate: true, showPrintDate: true });
    });

    it("resolves quantity display mode", () => {
      expect(getItemQuantityMode({ splitItemQuantityRows: false })).toBe("grouped");
      expect(getItemQuantityMode({ splitItemQuantityRows: true })).toBe("split");
      expect(getItemQuantityMode(undefined)).toBe("grouped");
    });
  });

  describe("formatOrderDocumentDate & resolveOrderDocumentDates", () => {
    const sampleDate = new Date(2026, 11, 25, 14, 5, 0); // 25/12/2026 02:05 PM local
    const samplePrint = new Date(2026, 11, 26, 9, 30, 0); // 26/12/2026 09:30 AM local

    it("formats date-only and date-with-time cleanly", () => {
      expect(formatOrderDocumentDate(sampleDate, { includeTime: false })).toBe("25/12/2026");
      expect(formatOrderDocumentDate(sampleDate, { includeTime: true })).toBe("25/12/2026 - 02:05 م");
      expect(formatOrderDocumentDate(samplePrint, { includeTime: true })).toBe("26/12/2026 - 09:30 ص");
      expect(formatOrderDocumentDate(sampleDate, { includeTime: true, isEnglish: true })).toBe("25/12/2026 - 02:05 PM");
    });

    it("returns empty string for null, invalid, or epoch-zero dates", () => {
      expect(formatOrderDocumentDate(null)).toBe("");
      expect(formatOrderDocumentDate("")).toBe("");
      expect(formatOrderDocumentDate("not-a-date")).toBe("");
      expect(formatOrderDocumentDate(new Date(0).toISOString())).toBe("");
    });

    it("resolves none, order-only, print-only, and both dates", () => {
      expect(
        resolveOrderDocumentDates({
          orderDate: sampleDate,
          printedAt: samplePrint,
          settings: { showOrderDate: false, showPrintDate: false },
        }),
      ).toEqual([]);

      expect(
        resolveOrderDocumentDates({
          orderDate: sampleDate,
          printedAt: samplePrint,
          settings: { showOrderDate: true, showPrintDate: false },
        }),
      ).toEqual([{ kind: "order", label: "تاريخ الطلب", value: "25/12/2026" }]);

      expect(
        resolveOrderDocumentDates({
          orderDate: sampleDate,
          printedAt: samplePrint,
          settings: { showOrderDate: false, showPrintDate: true, showDateTime: true },
        }),
      ).toEqual([{ kind: "print", label: "تاريخ الطباعة", value: "26/12/2026 - 09:30 ص" }]);

      expect(
        resolveOrderDocumentDates({
          orderDate: sampleDate,
          printedAt: samplePrint,
          settings: { showOrderDate: true, showPrintDate: true },
        }),
      ).toEqual([
        { kind: "order", label: "تاريخ الطلب", value: "25/12/2026" },
        { kind: "print", label: "تاريخ الطباعة", value: "26/12/2026" },
      ]);
    });
  });

  describe("expandOrderDocumentItems", () => {
    it("keeps rows grouped when splitItemQuantityRows is false", () => {
      const items = [{ id: "a", productName: "حذاء", quantity: 3, price: 200, total: 600 }];
      const result = expandOrderDocumentItems(items, false);
      expect(result).toHaveLength(1);
      expect(result[0].quantity).toBe(3);
      expect(result[0].__pieceIndex).toBeUndefined();
    });

    it("splits multi-quantity items into 1 row per piece and preserves exact line totals", () => {
      const items = [
        { id: "a", productName: "حذاء", quantity: 3, price: 33.33, total: 100 },
        { id: "b", productName: "شنطة", quantity: 1, price: 250, total: 250 },
      ];
      const result = expandOrderDocumentItems(items, true);
      expect(result).toHaveLength(4);
      expect(result.slice(0, 3).map((r) => ({
        id: r.id,
        quantity: r.quantity,
        total: r.total,
        piece: `${r.__pieceIndex}/${r.__pieceCount}`,
      }))).toEqual([
        { id: "a__p1", quantity: 1, total: 33.33, piece: "1/3" },
        { id: "a__p2", quantity: 1, total: 33.33, piece: "2/3" },
        { id: "a__p3", quantity: 1, total: 33.34, piece: "3/3" },
      ]);
      const summed = result.slice(0, 3).reduce((acc, r) => acc + Number(r.total), 0);
      expect(Math.round(summed * 100) / 100).toBe(100);
      expect(result[3].id).toBe("b");
      expect(result[3].__pieceCount).toBeUndefined();
    });

    it("does not split fractional quantities or extreme outliers", () => {
      const items = [
        { id: "f", productName: "قماش", quantity: 1.5, price: 100, total: 150 },
        { id: "x", productName: "جملة", quantity: 500, price: 1, total: 500 },
      ];
      const result = expandOrderDocumentItems(items, true);
      expect(result).toHaveLength(2);
      expect(result[0].quantity).toBe(1.5);
      expect(result[1].quantity).toBe(500);
    });
  });
});
