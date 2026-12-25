import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { formatEgp } from './SettlementTypes';

/** Part of a statement was collected by a courier who has not handed it in yet */
export const CashWithCourierNotice: React.FC<{ amount?: number }> = ({ amount }) =>
  amount ? (
    <p role="alert" className="flex items-center gap-2 rounded-lg border border-warning bg-warning/10 px-3 py-2 text-xs font-medium text-foreground">
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
      <span>
        <span className="font-bold tabular-nums">{formatEgp(amount)}</span> من هذا الكشف لم يورّدها المندوب بعد
      </span>
    </p>
  ) : null;
