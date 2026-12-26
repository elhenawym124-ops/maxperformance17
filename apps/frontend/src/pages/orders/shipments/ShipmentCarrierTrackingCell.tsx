import React from "react";
import {
  ClipboardDocumentIcon,
  ArrowTopRightOnSquareIcon,
} from "@heroicons/react/24/outline";

export interface ShipmentCarrierTrackingCellProps {
  carrierType: string;
  tracking?: string | null;
  onCopyTracking: (tracking: string) => void;
}

const getCarrierTrackUrl = (
  carrierType: string,
  trackingNumber?: string | null
): string | null => {
  if (!trackingNumber) return null;
  const c = carrierType.toUpperCase();
  if (c === "BOSTA")
    return `https://bosta.co/tracking-shipment/?shipmentNumber=${trackingNumber}`;
  if (c === "TURBO")
    return `https://turbo.info/ar/track/${encodeURIComponent(trackingNumber)}`;
  if (c === "ARAMEX")
    return `https://www.aramex.com/track/results?shipmentNumber=${trackingNumber}`;
  if (c === "Mylerz")
    return `https://track.mylerz.com/${trackingNumber}`;
  if (c === "QP_EXPRESS" || c === "QPEXPRESS")
    return `https://qpexpress.net/track/${trackingNumber}`;
  if (c === "HASHTAG")
    return `https://tracking.hashtag-express.com/?trackingNumber=${encodeURIComponent(trackingNumber)}`;
  if (c === "LG_EXPRESS" || c === "LG")
    return `https://lg.accuratess.com/tracking?code=${encodeURIComponent(trackingNumber)}`;
  return null;
};

export const ShipmentCarrierTrackingCell: React.FC<ShipmentCarrierTrackingCellProps> = React.memo(
  ({ carrierType, tracking, onCopyTracking }) => {
    const trackUrl = getCarrierTrackUrl(carrierType, tracking);

    return (
      <td className="px-3 py-2.5 align-top whitespace-nowrap">
        {tracking ? (
          <div>
            <div className="flex items-center gap-0.5">
              <bdi dir="ltr" className="font-mono text-xs font-bold text-foreground">
                {tracking}
              </bdi>
              <button
                type="button"
                onClick={() => onCopyTracking(tracking)}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title="نسخ رقم الشحنة"
                aria-label="نسخ رقم الشحنة"
              >
                <ClipboardDocumentIcon className="h-3.5 w-3.5" />
              </button>
            </div>
            {trackUrl && (
              <a
                href={trackUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] text-primary hover:underline"
              >
                <span>موقع التتبع</span>
                <ArrowTopRightOnSquareIcon className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground font-mono text-xs">-</span>
        )}
      </td>
    );
  }
);

ShipmentCarrierTrackingCell.displayName = "ShipmentCarrierTrackingCell";
