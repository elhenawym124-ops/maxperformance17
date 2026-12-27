import React from "react";
import { Link } from "react-router-dom";
import { MerchantOperationRow, MerchantOperationsTotals } from "./types";
import { formatMoney, formatPieces, operationStatusLabels } from "./helpers";

interface MerchantOperationsCardProps {
  isDark: boolean;
  operationsTotals: MerchantOperationsTotals;
  recentOperations: MerchantOperationRow[];
}

export const MerchantOperationsCard: React.FC<MerchantOperationsCardProps> = ({
  operationsTotals,
  recentOperations,
}) => {
  return (
    <div className="rounded-lg border border-border/70 shadow-sm p-6 bg-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            متابعة طلبات التاجر
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            ملخص تشغيل من طلبات الشركة الموحدة، بدون شاشة طلبات منفصلة للتاجر.
          </p>
        </div>
        <Link
          to="/orders"
          className="shrink-0 rounded-lg px-3 py-2 text-xs font-bold transition bg-primary/10 text-primary hover:bg-primary/20"
        >
          فتح الطلبات
        </Link>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        {[
          ["قيد التجهيز", operationsTotals.preparationOrdersCount],
          ["في الشحن", operationsTotals.inShippingOrdersCount],
          ["تم التسليم", operationsTotals.deliveredOrdersCount],
          ["مرتجع", operationsTotals.notDeliveredOrdersCount],
        ].map(([label, value]) => (
          <div
            key={label as string}
            className="rounded-lg border border-border/70 p-3 bg-muted/40"
          >
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-black tabular-nums text-foreground">
              {formatPieces(value as number)} طلب
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-lg border border-border/70 p-4 bg-muted/40">
        <div className="grid gap-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">مستحق بعد التسليم</span>
            <strong className="tabular-nums text-success">
              {formatMoney(operationsTotals.deliveredPayableAmount)}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">قيمة في الشحن</span>
            <strong className="tabular-nums text-warning-foreground dark:text-warning">
              {formatMoney(operationsTotals.inShippingAmount)}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">تم تحويله</span>
            <strong className="tabular-nums text-foreground">
              {formatMoney(operationsTotals.paidAmount)}
            </strong>
          </div>
        </div>
      </div>

      {recentOperations.length > 0 ? (
        <div className="mt-4 space-y-2">
          {recentOperations.slice(0, 4).map((operation) => (
            <div
              key={operation.id}
              className="rounded-lg border border-border/70 px-3 py-2 text-sm bg-card"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-bold tabular-nums text-foreground">
                  {operation.orderNumber || operation.id}
                </span>
                <span className="text-muted-foreground">
                  {operationStatusLabels[operation.operationStatus || ""] ||
                    operation.operationStatus ||
                    "قيد المتابعة"}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{operation.customerName || "عميل"}</span>
                <span className="tabular-nums">
                  {formatPieces(operation.pieces)} قطعة
                </span>
                <span className="tabular-nums">
                  {formatMoney(operation.merchantAmount)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-border/70 p-4 text-center text-sm text-muted-foreground">
          لا توجد طلبات مسندة لهذا التاجر حتى الآن.
        </p>
      )}
    </div>
  );
};
