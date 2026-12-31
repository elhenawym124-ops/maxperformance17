import type { ReactNode } from 'react';
import { X } from 'lucide-react';

const TONES: Record<string, string> = {
  success: 'border-success/20 bg-success/10 text-success',
  danger: 'border-danger/20 bg-danger/10 text-danger',
  info: 'border-petrol/15 bg-petrol-tint text-petrol',
  warn: 'border-warning/20 bg-warning/10 text-warning',
};

export function Banner({
  tone = 'info',
  children,
  onClose,
}: {
  tone?: 'success' | 'danger' | 'info' | 'warn';
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${TONES[tone]}`}>
      <span>{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} className="shrink-0 opacity-70 hover:opacity-100" aria-label="إغلاق">
          <X size={13} />
        </button>
      )}
    </div>
  );
}
