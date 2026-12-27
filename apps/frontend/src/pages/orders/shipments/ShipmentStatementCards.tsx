import React from "react";
import { Link } from "react-router-dom";
import {
  PhoneIcon,
  ClipboardDocumentIcon,
  ArrowTopRightOnSquareIcon,
  PrinterIcon,
  ArrowPathIcon,
  ChatBubbleLeftRightIcon,
  UserIcon,
  BuildingOfficeIcon,
  ArrowPathRoundedSquareIcon,
  XCircleIcon,
  TicketIcon,
} from "@heroicons/react/24/outline";
import { useCurrency } from "../../../hooks/useCurrency";
import { ShipmentRowItem } from "./ShipmentStatementTable";
import { ShipmentStatusBadgeResult } from "./shipmentStatusBadge";
import { cleanCarrierNote } from "./shipmentNoteText";

interface ShipmentStatementCardsProps {
  shipments: ShipmentRowItem[];
  selectedIds: string[];
  onToggleSelectOne: (id: string) => void;
  syncingId: string | null;
  onSyncShipment: (id: string) => void;
  onPrintWaybill: (shipment: ShipmentRowItem) => void;
  onOpenChat: (shipment: ShipmentRowItem) => void;
  onOpenTicket?: (shipment: ShipmentRowItem) => void;
  onResendShipment: (shipment: ShipmentRowItem) => void;
  onCancelShipment: (shipment: ShipmentRowItem) => void;
  onCopyTracking: (tracking: string) => void;
  getStatusBadge: (status: string, shipment?: ShipmentRowItem) => ShipmentStatusBadgeResult;
  formatDate: (dateStr?: string | Date | null) => string;
}

