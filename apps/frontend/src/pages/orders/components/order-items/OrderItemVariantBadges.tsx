import React from "react";
import type { OrderItem } from "../types";
import type { OrderItemMetadata } from "./orderItemsTypes";
import { normalizeVariantBadges } from "./orderItemsHelpers";
import { OrderItemVariantPicker } from "./OrderItemVariantPicker";

export interface OrderItemVariantBadgesProps {
  item: OrderItem;
  itemMetadata: OrderItemMetadata;
  index: number;
  isEditing: boolean;
  onItemChange: (index: number, field: string, value: unknown) => void;
}

export const OrderItemVariantBadges: React.FC<OrderItemVariantBadgesProps> = ({
  item,
  itemMetadata,
  index,
  isEditing,
  onItemChange,
}) => {
  const variantValues = normalizeVariantBadges(item, itemMetadata);

  if (isEditing) {
    return (
      <OrderItemVariantPicker
        item={item}
        index={index}
        color={String(item.productColor ?? variantValues.color ?? "")}
        size={String(item.productSize ?? variantValues.size ?? "")}
        onItemChange={onItemChange}
      />
    );
  }

  return variantValues.color || variantValues.size ? (
    <>
      {variantValues.color && (
        <span
          aria-label={`اللون: ${variantValues.color}`}
          title={`اللون: ${variantValues.color}`}
          className="inline-flex items-center px-1.5 py-0.5 bg-muted/70 text-foreground rounded text-[11px] sm:text-xs font-medium border border-border/60"
        >
          {variantValues.color}
        </span>
      )}
      {variantValues.size && (
        <span
          aria-label={`المقاس: ${variantValues.size}`}
          title={`المقاس: ${variantValues.size}`}
          className="inline-flex items-center px-1.5 py-0.5 bg-muted/70 text-foreground rounded text-[11px] sm:text-xs font-medium border border-border/60"
        >
          {variantValues.size}
        </span>
      )}
    </>
  ) : null;
};
