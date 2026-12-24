import React from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { dropRefused, type QueuedDeliveryAction } from './services/offlineQueue';

interface CourierRefusedActionsProps {
  actions: QueuedDeliveryAction[];
  /** Opens the parcel so the courier can correct what the server refused */
  onFix: (action: QueuedDeliveryAction) => void;
}

const STATUS_TEXT: Record<QueuedDeliveryAction['status'], string> = {
  DELIVERED: 'تم التسليم',
  FAILED: 'تعذر التسليم',
  DELAYED: 'تأجيل',
  RETURNED: 'مرتجع',
};

export const CourierRefusedActions: React.FC<CourierRefusedActionsProps> = ({ actions, onFix }) => {
  if (actions.length === 0) return null;

  const handleDelete = (action: QueuedDeliveryAction) => {
    if (window.confirm(`حذف عملية "${STATUS_TEXT[action.status]}" للطرد ${action.label || ''}؟ لن تُسجل على السيرفر.`)) {
      void dropRefused(action.shipmentId);
    }
  };

  return (
    <section role="alert" className="bg-card border border-destructive rounded-xl p-3 text-xs">
      <h2 className="flex items-center gap-1.5 font-bold text-destructive">
        <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
        عمليات لم تُسجل ({actions.length})
      </h2>
      <ul className="divide-y divide-border/70">
        {actions.map((action) => (
          <li key={action.localId} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate">
                {STATUS_TEXT[action.status]} · {action.label || action.shipmentId}
              </p>
              <p className="text-muted-foreground">{action.refusedReason}</p>
            </div>
            <div className="flex shrink-0">
              <button
                type="button"
                onClick={() => onFix(action)}
                className="min-h-[44px] px-3 font-bold text-primary active:scale-[0.97] transition"
              >
                تعديل
              </button>
              <button
                type="button"
                onClick={() => handleDelete(action)}
                className="min-h-[44px] px-2 text-muted-foreground active:scale-[0.97] transition"
              >
                حذف
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default CourierRefusedActions;
