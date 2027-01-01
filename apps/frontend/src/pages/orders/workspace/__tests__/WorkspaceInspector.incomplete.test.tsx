import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { BrowserRouter } from "react-router-dom";
import { WorkspaceInspector } from "../WorkspaceInspector";
import type { WorkspaceOrder } from "../types";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue || key,
    i18n: { language: "ar" },
  }),
}));

jest.mock("../../../../hooks/useCurrency", () => ({
  useCurrency: () => ({
    formatPrice: (amount: number) => `${amount} EGP`,
  }),
}));

jest.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: jest.fn().mockResolvedValue({ data: {} }),
    post: jest.fn().mockResolvedValue({ data: {} }),
  },
}));

jest.mock("../../../../components/telephony/OrderCallButton", () => ({
  OrderCallButton: () => null,
}));

jest.mock("../WorkspaceCustomerEditor", () => ({
  WorkspaceCustomerEditor: () => <div data-testid="mock-customer-editor" />,
  parseCleanAddress: (addr?: string) => addr || "",
}));

jest.mock("../WorkspaceCallHistory", () => ({
  WorkspaceCallHistory: () => null,
}));

jest.mock("../WorkspaceWhatsAppDrawer", () => ({
  WorkspaceWhatsAppDrawer: () => null,
}));

jest.mock("../components/inspector/WorkspaceForwardOrderModal", () => ({
  WorkspaceForwardOrderModal: () => null,
}));

jest.mock("../WorkspaceItemsEditor", () => ({
  WorkspaceItemsEditor: () => <div data-testid="mock-items-editor" />,
}));

const incompleteOrder: WorkspaceOrder = {
  id: "cart_test_123456",
  cartId: "cart_test_123456",
  orderNumber: "CART-123456",
  customerName: "Omnia Sied",
  customerPhone: "01012345678",
  governorate: "Giza",
  city: "Giza",
  shippingAddress: "Street 12",
  total: 570,
  subtotal: 500,
  shipping: 70,
  discount: 0,
  status: "INCOMPLETE",
  isIncomplete: true,
  callAttempts: 0,
  lastCallAt: null,
  followUpDate: null,
  createdAt: new Date().toISOString(),
  items: [
    {
      id: "item-1",
      productId: "prod-1",
      variantId: "var-1",
      productName: "Swan Shoe",
      quantity: 1,
      price: 500,
      total: 500,
      productColor: "Black",
      productSize: "42",
    },
  ],
};

describe("WorkspaceInspector incomplete cart conversion", () => {
  it("opens the convert modal with an edit option instead of converting immediately", async () => {
    const onConfirm = jest.fn();
    const onConvertIncomplete = jest.fn().mockResolvedValue(undefined);

    render(
      <BrowserRouter>
        <WorkspaceInspector
          order={incompleteOrder}
          busyAction={undefined}
          onConfirm={onConfirm}
          onCancel={jest.fn()}
          onLogCall={jest.fn()}
          onOpenFollowUp={jest.fn()}
          onOpenDetailsModal={jest.fn()}
          onConvertIncomplete={onConvertIncomplete}
        />
      </BrowserRouter>,
    );

    expect(screen.queryByRole("button", { name: /تمرير بدون تأكيد/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /اعتماد وتأكيد الطلب/ }));

    expect(screen.getByTestId("incomplete-convert-modal")).toBeInTheDocument();
    expect(screen.getByTestId("incomplete-convert-edit-option")).toBeInTheDocument();
    expect(onConvertIncomplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("incomplete-convert-edit-option"));
    fireEvent.change(screen.getByLabelText(/اسم العميل/), {
      target: { value: "Edited Name" },
    });
    fireEvent.click(screen.getByTestId("incomplete-save-and-convert"));

    await waitFor(() => expect(onConvertIncomplete).toHaveBeenCalledTimes(1));
    expect(onConvertIncomplete).toHaveBeenCalledWith(
      "cart_test_123456",
      expect.objectContaining({
        customerName: "Edited Name",
        customerPhone: "01012345678",
      }),
    );
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
