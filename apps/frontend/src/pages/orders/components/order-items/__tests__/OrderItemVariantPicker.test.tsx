import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OrderItemVariantPicker } from "../OrderItemVariantPicker";
import { apiClient } from "../../../../../services/apiClient";

jest.mock("../../../../../services/apiClient", () => ({ apiClient: { get: jest.fn() } }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: { name: string; count?: number }) =>
      o ? `${o.name}|${key.endsWith("SoldOut") ? "out" : o.count}` : key,
  }),
}));

const variants = [
  { id: "b40", sku: "B40", color: "أسود", size: "40", stock: 3, price: 500, trackInventory: true },
  { id: "b41", sku: "B41", color: "أسود", size: "41", stock: 0, price: 500, trackInventory: true },
  { id: "w40", sku: "W40", color: "أبيض", size: "40", stock: 7, price: 550, trackInventory: true },
];

let line: any;
const Line = ({ start }: { start: any }) => {
  const [item, setItem] = useState(start);
  line = item;
  return (
    <OrderItemVariantPicker
      item={item}
      index={0}
      color={item.productColor}
      size={item.productSize}
      onItemChange={(_i, field, value) => setItem((prev: any) => ({ ...prev, [field]: value }))}
    />
  );
};
const show = (start: any = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Line
        start={{ productId: "p1", variantId: "b40", productColor: "أسود", productSize: "40", price: 500, ...start }}
      />
    </QueryClientProvider>,
  );
const lists = async () => {
  await waitFor(() => expect(screen.getAllByRole("combobox")).toHaveLength(2));
  return screen.getAllByRole("combobox") as HTMLSelectElement[];
};
const words = (select: HTMLSelectElement) => [...select.options].map((o) => o.text);

describe("OrderItemVariantPicker", () => {
  beforeEach(() => (apiClient.get as jest.Mock).mockResolvedValue({ data: { data: { variants } } }));

  it("lists the sizes of the chosen color with what is left of each", async () => {
    show();
    const [color, size] = await lists();
    expect(words(color!)).toEqual(["أسود|3", "أبيض|7", "orderDetails.variantOther"]);
    expect(words(size!)).toEqual(["40|3", "41|out", "orderDetails.variantOther"]);
  });

  it("moves the line to the chosen variant, also when it is sold out", async () => {
    show();
    const [, size] = await lists();
    fireEvent.change(size!, { target: { value: "41" } });
    expect(line).toMatchObject({ productSize: "41", variantId: "b41", productSku: "B41", price: 500 });
  });

  it("follows the list price, and keeps a price that was agreed", async () => {
    show();
    fireEvent.change((await lists())[0]!, { target: { value: "أبيض" } });
    expect(line).toMatchObject({ variantId: "w40", price: 550 });
  });

  it("keeps a price that was agreed with the customer", async () => {
    show({ price: 450 });
    fireEvent.change((await lists())[0]!, { target: { value: "أبيض" } });
    expect(line).toMatchObject({ variantId: "w40", price: 450 });
  });

  it("asks for the size again when the new color does not have it", async () => {
    show({ productSize: "41", variantId: "b41" });
    fireEvent.change((await lists())[0]!, { target: { value: "أبيض" } });
    expect(line).toMatchObject({ productColor: "أبيض", productSize: "", variantId: null });
  });

  it("lets you type what is not in the list", async () => {
    show();
    const [, size] = await lists();
    fireEvent.change(size!, { target: { value: "__other__" } });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "46" } });
    expect(line).toMatchObject({ productSize: "46", variantId: null });
  });

  it("shows no color for a product that only has sizes", async () => {
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { data: { variants: variants.slice(0, 2).map((v) => ({ ...v, color: null })) } },
    });
    show({ productColor: "40", productSize: "" });
    await waitFor(() => expect(screen.getAllByRole("combobox")).toHaveLength(1));
    expect(screen.getByRole("combobox")).toHaveValue("40");
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "41" } });
    expect(line).toMatchObject({ productColor: "", productSize: "41", variantId: "b41" });
  });

  it("stays a text box for a line without a product", () => {
    show({ productId: null });
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });
});
