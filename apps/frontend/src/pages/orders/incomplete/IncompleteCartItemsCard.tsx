import React from "react";
import { useTranslation } from "react-i18next";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { normalizeVariantBadges } from "../components/order-items/orderItemsHelpers";

export interface CartItem {
  name?: string;
  productName?: string;
  title?: string;
  quantity?: number;
  price?: number | string;
  total?: number | string;
  sku?: string;
  color?: string;
  size?: string;
  image?: string;
  productImage?: string;
  images?: string[];
  metadata?: unknown;
}

interface IncompleteCartItemsCardProps {
  items?: CartItem[];
  itemsCount?: number;
  cartId: string;
  total?: number;
  checkoutData?: Record<string, unknown>;
  formatPrice: (price: number) => string;
}

// روابط الصور ممكن تكون نسبية أو مطلقة — نعرض المطلق فقط لتفادي صور مكسورة
const resolveImage = (item: CartItem): string | null => {
  const raw =
    item.image ||
    item.productImage ||
    (Array.isArray(item.images) ? item.images[0] : null);
  if (typeof raw !== "string") return null;
  return /^(https?:)?\/\//.test(raw) || raw.startsWith("data:") ? raw : null;
};

const readNumber = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export const IncompleteCartItemsCard: React.FC<IncompleteCartItemsCardProps> = ({
  items,
  itemsCount,
  cartId,
  total,
  checkoutData,
  formatPrice,
}) => {
  const { t } = useTranslation();
  const count = itemsCount ?? items?.length ?? 0;

  const subtotal = (items || []).reduce((sum, item) => {
    const quantity = Number(item.quantity ?? 1) || 1;
    const price = Number(item.price ?? item.total ?? 0) || 0;
    return sum + price * quantity;
  }, 0);

  const shipping =
    readNumber(checkoutData?.shippingCost) ?? readNumber(checkoutData?.shipping);
  const discount =
    readNumber(checkoutData?.discount) ?? readNumber(checkoutData?.discountAmount);
  const tax = readNumber(checkoutData?.tax) ?? readNumber(checkoutData?.taxAmount);

  return (
    <div className="bg-card shadow-xs rounded-xl border border-border/70 overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-3 sm:px-6 sm:py-4 border-b border-border/70 bg-muted/40">
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="text-base sm:text-lg font-bold font-heading leading-snug text-foreground">
              {t("orderDetails.products", { defaultValue: "المنتجات" })}
            </h3>
            <span
              dir="ltr"
              className="inline-block px-2 py-0.5 bg-primary/10 text-primary border border-primary/20 text-xs sm:text-sm font-semibold leading-none rounded-full font-mono tabular-nums"
            >
              {count}
            </span>
          </div>
        </div>
      </div>

      {/* Items List */}
      <div className="divide-y divide-border/70">
        {items?.length ? (
          items.map((item, index) => {
            const name =
              item.name ||
              item.productName ||
              item.title ||
              t("orders.notSpecified", { defaultValue: "غير محدد" });
            const quantity = Number(item.quantity ?? 1) || 1;
            const price = Number(item.price ?? item.total ?? 0) || 0;
            const lineTotal = quantity * price;
            const image = resolveImage(item);
            const variant = normalizeVariantBadges(item as never, {});

            return (
              <div
                key={`${cartId}-${index}`}
                className="p-3 sm:p-5 hover:bg-muted/30 transition-colors"
              >
                <div className="flex gap-2.5 sm:gap-4">
                  <div className="flex-shrink-0">
                    <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-muted border border-border">
                      {image ? (
                        <img
                          src={image}
                          alt={name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <PhotoIcon className="w-5 h-5 sm:w-7 sm:h-7 text-muted-foreground/80" />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 sm:gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-0.5 sm:mb-1">
                          <h4 className="text-sm sm:text-base font-bold text-foreground leading-snug">
                            {name}
                          </h4>
                          {variant.color && (
                            <span
                              aria-label={String(
                                t("orderDetails.color", { defaultValue: "اللون" })
                              ) + `: ${variant.color}`}
                              className="inline-flex items-center px-1.5 py-0.5 bg-muted/70 text-foreground rounded text-xs font-medium leading-snug border border-border/60"
                            >
                              {variant.color}
                            </span>
                          )}
                          {variant.size != null && variant.size !== "" && (
                            <span
                              aria-label={String(
                                t("orderDetails.size", { defaultValue: "المقاس" })
                              ) + `: ${variant.size}`}
                              className="inline-flex items-center px-1.5 py-0.5 bg-muted/70 text-foreground rounded text-xs font-medium leading-snug border border-border/60"
                            >
                              {variant.size}
                            </span>
                          )}
                        </div>
                        {item.sku && (
                          <p className="text-xs leading-snug text-muted-foreground">
                            <span
                              dir="ltr"
                              className="inline-block max-w-full break-all font-mono tabular-nums"
                            >
                              {item.sku}
                            </span>
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm leading-snug text-muted-foreground">
                          <span className="font-mono tabular-nums">
                            {quantity} × {formatPrice(price)}
                          </span>
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <div className="text-sm sm:text-base font-bold leading-snug font-mono tabular-nums text-foreground">
                          {formatPrice(lineTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="px-6 py-12 text-center">
            <PhotoIcon className="w-16 h-16 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground font-medium text-sm">
              {t("orders.incompleteNoDetails", { defaultValue: "لا توجد تفاصيل للمنتجات في هذه السلة" })}
            </p>
          </div>
        )}
      </div>

      {/* Totals */}
      {Boolean(items?.length) && (
        <div className="px-3.5 py-3 sm:px-6 sm:py-4 border-t border-border/70 bg-muted/20">
          <div className="space-y-1.5 text-xs sm:text-sm leading-snug">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                {t("orderDetails.subtotal", { defaultValue: "قيمة المنتجات" })}
              </span>
              <span className="font-mono tabular-nums text-foreground">
                {formatPrice(subtotal)}
              </span>
            </div>
            {shipping != null && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {t("orderDetails.shipping", { defaultValue: "الشحن" })}
                </span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatPrice(shipping)}
                </span>
              </div>
            )}
            {discount != null && discount > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {t("orderDetails.discount", { defaultValue: "الخصم" })}
                </span>
                <span className="font-mono tabular-nums text-destructive">
                  -{formatPrice(discount)}
                </span>
              </div>
            )}
            {tax != null && tax > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {t("orderDetails.tax", { defaultValue: "الضريبة" })}
                </span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatPrice(tax)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-2 mt-2">
              <span className="font-bold text-foreground">
                {t("orders.total", { defaultValue: "الإجمالي" })}
              </span>
              <span className="font-mono tabular-nums font-bold text-base text-primary">
                {formatPrice(total || 0)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default IncompleteCartItemsCard;
