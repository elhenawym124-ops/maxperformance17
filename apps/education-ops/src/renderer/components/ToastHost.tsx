import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { subscribeToasts, type ToastItem } from '../lib/toast';

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const unsubscribe = subscribeToasts((item) => {
      setItems((prev) => [...prev.slice(-2), item]);
      timers.push(setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== item.id)), 3600));
    });
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed bottom-4 start-1/2 z-[60] flex w-[340px] max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-2"
      aria-live="polite"
    >
      {items.map((item) => {
        const Icon = item.kind === 'success' ? CheckCircle2 : AlertCircle;
        return (
          <div
            key={item.id}
            className={`animate-toast pointer-events-auto flex items-center gap-2.5 rounded-xl border bg-surface px-3.5 py-2.5 text-xs shadow-lg ${
              item.kind === 'success' ? 'border-success/25' : 'border-danger/25'
            }`}
          >
            <Icon size={16} className={`shrink-0 ${item.kind === 'success' ? 'text-success' : 'text-danger'}`} />
            <span className="min-w-0 flex-1 leading-5">{item.text}</span>
            <button
              type="button"
              className="shrink-0 text-muted hover:text-ink"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
              aria-label="إغلاق"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
