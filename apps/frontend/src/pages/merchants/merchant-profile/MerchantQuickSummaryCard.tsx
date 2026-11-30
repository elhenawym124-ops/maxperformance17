import React from "react";
import {
  MerchantOperationsTotals,
  MerchantRecord,
  ShippingCompanyOption,
  WarehouseOption,
} from "./types";
import { formatPieces } from "./helpers";

interface MerchantQuickSummaryCardProps {
  isDark: boolean;
  merchant: MerchantRecord;
  selectedWarehouse?: WarehouseOption;
  selectedShippingCompany?: ShippingCompanyOption;
  operationsTotals: MerchantOperationsTotals;
  fulfillmentModeLabel: string;
}

export const MerchantQuickSummaryCard: React.FC<MerchantQuickSummaryCardProps> = ({
  merchant,
  selectedWarehouse,
  selectedShippingCompany,
  operationsTotals,
  fulfillmentModeLabel,
}) => {
  return (
    <div className="rounded-lg border border-border/70 shadow-sm p-6 bg-card">
      <h2 className="text-lg font-semibold mb-4 text-foreground">
        ملخص سريع
      </h2>
      <div className="space-y-3 text-sm">
        <div>
          <p className="text-muted-foreground">الحالة</p>
          <p
            className={
              merchant.isActive
                ? "text-success font-semibold"
                : "text-destructive font-semibold"
            }
          >
            {merchant.isActive ? "نشط" : "غير نشط"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">عدد المنتجات المرتبطة</p>
          <p className="font-semibold tabular-nums text-foreground">
            {merchant.products?.length || 0}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">طلبات مسندة للتاجر</p>
          <p className="font-semibold tabular-nums text-foreground">
            {formatPieces(operationsTotals.assignedOrdersCount)} طلب
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">قطع مستحقة بعد التسليم</p>
          <p className="font-semibold tabular-nums text-foreground">
            {formatPieces(operationsTotals.payablePieces)} قطعة
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">طريقة التنفيذ</p>
          <p className="font-semibold text-foreground">
            {fulfillmentModeLabel}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">المخزن الافتراضي</p>
          <p className="font-semibold text-foreground">
            {selectedWarehouse?.name || "غير محدد"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">المخزون القابل للبيع</p>
          <p className="font-semibold tabular-nums text-foreground">
            {formatPieces(merchant.inventorySummary?.availableForSale)} قطعة
          </p>
          <p className="text-muted-foreground">
            {merchant.inventorySummary?.stockLocationLabel || fulfillmentModeLabel}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">المحجوز</p>
          <p className="font-semibold tabular-nums text-foreground">
            {formatPieces(merchant.inventorySummary?.reservedQuantity)} قطعة
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">شركة الشحن الافتراضية</p>
          <p className="font-semibold text-foreground">
            {selectedShippingCompany?.name || "غير محددة"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">تاريخ الإنشاء</p>
          <p className="font-semibold tabular-nums text-foreground">
            {merchant.createdAt
              ? new Date(merchant.createdAt).toLocaleDateString("ar-EG")
              : "-"}
          </p>
        </div>
      </div>
    </div>
  );
};
