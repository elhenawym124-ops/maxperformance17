import React from "react";
import {
  ArrowRight,
  ShoppingCart,
  Bookmark,
  Trash2,
  Coffee,
  Check,
  Image as ImageIcon,
  Minus,
  Plus,
  Percent,
  FileText,
  Loader2,
  Flame,
  CreditCard,
} from "lucide-react";
import { CartItem, OpenTab } from "./types";
import { PosProductImage } from "./PosProductImage";

interface PosCartPanelProps {
  /** Kitchen ticket and tables, for restaurants only. */
  showCafeTools: boolean;
  cart: CartItem[];
  activeTabName: string | null;
  activeTabId: string | null;
  openTabs: OpenTab[];
  kotSuccessNotice: string | null;
  kotFiring: boolean;
  discountType: "NONE" | "PERCENT" | "VIP_COMP";
  discountPercent: number;
  rawSubtotal: number;
  discountAmount: number;
  tax: number;
  total: number;
  onOpenParkModal: () => void;
  onClearCart: () => void;
  onUnlinkTab: () => void;
  onRestoreTab: (tab: OpenTab) => void;
  onDeleteTab: (tabId: string, e: React.MouseEvent) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onSetDiscount: (type: "NONE" | "PERCENT" | "VIP_COMP", percent: number) => void;
  onOpenShiftReport: () => void;
  onFireKitchenTicket: () => void;
  onOpenPayment: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  t: (key: string) => string;
}

