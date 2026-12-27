import { buildSingleLabelDocument } from "../printShippingLabel";
import type { OrderDetailsType } from "../../pages/orders/types";

jest.mock("jsbarcode", () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock("../deviceFingerprint", () => ({
  isPersonalDevice: () => false,
}));

const sampleOrder: OrderDetailsType = {
  id: "ord-1",
  orderNumber: "ORD-1001",
  customerName: "منى محمد",
  customerPhone: "01012345678",
  customerAddress: "شارع التحرير 15",
  city: "الدقي",
  governorate: "الجيزة",
  status: "PREPARING",
  paymentStatus: "PENDING",
  paymentMethod: "CASH",
  subtotal: 600,
  shipping: 50,
  tax: 0,
  discount: 0,
  total: 650,
  currency: "EGP",
  notes: "",
  createdAt: new Date(2026, 11, 20, 15, 45, 0).toISOString(),
  items: [
    {
      id: "it-1",
      productId: "p-1",
      productName: "حذاء سهرة",
      productColor: "أسود",
      productSize: "38",
      productSku: "SH-38",
      price: 200,
      quantity: 3,
      total: 600,
    },
  ],
};

const frozenPrintTime = new Date(2026, 11, 26, 10, 15, 0);

describe("buildSingleLabelDocument dates & quantity split options", () => {
  it("hides dates and keeps grouped quantity row by default", () => {
    const html = buildSingleLabelDocument(sampleOrder, "سوان", null, {}, frozenPrintTime);
    expect(html).not.toContain("تاريخ الطلب");
    expect(html).not.toContain("تاريخ الطباعة");
    expect(html).toContain("الدقي");
    expect(html.match(/حذاء سهرة/g)).toHaveLength(1);
    expect(html).not.toContain("(1/3)");
  });

  it("renders order date only when showOrderDate is enabled", () => {
    const html = buildSingleLabelDocument(
      sampleOrder,
      "سوان",
      null,
      { showOrderDate: true, showPrintDate: false },
      frozenPrintTime,
    );
    expect(html).toContain("تاريخ الطلب");
    expect(html).toContain("20/12/2026");
    expect(html).not.toContain("تاريخ الطباعة");
  });

  it("renders print date with time when showPrintDate and showDateTime are enabled", () => {
    const html = buildSingleLabelDocument(
      sampleOrder,
      "سوان",
      null,
      { showOrderDate: false, showPrintDate: true, showDateTime: true },
      frozenPrintTime,
    );
    expect(html).not.toContain("تاريخ الطلب");
    expect(html).toContain("تاريخ الطباعة");
    expect(html).toContain("26/12/2026 - 10:15 ص");
  });

  it("renders both order date and print date when both are enabled", () => {
    const html = buildSingleLabelDocument(
      sampleOrder,
      "سوان",
      null,
      { showOrderDate: true, showPrintDate: true },
      frozenPrintTime,
    );
    expect(html).toContain("تاريخ الطلب");
    expect(html).toContain("20/12/2026");
    expect(html).toContain("تاريخ الطباعة");
    expect(html).toContain("26/12/2026");
  });

  it("splits each piece into its own row when splitItemQuantityRows is enabled", () => {
    const html = buildSingleLabelDocument(
      sampleOrder,
      "سوان",
      null,
      { splitItemQuantityRows: true },
      frozenPrintTime,
    );
    expect(html.match(/حذاء سهرة/g)).toHaveLength(3);
    expect(html).toContain("(1/3)");
    expect(html).toContain("(2/3)");
    expect(html).toContain("(3/3)");
  });
});
