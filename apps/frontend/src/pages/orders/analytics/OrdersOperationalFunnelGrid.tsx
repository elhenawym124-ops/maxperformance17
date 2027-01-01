import React from "react";
import {
  CheckCircleIcon,
  TruckIcon,
  ArchiveBoxIcon,
  ClockIcon,
  XCircleIcon,
  ArrowPathRoundedSquareIcon,
} from "@heroicons/react/24/outline";
import { OrdersOperationalStageCard } from "./OrdersOperationalStageCard";

export interface OrdersOperationalFunnelGridProps {
  deliveredOrders: number;
  deliveredPct: number;
  deliveredPieces?: number;
  inTransitOrders: number;
  inTransitPct: number;
  inTransitPieces?: number;
  warehouseOrders: number;
  warehousePct: number;
  warehousePieces?: number;
  unprocessedOrders: number;
  unprocessedPct: number;
  unprocessedPieces?: number;
  cancelledOrders: number;
  cancelledPct: number;
  cancelledPieces?: number;
  returnedOrders: number;
  returnedPct: number;
  returnedPieces?: number;
  onFilterStatus?: (status: string) => void;
}

export const OrdersOperationalFunnelGrid: React.FC<OrdersOperationalFunnelGridProps> = React.memo(
  ({
    deliveredOrders,
    deliveredPct,
    deliveredPieces,
    inTransitOrders,
    inTransitPct,
    inTransitPieces,
    warehouseOrders,
    warehousePct,
    warehousePieces,
    unprocessedOrders,
    unprocessedPct,
    unprocessedPieces,
    cancelledOrders,
    cancelledPct,
    cancelledPieces,
    returnedOrders,
    returnedPct,
    returnedPieces,
    onFilterStatus,
  }) => {
    return (
      <div className="lg:col-span-8 p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <OrdersOperationalStageCard
          title="تم التسليم"
          statusKey="DELIVERED,PARTIALLY_DELIVERED"
          icon={CheckCircleIcon}
          percentage={deliveredPct}
          ordersCount={deliveredOrders}
          piecesCount={deliveredPieces}
          subLabel="طلب ناجح"
          piecesLabel="قطعة مسلّمة"
          tooltip="انقر لتصفية الطلبات المسلمة"
          variant="emerald"
          onFilterStatus={onFilterStatus}
        />

        <OrdersOperationalStageCard
          title="معلق بالشحن"
          statusKey="SHIPPED,OUT_FOR_DELIVERY"
          icon={TruckIcon}
          percentage={inTransitPct}
          ordersCount={inTransitOrders}
          piecesCount={inTransitPieces}
          subLabel="مع المندوب"
          piecesLabel="قطعة بالشحن"
          tooltip="انقر لتصفية الطلبات قيد الشحن"
          variant="sky"
          onFilterStatus={onFilterStatus}
        />

        <OrdersOperationalStageCard
          title="معلق بالمخزن"
          statusKey="READY,READY_TO_SHIP,READY_FOR_PROCESSING,PREPARING,PROCESSING,QUALITY_CHECK,PACKAGED,PENDING_PREPARATION,ON_HOLD_PREP"
          icon={ArchiveBoxIcon}
          percentage={warehousePct}
          ordersCount={warehouseOrders}
          piecesCount={warehousePieces}
          subLabel="قيد التجهيز"
          piecesLabel="قطعة بالمخزن"
          tooltip="انقر لتصفية الطلبات الجاهزة بالمخزن"
          variant="amber"
          onFilterStatus={onFilterStatus}
        />

        <OrdersOperationalStageCard
          title="تحتاج متابعة"
          statusKey="PENDING,CONFIRMED,ON_HOLD,STOCK_SHORTAGE,SHORTAGE_FAILED,DUPLICATE_ORDER,SCHEDULED,PENDING_CANCELLATION,NOT_SHIPPED,DRAFT,WOO_TAGHEZ"
          icon={ClockIcon}
          percentage={unprocessedPct}
          ordersCount={unprocessedOrders}
          piecesCount={unprocessedPieces}
          subLabel="قيد المراجعة"
          piecesLabel="قطعة معلقة"
          tooltip="انقر لتصفية الطلبات التي تحتاج متابعة"
          variant="indigo"
          onFilterStatus={onFilterStatus}
        />

        <OrdersOperationalStageCard
          title="ملغي/فاقد"
          statusKey="CANCELLED,SHORTAGE_FAILED,LOST"
          icon={XCircleIcon}
          percentage={cancelledPct}
          ordersCount={cancelledOrders}
          piecesCount={cancelledPieces}
          subLabel="طلب ملغي أو فاقد"
          piecesLabel="قطعة فاقدة"
          tooltip="انقر لتصفية الطلبات الملغاة أو الفاقدة"
          variant="rose"
          onFilterStatus={onFilterStatus}
        />

        <OrdersOperationalStageCard
          title="مرتجع"
          statusKey="RETURNED,PARTIALLY_RETURNED"
          icon={ArrowPathRoundedSquareIcon}
          percentage={returnedPct}
          ordersCount={returnedOrders}
          piecesCount={returnedPieces}
          subLabel="طلب مرتجع"
          piecesLabel="قطعة مرتجعة"
          tooltip="انقر لتصفية الطلبات المرتجعة"
          variant="red"
          onFilterStatus={onFilterStatus}
        />
      </div>
    );
  }
);

OrdersOperationalFunnelGrid.displayName = "OrdersOperationalFunnelGrid";
