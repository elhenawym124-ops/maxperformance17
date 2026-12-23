import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Pencil, ShoppingBag, X } from "lucide-react";
import { useCurrency } from "../../../hooks/useCurrency";
import { WorkspaceItemsEditor } from "../workspace/WorkspaceItemsEditor";
import type { WorkspaceOrder, WorkspaceOrderItem } from "../workspace/types";

export interface IncompleteConvertModalOrder {
  id?: string;
  cartId?: string;
  orderNumber?: string;
  items?: any[];
  checkoutData?: Record<string, any>;
  customerName?: string;
  customerPhone?: string;
  governorate?: string;
  city?: string;
  shippingAddress?: string;
  notes?: string;
  total?: number;
  subtotal?: number;
  shipping?: number;
  discount?: number;
  itemsCount?: number;
}

export interface IncompleteConvertModalProps {
  open: boolean;
  order: IncompleteConvertModalOrder | null;
  converting?: boolean;
  initialOverrides?: Partial<
    Record<
      "customerName" | "customerPhone" | "customerEmail" | "governorate" | "city" | "address" | "notes",
      string
    >
  >;
  onClose: () => void;
  onConvert: (overridePayload?: Record<string, unknown>) => Promise<void> | void;
}

const safeParseObject = (value: unknown): any => {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

const toNumber = (value: unknown, fallback = 0): number => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const normalizeCartItems = (rawItems: unknown): WorkspaceOrderItem[] => {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((raw, idx) => {
    const it: any = raw && typeof raw === "object" ? raw : {};
    const metadata = safeParseObject(it.metadata);
    const attributes = it.attributes && typeof it.attributes === "object"
      ? it.attributes
      : (metadata.attributeValues && typeof metadata.attributeValues === "object" ? metadata.attributeValues : {});
    const quantity = Math.max(1, Math.floor(toNumber(it.quantity, 1)) || 1);
    const price = Math.max(0, toNumber(it.price ?? it.basePrice ?? it.unitPrice, 0));
    const color = it.productColor || it.color || attributes.Color || attributes.color || attributes["اللون"] || null;
    const sizeValue = it.productSize ?? it.size ?? attributes.Size ?? attributes.size ?? attributes["المقاس"];
    const size = sizeValue !== null && sizeValue !== undefined && String(sizeValue).trim() !== ""
      ? String(sizeValue).trim()
      : null;
    const name = it.productName || it.name || it.title || "منتج";
    return {
      ...it,
      id: it.id || it.variantId || `cart-item-${idx}`,
      productId: it.productId || it.product?.id || null,
      variantId: it.variantId || it.variant?.id || null,
      productName: name,
      name,
      quantity,
      price,
      total: price * quantity,
      productColor: color,
      productSize: size,
      productImage: it.productImage || it.image || attributes.image || null,
      productSku: it.productSku || it.sku || it.variant?.sku || null,
      sku: it.sku || it.productSku || it.variant?.sku || null,
      metadata,
      product: it.product,
      variants: it.variants || it.product?.variants || it.product?.productVariants,
    } as WorkspaceOrderItem;
  });
};

const serializeItemsForConversion = (items: WorkspaceOrderItem[]): Record<string, unknown>[] => {
  return items.map((item) => {
    const anyItem: any = item;
    const color = anyItem.productColor || anyItem.color || null;
    const size = anyItem.productSize ?? anyItem.size ?? null;
    const name = anyItem.productName || anyItem.name || "منتج";
    const sku = anyItem.sku || anyItem.productSku || null;
    const image = anyItem.productImage || anyItem.image || null;
    const metadata = safeParseObject(anyItem.metadata);
    return {
      productId: anyItem.productId,
      variantId: anyItem.variantId || undefined,
      name,
      productName: name,
      quantity: Math.max(1, Math.floor(toNumber(anyItem.quantity, 1)) || 1),
      price: Math.max(0, toNumber(anyItem.price, 0)),
      color,
      productColor: color,
      size: size !== null && size !== undefined && String(size).trim() !== "" ? String(size).trim() : null,
      productSize: size !== null && size !== undefined && String(size).trim() !== "" ? String(size).trim() : null,
      image,
      productImage: image,
      sku,
      productSku: sku,
      attributes: {
        ...(anyItem.attributes && typeof anyItem.attributes === "object" ? anyItem.attributes : {}),
        ...(color ? { Color: color } : {}),
        ...(size !== null && size !== undefined && String(size).trim() !== "" ? { Size: String(size).trim() } : {}),
      },
      metadata,
    };
  });
};

export const IncompleteConvertModal: React.FC<IncompleteConvertModalProps> = ({
  open,
  order,
  converting = false,
  initialOverrides,
  onClose,
  onConvert,
}) => {
  const { t, i18n } = useTranslation();
  const { formatPrice } = useCurrency();
  const isArabic = String(i18n?.language || "ar").toLowerCase().startsWith("ar");

  const cartId = String(order?.cartId || order?.id || "");
  const checkoutData: any = useMemo(() => safeParseObject(order?.checkoutData), [order?.checkoutData]);

  const [mode, setMode] = useState<"choice" | "edit">("choice");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<WorkspaceOrderItem[]>([]);
  const [shipping, setShipping] = useState(0);
  const [initialShipping, setInitialShipping] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [isEditingItems, setIsEditingItems] = useState(false);

  useEffect(() => {
    if (!open || !order) return;
    const override = (
      key: "customerName" | "customerPhone" | "customerEmail" | "governorate" | "city" | "address" | "notes",
      fallback: string,
    ) => {
      const value = initialOverrides?.[key];
      return typeof value === "string" && value.trim() ? value : fallback;
    };
    setMode("choice");
    setIsEditingItems(false);
    setCustomerName(override("customerName", checkoutData.guestName || checkoutData.fullName || checkoutData.customerName || checkoutData.name || order.customerName || ""));
    setCustomerPhone(override("customerPhone", checkoutData.guestPhone || checkoutData.customerPhone || checkoutData.phoneNumber || checkoutData.mobileNumber || checkoutData.phone || checkoutData.mobile || order.customerPhone || ""));
    setCustomerEmail(override("customerEmail", checkoutData.guestEmail || checkoutData.customerEmail || checkoutData.emailAddress || checkoutData.email || ""));
    setGovernorate(override("governorate", checkoutData.governorate || checkoutData.gov || order.governorate || ""));
    setCity(override("city", checkoutData.city || order.city || ""));
    setAddress(override("address", checkoutData.address || checkoutData.street || checkoutData.addressLine1 || order.shippingAddress || ""));
    setNotes(override("notes", checkoutData.notes || order.notes || ""));
    setItems(normalizeCartItems(order.items));
    const resolvedInitialShipping = Math.max(0, toNumber(checkoutData.shippingCost ?? checkoutData.shipping ?? order.shipping, 0));
    setInitialShipping(resolvedInitialShipping);
    setShipping(resolvedInitialShipping);
    setDiscount(Math.max(0, toNumber(checkoutData.discountAmount ?? checkoutData.discount ?? order.discount, 0)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cartId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !converting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, converting, onClose]);

  if (!open || !order) return null;

  const subtotal = items.reduce((sum, item) => sum + (toNumber(item.price) * Math.max(1, toNumber(item.quantity, 1))), 0);
  const finalTotal = Math.max(0, subtotal + shipping - discount);
  const displayTotal = items.length > 0 ? finalTotal : Math.max(0, toNumber(order.total, 0));
  const itemsCount = items.length > 0
    ? items.reduce((sum, item) => sum + Math.max(1, toNumber(item.quantity, 1)), 0)
    : Math.max(0, toNumber(order.itemsCount, 0));

  const draftOrder: WorkspaceOrder = {
    id: cartId,
    orderNumber: order.orderNumber || `CART-${cartId.slice(-6).toUpperCase()}`,
    customerName,
    customerPhone,
    governorate,
    city,
    shippingAddress: address,
    notes,
    subtotal,
    shipping,
    discount,
    total: finalTotal,
    status: "INCOMPLETE",
    callAttempts: 0,
    lastCallAt: null,
    followUpDate: null,
    createdAt: new Date().toISOString(),
    items,
  };

  const handleSubmitEdit = async () => {
    if (converting) return;
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddress = address.trim();
    if (!cleanName || !cleanPhone || !cleanAddress) {
      toast.error(
        t("orders.incompleteEditRequiredFields", {
          defaultValue: isArabic
            ? "اسم العميل ورقم الهاتف والعنوان مطلوبين للتحويل"
            : "Customer name, phone and address are required to convert",
        }),
      );
      return;
    }
    if (!items.length) {
      toast.error(
        t("orders.incompleteEditItemsRequired", {
          defaultValue: isArabic ? "يجب وجود منتج واحد على الأقل" : "At least one item is required",
        }),
      );
      return;
    }
    if (items.some((item) => !(item as any).productId)) {
      toast.error(
        t("orders.incompleteEditInvalidItem", {
          defaultValue: isArabic
            ? "في منتج بدون تعريف صحيح — عدّل المنتجات أو استبدله أولاً"
            : "An item is missing a valid product reference — edit or replace it first",
        }),
      );
      return;
    }

    await onConvert({
      customerName: cleanName,
      customerPhone: cleanPhone,
      customerEmail: customerEmail.trim(),
      governorate: governorate.trim(),
      city: city.trim(),
      address: cleanAddress,
      notes: notes.trim(),
      items: serializeItemsForConversion(items),
      ...(shipping !== initialShipping ? { shippingCost: Math.max(0, toNumber(shipping, 0)) } : {}),
      discountAmount: Math.max(0, toNumber(discount, 0)),
    });
  };

  const handleDirectConvert = async () => {
    if (converting) return;
    await onConvert();
  };

  const inputClass =
    "w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";
  const labelClass = "block text-[11px] font-semibold text-muted-foreground mb-1";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !converting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="incomplete-convert-modal-title"
        data-testid="incomplete-convert-modal"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border/70 bg-card text-foreground shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-3.5 sm:px-5">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
              <ShoppingBag className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 id="incomplete-convert-modal-title" className="text-sm font-bold text-foreground leading-snug">
                {mode === "choice"
                  ? t("orders.incompleteConvertChoiceTitle", { defaultValue: "تحويل الطلب إلى قيد الانتظار" })
                  : t("orders.incompleteEditOrderTitle", { defaultValue: "تعديل الطلب قبل التحويل" })}
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                {mode === "choice"
                  ? t("orders.incompleteConvertChoiceDesc", {
                      defaultValue: "اختر تحويل الطلب مباشرة أو تعديل بياناته أولاً.",
                    })
                  : t("orders.incompleteEditOrderDesc", {
                      defaultValue: "عدّل بيانات العميل أو العنوان أو المنتجات ثم احفظ لتحويل الطلب إلى قيد الانتظار.",
                    })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={converting}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            aria-label={String(t("orders.incompleteCancel", { defaultValue: "إلغاء" }))}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {mode === "choice" ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5 space-y-2 text-xs sm:text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("orders.incompleteCustomerName", { defaultValue: "اسم العميل" })}
                  </span>
                  <span className="font-semibold text-foreground truncate">
                    {customerName || t("orders.notSpecified", { defaultValue: "غير محدد" })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("orders.incompleteContactPhone", { defaultValue: "رقم الهاتف" })}
                  </span>
                  <span className="font-mono tabular-nums text-foreground" dir="ltr">
                    {customerPhone || "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    {t("orders.incompleteItems", { defaultValue: "المنتجات" })}
                  </span>
                  <span className="font-mono tabular-nums text-foreground">{itemsCount}</span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2">
                  <span className="font-semibold text-foreground">
                    {t("orders.total", { defaultValue: "الإجمالي" })}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-primary">
                    {formatPrice(displayTotal)}
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("orders.incompleteConfirmContent", {
                  defaultValue: "سيتم إنشاء طلب حقيقي من هذه السلة غير المكتملة وإزالتها من قائمة الانتظار. هل تريد المتابعة؟",
                })}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-name">
                    {t("orders.incompleteCustomerName", { defaultValue: "اسم العميل" })}
                  </label>
                  <input
                    id="incomplete-convert-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-phone">
                    {t("orders.incompleteContactPhone", { defaultValue: "رقم الهاتف" })}
                  </label>
                  <input
                    id="incomplete-convert-phone"
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-email">
                    {t("orders.incompleteContactEmail", { defaultValue: "البريد الإلكتروني" })}
                  </label>
                  <input
                    id="incomplete-convert-email"
                    type="email"
                    dir="ltr"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-notes">
                    {t("orderDetails.notes", { defaultValue: "ملاحظات" })}
                  </label>
                  <input
                    id="incomplete-convert-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-governorate">
                    {t("orderDetails.governorate", { defaultValue: "المحافظة" })}
                  </label>
                  <input
                    id="incomplete-convert-governorate"
                    type="text"
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="incomplete-convert-city">
                    {t("orderDetails.city", { defaultValue: "المدينة" })}
                  </label>
                  <input
                    id="incomplete-convert-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="incomplete-convert-address">
                    {t("orderDetails.address", { defaultValue: "العنوان" })}
                  </label>
                  <input
                    id="incomplete-convert-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/10 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {t("orderDetails.products", { defaultValue: "المنتجات" })} ({items.length})
                  </span>
                  {!isEditingItems && (
                    <button
                      type="button"
                      onClick={() => setIsEditingItems(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>
                        {t("orders.incompleteEditItems", { defaultValue: "تعديل المنتجات والأسعار" })}
                      </span>
                    </button>
                  )}
                </div>

                {isEditingItems ? (
                  <WorkspaceItemsEditor
                    key={`${cartId}-items-editor`}
                    order={draftOrder}
                    onSave={async (_orderId, nextItems, financials) => {
                      setItems(nextItems);
                      setShipping(Math.max(0, toNumber(financials.shipping, 0)));
                      setDiscount(Math.max(0, toNumber(financials.discount, 0)));
                      setIsEditingItems(false);
                    }}
                    onCancel={() => setIsEditingItems(false)}
                    isSaving={false}
                  />
                ) : (
                  <div className="space-y-1.5">
                    {items.map((item, idx) => {
                      const anyItem: any = item;
                      return (
                        <div
                          key={anyItem.id || idx}
                          className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background p-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {anyItem.productName || anyItem.name}
                            </p>
                            {(anyItem.productColor || anyItem.productSize) && (
                              <p className="truncate text-[11px] text-muted-foreground">
                                {[anyItem.productColor, anyItem.productSize].filter(Boolean).join(" • ")}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0 text-end font-mono tabular-nums">
                            <div className="text-muted-foreground">
                              {anyItem.quantity} × {formatPrice(toNumber(anyItem.price, 0))}
                            </div>
                            <div className="font-bold text-foreground">
                              {formatPrice(toNumber(anyItem.price, 0) * toNumber(anyItem.quantity, 1))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/50 pt-2.5">
                  <div>
                    <label className={labelClass} htmlFor="incomplete-convert-shipping">
                      {t("orderDetails.shipping", { defaultValue: "الشحن" })}
                    </label>
                    <input
                      id="incomplete-convert-shipping"
                      type="number"
                      min="0"
                      value={shipping}
                      onChange={(e) => setShipping(Math.max(0, toNumber(e.target.value, 0)))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="incomplete-convert-discount">
                      {t("orderDetails.discount", { defaultValue: "الخصم" })}
                    </label>
                    <input
                      id="incomplete-convert-discount"
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => setDiscount(Math.max(0, toNumber(e.target.value, 0)))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-foreground">
                    {t("orders.total", { defaultValue: "الإجمالي" })}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-primary">
                    {formatPrice(finalTotal)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-muted/20 px-4 py-3 sm:px-5">
          {mode === "choice" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={converting}
                className="rounded-lg border border-border/70 bg-background px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                {t("orders.incompleteCancel", { defaultValue: "إلغاء" })}
              </button>
              <button
                type="button"
                onClick={() => setMode("edit")}
                disabled={converting}
                data-testid="incomplete-convert-edit-option"
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{t("orders.incompleteEditOrder", { defaultValue: "تعديل الطلب" })}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDirectConvert()}
                disabled={converting}
                data-testid="incomplete-convert-now"
                className="inline-flex items-center gap-1.5 rounded-lg bg-success px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-success disabled:opacity-50"
              >
                {converting ? (
                  <span>{t("orders.incompleteConverting", { defaultValue: "جاري التحويل..." })}</span>
                ) : (
                  <>
                    <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                    <span>{t("orders.incompleteConvertNow", { defaultValue: "تحويل الطلب" })}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMode("choice")}
                disabled={converting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                <span>{t("orders.incompleteBack", { defaultValue: "رجوع" })}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitEdit()}
                disabled={converting}
                data-testid="incomplete-save-and-convert"
                className="inline-flex items-center gap-1.5 rounded-lg bg-success px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-success disabled:opacity-50"
              >
                {converting
                  ? t("orders.incompleteConverting", { defaultValue: "جاري التحويل..." })
                  : t("orders.incompleteSaveAndConvert", { defaultValue: "حفظ وتحويل الطلب" })}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default IncompleteConvertModal;
