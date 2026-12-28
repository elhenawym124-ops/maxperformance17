import { randomUUID } from "crypto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PosPage from "../PosPage";
import { companyAwareApi } from "../../../services/companyAwareApi";

jest.mock("../../../config", () => ({
  config: {
    apiUrl: "/api/v1",
  },
}));

jest.mock("../../../config/environment", () => ({
  envConfig: {
    apiUrl: "/api/v1",
    backendUrl: "http://localhost:3007",
  },
}));

jest.mock("../../../services/authService", () => ({
  authService: {
    getAccessToken: jest.fn(() => "test-token"),
  },
}));

jest.mock("../../../hooks/useTheme", () => ({
  useTheme: () => ({
    actualTheme: "light",
    toggleTheme: jest.fn(),
  }),
}));

jest.mock("../../../services/companyAwareApi", () => ({
  companyAwareApi: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

Object.defineProperty(globalThis.crypto, "randomUUID", {
  value: randomUUID,
  configurable: true,
});

const serve = (settings: object, mode: string, tables: object[] = []) =>
  (companyAwareApi.get as jest.Mock).mockImplementation(async (url: string) => {
    if (url.startsWith("/pos/catalog?cursor=")) {
      return { data: { data: { products: buildProducts().slice(8), nextCursor: null } } };
    }
    if (url.startsWith("/pos/catalog")) {
      return { data: { data: { products: buildProducts().slice(0, 8), nextCursor: "product-8" } } };
    }
    if (url === "/pos/bootstrap") return { data: { data: { settings, mode } } };
    if (url === "/cafe/tables") return { data: { success: true, data: tables } };
    return { data: { success: true, data: [] } };
  });

const buildProducts = () =>
  Array.from({ length: 9 }, (_, index) => ({
    id: `product-${index + 1}`,
    name: `Product ${index + 1}`,
    price: "100",
    sku: `SKU-${index + 1}`,
    category: { name: "Category" },
    mainImage: `/uploads/products/product-${index + 1}.jpg`,
    images: [],
    stock: 10,
  }));

const mockPrintWindows = () => {
  const htmls: string[] = [];
  jest.spyOn(window, "open").mockImplementation(() => {
    let html = "";
    const idx = htmls.push("") - 1;
    return {
      document: {
        write: (chunk: string) => {
          html += chunk;
          htmls[idx] = html;
        },
        close: jest.fn(),
      },
      print: jest.fn(),
      close: jest.fn(),
    } as unknown as Window;
  });
  return htmls;
};

describe("PosPage product images", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    serve({ taxRate: "0", pricesIncludeTax: false }, "RETAIL");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("uses optimized responsive thumbnails instead of full product images", async () => {
    render(<PosPage />);

    const firstImage = await screen.findByAltText("Product 1");
    expect(firstImage.getAttribute("src")).toBe(
      "http://localhost:3007/uploads/products/product-1.jpg?v=2&format=webp&w=320&q=70",
    );
    expect(firstImage.getAttribute("srcset")).toContain("w=160&q=70 160w");
    expect(firstImage.getAttribute("srcset")).toContain("w=320&q=70 320w");
    expect(firstImage.getAttribute("sizes")).toContain("45vw");
    expect(firstImage).toHaveAttribute("loading", "eager");
    expect(firstImage).toHaveAttribute("decoding", "async");

    const belowFoldImage = await screen.findByAltText("Product 9");
    expect(belowFoldImage).toHaveAttribute("loading", "lazy");
  });

  it("shows a shop no restaurant tools and charges the company's own tax", async () => {
    render(<PosPage />);
    fireEvent.click(await screen.findByAltText("Product 1"));
    await waitFor(() => expect(screen.getAllByText(/^100 /).length).toBeGreaterThan(0));
    expect(screen.queryByText("الرسيبي")).toBeNull();
    expect(screen.queryByText("للبـار")).toBeNull();
    expect(screen.queryByText(/^114 /)).toBeNull();
  });

  it("shows a restaurant its tools and adds 14% when that is its rate", async () => {
    serve({ taxRate: "14", pricesIncludeTax: false }, "CAFE");
    render(<PosPage />);
    fireEvent.click(await screen.findByAltText("Product 1"));
    expect(await screen.findByText("للبـار")).toBeTruthy();
    expect(screen.getByText("الرسيبي")).toBeTruthy();
    expect(screen.getByText(/^114 /)).toBeTruthy();
  });

  it("retries a failed payment with the same sale id", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    fetchMock.mockResolvedValue({ json: async () => ({ success: true, data: { orderNumber: "POS-1" } }) });
    window.alert = jest.fn();
    render(<PosPage />);
    fireEvent.click(await screen.findByAltText("Product 1"));
    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.click(await screen.findByText("pos.k_52"));
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    fireEvent.click(screen.getByText("pos.k_52"));
    await screen.findByText("POS-1");
    const ids = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).clientSaleId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
  });

  it("prints only newly added items on a second table send and skips empty resend", async () => {
    const htmls = mockPrintWindows();
    const product1 = {
      id: "product-1",
      name: "Product 1",
      price: 100,
      images: ["/uploads/products/product-1.jpg"],
      category: "Category",
      stock: 10,
      sku: "SKU-1",
      qty: 1,
    };
    serve({ taxRate: "0", pricesIncludeTax: false }, "CAFE", [
      {
        id: "tab-1",
        tableName: "طاولة 1",
        items: [product1],
        createdAt: "2026-12-28T10:00:00.000Z",
        kotPrintedAt: "2026-12-28T10:01:00.000Z",
      },
    ]);
    (companyAwareApi.post as jest.Mock).mockResolvedValue({ data: { success: true } });

    render(<PosPage />);
    fireEvent.click(await screen.findByText("طاولة 1"));
    fireEvent.click(await screen.findByAltText("Product 2"));
    fireEvent.click(await screen.findByText("للبـار"));

    await waitFor(() => expect(htmls).toHaveLength(1));
    expect(companyAwareApi.post).toHaveBeenNthCalledWith(
      1,
      "/cafe/tables",
      expect.objectContaining({
        tabId: "tab-1",
        tableName: "طاولة 1",
        items: expect.arrayContaining([
          expect.objectContaining({ id: "product-1", qty: 1, sentQty: 1 }),
          expect.objectContaining({ id: "product-2", qty: 1 }),
        ]),
      }),
    );
    expect(companyAwareApi.post).toHaveBeenNthCalledWith(
      2,
      "/cafe/tables/tab-1/fire-kot",
      {},
    );
    expect(htmls[0]).toContain("Product 2");
    expect(htmls[0]).not.toContain("Product 1");

    // Nothing new: nothing is sent, and the last ticket is repeated only when asked for.
    (companyAwareApi.post as jest.Mock).mockClear();
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
    await waitFor(() => expect(screen.getByText("للبـار").closest("button")?.disabled).toBe(false));
    fireEvent.click(screen.getByText("للبـار"));
    expect(htmls).toHaveLength(1);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText("للبـار"));
    expect(htmls).toHaveLength(2);
    expect(htmls[1]).toContain("(إعادة)");
    expect(htmls[1]).not.toContain("Product 1");
    expect(companyAwareApi.post).not.toHaveBeenCalled();
  });

  it("does not call an item sent when the browser blocks the ticket window", async () => {
    serve({ taxRate: "0", pricesIncludeTax: false }, "CAFE");
    const alert = jest.spyOn(window, "alert").mockImplementation(() => {});
    const open = jest.spyOn(window, "open").mockReturnValue(null);
    render(<PosPage />);
    fireEvent.click(await screen.findByAltText("Product 1"));
    fireEvent.click(await screen.findByText("للبـار"));
    expect(alert).toHaveBeenCalledTimes(1);

    open.mockRestore();
    const htmls = mockPrintWindows();
    fireEvent.click(screen.getByText("للبـار"));
    await waitFor(() => expect(htmls[0]).toContain("Product 1"));
  });

  it("hides receipt kitchen button when all items are sent and prints only unsent items otherwise", async () => {
    const htmls = mockPrintWindows();
    const fetchMock = global.fetch as jest.Mock;
    fetchMock
      .mockResolvedValueOnce({ json: async () => ({ success: true, data: { orderNumber: "POS-10" } }) })
      .mockResolvedValueOnce({ json: async () => ({ success: true, data: { orderNumber: "POS-11" } }) });
    serve({ taxRate: "0", pricesIncludeTax: false }, "CAFE");

    render(<PosPage />);
    // Order 1: fire Product 1, then pay -> no kitchen button on receipt
    fireEvent.click(await screen.findByAltText("Product 1"));
    fireEvent.click(await screen.findByText("للبـار"));
    await waitFor(() => expect(htmls).toHaveLength(1));

    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.click(await screen.findByText("pos.k_52"));
    await screen.findByText("POS-10");
    expect(screen.queryByText("تذكرة البار")).toBeNull();
    fireEvent.click(screen.getByText("pos.k_55"));

    // Order 2: fire Product 1, add Product 2 (unsent), then pay -> prints only Product 2
    fireEvent.click(await screen.findByAltText("Product 1"));
    fireEvent.click(await screen.findByText("للبـار"));
    await waitFor(() => expect(htmls).toHaveLength(2));
    fireEvent.click(await screen.findByAltText("Product 2"));

    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.click(await screen.findByText("pos.k_52"));
    await screen.findByText("POS-11");
    const kitchenBtn = screen.getByText("تذكرة البار");
    fireEvent.click(kitchenBtn);
    await waitFor(() => expect(htmls).toHaveLength(3));
    expect(htmls[2]).toContain("Product 2");
    expect(htmls[2]).not.toContain("Product 1");
  });

  it("opens and closes the phone bill panel and closes it after parking a table", async () => {
    (companyAwareApi.post as jest.Mock).mockResolvedValue({ data: { success: true } });

    render(<PosPage />);
    const openCartBtn = await screen.findByRole("button", { name: "السلة" });
    expect(openCartBtn.textContent).toContain("0");

    const billPanel = screen
      .getByRole("button", { name: "رجوع للمنتجات" })
      .closest("div.min-h-0");
    expect(billPanel).not.toBeNull();
    expect(billPanel?.className).toContain("hidden");

    // Open phone bill
    fireEvent.click(openCartBtn);
    expect(billPanel?.className).not.toContain("hidden");
    expect(billPanel?.className).toContain("absolute");
    expect(billPanel?.className).toContain("inset-0");

    // Close via back button
    fireEvent.click(screen.getByRole("button", { name: "رجوع للمنتجات" }));
    expect(billPanel?.className).toContain("hidden");

    // Reopen with item and park on a table -> auto-closes bill
    fireEvent.click(await screen.findByAltText("Product 1"));
    fireEvent.click(openCartBtn);
    expect(billPanel?.className).not.toContain("hidden");

    fireEvent.click(screen.getByTitle("تعليق الفاتورة"));
    fireEvent.click(await screen.findByRole("button", { name: "حفظ وتعليق" }));
    await waitFor(() => expect(billPanel?.className).toContain("hidden"));
  });
});
