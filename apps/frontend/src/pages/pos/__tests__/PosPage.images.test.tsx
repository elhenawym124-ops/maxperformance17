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

const serve = (settings: object, mode: string) =>
  (companyAwareApi.get as jest.Mock).mockImplementation(async (url: string) => {
    if (url.startsWith("/pos/catalog?cursor=")) {
      return { data: { data: { products: buildProducts().slice(8), nextCursor: null } } };
    }
    if (url.startsWith("/pos/catalog")) {
      return { data: { data: { products: buildProducts().slice(0, 8), nextCursor: "product-8" } } };
    }
    if (url === "/pos/bootstrap") return { data: { data: { settings, mode } } };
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

describe("PosPage product images", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    serve({ taxRate: "0", pricesIncludeTax: false }, "RETAIL");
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
});
