import React from "react";
import { PhoneIcon, MapPinIcon } from "@heroicons/react/24/outline";
import type { ShipmentRowItem } from "./ShipmentStatementTable";
import { cleanCarrierAddress } from "./shipmentNoteText";

export interface ShipmentDestinationCustomerCellProps {
  shipment: ShipmentRowItem;
}

export const ShipmentDestinationCustomerCell: React.FC<ShipmentDestinationCustomerCellProps> = React.memo(
  ({ shipment: s }) => {
    const customerName =
      s.order?.customerName || s.order?.customer?.name || "عميل غير محدد";
    const customerPhone = s.order?.customerPhone || s.order?.customer?.phone;
    // Destination fields can hold a serialized carrier payload, so every part is
    // cleaned and de-duplicated before it is joined.
    const addressParts = [
      s.destinationGovernorate || s.order?.governorate,
      s.destinationCity || s.order?.city,
      s.destinationAddress,
    ]
      .map((part) => cleanCarrierAddress(part))
      .filter((part): part is string => Boolean(part));
    const address = Array.from(new Set(addressParts)).join(" - ") || "بدون عنوان محدد";

    return (
      <td className="px-3 py-2.5 align-top">
        <div className="truncate text-xs font-semibold text-foreground" title={customerName}>
          {customerName}
        </div>

        {customerPhone && (
          <a
            href={`tel:${customerPhone}`}
            className="mt-0.5 inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums text-primary hover:underline"
            title="اتصال بالعميل"
          >
            <PhoneIcon className="h-3 w-3 shrink-0" />
            <bdi dir="ltr">{customerPhone}</bdi>
          </a>
        )}

        <div className="mt-0.5 flex items-start gap-1 text-[11px] text-muted-foreground">
          <MapPinIcon className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground/60" />
          <span className="line-clamp-1" title={address}>
            {address}
          </span>
        </div>
      </td>
    );
  }
);

ShipmentDestinationCustomerCell.displayName = "ShipmentDestinationCustomerCell";
