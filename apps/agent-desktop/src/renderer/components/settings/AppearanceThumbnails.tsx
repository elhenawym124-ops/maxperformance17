import React from 'react';
import type { LayoutMode, SidebarDensity } from '@shared/contract';
import { cn } from '@/lib/cn';

/**
 * Schematic visual thumbnail pickers for Appearance settings (Hermes-inspired, pure CSS tokens — zero raw hex).
 */

export const ThemeThumbnails: React.FC<{
  value: 'light' | 'dark' | 'system';
  onChange: (next: 'light' | 'dark' | 'system') => void;
}> = ({ value, onChange }) => {
  const items: Array<{ id: 'light' | 'dark' | 'system'; label: string }> = [
    { id: 'light', label: 'فاتح' },
    { id: 'dark', label: 'داكن' },
    { id: 'system', label: 'حسب النظام' },
  ];
  return (
    <div role="group" aria-label="الثيم" className="flex flex-wrap gap-2.5">
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'instant-hover group flex w-[96px] flex-col items-center gap-1.5 rounded-xl border p-1.5 cursor-pointer',
              active
                ? 'border-petrol bg-petrol-tint/50 ring-2 ring-petrol/20'
                : 'border-border/70 bg-frame-sidebar/60 hover:border-border',
            )}
          >
            <div className="relative flex h-[54px] w-full overflow-hidden rounded-lg border border-border/70">
              {item.id === 'system' ? (
                <>
                  <span className="flex h-full w-1/2 flex-col gap-1 bg-canvas p-1.5">
                    <span className="h-1.5 w-6 rounded-full bg-petrol/70" />
                    <span className="h-1.5 w-full rounded-full bg-border" />
                  </span>
                  <span className="flex h-full w-1/2 flex-col gap-1 bg-foreground p-1.5">
                    <span className="h-1.5 w-6 rounded-full bg-petrol" />
                    <span className="h-1.5 w-full rounded-full bg-muted-foreground/40" />
                  </span>
                </>
              ) : (
                <div
                  className={cn(
                    'flex h-full w-full gap-1 p-1.5',
                    item.id === 'dark' ? 'bg-foreground' : 'bg-canvas',
                  )}
                >
                  <span
                    className={cn(
                      'h-full w-4 rounded-sm',
                      item.id === 'dark' ? 'bg-muted-foreground/25' : 'bg-border/90',
                    )}
                  />
                  <span
                    className={cn(
                      'flex flex-1 flex-col gap-1 rounded-sm p-1',
                      item.id === 'dark' ? 'bg-muted-foreground/15' : 'bg-surface',
                    )}
                  >
                    <span className="h-1.5 w-8 rounded-full bg-petrol" />
                    <span className="h-1.5 w-10 rounded-full bg-persimmon/65" />
                    <span className="mt-auto h-1.5 w-full rounded-full bg-border/60" />
                  </span>
                </div>
              )}
            </div>
            <span className={cn('text-[12px]', active ? 'font-semibold text-petrol' : 'text-muted-foreground')}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const SidebarDensityThumbnails: React.FC<{
  value: SidebarDensity;
  onChange: (next: SidebarDensity) => void;
}> = ({ value, onChange }) => {
  const items: Array<{ id: SidebarDensity; label: string; rows: number; tall: boolean }> = [
    { id: 'default', label: 'افتراضي', rows: 3, tall: true },
    { id: 'compact', label: 'مدمج', rows: 4, tall: false },
    { id: 'extra-compact', label: 'فائق الصغر', rows: 5, tall: false },
  ];
  return (
    <div role="group" aria-label="كثافة القائمة الجانبية" className="flex flex-wrap gap-2.5">
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'instant-hover flex w-[96px] flex-col items-center gap-1.5 rounded-xl border p-1.5 cursor-pointer',
              active
                ? 'border-petrol bg-petrol-tint/50 ring-2 ring-petrol/20'
                : 'border-border/70 bg-frame-sidebar/60 hover:border-border',
            )}
          >
            <div className="flex h-[54px] w-full flex-col justify-center gap-1 overflow-hidden rounded-lg border border-border/70 bg-frame-stage p-1.5">
              {Array.from({ length: item.rows }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <span
                    className={cn(
                      'shrink-0 rounded-full',
                      idx === 0 ? 'bg-petrol' : 'bg-border',
                      item.tall ? 'size-2.5' : 'size-1.5',
                    )}
                  />
                  <span
                    className={cn(
                      'rounded-full',
                      idx === 0 ? 'h-1.5 w-10 bg-foreground/55' : 'h-1 w-12 bg-border',
                    )}
                  />
                </div>
              ))}
            </div>
            <span className={cn('text-[12px]', active ? 'font-semibold text-petrol' : 'text-muted-foreground')}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const LayoutModeThumbnails: React.FC<{
  value: LayoutMode;
  onChange: (next: LayoutMode) => void;
}> = ({ value, onChange }) => {
  const items: Array<{ id: LayoutMode; label: string }> = [
    { id: 'pro', label: 'متقدم' },
    { id: 'simple', label: 'بسيط' },
  ];
  return (
    <div role="group" aria-label="وضع الواجهة" className="flex flex-wrap gap-2.5">
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'instant-hover flex w-[96px] flex-col items-center gap-1.5 rounded-xl border p-1.5 cursor-pointer',
              active
                ? 'border-petrol bg-petrol-tint/50 ring-2 ring-petrol/20'
                : 'border-border/70 bg-frame-sidebar/60 hover:border-border',
            )}
          >
            <div className="flex h-[54px] w-full gap-1 overflow-hidden rounded-lg border border-border/70 bg-frame-sidebar p-1.5">
              <span className="h-full w-2.5 rounded-xs bg-petrol/30" />
              <span className="h-full w-5 rounded-xs bg-frame-stage" />
              <span className="flex-1 rounded-xs bg-frame-stage" />
              {item.id === 'pro' && <span className="h-full w-5 rounded-xs bg-petrol/20" />}
            </div>
            <span className={cn('text-[12px]', active ? 'font-semibold text-petrol' : 'text-muted-foreground')}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
