import { randomUUID } from "crypto";
import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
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

jest.mock("sonner", () => ({
  toast: {
    error: jest.fn(),
    success: jest.fn(),
  },
}));

Object.defineProperty(globalThis.crypto, "randomUUID", {
  value: randomUUID,
  configurable: true,
});

let clock = Date.now();

const press = (key: string, code: string, gap: number) => {
  const target = document.activeElement as HTMLElement;
  const event = createEvent.keyDown(target, { key, code });
  clock += gap;
  Object.defineProperty(event, "timeStamp", { value: clock });
  const goesOn = fireEvent(target, event);
  if (goesOn && target instanceof HTMLInputElement && key.length === 1) {
    fireEvent.change(target, { target: { value: target.value + key } });
  }
  if (goesOn && key === "Enter" && target instanceof HTMLButtonElement) {
    target.click();
  }
};

const scan = (text: string, gap = 8, end: string | null = "Enter", pause = 1000) => {
  clock += pause;
  for (const ch of text) {
    const code = /\d/.test(ch) ? `Digit${ch}` : `Key${ch.toUpperCase()}`;
    press(ch, code, gap);
  }
  if (end) press(end, end, gap);
};

const catalogProducts = [
  {
    id: "prod-shirt",
    name: "قميص قطن",
    price: "250",
    sku: "SHIRT",
    barcode: "",
    category: { name: "ملابس" },
    images: [],
    stock: 5,
    trackInventory: true,
    variants: [
      {
        id: "var-m",
        name: "M",
        sku: "SHIRT-M",
        barcode: "6221033101234",
        price: 280,
        stock: 5,
        trackInventory: true,
      },
      {
        id: "var-l",
        name: "L",
        sku: "SHIRT-L",
        barcode: "6221033105678",
        price: 300,
        stock: 0,
        trackInventory: true,
      },
    ],
  },
  {
    id: "prod-cap",
    name: "كاب",
    price: "100",
    sku: "CAP",
    barcode: "6221033109999",
    category: { name: "اكسسوارات" },
    images: [],
    stock: 10,
    trackInventory: true,
    variants: [],
  },
];

const serve = () =>
  (companyAwareApi.get as jest.Mock).mockImplementation(async (url: string) => {
    if (url.startsWith("/pos/catalog")) {
      return { data: { data: { products: catalogProducts, nextCursor: null } } };
    }
    if (url === "/pos/bootstrap") {
      return { data: { data: { settings: { taxRate: "0", pricesIncludeTax: false }, mode: "RETAIL" } } };
    }
    if (url === "/cafe/tables") return { data: { success: true, data: [] } };
    return { data: { success: true, data: [] } };
  });

describe("PosPage sizes and scanner", () => {
  beforeEach(() => {
    clock += 10_000;
    jest.clearAllMocks();
    localStorage.clear();
    serve();
  });

  it("opens size window without adding, adds chosen size, and sends productId and variantId on checkout", async () => {
    const fetchMock = global.fetch as jest.Mock;
    fetchMock.mockResolvedValueOnce({
      json: async () => ({ success: true, data: { orderNumber: "POS-50" } }),
    });

    render(<PosPage />);
    fireEvent.click(await screen.findByText("قميص قطن"));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("قميص قطن")).toBeTruthy();
    expect(screen.queryByText("قميص قطن - M")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: /M/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("قميص قطن - M")).toBeTruthy();
    expect(screen.getAllByText(/^280 /).length).toBeGreaterThan(0);

    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.click(await screen.findByText("pos.k_52"));
    await screen.findByText("POS-50");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/pos/orders");
    const body = JSON.parse(init.body);
    expect(body.cart).toHaveLength(1);
    expect(body.cart[0]).toMatchObject({
      productId: "prod-shirt",
      variantId: "var-m",
      name: "قميص قطن - M",
      price: 280,
      qty: 1,
    });
  });

  it("disables an out-of-stock size", async () => {
    render(<PosPage />);
    fireEvent.click(await screen.findByText("قميص قطن"));

    const dialog = await screen.findByRole("dialog");
    const mButton = within(dialog).getByRole("button", { name: /M/ }) as HTMLButtonElement;
    const lButton = within(dialog).getByRole("button", { name: /L/ }) as HTMLButtonElement;

    expect(mButton.disabled).toBe(false);
    expect(lButton.disabled).toBe(true);
  });

  it("adds a size directly on fast barcode scan without opening dialog and increments qty on repeat", async () => {
    render(<PosPage />);
    await screen.findByText("قميص قطن");

    scan("6221033101234");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("قميص قطن - M")).toBeTruthy();

    scan("6221033101234");
    expect(screen.queryByRole("dialog")).toBeNull();
    const lines = screen.getAllByText("قميص قطن - M");
    expect(lines).toHaveLength(1);
    expect(screen.getAllByText(/^560 /).length).toBeGreaterThan(0);
    const cartRow = lines[0].closest(".rounded-xl") as HTMLElement;
    expect(within(cartRow).getByText("2")).toBeTruthy();
  });

  it("blocks scans while payment modal is open and leaves cash received unchanged", async () => {
    render(<PosPage />);
    fireEvent.click(await screen.findByText("كاب"));
    await waitFor(() => expect(screen.getAllByText("كاب")).toHaveLength(2));

    fireEvent.keyDown(window, { key: "F4" });
    await screen.findByText("pos.k_48");

    const cashInput = screen.getByDisplayValue("100") as HTMLInputElement;
    cashInput.focus();
    expect(document.activeElement).toBe(cashInput);

    scan("6221033101234");

    expect(cashInput.value).toBe("100");
    expect(screen.queryByText("قميص قطن - M")).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("الباركود ما اتضافش. اقفل النافذة واقراه تاني.");
  });
});
