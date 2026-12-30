import { useCallback, useEffect, useState } from 'react';

export type NotificationKind = 'reply' | 'approval' | 'schedule' | 'team' | 'system';

export interface TrayNotification {
  id: string;
  title: string;
  body: string;
  kind: NotificationKind;
  at: string;
  read: boolean;
  clickPayload?: Record<string, unknown>;
}

const MAX_ITEMS = 50;
const keyOf = (scope: string) => `agent-studio:notifications:${scope}`;

function readStored(scope: string): TrayNotification[] {
  try {
    const raw = localStorage.getItem(keyOf(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

export function useNotifications(scope: string) {
  const [items, setItems] = useState<TrayNotification[]>(() => readStored(scope));

  useEffect(() => {
    setItems(readStored(scope));
  }, [scope]);

  const persist = useCallback(
    (next: TrayNotification[]) => {
      try {
        localStorage.setItem(keyOf(scope), JSON.stringify(next.slice(0, MAX_ITEMS)));
      } catch {
        // storage full
      }
    },
    [scope],
  );

  const push = useCallback(
    (entry: Omit<TrayNotification, 'id' | 'at' | 'read'>) => {
      const item: TrayNotification = {
        ...entry,
        id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        read: false,
      };
      setItems((prev) => {
        const next = [item, ...prev].slice(0, MAX_ITEMS);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const markRead = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, read: true } : item));
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const markAllRead = useCallback(() => {
    setItems((prev) => {
      const next = prev.map((item) => ({ ...item, read: true }));
      persist(next);
      return next;
    });
  }, [persist]);

  const clear = useCallback(() => {
    setItems([]);
    persist([]);
  }, [persist]);

  const unreadCount = items.filter((item) => !item.read).length;

  return { items, unreadCount, push, markRead, markAllRead, clear };
}
