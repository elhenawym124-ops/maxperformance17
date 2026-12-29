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

  it("hides date bar by default and shows order date, print date, or both per settings", () => {
    const orderCreatedAt = new Date(2026, 11, 20, 14, 0, 0).toISOString();
    const issueDate = new Date(2026, 11, 24, 10, 0, 0).toISOString();
    const printedAt = new Date(2026, 11, 26, 9, 30, 0);
    const inv = baseInvoice({
      issueDate,
      order: {
        orderNumber: "ORD-1",
        createdAt: orderCreatedAt,
        orderItems: [
          { id: "1", productName: "منتج أول", productSku: "SKU-1", quantity: 1, price: 100, total: 100 },
        ],
      },
    });

    const { rerender } = render(<InvoiceContent invoice={inv} printedAt={printedAt} compact />);
    expect(screen.queryByTestId("invoice-dates-bar")).not.toBeInTheDocument();

    rerender(
      <InvoiceContent
        invoice={inv}
        printedAt={printedAt}
        settings={{ showOrderDate: true, showPrintDate: false }}
        compact
      />,
    );
    expect(screen.getByTestId("invoice-date-order")).toHaveTextContent("20/12/2026");
    expect(screen.queryByTestId("invoice-date-print")).not.toBeInTheDocument();

    rerender(
      <InvoiceContent
        invoice={inv}
        printedAt={printedAt}
        settings={{ showOrderDate: false, showPrintDate: true, showDateTime: true }}
        compact
      />,
    );
    expect(screen.queryByTestId("invoice-date-order")).not.toBeInTheDocument();
    expect(screen.getByTestId("invoice-date-print")).toHaveTextContent("26/12/2026 - 09:30 ص");

    rerender(
      <InvoiceContent
        invoice={inv}
        printedAt={printedAt}
        settings={{ showOrderDate: true, showPrintDate: true }}
        compact
      />,
    );
    expect(screen.getByTestId("invoice-date-order")).toHaveTextContent("20/12/2026");
    expect(screen.getByTestId("invoice-date-print")).toHaveTextContent("26/12/2026");
  });

  it("splits multi-quantity items into separate rows when splitItemQuantityRows is enabled", () => {
    const inv = baseInvoice({
      order: {
        orderNumber: "ORD-2",
        orderItems: [
          { id: "1", productName: "بوت شتوي", productSku: "BT-1", quantity: 3, price: 300, total: 900 },
        ],
      },
    });

    const { rerender } = render(
      <InvoiceContent invoice={inv} settings={{ splitItemQuantityRows: false }} />,
    );
    expect(screen.getAllByText(/بوت شتوي/)).toHaveLength(1);
    expect(screen.queryByTestId("item-piece-badge")).not.toBeInTheDocument();

    rerender(
      <InvoiceContent invoice={inv} settings={{ splitItemQuantityRows: true }} />,
    );
    expect(screen.getAllByText(/بوت شتوي/)).toHaveLength(3);
    expect(screen.getAllByTestId("item-piece-badge").map((el) => el.textContent)).toEqual([
      "(1/3)",
      "(2/3)",
      "(3/3)",
    ]);
  });

  it.each([true, false])("prints color and size kept only in the item metadata (compact: %s)", (compact) => {
    const line = (id: string, metadata: unknown) => ({
      id, productName: "سنيكرات - سوان", quantity: 1, price: 322, total: 322,
      productColor: null, productSize: null, metadata,
    });
    render(
      <InvoiceContent
        compact={compact}
        invoice={baseInvoice({
          order: {
            orderNumber: "ORD-3",
            orderItems: [
              line("1", { attributes: { Color: "أسود برمادي", Size: "40" } }),
              line("2", JSON.stringify({ attributes: { Color: "أبيض بلمسة سودا", Size: "41" } })),
              line("3", null),
            ],
          },
        })}
      />,
    );
    const rows = screen.getAllByRole("row").slice(1).map((row) => row.textContent);
    expect(rows[0]).toMatch(/أسود برمادي \| 40/);
    expect(rows[1]).toMatch(/أبيض بلمسة سودا \| 41/);
    expect(rows[2]).toMatch(/^سنيكرات - سوان—/);
  });
});
