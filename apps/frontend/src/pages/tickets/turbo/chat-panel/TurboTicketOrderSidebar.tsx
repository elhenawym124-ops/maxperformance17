import React from "react";
import {
  ArrowTopRightOnSquareIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { getStatusDisplay, getTurboStatusDisplay } from "../../../../utils/statusRegistry";

export interface TurboTicketOrderSidebarProps {
  activeOrder: any;
  showOrderSidebar: boolean;
  onClose: () => void;
  orderSearchQuery: string;
  setOrderSearchQuery: (val: string) => void;
  searchingOrder: boolean;
  onSearchOrder: (e: React.FormEvent) => void;
  onCopyCode: (code: string) => void;
}

const CONTACT =
  "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.97]";

const Section: React.FC<{ title?: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2 py-4 first:pt-0">
    {title && <h4 className="text-xs font-semibold text-foreground">{title}</h4>}
    {children}
  </section>
);

const Line: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium text-foreground tabular-nums">{children}</span>
  </div>
);

export const TurboTicketOrderSidebar: React.FC<TurboTicketOrderSidebarProps> = ({
  activeOrder,
  showOrderSidebar,
  onClose,
  orderSearchQuery,
  setOrderSearchQuery,
  searchingOrder,
  onSearchOrder,
  onCopyCode,
}) => {
  if (!showOrderSidebar) return null;

  const customer = activeOrder?.customer;
  const financials = activeOrder?.financials;
  const trackingCode = activeOrder?.turboTrackingNumber || activeOrder?.turboShipmentId;
  const phone = customer?.phone ? String(customer.phone) : "";
  const phoneDigits = phone.replace(/\D/g, "");
  const area = [customer?.governorate, customer?.city].filter(Boolean).join(" - ");

  return (
    <aside className="absolute inset-y-0 end-0 z-30 flex h-full min-h-0 w-full shrink-0 flex-col overflow-hidden border-s border-border/70 bg-card sm:w-80 sm:shadow-xl xl:static xl:z-auto xl:shadow-none">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-2">
        <h3 className="truncate text-sm font-bold text-foreground">
          {activeOrder ? `تفاصيل طلب #${activeOrder.orderNumber}` : "تفاصيل الأوردر المرتبط"}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          aria-label="إغلاق تفاصيل الأوردر"
          title="إغلاق"
        >
          <XMarkIcon className="size-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 text-xs sm:pb-24">
        {activeOrder ? (
          <>
            <div className="divide-y divide-border/70">
              <Section>
                {activeOrder.status && (
                  <Line label="حالة الطلب">{getStatusDisplay(String(activeOrder.status)).label}</Line>
                )}
                {activeOrder.turboStatus && (
                  <Line label="حالة الشحن">{getTurboStatusDisplay(String(activeOrder.turboStatus)).label}</Line>
                )}
                {trackingCode && (
                  <Line label="رقم الشحنة">
                    <button
                      type="button"
                      onClick={() => onCopyCode(String(trackingCode))}
                      className="inline-flex items-center gap-1 transition hover:text-primary"
                      title="نسخ رقم الشحنة"
                    >
                      <span>{trackingCode}</span>
                      <ClipboardDocumentIcon className="size-3.5 text-muted-foreground" />
                    </button>
                  </Line>
                )}
              </Section>

              <Section title="العميل">
                <p className="text-sm font-medium text-foreground">{customer?.name || "عميل بدون اسم"}</p>
                {phone && (
                  <>
                    <p className="text-foreground tabular-nums">{phone}</p>
                    <div className="flex gap-2">
                      <a href={`tel:${phone}`} className={CONTACT}>
                        <PhoneIcon className="size-4" />
                        <span>اتصال</span>
                      </a>
                      <a
                        href={`https://wa.me/${phoneDigits.startsWith("0") ? `2${phoneDigits}` : phoneDigits}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={CONTACT}
                      >
                        <ChatBubbleLeftRightIcon className="size-4 text-success" />
                        <span>واتساب</span>
                      </a>
                    </div>
                  </>
                )}
                {area && <p className="text-foreground">{area}</p>}
                {customer?.address && (
                  <p className="leading-relaxed text-muted-foreground">{customer.address}</p>
                )}
              </Section>

              {activeOrder.items?.length > 0 && (
                <Section title={`المنتجات (${activeOrder.items.length})`}>
                  {activeOrder.items.map((item: any, idx: number) => (
                    <div key={item.id || idx} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-foreground">{item.productName}</p>
                        <p className="text-muted-foreground tabular-nums">
                          {item.variantName ? `${item.variantName} · ` : ""}
                          {item.quantity} × {item.unitPrice}
                        </p>
                      </div>
                      <span className="shrink-0 font-medium text-foreground tabular-nums">{item.total} ج.م</span>
                    </div>
                  ))}
                </Section>
              )}

              {financials && (
                <Section title="الحساب">
                  <Line label="قيمة المنتجات">{financials.subtotal} ج.م</Line>
                  <Line label="مصاريف الشحن">{financials.shippingFee} ج.م</Line>
                  {financials.discount > 0 && <Line label="الخصم">-{financials.discount} ج.م</Line>}
                  <div className="flex items-center justify-between gap-3 pt-1 text-sm font-bold text-foreground">
                    <span>المطلوب تحصيله</span>
                    <span className="tabular-nums">{financials.total} ج.م</span>
                  </div>
                </Section>
              )}

              {(activeOrder.turboCaptainName || activeOrder.turboCaptainPhone) && (
                <Section title="مندوب تربو">
                  <Line label={activeOrder.turboCaptainName || "كابتن تربو"}>
                    {activeOrder.turboCaptainPhone && (
                      <a
                        href={`tel:${activeOrder.turboCaptainPhone}`}
                        className="inline-flex items-center gap-1.5 transition hover:text-primary"
                      >
                        <PhoneIcon className="size-3.5" />
                        <span>{activeOrder.turboCaptainPhone}</span>
                      </a>
                    )}
                  </Line>
                </Section>
              )}
            </div>

            <a
              href={`/orders?search=${encodeURIComponent(activeOrder.orderNumber)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97]"
            >
              <span>فتح الأوردر</span>
              <ArrowTopRightOnSquareIcon className="size-4" />
            </a>
          </>
        ) : (
          <form onSubmit={onSearchOrder} className="space-y-3 pt-2">
            <p className="text-sm font-medium text-foreground">لا يوجد أوردر مرتبط بالمحادثة</p>
            <div className="relative">
              <MagnifyingGlassIcon className="pointer-events-none absolute start-2.5 top-3 size-4 text-muted-foreground" />
              <input
                type="text"
                value={orderSearchQuery}
                onChange={(e) => setOrderSearchQuery(e.target.value)}
                placeholder="رقم الأوردر (مثال: 1042)"
                aria-label="بحث برقم الأوردر"
                className="h-10 w-full rounded-lg border border-border bg-card ps-8 pe-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={searchingOrder || !orderSearchQuery.trim()}
              className="h-10 w-full rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
            >
              {searchingOrder ? "جاري البحث" : "بحث عن الأوردر"}
            </button>
          </form>
        )}
      </div>
    </aside>
  );
};
