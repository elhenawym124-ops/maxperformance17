import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  History,
  MapPin,
  Phone,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";

export interface LegacyOrderEvidenceSnippet {
  sender: "customer" | "page";
  text: string;
  createdAt?: string | null;
}

export interface LegacyOrderItem {
  productId?: string | null;
  productName: string;
  productColor?: string;
  productSize?: string;
  productPrice: number;
  quantity: number;
}

export interface LegacyOrderSuggestion {
  customerName: string;
  customerPhone: string;
  productName: string;
  productId?: string | null;
  productColor?: string;
  productSize?: string;
  productPrice: number;
  shippingCost?: number | null;
  quantity: number;
  items?: LegacyOrderItem[];
  city?: string;
  customerAddress?: string;
  confidence: number;
  orderStatus?: "confirmed_or_active" | "conditional_cancel" | "waitlist_or_preorder" | string;
  statusNote?: string;
  extractionSource?: "ai" | "fallback" | string;
  imagesAnalyzed?: number;
  audiosAnalyzed?: number;
  hasPreConnectionHistory?: boolean;
  evidenceSnippets?: LegacyOrderEvidenceSnippet[];
}

export interface LegacyOrderSuggestionCardProps {
  suggestion: LegacyOrderSuggestion;
  approving: boolean;
  dismissing: boolean;
  errorMessage?: string | null;
  onApprove: (overrides: Partial<LegacyOrderSuggestion>) => void;
  onDismiss: () => void;
}

