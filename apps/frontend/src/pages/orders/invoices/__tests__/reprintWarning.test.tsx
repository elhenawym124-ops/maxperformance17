import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PrintMultipleInvoices from "../../PrintMultipleInvoices";
import { useInvoicePrint } from "../../../../components/orders/useInvoicePrint";
import { apiClient } from "../../../../services/apiClient";
import { printClean } from "../../../../utils/printClean";

jest.mock("jsbarcode", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../../../services/apiClient", () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock("../../../../utils/printClean", () => ({ printClean: jest.fn() }));
jest.mock("../../../../hooks/useInvoiceSettings", () => {
  const settings = {};
  return { useInvoiceSettings: () => ({ settings, loading: false }) };
});
jest.mock("../../../../hooks/useAuthSimple", () => ({
  useOptionalAuth: () => undefined,
}));
jest.mock("react-i18next", () => {
  const i18n = { dir: () => "rtl", language: "ar" };
  const t = (key: string) => key;
  return {
    useTranslation: () => ({ t, i18n }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const K = "orders.invoice.reprint.";
const invoices: Record<string, object> = {};
const addInvoice = (id: string, printCount: number) => {
  invoices[id] = {
    id,
    invoiceNumber: `INV-${id}`,
    printCount,
    printedAt: printCount ? "2026-12-23T10:48:37.305Z" : null,
    lastPrintedBy: printCount ? "Nora Ali" : null,
    companyName: "سوفي",
    customerName: "أحمد",
    paymentStatus: "PENDING",
    currency: "EGP",
    subtotal: 1, tax: 0, shipping: 0, discount: 0, totalAmount: 1,
    order: {
      orderNumber: `ORD-${id}`,
      orderItems: [{ productName: `منتج ${id}`, quantity: 1, price: 1, total: 1 }],
    },
  };
};

const recorded = () => (apiClient.post as jest.Mock).mock.calls.map(([url]) => url);
const wait = (ms: number) => act(() => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
const openPage = (ids: string) =>
  render(
    <MemoryRouter initialEntries={[`/orders/invoices/print-multiple?ids=${ids}`]}>
      <PrintMultipleInvoices />
    </MemoryRouter>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(invoices).forEach((id) => delete invoices[id]);
  (apiClient.get as jest.Mock).mockImplementation((url: string) =>
    Promise.resolve({ data: { success: true, data: invoices[url.split("/").pop() as string] } }));
  (apiClient.post as jest.Mock).mockResolvedValue({ data: {} });
});

describe("bulk print page", () => {
  it("prints straight away when nothing was printed before", async () => {
    addInvoice("a", 0);
    addInvoice("b", 0);
    openPage("a,b");
    await waitFor(() => expect(printClean).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(recorded()).toEqual(["/order-invoices/a/print", "/order-invoices/b/print"]);
    expect(screen.queryByText(`${K}titleMany`)).toBeNull();
  });

  it("waits for an answer, and cancelling neither prints nor counts", async () => {
    addInvoice("a", 2);
    addInvoice("b", 0);
    openPage("a,b");
    expect(await screen.findByText(`${K}titleMany`)).toBeInTheDocument();
    expect(screen.getByText(/Nora Ali/)).toBeInTheDocument();
    await wait(1600);
    fireEvent.click(screen.getByText(`${K}cancel`));
    await wait(1600);
    expect(printClean).not.toHaveBeenCalled();
    expect(recorded()).toEqual([]);

    // The toolbar button asks again instead of printing silently.
    fireEvent.click(screen.getByText(/طباعة \(2\)/));
    expect(await screen.findByText(`${K}titleMany`)).toBeInTheDocument();
  });

  it("prints only the new invoices, once, even though the layout changes", async () => {
    addInvoice("a", 1);
    addInvoice("b", 0);
    addInvoice("c", 1);
    openPage("a,b,c");
    fireEvent.click(await screen.findByText(`${K}onlyNew`));
    await waitFor(() => expect(printClean).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await wait(1600);
    expect(printClean).toHaveBeenCalledTimes(1);
    expect(recorded()).toEqual(["/order-invoices/b/print"]);
    expect(screen.queryByText("منتج a")).toBeNull();
  });

  it("prints everything again when confirmed", async () => {
    addInvoice("a", 1);
    addInvoice("b", 1);
    openPage("a,b");
    fireEvent.click(await screen.findByText(`${K}all`));
    expect(screen.queryByText(`${K}onlyNew`)).toBeNull();
    await waitFor(() => expect(printClean).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(recorded()).toHaveLength(2);
  });
});

describe("single invoice print", () => {
  const Single = () => {
    const { requestPrint, reprintDialog } = useInvoicePrint("a");
    return (<>{reprintDialog}<button onClick={() => void requestPrint()}>print</button></>);
  };

  it("records and prints a new invoice", async () => {
    addInvoice("a", 0);
    render(<Single />);
    fireEvent.click(screen.getByText("print"));
    await waitFor(() => expect(printClean).toHaveBeenCalledTimes(1));
    expect(recorded()).toEqual(["/order-invoices/a/print"]);
  });

  it("asks first when it was printed before", async () => {
    addInvoice("a", 1);
    render(<Single />);
    fireEvent.click(screen.getByText("print"));
    fireEvent.click(await screen.findByText(`${K}again`));
    await waitFor(() => expect(printClean).toHaveBeenCalledTimes(1));
    expect(recorded()).toEqual(["/order-invoices/a/print"]);
  });
});
