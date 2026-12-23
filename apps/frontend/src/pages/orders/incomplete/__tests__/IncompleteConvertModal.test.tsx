import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { IncompleteConvertModal } from "../IncompleteConvertModal";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string }) => options?.defaultValue || _key,
    i18n: { language: "ar" },
  }),
}));

jest.mock("sonner", () => ({
  toast: {
    error: jest.fn(),
    success: jest.fn(),
  },
}));

jest.mock("../../../../hooks/useCurrency", () => ({
  useCurrency: () => ({
    formatPrice: (amount: number) => `${amount} EGP`,
  }),
}));

jest.mock("../../workspace/WorkspaceItemsEditor", () => ({
  WorkspaceItemsEditor: () => <div data-testid="mock-items-editor" />,
}));

const sampleOrder = {
  cartId: "cart_test_123456",
  items: [
    {
      productId: "prod-1",
      variantId: "var-1",
      name: "Swan Shoe",
      quantity: 1,
      price: 500,
      color: "Black",
      size: "42",
    },
  ],
  checkoutData: {
    customerName: "Omnia Sied",
    customerPhone: "01012345678",
    customerEmail: "omnia@test.local",
    governorate: "Giza",
    city: "Giza",
    address: "Street 12",
    notes: "old note",
    shippingCost: 70,
    discountAmount: 0,
  },
  total: 570,
};

describe("IncompleteConvertModal", () => {
  it("offers edit order and direct conversion options in choice mode", () => {
    const onConvert = jest.fn();
    render(
      <IncompleteConvertModal
        open
        order={sampleOrder}
        onClose={jest.fn()}
        onConvert={onConvert}
      />,
    );

    expect(screen.getByTestId("incomplete-convert-modal")).toBeInTheDocument();
    expect(screen.getByTestId("incomplete-convert-edit-option")).toBeInTheDocument();
    expect(screen.getByTestId("incomplete-convert-now")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("incomplete-convert-now"));
    expect(onConvert).toHaveBeenCalledTimes(1);
    expect(onConvert.mock.calls[0][0]).toBeUndefined();
  });

  it("lets the user edit customer, address, shipping and items then submit overrides", async () => {
    const onConvert = jest.fn().mockResolvedValue(undefined);
    render(
      <IncompleteConvertModal
        open
        order={sampleOrder}
        onClose={jest.fn()}
        onConvert={onConvert}
      />,
    );

    fireEvent.click(screen.getByTestId("incomplete-convert-edit-option"));

    fireEvent.change(screen.getByLabelText(/اسم العميل/), {
      target: { value: "Edited Customer" },
    });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), {
      target: { value: "01111111111" },
    });
    fireEvent.change(screen.getByLabelText(/العنوان/), {
      target: { value: "Edited Address 9" },
    });
    fireEvent.change(screen.getByLabelText(/الشحن/), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByTestId("incomplete-save-and-convert"));

    await waitFor(() => expect(onConvert).toHaveBeenCalledTimes(1));
    expect(onConvert).toHaveBeenCalledWith(expect.objectContaining({
      customerName: "Edited Customer",
      customerPhone: "01111111111",
      address: "Edited Address 9",
      shippingCost: 25,
      discountAmount: 0,
      items: [
        expect.objectContaining({
          productId: "prod-1",
          variantId: "var-1",
          productName: "Swan Shoe",
          quantity: 1,
          productColor: "Black",
          productSize: "42",
        }),
      ],
    }));
  });
});
