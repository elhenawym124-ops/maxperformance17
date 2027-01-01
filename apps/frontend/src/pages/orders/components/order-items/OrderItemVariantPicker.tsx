import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../../../services/apiClient";
import type { OrderItem } from "../../types";
import {
  colorOptions,
  findVariant,
  nextPrice,
  sizeOptions,
  type PickableVariant,
  type VariantOption,
} from "./variantOptions";

interface Props {
  item: OrderItem;
  index: number;
  color: string;
  size: string;
  onItemChange: (index: number, field: string, value: unknown) => void;
}

const fetchVariants = async (productId: string): Promise<PickableVariant[]> => {
  const res = await apiClient.get<any>(`/orders-new/products/${encodeURIComponent(productId)}/variants`);
  return res.data?.data?.variants ?? [];
};

const OTHER = "__other__";
const fieldClass =
  "h-9 max-w-44 rounded-lg border border-border/70 bg-card px-2 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

interface FieldProps {
  label: string;
  value: string;
  options: VariantOption[];
  onPick: (value: string) => void;
}

/** A list of what the product has, with what is left of it. Typing stays possible for what is not listed. */
const VariantField: React.FC<FieldProps> = ({ label, value, options, onPick }) => {
  const { t } = useTranslation();
  const [typing, setTyping] = useState(false);
  const text = ({ value: name, left }: VariantOption) => {
    if (left === null) return name;
    return left > 0
      ? t("orderDetails.variantLeft", { name, count: left })
      : t("orderDetails.variantSoldOut", { name });
  };
  const known = options.some((option) => option.value === value);

  return (
    <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
      {label}
      {options.length === 0 || typing ? (
        <input
          type="text"
          value={value}
          autoFocus={typing}
          onChange={(e) => onPick(e.target.value)}
          className={`${fieldClass} w-28`}
        />
      ) : (
        <select
          value={value}
          onChange={(e) => (e.target.value === OTHER ? setTyping(true) : onPick(e.target.value))}
          className={fieldClass}
        >
          {known ? null : <option value={value}>{value || "—"}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {String(text(option))}
            </option>
          ))}
          <option value={OTHER}>{String(t("orderDetails.variantOther"))}</option>
        </select>
      )}
    </label>
  );
};

export const OrderItemVariantPicker: React.FC<Props> = ({
  item,
  index,
  color: writtenColor,
  size: writtenSize,
  onItemChange,
}) => {
  const { t } = useTranslation();
  const productId = item.productId ? String(item.productId) : "";
  const { data: variants = [] } = useQuery({
    queryKey: ["order-item-variants", productId],
    queryFn: () => fetchVariants(productId),
    enabled: Boolean(productId),
    staleTime: 30_000,
  });

  const colors = colorOptions(variants);
  // The store writes the size in the color as well when a product only has sizes.
  const isSize =
    colors.length === 0 && sizeOptions(variants).some((option) => option.value === writtenColor);
  const color = isSize ? "" : writtenColor;
  const size = writtenSize || (isSize ? writtenColor : "");
  const sizes = sizeOptions(variants, color);

  const pick = (nextColor: string, nextSize: string) => {
    onItemChange(index, "productColor", nextColor);
    onItemChange(index, "productSize", nextSize);
    if (variants.length === 0) return;
    const variant = findVariant(variants, nextColor, nextSize);
    onItemChange(index, "variantId", variant?.id ?? null);
    const price = nextPrice(
      item.price,
      variants.find((v) => v.id === item.variantId),
      variant,
    );
    if (price) onItemChange(index, "price", price);
    if (variant?.sku) onItemChange(index, "productSku", variant.sku);
    if (variant?.image) onItemChange(index, "productImage", variant.image);
  };

  const pickColor = (next: string) => {
    // The size stays only when the new color has it.
    const fits = sizeOptions(variants, next);
    const keeps = fits.length === 0 || fits.some((option) => option.value === size);
    pick(next, keeps ? size : "");
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {colors.length > 0 || color || variants.length === 0 ? (
        <VariantField
          label={String(t("orderDetails.variantColor"))}
          value={color}
          options={colors}
          onPick={pickColor}
        />
      ) : null}
      {sizes.length > 0 || size || variants.length === 0 ? (
        <VariantField
          label={String(t("orderDetails.variantSize"))}
          value={size}
          options={sizes}
          onPick={(next) => pick(color, next)}
        />
      ) : null}
    </div>
  );
};

export default OrderItemVariantPicker;
