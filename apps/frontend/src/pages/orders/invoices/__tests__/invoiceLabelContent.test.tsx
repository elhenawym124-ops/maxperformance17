import React from "react";
import { render, screen } from "@testing-library/react";
import InvoiceContent, { type InvoiceData } from "../../../../components/orders/InvoiceContent";

jest.mock("jsbarcode", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const baseInvoice = (overrides: Partial<InvoiceData> = {}): InvoiceData => ({
  companyName: "سوان",
  customerName: "أحمد",
  customerPhone: "01000000000",
  paymentStatus: "PENDING",
  order: {
    orderNumber: "ORD-1",
    orderItems: [
      { id: "1", productName: "منتج أول", productSku: "SKU-1", quantity: 1, price: 100, total: 100 },
      { id: "2", productName: "منتج ثاني", productSku: "SKU-2", quantity: 1, price: 200, total: 200 },
    ],
  },
  ...overrides,
});

describe("InvoiceContent label", () => {
  it("renders every product row of the given page chunk", () => {
    render(<InvoiceContent invoice={baseInvoice()} compact />);
    expect(screen.getByText("منتج أول")).toBeInTheDocument();
    expect(screen.getByText("منتج ثاني")).toBeInTheDocument();
  });

  it("renders only the page chunk products so continuation labels never overflow", () => {
    render(
      <InvoiceContent
        invoice={baseInvoice()}
        compact
        page={{
          pageIndex: 1,
          totalPages: 2,
          isFirst: false,
          isLast: true,
          chunkItems: [{ id: "2", productName: "منتج ثاني", quantity: 1, price: 200, total: 200 }],
        }}
      />,
    );
    expect(screen.queryByText("منتج أول")).not.toBeInTheDocument();
    expect(screen.getByText("منتج ثاني")).toBeInTheDocument();
  });

  it("shows the page badge only when a label is split", () => {
    const { rerender } = render(<InvoiceContent invoice={baseInvoice()} compact />);
    expect(screen.queryByText(/صفحة/)).not.toBeInTheDocument();
    rerender(
      <InvoiceContent
        invoice={baseInvoice()}
        compact
        page={{ pageIndex: 1, totalPages: 3, isFirst: false, isLast: false, chunkItems: [] }}
      />,
    );
    expect(screen.getByText("صفحة 2/3")).toBeInTheDocument();
  });

  it("drops the notes box when the invoice has no notes (frees rows for products)", () => {
    render(<InvoiceContent invoice={baseInvoice()} compact />);
    expect(screen.queryByText("ملاحظات")).not.toBeInTheDocument();
  });

  it("keeps the notes box when notes exist", () => {
    render(<InvoiceContent invoice={baseInvoice({ notes: "اتصل قبل التوصيل" })} compact />);
    expect(screen.getByText("ملاحظات")).toBeInTheDocument();
    expect(screen.getByText("اتصل قبل التوصيل")).toBeInTheDocument();
  });
});
