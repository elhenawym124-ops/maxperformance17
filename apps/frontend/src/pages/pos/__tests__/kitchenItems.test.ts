import { CartItem } from "../pos-page/types";
import { unsentItems, markSent } from "../pos-page/kitchenItems";

const makeItem = (overrides: Partial<CartItem> = {}): CartItem => ({
  id: "p1",
  name: "Coffee",
  price: 50,
  images: [],
  category: "Drinks",
  stock: 20,
  sku: "COF-1",
  qty: 1,
  ...overrides,
});

describe("kitchenItems", () => {
  describe("unsentItems", () => {
    it("returns full qty for items without sentQty and preserves modifiers/notes", () => {
      const modifiers = [{ id: "m1", name: "Oat milk", additionalPrice: 10 }];
      const input = [
        makeItem({ id: "p1", qty: 2, selectedModifiers: modifiers, itemNotes: "hot" }),
      ];

      const result = unsentItems(input);

      expect(result).toHaveLength(1);
      expect(result[0].qty).toBe(2);
      expect(result[0].selectedModifiers).toEqual(modifiers);
      expect(result[0].itemNotes).toBe("hot");
      expect(result[0]).not.toBe(input[0]);
      expect(input[0].qty).toBe(2);
    });

    it("returns only the unsent difference and omits fully sent or over-sent lines", () => {
      const input = [
        makeItem({ id: "p1", qty: 3, sentQty: 1 }),
        makeItem({ id: "p2", qty: 2, sentQty: 2 }),
        makeItem({ id: "p3", qty: 1, sentQty: 2 }),
        makeItem({ id: "p4", qty: 4, sentQty: 0 }),
      ];

      const result = unsentItems(input);

      expect(result.map((i) => ({ id: i.id, qty: i.qty }))).toEqual([
        { id: "p1", qty: 2 },
        { id: "p4", qty: 4 },
      ]);
      expect(input[0].qty).toBe(3);
    });
  });

  describe("markSent", () => {
    it("sets sentQty to max(sentQty || 0, qty) when printed is omitted", () => {
      const input = [
        makeItem({ id: "p1", qty: 2 }),
        makeItem({ id: "p2", qty: 3, sentQty: 1 }),
        makeItem({ id: "p3", qty: 1, sentQty: 4 }),
      ];

      const result = markSent(input);

      expect(result.map((i) => ({ id: i.id, sentQty: i.sentQty }))).toEqual([
        { id: "p1", sentQty: 2 },
        { id: "p2", sentQty: 3 },
        { id: "p3", sentQty: 4 },
      ]);
      expect(input[0].sentQty).toBeUndefined();
    });

    it("marks only the printed lines and quantities when printed is provided", () => {
      const printed = [
        makeItem({ id: "p1", qty: 2 }),
      ];
      // Simulate p1 incremented from 2 to 3 and p2 added while request was in flight
      const current = [
        makeItem({ id: "p1", qty: 3, sentQty: 0 }),
        makeItem({ id: "p2", qty: 1 }),
      ];

      const result = markSent(current, printed);

      expect(result.map((i) => ({ id: i.id, qty: i.qty, sentQty: i.sentQty }))).toEqual([
        { id: "p1", qty: 3, sentQty: 2 },
        { id: "p2", qty: 1, sentQty: undefined },
      ]);
      expect(unsentItems(result).map((i) => ({ id: i.id, qty: i.qty }))).toEqual([
        { id: "p1", qty: 1 },
        { id: "p2", qty: 1 },
      ]);
    });

    it("sums duplicate ids in printed list before incrementing sentQty", () => {
      const current = [makeItem({ id: "p1", qty: 4, sentQty: 1 })];
      const printed = [
        makeItem({ id: "p1", qty: 1 }),
        makeItem({ id: "p1", qty: 2 }),
      ];

      const result = markSent(current, printed);

      expect(result[0].sentQty).toBe(4);
      expect(unsentItems(result)).toEqual([]);
    });
  });
});
