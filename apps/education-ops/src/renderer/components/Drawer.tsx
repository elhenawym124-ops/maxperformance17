import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function Drawer({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex">
      <button type="button" aria-label="إغلاق" className="animate-overlay absolute inset-0 cursor-default bg-petrol/25" onClick={onClose} />
      <aside className="animate-drawer relative z-10 ms-auto flex h-full w-full max-w-md flex-col border-s border-line bg-surface shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[11px] text-muted">{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost !px-2" onClick={onClose} aria-label="إغلاق">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-line px-4 py-3">{footer}</div>}
      </aside>
    </div>
  );
}
