import React from "react";
import { useTranslation } from "react-i18next";
import { Phone, MessageCircle, Send, Loader2, Pencil } from "lucide-react";

interface CustomerInfo {
  name: string;
  phone?: string | null;
  email?: string | null;
}

interface ShippingInfo {
  governorate?: string;
  city?: string;
  address?: string;
}

interface IncompleteCustomerCardProps {
  customerInfo: CustomerInfo;
  shippingInfo?: ShippingInfo;
  cartId: string;
  whatsappUrl: string | null;
  sendingWhatsApp?: boolean;
  onSendStoreWhatsApp?: () => void;
  onEdit?: () => void;
  onEditShipping?: () => void;
}

export const IncompleteCustomerCard: React.FC<IncompleteCustomerCardProps> = ({
  customerInfo,
  shippingInfo,
  cartId,
  whatsappUrl,
  sendingWhatsApp = false,
  onSendStoreWhatsApp,
  onEdit,
  onEditShipping,
}) => {
  const { t } = useTranslation();

  return (
    <div className="rounded-xl border border-border/70 bg-card p-4 sm:p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm sm:text-base font-bold font-heading leading-snug text-foreground">
          {t("orders.incompleteCustomerInfo") || "بيانات العميل والاتصال"}
        </h2>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-border/70 px-2 py-1 text-xs font-medium leading-none text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title={String(
              t("orders.incompleteEditCustomer", { defaultValue: "تعديل بيانات العميل" })
            )}
          >
            <Pencil className="h-3 w-3 shrink-0" />
            <span>{t("orders.incompleteEditCustomer", { defaultValue: "تعديل بيانات العميل" })}</span>
          </button>
        )}
      </div>
      <div className="mt-3.5 space-y-3 text-sm leading-snug">
        <div>
          <div className="text-xs font-medium leading-snug text-muted-foreground">
            {t("orders.incompleteCustomerName") || "اسم العميل"}
          </div>
          <div className="mt-1 font-semibold text-foreground">
            {customerInfo.name}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium leading-snug text-muted-foreground">
            {t("orders.incompleteContactPhone") || "رقم الهاتف"}
          </div>
          <div className="mt-1 font-semibold text-foreground">
            {customerInfo.phone ? (
              <span dir="ltr" className="inline-block font-mono tabular-nums">
                {customerInfo.phone}
              </span>
            ) : (
              <span className="font-normal text-muted-foreground">
                {t("orders.notSpecified") || "غير محدد"}
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium leading-snug text-muted-foreground">
            {t("orders.incompleteContactEmail") || "البريد الإلكتروني"}
          </div>
          <div className="mt-1 font-medium text-foreground break-all">
            {customerInfo.email ? (
              <span dir="ltr" className="inline-block">
                {customerInfo.email}
              </span>
            ) : (
              <span className="font-normal text-muted-foreground">
                {t("orders.notSpecified") || "غير محدد"}
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium leading-snug text-muted-foreground">
            {t("orders.cartId") || "معرف السلة"}
          </div>
          <div className="mt-1 text-xs leading-snug text-muted-foreground break-all">
            <span dir="ltr" className="inline-block font-mono tabular-nums">
              {cartId}
            </span>
          </div>
        </div>

        {/* عنوان الشحن — مكانه هنا زي صفحة الطلب، مش في بيانات الشيك آوت */}
        <div className="pt-2 border-t border-border/40">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium leading-snug text-muted-foreground">
              {t("orders.incompleteShippingAddress", { defaultValue: "عنوان الشحن" })}
            </div>
            {onEditShipping && (
              <button
                type="button"
                onClick={onEditShipping}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium leading-none text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                title={String(
                  t("orders.incompleteEditShipping", { defaultValue: "تعديل عنوان الشحن" })
                )}
              >
                <Pencil className="h-3 w-3 shrink-0" />
                <span>
                  {t("orders.incompleteEditShipping", { defaultValue: "تعديل عنوان الشحن" })}
                </span>
              </button>
            )}
          </div>
          {shippingInfo?.governorate || shippingInfo?.city || shippingInfo?.address ? (
            <div className="mt-1 space-y-1">
              {(shippingInfo.governorate || shippingInfo.city) && (
                <div className="font-semibold text-foreground">
                  {[shippingInfo.governorate, shippingInfo.city]
                    .filter(Boolean)
                    .join(" - ")}
                </div>
              )}
              {shippingInfo.address && (
                <div className="text-foreground">{shippingInfo.address}</div>
              )}
            </div>
          ) : (
            <div className="mt-1 text-muted-foreground">
              {t("orders.notSpecified") || "غير محدد"}
            </div>
          )}
        </div>

        {customerInfo.phone && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/40">
            <a
              href={`tel:${customerInfo.phone.replace(/\D/g, "")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success dark:text-success hover:bg-success/20 transition-colors"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>{t("orders.incompleteCall") || "اتصال هاتفي"}</span>
            </a>
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-semibold text-success dark:text-success hover:bg-success/20 transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>{t("orders.incompleteWhatsApp") || "واتساب"}</span>
              </a>
            )}
            {onSendStoreWhatsApp && (
              <button
                type="button"
                onClick={onSendStoreWhatsApp}
                disabled={sendingWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {sendingWhatsApp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>إرسال من جلسة المتجر</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
