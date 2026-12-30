import React from 'react';
import { AlertTriangle, FileText, X } from 'lucide-react';
import type { CrashRecoveryInfo } from '@shared/contract';

export interface CrashRecoveryBannerProps {
  crash: CrashRecoveryInfo;
  onOpenLog: () => void;
  onDismiss: () => void;
}

export const CrashRecoveryBanner: React.FC<CrashRecoveryBannerProps> = ({ crash, onOpenLog, onDismiss }) => (
  <div
    role="status"
    dir="rtl"
    className="flex shrink-0 items-center gap-3 border-b border-warning/30 bg-warning/10 px-4 py-2 text-[13px] text-foreground"
  >
    <AlertTriangle className="size-4 shrink-0 text-warning" />
    <span className="min-w-0 flex-1 truncate">{crash.reason}</span>
    <button
      type="button"
      onClick={onOpenLog}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/70 bg-surface px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-surface-hover cursor-pointer"
    >
      <FileText className="size-3.5 text-petrol" />
      سجل الأخطاء
    </button>
    <button
      type="button"
      onClick={onDismiss}
      aria-label="إغلاق إشعار الاستعادة"
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
    >
      <X className="size-4" />
    </button>
  </div>
);
