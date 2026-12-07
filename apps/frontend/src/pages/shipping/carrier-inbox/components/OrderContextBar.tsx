import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import type { ThreadOrderContext, ThreadShipmentContext } from '../types';
import { formatAmount } from '../format';

interface OrderContextBarProps {
  order: ThreadOrderContext | null;
  shipment: ThreadShipmentContext | null;
}

export function OrderContextBar({ order, shipment }: OrderContextBarProps) {
  if (!order && !shipment?.trackingNumber) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/70 bg-muted/20 px-3.5 py-2 text-[11px] text-muted-foreground">
      {order && (
        <a
          data-testid="order-link"
          href={`/orders/${order.id}`}
          className="inline-flex items-center gap-1 font-medium text-foreground transition-colors hover:text-primary"
        >
          <span className="text-muted-foreground">الطلب</span>
          <span className="font-mono tabular-nums">{order.orderNumber}</span>
          <ArrowTopRightOnSquareIcon className="size-3" aria-hidden="true" />
        </a>
      )}

      {order?.customerName && <span>{order.customerName}</span>}

      {order?.customerPhone && (
        <a href={`tel:${order.customerPhone}`} className="font-mono tabular-nums hover:text-primary">
          {order.customerPhone}
        </a>
      )}

      {order?.total !== undefined && order?.total !== null && (
        <span className="font-mono tabular-nums">{formatAmount(order.total, order.currency || 'EGP')}</span>
      )}

      {shipment?.trackingNumber && (
        <span className="inline-flex items-center gap-1">
          <span>التتبع</span>
          <span className="font-mono tabular-nums text-foreground">{shipment.trackingNumber}</span>
        </span>
      )}
    </div>
  );
}
