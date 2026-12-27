import { getInvoicePages, type InvoiceData, ITEMS_PER_PAGE } from "../../../../components/orders/InvoiceContent";

const buildInvoice = (itemCount: number): InvoiceData => ({
  companyName: "سوان",
  customerName: "عميل",
  paymentStatus: "PENDING",
  order: {
    orderNumber: "ORD-1",
    orderItems: Array.from({ length: itemCount }, (_, i) => ({
      id: `item-${i}`,
      productName: `منتج ${i + 1}`,
      quantity: 1,
      price: 100,
      total: 100,
    })),
  },
});

describe("getInvoicePages", () => {
  it("keeps a short invoice on a single label", () => {
    const pages = getInvoicePages(buildInvoice(3), 6);
    expect(pages).toHaveLength(1);
    expect(pages[0].chunkItems).toHaveLength(3);
    expect(pages[0].totalPages).toBe(1);
  });

  it("spills overflowing products into continuation labels instead of dropping them", () => {
    const pages = getInvoicePages(buildInvoice(13), 6);
    expect(pages).toHaveLength(3);
    expect(pages.map((p) => p.chunkItems.length)).toEqual([6, 6, 1]);
    expect(pages[0].isFirst).toBe(true);
    expect(pages[2].isLast).toBe(true);
    expect(pages.flatMap((p) => p.chunkItems)).toHaveLength(13);
  });

  it("never splits when the measured capacity is unlimited", () => {
    const pages = getInvoicePages(buildInvoice(13), Number.POSITIVE_INFINITY);
    expect(pages).toHaveLength(1);
    expect(pages[0].chunkItems).toHaveLength(13);
  });

  it("falls back to one label when capacity is zero or invalid", () => {
    expect(getInvoicePages(buildInvoice(5), 0)).toHaveLength(1);
    expect(getInvoicePages(buildInvoice(5), -2)[0].chunkItems).toHaveLength(5);
  });

  it("defaults to ITEMS_PER_PAGE", () => {
    const pages = getInvoicePages(buildInvoice(ITEMS_PER_PAGE + 1));
    expect(pages).toHaveLength(2);
    expect(pages[0].chunkItems).toHaveLength(ITEMS_PER_PAGE);
  });

  it("always returns one label for an invoice without items", () => {
    const pages = getInvoicePages({ companyName: "سوان", customerName: "عميل", paymentStatus: "PENDING" }, 6);
    expect(pages).toHaveLength(1);
    expect(pages[0].chunkItems).toHaveLength(0);
  });

  it("paginates expanded per-piece rows when splitItemQuantityRows is enabled", () => {
    const multiQtyInvoice: InvoiceData = {
      companyName: "سوان",
      customerName: "عميل",
      paymentStatus: "PENDING",
      order: {
        orderNumber: "ORD-QTY",
        orderItems: [
          { id: "item-a", productName: "منتج أ", quantity: 3, price: 100, total: 300 },
          { id: "item-b", productName: "منتج ب", quantity: 3, price: 200, total: 600 },
        ],
      },
    };

    const groupedPages = getInvoicePages(multiQtyInvoice, 4, { splitItemQuantityRows: false });
    expect(groupedPages).toHaveLength(1);
    expect(groupedPages[0].chunkItems).toHaveLength(2);

    const splitPages = getInvoicePages(multiQtyInvoice, 4, { splitItemQuantityRows: true });
    expect(splitPages).toHaveLength(2);
    expect(splitPages.map((p) => p.chunkItems.length)).toEqual([4, 2]);
    expect(splitPages.flatMap((p) => p.chunkItems).every((item) => item.quantity === 1)).toBe(true);
  });
});