export const PosCartPanel: React.FC<PosCartPanelProps> = ({
  showCafeTools,
  cart,
  activeTabName,
  activeTabId,
  openTabs,
  kotSuccessNotice,
  kotFiring,
  discountType,
  discountPercent,
  rawSubtotal,
  discountAmount,
  tax,
  total,
  onOpenParkModal,
  onClearCart,
  onUnlinkTab,
  onRestoreTab,
  onDeleteTab,
  onUpdateQty,
  onRemoveItem,
  onSetDiscount,
  onOpenShiftReport,
  onFireKitchenTicket,
  onOpenPayment,
  mobileOpen,
  onCloseMobile,
  t,
}) => {
  return (
    <div
      className={
        mobileOpen
          ? "flex absolute inset-0 z-30 w-full bg-card md:static md:inset-auto md:z-auto md:w-96 md:bg-card/60 backdrop-blur-xs md:border-s border-border/80 flex-col shrink-0 min-h-0"
          : "hidden md:flex md:w-96 md:bg-card/60 backdrop-blur-xs md:border-s border-border/80 flex-col shrink-0 min-h-0"
      }
    >
      {/* Header */}
      <div className="p-3 border-b border-border/70 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="رجوع للمنتجات"
              className="md:hidden size-10 shrink-0 rounded-lg border border-border/80 bg-muted/40 flex items-center justify-center text-foreground hover:bg-muted transition-colors active:scale-[0.98]"
            >
              <ArrowRight className="size-4" />
            </button>
          )}
          <div className="size-8 rounded-lg border border-border/80 bg-muted/40 flex items-center justify-center">
            <ShoppingCart className="size-4 text-foreground" />
          </div>
          <span className="font-bold text-sm text-foreground">
            {t("pos.k_46")}
          </span>
          <span className="font-mono text-xs tabular-nums px-1.5 py-0.5 rounded border border-border/60 text-muted-foreground bg-muted/40">
            {cart.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenParkModal}
            disabled={!cart.length}
            className="p-1.5 border border-border/80 rounded-lg text-warning-foreground hover:bg-warning/10 transition-colors disabled:opacity-30 active:scale-[0.98]"
            title={showCafeTools ? "تعليق الطلب على طاولة" : "تعليق الفاتورة"}
          >
            <Bookmark className="size-4" />
          </button>
          <button
            onClick={onClearCart}
            className="p-1.5 border border-border/80 rounded-lg text-destructive hover:bg-destructive/10 transition-colors active:scale-[0.98]"
            title="تفريغ السلة"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      {/* Active Tab Notice */}
      {activeTabName && (
        <div className="bg-warning/10 border-b border-warning/20 px-3 py-1.5 flex items-center justify-between text-xs text-warning-foreground">
          <div className="flex items-center gap-1.5 font-medium">
            <Coffee className="w-3.5 h-3.5 text-warning" />
            <span>{showCafeTools ? "طاولة مفتوحة" : "فاتورة معلقة"}: {activeTabName}</span>
          </div>
          <button
            onClick={onUnlinkTab}
            className="text-[11px] underline hover:text-warning"
          >
            {showCafeTools ? "تحويل لسفري" : "فاتورة جديدة"}
          </button>
        </div>
      )}

      {/* KOT Success Notice */}
      {kotSuccessNotice && (
        <div className="bg-success/10 border-b border-success/30 px-3 py-1.5 text-xs text-success font-medium flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-success" />
          <span>{kotSuccessNotice}</span>
        </div>
      )}

      {/* Open Tabs Horizontal Ribbon */}
      {openTabs.length > 0 && (
        <div className="bg-warning/5 border-b border-border/70 px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-hide text-xs">
          <span className="font-semibold text-warning-foreground whitespace-nowrap text-[11px]">
            {showCafeTools ? "طاولات:" : "معلقة:"}
          </span>
          {openTabs.map((tab) => (
            <div
              key={tab.id}
              onClick={() => onRestoreTab(tab)}
              className={
                "inline-flex items-center gap-1 px-2 py-1 rounded border shadow-xs cursor-pointer whitespace-nowrap " +
                (activeTabId === tab.id
                  ? "bg-warning text-warning-foreground border-warning font-bold"
                  : "bg-card border-warning/40 hover:border-warning text-foreground")
              }
            >
              <span className="text-xs">{tab.name}</span>
              <span
                className={
                  "text-[10px] " +
                  (activeTabId === tab.id ? "text-warning-foreground/80" : "text-muted-foreground")
                }
              >
                ({tab.items.length})
              </span>
              <span
                onClick={(e) => onDeleteTab(tab.id, e)}
                className="hover:text-destructive me-1 font-bold text-xs"
              >
                ×
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Cart Items List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {!cart.length ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <ShoppingCart className="h-16 w-16 mb-4 opacity-30" />
            <p>{t("pos.k_10")}</p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.id}
              className="bg-muted/40 rounded-xl p-3 border border-transparent"
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 shrink-0 bg-muted rounded-lg overflow-hidden">
                  {item.images.length ? (
                    <PosProductImage
                      candidates={item.images}
                      alt={item.name}
                      className="w-full h-full object-cover"
                      requestedWidth={96}
                      responsiveWidths={[64, 96, 128]}
                      responsiveSizes="48px"
                      imageQuality={68}
                      fallback={
                        <ImageIcon className="w-full h-full p-2 text-muted-foreground" />
                      }
                    />
                  ) : (
                    <ImageIcon className="w-full h-full p-2 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium text-sm truncate text-foreground">
                    {item.name}
                  </h4>
                  {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {item.selectedModifiers.map((mod) => (
                        <span
                          key={mod.id}
                          className="text-[10px] bg-primary/10 text-primary px-1 py-0.2 rounded border border-primary/20 tabular-nums"
                        >
                          +{mod.name}
                          {mod.additionalPrice > 0 ? ` (${mod.additionalPrice})` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.itemNotes && (
                    <p className="text-[10px] text-muted-foreground italic mt-0.5 truncate">
                      ملاحظة: {item.itemNotes}
                    </p>
                  )}
                  <p className="text-primary font-bold text-sm mt-0.5 tabular-nums">
                    {(item.price * item.qty).toLocaleString()} {t("pos.k_39")}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onUpdateQty(item.id, -1)}
                    className="size-9 md:size-7 bg-muted text-foreground rounded-full flex items-center justify-center hover:bg-muted/70 transition-colors"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center font-medium text-foreground tabular-nums">
                    {item.qty}
                  </span>
                  <button
                    onClick={() => onUpdateQty(item.id, 1)}
                    className="size-9 md:size-7 bg-primary/10 text-primary rounded-full flex items-center justify-center hover:bg-primary/20 transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <button
                  onClick={() => onRemoveItem(item.id)}
                  className="p-1.5 text-destructive hover:bg-destructive/10 rounded transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Summary & Actions */}
      <div className="p-4 border-t border-border bg-muted/30 space-y-3">
        {/* Quick Discounts Bar */}
        <div className="flex items-center justify-between gap-1 pb-2 border-b border-border/70">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Percent className="w-3 h-3" />
            <span className="text-[11px]">خصم:</span>
          </div>
          <div className="flex items-center gap-1">
            {[
              { label: "0%", type: "NONE" as const, val: 0 },
              { label: "10%", type: "PERCENT" as const, val: 10 },
              { label: "15%", type: "PERCENT" as const, val: 15 },
              { label: "20%", type: "PERCENT" as const, val: 20 },
              { label: "ضيافة VIP", type: "VIP_COMP" as const, val: 100 },
            ].map((d) => {
              const active =
                discountType === d.type &&
                (d.type !== "PERCENT" || discountPercent === d.val);
              return (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => {
                    if (active) {
                      onSetDiscount("NONE", 0);
                    } else {
                      onSetDiscount(d.type, d.val);
                    }
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted text-muted-foreground hover:bg-muted/70"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Price Calculations */}
        <div className="space-y-1 text-sm text-muted-foreground">
          <div className="flex justify-between">
            <span>{t("pos.k_4")}</span>
            <span className="text-foreground tabular-nums">
              {rawSubtotal.toLocaleString()} {t("pos.k_39")}
            </span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-warning-foreground font-medium">
              <span>
                {discountType === "VIP_COMP"
                  ? "ضيافة إدارة (100%)"
                  : `خصم (${discountPercent}%)`}
              </span>
              <span className="tabular-nums">
                - {discountAmount.toLocaleString()} {t("pos.k_39")}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span>{t("pos.k_11")}</span>
            <span className="text-foreground tabular-nums">
              {tax.toLocaleString()} {t("pos.k_39")}
            </span>
          </div>
          <div className="flex justify-between text-xl font-bold pt-2 border-t border-border/70 text-foreground">
            <span>{t("pos.k_6")}</span>
            <span className="text-primary tabular-nums">
              {total.toLocaleString()} {t("pos.k_39")}
            </span>
          </div>
        </div>

        {/* Action Triggers */}
        <div className="grid grid-cols-4 gap-1.5">
          <button
            onClick={onOpenShiftReport}
            className="p-2.5 bg-muted text-foreground rounded-lg flex flex-col items-center justify-center hover:bg-muted/70 transition-colors"
            title={t("pos.k_12")}
          >
            <FileText className="h-4 w-4" />
            <span className="text-[10px] mt-0.5">{t("pos.k_12")}</span>
          </button>
          {showCafeTools && (
            <button
              onClick={onFireKitchenTicket}
              disabled={!cart.length || kotFiring}
              className="p-2.5 bg-warning/10 hover:bg-warning/20 text-warning-foreground border border-warning/30 rounded-lg flex flex-col items-center justify-center transition-colors disabled:opacity-40"
              title="إرسال تذكرة التحضير للبار والمطبخ فوراً"
            >
              {kotFiring ? (
                <Loader2 className="h-4 w-4 animate-spin text-warning" />
              ) : (
                <Flame className="h-4 w-4 text-warning" />
              )}
              <span className="text-[10px] font-bold mt-0.5">للبـار</span>
            </button>
          )}
          <button
            onClick={onOpenPayment}
            disabled={!cart.length}
            className={(showCafeTools ? "col-span-2" : "col-span-3") + " p-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-50 font-bold transition-all shadow-md active:scale-95 text-sm"}
          >
            <CreditCard className="h-4 w-4" />
            {t("pos.k_47")}
          </button>
        </div>
      </div>
    </div>
  );
};