export const ShipmentStatementCards: React.FC<ShipmentStatementCardsProps> = ({
  shipments,
  selectedIds,
  onToggleSelectOne,
  syncingId,
  onSyncShipment,
  onPrintWaybill,
  onOpenChat,
  onOpenTicket,
  onResendShipment,
  onCancelShipment,
  onCopyTracking,
  getStatusBadge,
  formatDate,
}) => {
  const { formatPrice } = useCurrency();

  const getCarrierTrackUrl = (carrierType: string, trackingNumber?: string | null) => {
    if (!trackingNumber) return null;
    const c = (carrierType || "").toUpperCase();
    if (c === "TURBO") return `https://turbo.info/ar/track/${encodeURIComponent(trackingNumber)}`;
    if (c === "BOSTA") return `https://bosta.co/tracking-shipment/?shipmentNumber=${encodeURIComponent(trackingNumber)}`;
    if (c === "QP_EXPRESS" || c === "QPEXPRESS") return `https://qpexpress.net/track/${encodeURIComponent(trackingNumber)}`;
    if (c === "HASHTAG") return `https://tracking.hashtag-express.com/?trackingNumber=${encodeURIComponent(trackingNumber)}`;
    if (c === "LG_EXPRESS" || c === "LG") return `https://lg.accuratess.com/tracking?code=${encodeURIComponent(trackingNumber)}`;
    return null;
  };

  return (
    <div className="divide-y divide-border/50">
      {shipments.map((s) => {
        const isSelected = selectedIds.includes(s.id);
        const isTurbo = (s.shippingCompany?.providerKey || s.carrierType || "").toUpperCase() === "TURBO";
        const tracking = s.trackingNumber || s.externalShipmentId;
        const trackUrl = getCarrierTrackUrl(s.carrierType, tracking);
        const customerName = s.order?.customerName || s.order?.customer?.name || "عميل غير محدد";
        const customerPhone = s.order?.customerPhone || s.order?.customer?.phone;
        const badge = getStatusBadge(s.status, s);
        const delayNote = cleanCarrierNote(s.delayReason);
        const returnNote = cleanCarrierNote(s.returnReason);

        return (
          <div
            key={s.id}
            className={`p-3.5 space-y-2 transition-colors ${
              isSelected ? "bg-primary/5" : ""
            }`}
          >
            {/* Row 1: Order # & Status Badge */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onToggleSelectOne(s.id)}
                  className="rounded border-border/70 text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                />
                {s.order?.id || s.orderId ? (
                  <Link
                    to={`/orders/${encodeURIComponent(String(s.order?.id || s.orderId))}`}
                    className="whitespace-nowrap font-bold text-xs text-primary hover:underline"
                  >
                    #{s.order?.orderNumber || (s.order?.id || s.orderId || "").slice(0, 8)}
                  </Link>
                ) : (
                  <span className="whitespace-nowrap text-xs text-muted-foreground">بدون طلب</span>
                )}
                <span className="whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
                  • {formatDate(s.createdAt)}
                </span>
              </div>

              <span
                className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>

            {/* Row 2: Customer & Destination */}
            <div className="flex items-start justify-between text-xs gap-2">
              <div>
                <p className="font-semibold text-foreground">{customerName}</p>
                {customerPhone && (
                  <a
                    href={`tel:${customerPhone}`}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-primary mt-0.5 hover:underline"
                  >
                    <PhoneIcon className="h-3 w-3" />
                    <bdi dir="ltr">{customerPhone}</bdi>
                  </a>
                )}
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {[s.destinationGovernorate || s.order?.governorate, s.destinationCity || s.order?.city, s.destinationAddress]
                    .filter(Boolean)
                    .join(" - ")}
                </p>
              </div>

              <div className="shrink-0 text-end">
                <span className="block whitespace-nowrap font-mono text-sm font-bold tabular-nums text-foreground">
                  {formatPrice(Number(s.order?.total || s.cost || 0))}
                </span>
                {s.receivedAmount !== undefined && s.receivedAmount !== null && Number(s.receivedAmount) > 0 && (
                  <span className="block whitespace-nowrap font-mono text-[11px] tabular-nums text-success">
                    محصل: {formatPrice(Number(s.receivedAmount))}
                  </span>
                )}
              </div>
            </div>

            {/* Row 3: Courier Captain & Branch Info */}
            {(s.captainName || s.branchName || delayNote || returnNote) && (
              <div className="pt-1 text-[11px] space-y-1">
                {s.captainName && (
                  <div className="flex items-center justify-between text-foreground">
                    <div className="flex items-center gap-1">
                      <UserIcon className="h-3 w-3 text-primary" />
                      <span>المندوب: {s.captainName}</span>
                    </div>
                    {s.captainPhone && (
                      <a href={`tel:${s.captainPhone}`} className="font-mono text-success dark:text-success">
                        <bdi dir="ltr">{s.captainPhone}</bdi>
                      </a>
                    )}
                  </div>
                )}

                {s.branchName && (
                  <div className="flex items-center gap-1 text-muted-foreground text-[10px]">
                    <BuildingOfficeIcon className="h-3 w-3" />
                    <span>الفرع: {s.branchName}</span>
                    {s.expectedBranch && s.expectedBranch !== s.branchName && (
                      <span>(المتوقع: {s.expectedBranch})</span>
                    )}
                  </div>
                )}

                {/* Delay / Return reason badges */}
                {delayNote && (
                  <div
                    className="rounded border border-warning/25 bg-warning/10 px-1.5 py-1 text-[11px] text-warning-foreground dark:text-warning"
                    title={delayNote}
                  >
                    <span className="font-semibold">سبب التأجيل: </span>
                    <span className="line-clamp-2 inline">{delayNote}</span>
                  </div>
                )}
                {returnNote && (
                  <div
                    className="rounded border border-destructive/20 bg-destructive/5 px-1.5 py-1 text-[11px] text-destructive"
                    title={returnNote}
                  >
                    <span className="font-semibold">سبب الإرجاع: </span>
                    <span className="line-clamp-2 inline">{returnNote}</span>
                  </div>
                )}
              </div>
            )}

            {/* Row 4: Carrier & Tracking */}
            <div className="flex items-center justify-between pt-1 border-t border-border/40 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-muted text-foreground text-[10px] font-semibold border border-border/70">
                  {s.shippingCompany?.name || s.carrierType || "يدوي"}
                </span>

                {tracking && (
                  <div className="flex items-center gap-1 text-[11px] font-mono">
                    <span className="text-foreground">{tracking}</span>
                    <button
                      type="button"
                      onClick={() => onCopyTracking(tracking)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ClipboardDocumentIcon className="h-3 w-3" />
                    </button>
                    {trackUrl && (
                      <a
                        href={trackUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline"
                      >
                        <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPrintWaybill(s)}
                  className="p-1 text-muted-foreground hover:text-primary rounded"
                  title="طباعة البوليصة"
                >
                  <PrinterIcon className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onSyncShipment(s.id)}
                  disabled={syncingId === s.id}
                  className="p-1 text-muted-foreground hover:text-success rounded"
                  title="تحديث الحالة"
                >
                  <ArrowPathIcon className={`h-4 w-4 ${syncingId === s.id ? "animate-spin text-success" : ""}`} />
                </button>

                {isTurbo && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenChat(s)}
                      className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                      title="شات الشحنة"
                      aria-label="شات الشحنة"
                    >
                      <ChatBubbleLeftRightIcon className="h-4 w-4" />
                    </button>

                    {onOpenTicket && (
                      <button
                        type="button"
                        onClick={() => onOpenTicket(s)}
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-warning/15 hover:text-warning-foreground dark:hover:text-warning"
                        title="فتح تذكرة دعم"
                        aria-label="فتح تذكرة دعم"
                      >
                        <TicketIcon className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onResendShipment(s)}
                      className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-info/10 hover:text-info"
                      title="إعادة إرسال"
                      aria-label="إعادة إرسال"
                    >
                      <ArrowPathRoundedSquareIcon className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onCancelShipment(s)}
                      className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      title="إلغاء الشحنة"
                      aria-label="إلغاء الشحنة"
                    >
                      <XCircleIcon className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
