import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ModifiersManagementPage from "./ModifiersManagementPage";
import { companyAwareApi } from "../../services/companyAwareApi";

jest.mock("../../services/companyAwareApi", () => ({
  companyAwareApi: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));
jest.mock("../../hooks/useCurrency", () => ({ useCurrency: () => ({ formatPrice: String }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const drinks = { id: "drinks", name: "مشروبات" };
const group = {
  id: "g1", name: "نوع اللبن", selectionType: "SINGLE", isRequired: true, minSelection: 1, maxSelection: 1,
  productIds: [], categoryIds: [],
  options: [{ id: "o1", name: "شوفان", additionalPrice: "15", rawProductId: "oat", rawQuantity: "50", isDefault: false }],
};

beforeEach(() => {
  (companyAwareApi.get as jest.Mock).mockImplementation(async (url: string) =>
    url.startsWith("/cafe")
      ? { data: { success: true, data: [group] } }
      : { data: { data: [{ id: "latte", name: "لاتيه", category: drinks }, { id: "water", name: "مياه", category: null }] } });
  (companyAwareApi.put as jest.Mock).mockResolvedValue({ data: { success: true } });
});

it("ties an existing group to a category and a product without losing its options", async () => {
  render(<ModifiersManagementPage />);
  fireEvent.click(await screen.findByLabelText("تعديل نوع اللبن"));
  const form = document.querySelector("form") as HTMLElement;
  expect(within(form).getByText("كل المنتجات").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(form).getByText("مشروبات"));
  fireEvent.change(within(form).getByLabelText("إضافة منتج محدد"), { target: { value: "ميا" } });
  fireEvent.click(within(form).getByText("مياه"));
  fireEvent.submit(form);
  await waitFor(() => expect(companyAwareApi.put).toHaveBeenCalled());
  const [url, body] = (companyAwareApi.put as jest.Mock).mock.calls[0];
  expect(url).toBe("/cafe/modifiers/g1");
  expect(body).toMatchObject({
    categoryIds: ["drinks"], productIds: ["water"], isRequired: true,
    options: [{ name: "شوفان", additionalPrice: 15, rawProductId: "oat", rawQuantity: "50" }],
  });
});
