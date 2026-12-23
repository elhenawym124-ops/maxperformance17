import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../../../hooks/useCurrency";
import type { IncompleteOrder } from "../incompleteUtils";
import {
  buildWhatsAppRecoveryUrl,
  formatDateTimeCompact,
  getAbandonReasonLabel,
  getCustomerContact,
  getCustomerName,
  getExpiryStatus,
  getGovernorate,
  getLastUpdated,
  getOrderAttribution,
  getRelativeTime,
  getValueLabel,
  getValueTier,
} from "../incompleteUtils";
import AttributionCell from "./AttributionCell";
import { IncompleteOrderCustomerCell } from "./IncompleteOrderCustomerCell";
import { IncompleteOrderStatusCell } from "./IncompleteOrderStatusCell";
import { IncompleteOrderTableRowActions } from "./IncompleteOrderTableRowActions";

interface IncompleteOrderTableRowProps {
  order: IncompleteOrder;
  idx: number;
  canShowAttribution: boolean;
  convertingCartId: string | null;
  sendingWhatsAppCartId?: string | null;
  copiedId: string | null;
  onCopyCartId: (e: React.MouseEvent, cartId: string) => void;
  onConfirmConvert: (cartId: string) => void;
  onOpenContactModal: (cartId: string) => void;
  onOpenCancelModal: (order: IncompleteOrder) => void;
  onSendWhatsApp?: (cartId: string) => void;
}

export const IncompleteOrderTableRow: React.FC<IncompleteOrderTableRowProps> = ({
  order,
  idx,
  canShowAttribution,
  convertingCartId,
  sendingWhatsAppCartId,
  copiedId,
  onCopyCartId,
  onConfirmConvert,
  onOpenContactModal,
  onOpenCancelModal,
  onSendWhatsApp,
}) => {
  const { t, i18n } = useTranslation();
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();
  const lang = i18n.language;

  const contact = getCustomerContact(order.checkoutData);
  const lastUpdated = getLastUpdated(order);
  const name = getCustomerName(order.checkoutData);
  const valueTier = getValueTier(order.total || 0);
  const governorate = getGovernorate(order.checkoutData);
  const expiry = getExpiryStatus(order, t);

  const buildWhatsAppUrl = (
    phone: string,
    customerName: string | null,
    total: number
  ) => {
    const msg = t("orders.incompleteWhatsAppMessage", {
      name: customerName || t("orders.notSpecified"),
      total: formatPrice(total),
    });
    return buildWhatsAppRecoveryUrl(phone, msg);
  };

  const whatsappUrl = buildWhatsAppUrl(
    contact.phone,
    name,
    order.total || 0
  );
  const isConverting = convertingCartId === order.cartId;
  const isSendingWhatsApp = sendingWhatsAppCartId === order.cartId;
  const isCopied = copiedId === order.cartId;

  return (
    <tr
      onClick={() =>
        navigate(`/orders/incomplete/${encodeURIComponent(order.cartId)}`)
      }
      className={`group border-b border-border/50 last:border-0 transition-colors cursor-pointer hover:bg-muted/40 ${
        idx % 2 === 0 ? "bg-card" : "bg-muted/15"
      }`}
    >
      {/* Customer */}
      <IncompleteOrderCustomerCell
        name={name}
        cartId={order.cartId}
        governorate={governorate}
      />

      {/* Contact */}
      <td className="px-3 py-2.5">
        <div className="text-sm font-medium leading-snug text-foreground">
          {contact.phone ? (
            <span dir="ltr" className="inline-block font-mono tabular-nums">
              {contact.phone}
            </span>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">
              {t("orders.notSpecified")}
            </span>
          )}
        </div>
        <div
          className="text-xs leading-snug text-muted-foreground mt-0.5 max-w-[160px]"
          title={contact.email || undefined}
        >
          {contact.email ? (
            <span dir="ltr" className="inline-block max-w-full truncate align-bottom">
              {contact.email}
            </span>
          ) : (
            "…"
          )}
        </div>
        {(order.whatsappSummary || order.contactSummary) && (
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {order.whatsappSummary && (
              <span
                className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium leading-snug border ${
                  order.whatsappSummary.status === "SENT"
                    ? "border-success/30 bg-success/10 text-success"
                    : order.whatsappSummary.status === "FAILED"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-warning/30 bg-warning/10 text-warning"
                }`}
              >
                {order.whatsappSummary.status === "SENT"
                  ? `واتساب ✓ (${order.whatsappSummary.count})`
                  : order.whatsappSummary.status === "FAILED"
                  ? "واتساب ✕"
                  : "واتساب مجدول"}
              </span>
            )}
            {order.contactSummary && (
              <span className="inline-flex items-center rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 text-xs font-medium leading-snug text-muted-foreground">
                متابعة ({order.contactSummary.count})
              </span>
            )}
          </div>
        )}
      </td>

      {/* Items */}
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1 leading-snug">
          <span
            dir="ltr"
            className="inline-block text-sm font-semibold font-mono tabular-nums text-foreground"
          >
            {order.itemsCount || 0}
          </span>
          <span className="text-xs text-muted-foreground">
            {t("orders.items")}
          </span>
        </div>
      </td>

      {/* Amount */}
      <td className="px-3 py-2.5 whitespace-nowrap">
        <div
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border/60 bg-muted/30 text-sm font-bold leading-snug tabular-nums text-foreground"
          title={getValueLabel(valueTier, t)}
        >
          <span className="font-mono tabular-nums">{formatPrice(order.total || 0)}</span>
        </div>
      </td>

      {/* Attribution */}
      {canShowAttribution && (
        <td className="px-3 py-2.5">
          <AttributionCell attribution={getOrderAttribution(order)} />
        </td>
      )}

      {/* Last Updated */}
      <td className="px-3 py-2.5 whitespace-nowrap">
        <div
          className="text-xs font-medium leading-snug text-foreground/90"
          title={
            lastUpdated ? formatDateTimeCompact(lastUpdated, lang) : ""
          }
        >
          {lastUpdated
            ? getRelativeTime(lastUpdated, t) ||
              formatDateTimeCompact(lastUpdated, lang)
            : "…"}
        </div>
        {lastUpdated && (
          <div className="text-xs leading-snug text-muted-foreground mt-0.5 font-mono tabular-nums">
            {formatDateTimeCompact(lastUpdated, lang)}
          </div>
        )}
      </td>

      {/* Reason */}
      <td className="px-3 py-2.5">
        {order.abandonReason?.code ? (
          <span
            className="inline-flex w-fit max-w-[220px] items-center rounded-md border border-warning/20 bg-warning/10 px-2 py-0.5 text-xs font-medium leading-snug text-warning dark:text-warning"
            title={getAbandonReasonLabel(order.abandonReason, t)}
          >
            <span className="truncate">
              {getAbandonReasonLabel(order.abandonReason, t)}
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/60">-</span>
        )}
      </td>

      {/* Order Status */}
      <IncompleteOrderStatusCell
        status={order.status}
        expiry={expiry}
      />

      {/* Actions */}
      <IncompleteOrderTableRowActions
        order={order}
        phone={contact.phone}
        whatsappUrl={whatsappUrl}
        isConverting={isConverting}
        isSendingWhatsApp={isSendingWhatsApp}
        isCopied={isCopied}
        onCopyCartId={onCopyCartId}
        onConfirmConvert={onConfirmConvert}
        onOpenContactModal={onOpenContactModal}
        onOpenCancelModal={onOpenCancelModal}
        onSendWhatsApp={onSendWhatsApp}
      />
    </tr>
  );
};

export default IncompleteOrderTableRow;
