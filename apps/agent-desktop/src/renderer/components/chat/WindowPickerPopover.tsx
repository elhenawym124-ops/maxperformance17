import React, { useEffect, useState } from 'react';
import { AppWindow, Loader2, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import type { OpenWindowInfo } from '@shared/contract';
import { bridge } from '@/lib/desktopTransport';

export interface WindowPickerPopoverProps {
  open: boolean;
  onClose: () => void;
  onCaptured: (image: { name: string; dataUrl: string }) => void;
}

/** Lists currently open OS windows with thumbnails so the user can attach a specific app window by name. */
export const WindowPickerPopover: React.FC<WindowPickerPopoverProps> = ({ open, onClose, onCaptured }) => {
  const [windows, setWindows] = useState<OpenWindowInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [capturingId, setCapturingId] = useState<string | null>(null);

  const load = async () => {
    const listWindows = bridge().os?.listWindows;
    if (!listWindows) return;
    setLoading(true);
    try {
      const res = await listWindows();
      if (res.success) setWindows(res.windows);
      else toast.error(res.error || 'تعذر قراءة النوافذ المفتوحة');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load();
  }, [open]);

  if (!open) return null;

  const pick = async (win: OpenWindowInfo) => {
    const captureWindow = bridge().os?.captureWindow;
    if (!captureWindow) return;
    setCapturingId(win.id);
    try {
      const res = await captureWindow(win.id);
      if (!res.success) {
        toast.error(res.error || 'تعذر التقاط النافذة');
        return;
      }
      onCaptured({ name: `${res.name}.jpg`, dataUrl: res.dataUrl });
      onClose();
    } finally {
      setCapturingId(null);
    }
  };

  return (
    <div className="mx-3 mt-1 space-y-2 rounded-xl border border-border/70 bg-surface-subtle p-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <AppWindow className="size-3.5 text-petrol" />
          التقاط نافذة مفتوحة
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void load()}
            aria-label="تحديث النوافذ"
            className="rounded p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق قائمة النوافذ"
            className="rounded p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <p className="flex items-center gap-1.5 py-3 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          جارٍ قراءة النوافذ المفتوحة…
        </p>
      ) : windows.length === 0 ? (
        <p className="py-2 text-muted-foreground">لا توجد نوافذ أخرى متاحة للالتقاط الآن.</p>
      ) : (
        <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto">
          {windows.map((w) => (
            <button
              key={w.id}
              type="button"
              disabled={capturingId !== null}
              onClick={() => void pick(w)}
              className="group flex flex-col overflow-hidden rounded-lg border border-border/70 bg-card text-start transition-colors hover:border-petrol cursor-pointer disabled:opacity-50"
            >
              <img src={w.thumbnail} alt={w.name} className="h-20 w-full bg-canvas object-cover" />
              <span className="flex items-center gap-1 truncate px-2 py-1.5 text-[11px] font-medium text-foreground">
                {capturingId === w.id && <Loader2 className="size-3 shrink-0 animate-spin text-petrol" />}
                <span className="truncate">{w.name}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
