import React from "react";
import {
  PrinterIcon,
  ArrowPathIcon,
  ChatBubbleLeftRightIcon,
  TicketIcon,
  ArrowPathRoundedSquareIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
import type { ShipmentRowItem } from "./ShipmentStatementTable";

export interface ShipmentRowActionsCellProps {
  shipment: ShipmentRowItem;
  isTurbo: boolean;
  syncingId: string | null;
  onSyncShipment: (id: string) => void;
  onPrintWaybill: (s: ShipmentRowItem) => void;
  onOpenChat: (s: ShipmentRowItem) => void;
  onOpenTicket: (s: ShipmentRowItem) => void;
  onResendShipment: (s: ShipmentRowItem) => void;
  onCancelShipment: (s: ShipmentRowItem) => void;
}

// Resting state is always neutral: colour is reserved for hover, so a full page
// of rows does not turn into a rainbow of 6 coloured glyphs per line.
const BTN =
  "p-1.5 rounded-lg text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

export const ShipmentRowActionsCell: React.FC<ShipmentRowActionsCellProps> = React.memo(
  ({
    shipment: s,
    isTurbo,
    syncingId,
    onSyncShipment,
    onPrintWaybill,
    onOpenChat,
    onOpenTicket,
    onResendShipment,
    onCancelShipment,
  }) => {
    return (
      <td className="px-2 py-2.5 text-center align-top whitespace-nowrap">
        <div className="flex items-center justify-center gap-0.5">
          {/* Print Waybill */}
          <button
            type="button"
            onClick={() => onPrintWaybill(s)}
            className={`${BTN} hover:bg-muted hover:text-foreground`}
            title="طباعة البوليصة"
            aria-label="طباعة البوليصة"
          >
            <PrinterIcon className="h-4 w-4" />
          </button>

          {/* Sync status */}
          <button
            type="button"
            onClick={() => onSyncShipment(s.id)}
            disabled={syncingId === s.id}
            className={`${BTN} hover:bg-success/10 hover:text-success`}
            title="تحديث الحالة من الشركة"
            aria-label="تحديث الحالة من الشركة"
          >
            <ArrowPathIcon
              className={`h-4 w-4 ${syncingId === s.id ? "animate-spin text-success" : ""}`}
            />
          </button>

          {/* Turbo Chat / Tickets */}
          {isTurbo && (
            <>
              <button
                type="button"
                onClick={() => onOpenChat(s)}
                className={`${BTN} hover:bg-primary/10 hover:text-primary`}
                title="شات الشحنة المباشر مع Turbo"
                aria-label="شات الشحنة"
              >
                <ChatBubbleLeftRightIcon className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenTicket(s)}
                className={`${BTN} hover:bg-warning/15 hover:text-warning-foreground dark:hover:text-warning`}
                title="فتح تذكرة دعم للطلب في Turbo"
                aria-label="فتح تذكرة دعم"
              >
                <TicketIcon className="h-4 w-4" />
              </button>

              {/* Resend Shipment */}
              <button
                type="button"
                onClick={() => onResendShipment(s)}
                className={`${BTN} hover:bg-info/10 hover:text-info`}
                title="طلب إعادة إرسال الشحنة"
                aria-label="إعادة إرسال الشحنة"
              >
                <ArrowPathRoundedSquareIcon className="h-4 w-4" />
              </button>

              {/* Cancel Request */}
              <button
                type="button"
                onClick={() => onCancelShipment(s)}
                className={`${BTN} hover:bg-destructive/10 hover:text-destructive`}
                title="طلب إلغاء الشحنة"
                aria-label="طلب إلغاء الشحنة"
              >
                <XCircleIcon className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </td>
    );
  }
);

ShipmentRowActionsCell.displayName = "ShipmentRowActionsCell";
