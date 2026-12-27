import React from "react";
import { Link } from "react-router-dom";
import {
  PhoneIcon,
  BuildingOfficeIcon,
  UserIcon,
  ExclamationTriangleIcon,
  ArrowUturnLeftIcon,
} from "@heroicons/react/24/outline";
import type { ShipmentRowItem } from "./ShipmentStatementTable";
import type { ShipmentStatusBadgeResult } from "./shipmentStatusBadge";
import { cleanCarrierNote } from "./shipmentNoteText";
import { ShipmentDestinationCustomerCell } from "./ShipmentDestinationCustomerCell";
import { ShipmentCarrierTrackingCell } from "./ShipmentCarrierTrackingCell";
import { ShipmentRowActionsCell } from "./ShipmentRowActionsCell";

export interface ShipmentStatementTableRowProps {
  shipment: ShipmentRowItem;
  showBranch: boolean;
  isSelected: boolean;
  onToggleSelectOne: (id: string) => void;
  syncingId: string | null;
  onSyncShipment: (id: string) => void;
  onPrintWaybill: (s: ShipmentRowItem) => void;
  onOpenChat: (s: ShipmentRowItem) => void;
  onOpenTicket: (s: ShipmentRowItem) => void;
  onResendShipment: (s: ShipmentRowItem) => void;
  onCancelShipment: (s: ShipmentRowItem) => void;
  onCopyTracking: (tracking: string) => void;
  getStatusBadge: (status: string, shipment?: ShipmentRowItem) => ShipmentStatusBadgeResult;
  formatDate: (date: string | Date | null | undefined) => string;
  formatPrice: (amount: number, curr?: string) => string;
}

const CELL = "px-3 py-2.5 align-top";

export const ShipmentStatementTableRow: React.FC<ShipmentStatementTableRowProps> = ({
  shipment: s,
  showBranch,
  isSelected,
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
  formatPrice,
}) => {
  const isTurbo =
    (s.shippingCompany?.providerKey || s.carrierType || "").toUpperCase() ===
    "TURBO";
  const tracking = s.trackingNumber || s.externalShipmentId;
  const badge = getStatusBadge(s.status, s);
  const delayNote = cleanCarrierNote(s.delayReason);
  const returnNote = cleanCarrierNote(s.returnReason);

  return (
    <tr
      className={`hover:bg-muted/40 transition-colors ${
        isSelected ? "bg-primary/5" : ""
      }`}
    >
      {/* Checkbox */}
      <td className="px-2 py-2.5 text-center align-top">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelectOne(s.id)}
          className="rounded border-border/70 text-primary focus:ring-primary h-3.5 w-3.5 cursor-pointer"
        />
      </td>

      {/* Order Number & Date */}
      <td className={CELL}>
        {s.order?.id || s.orderId ? (
          <Link
            to={`/orders/${encodeURIComponent(String(s.order?.id || s.orderId))}`}
            className="block truncate font-bold text-primary hover:underline"
            title={`#${s.order?.orderNumber || ""}`}
          >
            #{s.order?.orderNumber || (s.order?.id || s.orderId || "").slice(0, 8)}
          </Link>
        ) : (
          <span className="text-muted-foreground font-mono">-</span>
        )}
        <span className="mt-0.5 block whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatDate(s.createdAt)}
        </span>
      </td>

      {/* Status & Trimmed Reason */}
      <td className={CELL}>
        <span
          className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>

        {delayNote && (
          <div
            className="mt-1 flex items-start gap-1 text-[11px] leading-4 text-warning-foreground dark:text-warning"
            title={delayNote}
          >
            <ExclamationTriangleIcon className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="line-clamp-1">
              <span className="sr-only">سبب التأجيل: </span>
              {delayNote}
            </span>
          </div>
        )}

        {returnNote && (
          <div
            className="mt-1 flex items-start gap-1 text-[11px] leading-4 text-destructive"
            title={returnNote}
          >
            <ArrowUturnLeftIcon className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="line-clamp-1">
              <span className="sr-only">سبب الإرجاع: </span>
              {returnNote}
            </span>
          </div>
        )}
      </td>

      {/* Customer, Phone & Destination */}
      <ShipmentDestinationCustomerCell shipment={s} />

      {/* Shipping Company & Integration */}
      <td className={CELL}>
        <span className="inline-flex max-w-full items-center truncate rounded-md border border-border/70 bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
          {s.shippingCompany?.name || s.carrierType || "يدوي"}
        </span>
        <div className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
          {s.shippingCompany?.integrationMode === "LIVE" ? "ربط مباشر" : "تسجيل يدوي"}
        </div>
      </td>

      {/* Tracking Code (AWB) */}
      <ShipmentCarrierTrackingCell
        carrierType={s.carrierType}
        tracking={tracking}
        onCopyTracking={onCopyTracking}
      />

      {/* Delivery Captain */}
      <td className={CELL}>
        {s.captainName ? (
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
              <UserIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span className="truncate" title={s.captainName}>
                {s.captainName}
              </span>
            </div>
            {s.captainPhone && (
              <a
                href={`tel:${s.captainPhone}`}
                className="mt-0.5 inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums text-primary hover:underline"
              >
                <PhoneIcon className="h-2.5 w-2.5 shrink-0" />
                <bdi dir="ltr">{s.captainPhone}</bdi>
              </a>
            )}
          </div>
        ) : (
          <span className="whitespace-nowrap text-[11px] text-muted-foreground">لم يُعيّن مندوب</span>
        )}
      </td>

      {/* Branch & Hub — hidden entirely when no carrier returns one */}
      {showBranch && (
        <td className={CELL}>
          {s.branchName || s.expectedBranch ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-medium text-foreground">
                <BuildingOfficeIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate" title={s.branchName || s.expectedBranch || ""}>
                  {s.branchName || s.expectedBranch}
                </span>
              </div>
              {s.branchPhone && (
                <span className="mt-0.5 block whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
                  <bdi dir="ltr">{s.branchPhone}</bdi>
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-muted-foreground">-</span>
          )}
        </td>
      )}

      {/* COD & Received Amount — the number this table exists for */}
      <td className={`${CELL} text-end whitespace-nowrap`}>
        <div className="font-mono text-sm font-bold tabular-nums text-foreground">
          {formatPrice(
            Number(s.order?.total || s.cost || 0),
            s.currency || s.order?.currency
          )}
        </div>
        {Number(s.receivedAmount) > 0 && (
          <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-success">
            مستلم:{" "}
            {formatPrice(
              Number(s.receivedAmount),
              s.currency || s.order?.currency
            )}
          </div>
        )}
      </td>

      {/* Actions */}
      <ShipmentRowActionsCell
        shipment={s}
        isTurbo={isTurbo}
        syncingId={syncingId}
        onSyncShipment={onSyncShipment}
        onPrintWaybill={onPrintWaybill}
        onOpenChat={onOpenChat}
        onOpenTicket={onOpenTicket}
        onResendShipment={onResendShipment}
        onCancelShipment={onCancelShipment}
      />
    </tr>
  );
};

export default ShipmentStatementTableRow;
