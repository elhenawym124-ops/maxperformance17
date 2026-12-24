import { useCallback, useState } from 'react';
import { toast } from 'sonner';

export const GRACE_MS = 5_000;

export interface Grace {
  /** Requests whose decision is counting down or being carried out. */
  ids: string[];
  schedule: (ids: string[], text: string, run: () => Promise<unknown>) => void;
}

/** Holds a decision for a few seconds before it is sent: undo is real, because nothing has happened yet. */
export function useGrace(): Grace {
  const [ids, setIds] = useState<string[]>([]);

  const schedule = useCallback((next: string[], text: string, run: () => Promise<unknown>) => {
    const release = () => setIds((prev) => prev.filter((id) => !next.includes(id)));
    let sent = false;
    setIds((prev) => [...prev, ...next]);
    const notice = toast(text, {
      duration: GRACE_MS,
      action: {
        label: 'تراجع',
        onClick: () => {
          if (sent) return;
          clearTimeout(timer);
          release();
        },
      },
    });
    const timer = setTimeout(() => {
      sent = true;
      toast.dismiss(notice);
      void run().finally(release);
    }, GRACE_MS);
  }, []);

  return { ids, schedule };
}
