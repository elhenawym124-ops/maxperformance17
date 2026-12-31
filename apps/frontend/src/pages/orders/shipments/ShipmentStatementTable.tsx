import React from "react";
import { useCurrency } from "../../../hooks/useCurrency";
import { ShippingCompanyRef } from "./CarrierTabsBar";
import { ShipmentStatusBadgeResult } from "./shipmentStatusBadge";
import { ShipmentStatementTableRow } from "./ShipmentStatementTableRow";

export interface ShipmentRowItem {
  id: string;
  orderId?: string | null;
  trackingNumber?: string | null;
  externalShipmentId?: string | null;
  status: string;
  carrierType: string;
  serviceLevel?: string | null;
  cost?: number | null;
  currency?: string;
  settlementStatus?: string | null;
  destinationGovernorate?: string | null;
  destinationCity?: string | null;
  destinationAddress?: string | null;
  labelUrl?: string | null;
  createdAt: string;
  shippingCompany?: ShippingCompanyRef | null;
  captainName?: string | null;
  captainPhone?: string | null;
  branchName?: string | null;
  branchPhone?: string | null;
  expectedBranch?: string | null;
  delayReason?: string | null;
  returnReason?: string | null;
  receivedAmount?: number | string | null;
  notes?: string | null;
  order?: {
    id: string;
    orderNumber: string;
    total: number;
    currency: string;
    customerName?: string | null;
    customerPhone?: string | null;
    governorate?: string | null;
    city?: string | null;
    turboShipmentStatus?: string | null;
    customer?: {
      name: string;
      phone?: string | null;
    } | null;
  } | null;
}

interface ShipmentStatementTableProps {
  shipments: ShipmentRowItem[];
  selectedIds: string[];
  onToggleSelectOne: (id: string) => void;
  onToggleSelectAll: () => void;
  isAllSelected: boolean;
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
}

export const ShipmentStatementTable: React.FC<ShipmentStatementTableProps> = ({
  shipments,
  selectedIds,
  onToggleSelectOne,
  onToggleSelectAll,
  isAllSelected,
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

  // The branch column is empty for every carrier we integrate with; keep it out
  // of the grid instead of burning ~100px on a column full of dashes.
  const showBranch = shipments.some((s) => Boolean(s.branchName || s.expectedBranch));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1280px] table-fixed text-start text-xs">
        <colgroup>
          <col className="w-9" />
          <col className="w-[140px]" />
          <col className="w-[210px]" />
          <col className="w-[200px]" />
          <col className="w-[92px]" />
          <col className="w-[118px]" />
          <col className="w-[104px]" />
          {showBranch && <col className="w-[88px]" />}
          <col className="w-[112px]" />
          <col className="w-[180px]" />
        </colgroup>

        {/* Table Head */}
        <thead className="bg-muted/60 text-muted-foreground border-b border-border/70 font-medium">
          <tr>
            <th className="px-2 py-2.5 text-center">
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={onToggleSelectAll}
                className="rounded border-border/70 text-primary focus:ring-primary h-3.5 w-3.5 cursor-pointer"
                title="تحديد الكل"
              />
            </th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">الطلب والتاريخ</th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">الحالة والملاحظات</th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">العميل والوجهة</th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">شركة الشحن</th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">رقم التتبع (AWB)</th>
            <th className="px-3 py-2.5 text-start whitespace-nowrap">مندوب الشحن</th>
            {showBranch && <th className="px-3 py-2.5 text-start whitespace-nowrap">الفرع</th>}
            <th className="px-3 py-2.5 text-end whitespace-nowrap">قيمة التحصيل</th>
            <th className="px-3 py-2.5 text-center whitespace-nowrap">إجراءات</th>
          </tr>
        </thead>

        {/* Table Body */}
        <tbody className="divide-y divide-border/50">
          {shipments.map((s) => (
            <ShipmentStatementTableRow
              key={s.id}
              shipment={s}
              showBranch={showBranch}
              isSelected={selectedIds.includes(s.id)}
              onToggleSelectOne={onToggleSelectOne}
              syncingId={syncingId}
              onSyncShipment={onSyncShipment}
              onPrintWaybill={onPrintWaybill}
              onOpenChat={onOpenChat}
              onOpenTicket={onOpenTicket}
              onResendShipment={onResendShipment}
              onCancelShipment={onCancelShipment}
              onCopyTracking={onCopyTracking}
              getStatusBadge={getStatusBadge}
              formatDate={formatDate}
              formatPrice={formatPrice}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};
