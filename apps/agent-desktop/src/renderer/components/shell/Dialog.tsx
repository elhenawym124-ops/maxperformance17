import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name of the dialog window. */
  title: string;
  children: React.ReactNode;
  className?: string;
  /** Hides the header (the trigger supplies its own title). */
  hideHeader?: boolean;
}

/** Modal surface on the current theme: Escape, overlay click and the close button all dismiss it. */
export const Dialog: React.FC<DialogProps> = ({ open, onClose, title, children, className, hideHeader = false }) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      // Keep keyboard focus inside the dialog.
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    // Move focus in; restore it to the trigger on close.
    const previous = document.activeElement as HTMLElement | null;
    window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>('[autofocus], input, button');
      target?.focus();
    }, 0);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onPointerDown={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(event) => event.stopPropagation()}
        className={cn(
          'flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-border/70 bg-card text-card-foreground shadow-xl animate-in fade-in-0 zoom-in-95 duration-150',
          className,
        )}
      >
        {!hideHeader && (
          <div className="flex shrink-0 items-center justify-between border-b border-border/70 px-5 py-3.5">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="rounded-md p-1 text-muted-foreground transition-colors cursor-pointer hover:bg-muted hover:text-foreground active:scale-95"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
