import React, { useRef, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { Tip } from '@/components/ui/tooltip';

export interface SplitPaneProps {
  primary: React.ReactNode;
  secondary: React.ReactNode;
  secondaryTitle: string;
  headerExtra?: React.ReactNode;
  onSwap?: () => void;
  onClose: () => void;
}

/** Resizable two-pane workspace split for Dual Chat (two agents side-by-side) or viewing chat alongside any screen. */
export const SplitPane: React.FC<SplitPaneProps> = ({
  primary,
  secondary,
  secondaryTitle,
  headerExtra,
  onSwap,
  onClose,
}) => {
  const [ratio, setRatio] = useState(52);
  const containerRef = useRef<HTMLDivElement>(null);

  const startDrag = (event: React.MouseEvent) => {
    event.preventDefault();
    const box = containerRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const onMove = (e: MouseEvent) => {
      // RTL: primary is on the right (start), secondary on the left (end).
      const fromRight = rect.right - e.clientX;
      const pct = Math.max(30, Math.min(72, Math.round((fromRight / rect.width) * 100)));
      setRatio(pct);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div ref={containerRef} className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-col" style={{ width: `${ratio}%` }}>
        {primary}
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="تغيير حجم العرض المقسّم"
        onMouseDown={startDrag}
        onDoubleClick={() => setRatio(52)}
        className="w-1 shrink-0 cursor-col-resize bg-border/70 transition-colors hover:bg-petrol/60"
      />

      <section
        aria-label={`عرض مقسّم: ${secondaryTitle}`}
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame-stage"
      >
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-frame-sidebar px-3 text-[12px]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-semibold text-foreground">{secondaryTitle}</span>
            {headerExtra}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onSwap && (
              <Tip label="تبديل الشاشتين" side="bottom">
                <button
                  type="button"
                  onClick={onSwap}
                  aria-label="تبديل الشاشتين"
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <ArrowLeftRight className="size-3.5" />
                </button>
              </Tip>
            )}
            <Tip label="إغلاق العرض المقسّم" side="bottom">
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق العرض المقسّم"
                className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </Tip>
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{secondary}</div>
      </section>
    </div>
  );
};
