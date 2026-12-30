/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react";
import {
  ArrowPathIcon,
  PrinterIcon,
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  PaperAirplaneIcon,
  TicketIcon,
} from "@heroicons/react/24/outline";
import tokenManager from "../../../../utils/tokenManager";
import { companyApi, useRecordCompanyId } from "../../../../services/companyApi";
import { openCompanyFile } from "../../../../utils/openCompanyFile";

export interface ShippingTrackingActionsProps {
  order: any;
  shipment: any;
  existingTracking: string;
  isQpExpress: boolean;
  isBosta: boolean;
  isTurbo: boolean;
  isMega?: boolean;
  resending: boolean;
  syncing: boolean;
  onResendShipment: () => void;
  onSyncStatus: () => void;
  onOpenTicket?: () => void;
  onPrintBostaAWB: () => void;
  onPrintQpWaybill: () => void;
  onShowCancelModal: () => void;
}

const ACTION_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.97] disabled:opacity-50 sm:min-h-9";
const PRIMARY_ACTION = `${ACTION_BUTTON} border border-primary bg-primary font-semibold text-primary-foreground hover:bg-primary/90`;
const SECONDARY_ACTION = `${ACTION_BUTTON} border border-border/80 bg-background font-medium text-foreground hover:bg-muted`;
const DANGER_ACTION = `${ACTION_BUTTON} border border-destructive/30 bg-background font-medium text-destructive hover:bg-destructive/10`;

export const ShippingTrackingActions: React.FC<
  ShippingTrackingActionsProps
> = ({
  order,
  shipment,
  existingTracking,
  isQpExpress,
  isBosta,
  isTurbo,
  isMega = false,
  resending,
  syncing,
  onResendShipment,
  onSyncStatus,
  onOpenTicket,
  onPrintBostaAWB,
  onPrintQpWaybill,
  onShowCancelModal,
}) => {
  const authToken = tokenManager.getAccessToken();
  const orderRef = encodeURIComponent(order?.orderNumber || order?.id || "");
  const waybillHref = `/api/v1/mega/orders/${orderRef}/waybill${authToken ? `?token=${encodeURIComponent(authToken)}` : ""}`;
  const turboWaybillHref = `/api/v1/turbo/orders/${orderRef}/waybill${authToken ? `?token=${encodeURIComponent(authToken)}` : ""}`;
  const recordCompanyId = useRecordCompanyId();
  // A link cannot name the company, so for another company the file is asked for and then shown.
  const inCompany = (path: string) => (event: React.MouseEvent) => {
    if (!recordCompanyId || !path.startsWith("/api/")) return;
    event.preventDefault();
    void openCompanyFile(companyApi(recordCompanyId), path.split("?")[0]!);
  };
  const showMegaPrint = isMega && existingTracking;
  const showTurboPrint =
    isTurbo && Boolean(order?.turboTrackingNumber || order?.turboShipmentId || shipment?.trackingNumber);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {shipment?.labelUrl && (
        <a
          href={shipment.labelUrl}
          onClick={inCompany(shipment.labelUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className={PRIMARY_ACTION}
        >
          <PrinterIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>طباعة البوليصة AWB</span>
        </a>
      )}

      {showMegaPrint && (
        <a
          href={waybillHref}
          onClick={inCompany(waybillHref)}
          target="_blank"
          rel="noopener noreferrer"
          className={PRIMARY_ACTION}
          title="طباعة بوليصة شحن ميجا"
        >
          <PrinterIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>طباعة بوليصة ميجا AWB</span>
        </a>
      )}

      {showTurboPrint && (
        <a
          href={turboWaybillHref}
          onClick={inCompany(turboWaybillHref)}
          target="_blank"
          rel="noopener noreferrer"
          className={PRIMARY_ACTION}
          title="طباعة بوليصة شحن تربو الرسمية"
        >
          <PrinterIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>طباعة بوليصة تربو AWB</span>
        </a>
      )}

      {isBosta && (
        <button
          type="button"
          onClick={onPrintBostaAWB}
          className={PRIMARY_ACTION}
          title="طباعة بوليصة شحن بوستا AWB"
        >
          <PrinterIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>طباعة بوليصة بوستا AWB</span>
        </button>
      )}

      {isQpExpress && existingTracking && (
        <button
          type="button"
          onClick={onPrintQpWaybill}
          className={PRIMARY_ACTION}
          title="طباعة ستيكر حراري (80×50 مم) مع الباركود"
        >
          <PrinterIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>طباعة ستيكر QP (80×50 مم)</span>
        </button>
      )}

      {!isMega && (
        <button
          type="button"
          onClick={onResendShipment}
          disabled={resending || syncing}
          className={SECONDARY_ACTION}
          title="إعادة إرسال وتحديث بيانات الشحنة والعنوان لشركة الشحن"
        >
          <PaperAirplaneIcon
            className={`size-3.5 shrink-0 ${resending ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>{resending ? "جاري الإرسال..." : "إعادة إرسال الشحنة"}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onSyncStatus}
        disabled={syncing || resending}
        className={SECONDARY_ACTION}
      >
        <ArrowPathIcon
          className={`size-3.5 shrink-0 ${syncing ? "animate-spin" : ""}`}
          aria-hidden="true"
        />
        <span>{syncing ? "جاري المزامنة..." : "مزامنة الحالة اللحظية"}</span>
      </button>

      {onOpenTicket && (
        <button
          type="button"
          onClick={onOpenTicket}
          className={SECONDARY_ACTION}
          title="فتح تذكرة دعم بخصوص هذه الشحنة في مركز التذاكر"
        >
          <TicketIcon className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>فتح تذكرة شحن</span>
        </button>
      )}

      {isQpExpress && (
        <a
          href="https://qpxpress.com"
          target="_blank"
          rel="noopener noreferrer"
          className={SECONDARY_ACTION}
        >
          <ArrowTopRightOnSquareIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>بوابة QP Express</span>
        </a>
      )}

      {isBosta && (
        <a
          href="https://business.bosta.co"
          target="_blank"
          rel="noopener noreferrer"
          className={SECONDARY_ACTION}
        >
          <ArrowTopRightOnSquareIcon className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>بوابة بوستا Bosta</span>
        </a>
      )}

      <button
        type="button"
        onClick={onShowCancelModal}
        className={`${DANGER_ACTION} ms-auto`}
      >
        <XMarkIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>إلغاء الشحنة</span>
      </button>
    </div>
  );
};

export default ShippingTrackingActions;