export const LegacyOrderSuggestionCard: React.FC<LegacyOrderSuggestionCardProps> = ({
  suggestion,
  approving,
  dismissing,
  errorMessage,
  onApprove,
  onDismiss,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [productName, setProductName] = useState(suggestion.productName || "");
  const [productPrice, setProductPrice] = useState(
    suggestion.productPrice ? String(suggestion.productPrice) : "",
  );
  const [quantity, setQuantity] = useState(String(suggestion.quantity || 1));
  const [productSize, setProductSize] = useState(suggestion.productSize || "");
  const [productColor, setProductColor] = useState(suggestion.productColor || "");
  const [customerPhone, setCustomerPhone] = useState(suggestion.customerPhone || "");
  const [city, setCity] = useState(suggestion.city || "");
  const [customerAddress, setCustomerAddress] = useState(suggestion.customerAddress || "");

  useEffect(() => {
    setProductName(suggestion.productName || "");
    setProductPrice(suggestion.productPrice ? String(suggestion.productPrice) : "");
    setQuantity(String(suggestion.quantity || 1));
    setProductSize(suggestion.productSize || "");
    setProductColor(suggestion.productColor || "");
    setCustomerPhone(suggestion.customerPhone || "");
    setCity(suggestion.city || "");
    setCustomerAddress(suggestion.customerAddress || "");
    setIsEditing(false);
  }, [suggestion]);

  const handleConfirmApprove = () => {
    const parsedPrice = Number(productPrice);
    const parsedQty = Math.max(1, Number.parseInt(quantity, 10) || 1);
    onApprove({
      productName: productName.trim() || suggestion.productName,
      productPrice: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : suggestion.productPrice,
      quantity: parsedQty,
      productSize: productSize.trim(),
      productColor: productColor.trim(),
      customerPhone: customerPhone.trim(),
      city: city.trim(),
      customerAddress: customerAddress.trim(),
    });
  };

  const variantLabel = [productColor, productSize].filter(Boolean).join(" · ");
  const locationLabel = [city, customerAddress].filter(Boolean).join(" — ");
  const isWaitlist = suggestion.orderStatus === "waitlist_or_preorder";
  const multiItems = Array.isArray(suggestion.items) && suggestion.items.length > 1 ? suggestion.items : null;
  const multiItemsSubtotal = multiItems
    ? multiItems.reduce((sum, it) => sum + (Number(it.productPrice) || 0) * Math.max(1, Number(it.quantity) || 1), 0)
    : 0;
  const aiMediaParts: string[] = [];
  if (suggestion.imagesAnalyzed && suggestion.imagesAnalyzed > 0) {
    aiMediaParts.push(`${suggestion.imagesAnalyzed} صور`);
  }
  if (suggestion.audiosAnalyzed && suggestion.audiosAnalyzed > 0) {
    aiMediaParts.push(`${suggestion.audiosAnalyzed} صوت`);
  }
  const aiBadgeText = aiMediaParts.length > 0 ? `AI + ${aiMediaParts.join(" + ")}` : "AI";

  return (
    <div
      data-testid="legacy-order-suggestion-card"
      className="mx-2 mt-2 mb-1 rounded-xl border border-amber-500/35 bg-amber-500/8 p-3 text-xs space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <div className="mt-0.5 rounded-lg bg-amber-500/15 p-1.5 text-amber-600 dark:text-amber-400 shrink-0">
            <History size={14} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="font-bold text-foreground leading-tight">
                أوردر مقترح من المحادثة
              </p>
              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                {suggestion.hasPreConnectionHistory ? "قبل ربط الصفحة" : "غير مسجل"}
              </span>
              {isWaitlist && (
                <span className="inline-flex items-center rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                  انتظار توفر المخزون
                </span>
              )}
              {suggestion.extractionSource === "ai" && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  <Sparkles size={9} />
                  <span>{aiBadgeText}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              مستخرج تلقائياً من الشات — راجعه واضغط لاعتماده كأوردر
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          disabled={approving || dismissing}
          className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/80 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted/60 transition-colors shrink-0 cursor-pointer"
          title="تعديل البيانات قبل التسجيل"
        >
          <Edit3 size={11} />
          <span>{isEditing ? "إخفاء" : "تعديل"}</span>
        </button>
      </div>

      {suggestion.statusNote && (
        <div
          className={
            suggestion.orderStatus === "conditional_cancel"
              ? "flex items-start gap-1.5 rounded-lg border border-orange-500/35 bg-orange-500/10 px-2.5 py-1.5 text-[11px] font-medium text-orange-700 dark:text-orange-300"
              : isWaitlist
                ? "flex items-start gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/10 px-2.5 py-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-300"
                : "rounded-lg border border-border/50 bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground"
          }
        >
          {(suggestion.orderStatus === "conditional_cancel" || isWaitlist) && (
            <AlertTriangle size={12} className="shrink-0 mt-0.5" />
          )}
          <span>{suggestion.statusNote}</span>
        </div>
      )}

      {!isEditing ? (
        <div className="space-y-1.5 rounded-lg border border-border/50 bg-background/70 p-2.5">
          {multiItems ? (
            <div className="space-y-1">
              {multiItems.map((it, idx) => {
                const itVariant = [it.productColor, it.productSize].filter(Boolean).join(" · ");
                return (
                  <div key={`${it.productName}-${idx}`} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground min-w-0">
                      <ShoppingBag size={12} className="text-primary shrink-0" />
                      <span className="truncate">
                        {it.quantity > 1 ? `${it.quantity}× ` : ""}
                        {it.productName}
                      </span>
                      {itVariant && (
                        <span className="text-[11px] font-normal text-muted-foreground shrink-0">
                          ({itVariant})
                        </span>
                      )}
                    </div>
                    {it.productPrice > 0 && (
                      <span className="font-mono font-semibold text-primary tabular-nums shrink-0">
                        {(it.productPrice * Math.max(1, it.quantity)).toLocaleString()} ج.م
                      </span>
                    )}
                  </div>
                );
              })}
              {multiItemsSubtotal > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[11px] font-bold text-foreground">
                  <span>
                    الإجمالي ({multiItems.length} منتجات
                    {suggestion.shippingCost != null && suggestion.shippingCost > 0
                      ? ` + ${suggestion.shippingCost} شحن`
                      : ""}
                    )
                  </span>
                  <span className="font-mono text-primary tabular-nums">
                    {(multiItemsSubtotal + (suggestion.shippingCost || 0)).toLocaleString()} ج.م
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-foreground min-w-0">
                <ShoppingBag size={13} className="text-primary shrink-0" />
                <span className="truncate">
                  {Number(quantity) > 1 ? `${quantity}× ` : ""}
                  {productName || "طلب من المحادثة"}
                </span>
                {variantLabel && (
                  <span className="text-[11px] font-normal text-muted-foreground shrink-0">
                    ({variantLabel})
                  </span>
                )}
              </div>
              {Number(productPrice) > 0 && (
                <span className="font-bold text-primary tabular-nums shrink-0">
                  <span className="font-mono">{Number(productPrice).toLocaleString()}</span> ج.م
                  {suggestion.shippingCost != null && suggestion.shippingCost > 0 && (
                    <span className="text-[10px] font-normal text-muted-foreground ms-1">
                      (+{suggestion.shippingCost} شحن)
                    </span>
                  )}
                  {Number(quantity) > 1 && (
                    <span className="text-[10px] font-semibold text-foreground/80 ms-1">
                      · الإجمالي{" "}
                      {(
                        Number(productPrice) * Number(quantity) +
                        (suggestion.shippingCost || 0)
                      ).toLocaleString()}{" "}
                      ج.م
                    </span>
                  )}
                </span>
              )}
            </div>
          )}

          {customerPhone && (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Phone size={12} className="text-primary shrink-0" />
              <span dir="ltr" className="font-mono tabular-nums text-foreground">
                {customerPhone}
              </span>
            </div>
          )}

          {locationLabel && (
            <div className="flex items-start gap-1.5 text-muted-foreground">
              <MapPin size={12} className="text-primary shrink-0 mt-0.5" />
              <span className="line-clamp-2 leading-snug">{locationLabel}</span>
            </div>
          )}

          {suggestion.evidenceSnippets && suggestion.evidenceSnippets.length > 0 && (
            <div className="pt-1.5 mt-1 border-t border-dashed border-border/50 text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground/80">من الشات: </span>
              <span className="line-clamp-2">
                «{suggestion.evidenceSnippets[suggestion.evidenceSnippets.length - 1].text}»
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2 rounded-lg border border-border/60 bg-background/90 p-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="اسم المنتج"
              className="col-span-2 rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
            />
            <input
              type="number"
              min={0}
              value={productPrice}
              onChange={(e) => setProductPrice(e.target.value)}
              placeholder="السعر"
              dir="ltr"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-mono text-foreground"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="text"
              value={productColor}
              onChange={(e) => setProductColor(e.target.value)}
              placeholder="اللون"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
            />
            <input
              type="text"
              value={productSize}
              onChange={(e) => setProductSize(e.target.value)}
              placeholder="المقاس"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
            />
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="الكمية"
              dir="ltr"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-mono text-foreground"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="رقم الموبايل"
              dir="ltr"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-mono text-foreground"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="المحافظة"
              className="rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
            />
          </div>

          <input
            type="text"
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder="العنوان التفصيلي"
            className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs text-foreground"
          />
        </div>
      )}

      {errorMessage && (
        <p className="text-[11px] font-medium text-destructive">{errorMessage}</p>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleConfirmApprove}
          disabled={approving || dismissing}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <CheckCircle2 size={13} />
          <span>
            {approving
              ? "جاري التسجيل..."
              : isWaitlist
                ? "تسجيل كطلب انتظار"
                : "اعتماد وتسجيل الأوردر"}
          </span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={approving || dismissing}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-border/60 bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <X size={13} />
          <span>{dismissing ? "..." : "تجاهل"}</span>
        </button>
      </div>
    </div>
  );
};
