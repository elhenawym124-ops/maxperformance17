import { get, set } from 'idb-keyval';
import courierPortalApi from './courierPortalApi';
import { useState, useEffect, useCallback, useRef } from 'react';

export interface QueuedDeliveryAction {
  localId: string;
  runId: string;
  shipmentId: string;
  /** Parcel number and recipient, to recognise the action later */
  label?: string;
  status: 'DELIVERED' | 'FAILED' | 'DELAYED' | 'RETURNED';
  collectedAmount?: number;
  otp?: string;
  failureReasonCode?: string;
  notes?: string;
  /** Proof photo as a small JPEG data URL */
  photo?: string;
  nextAttemptDate?: string;
  occurredAt: string;
  /** Set when the server refused the action: it waits for the courier and is never re-sent as is */
  refusedReason?: string;
}

const QUEUE_STORAGE_KEY = 'courier_offline_delivery_queue';
const QUEUE_CHANGE_EVENT = 'courier-offline-queue-changed';

export const newLocalId = (): string => `loc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

export const getQueuedActions = async (): Promise<QueuedDeliveryAction[]> => {
  try {
    const list = await get<QueuedDeliveryAction[]>(QUEUE_STORAGE_KEY);
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.error('Failed to read offline queue from IDB:', err);
    // Fallback to localStorage
    try {
      const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }
};

const persistQueue = async (queue: QueuedDeliveryAction[]): Promise<void> => {
  try {
    await set(QUEUE_STORAGE_KEY, queue);
  } catch (err) {
    console.error('Failed to save offline queue to IDB, fallback to localStorage:', err);
    // If this fails too, let it throw: the courier must not be told the action was saved
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  }

  window.dispatchEvent(new CustomEvent(QUEUE_CHANGE_EVENT));
};

// One change at a time, on the latest list: an action saved while a sync is running must survive it
let lastChange: Promise<unknown> = Promise.resolve();
const changeQueue = (change: (queue: QueuedDeliveryAction[]) => QueuedDeliveryAction[]): Promise<void> => {
  const next = lastChange.then(async () => persistQueue(change(await getQueuedActions())));
  lastChange = next.catch(() => undefined);
  return next;
};

/** Saves an action to send later. It replaces a refused one for the same parcel. */
export const enqueueAction = (action: Omit<QueuedDeliveryAction, 'occurredAt'>): Promise<void> =>
  changeQueue((queue) => [
    ...queue.filter((item) => !(item.refusedReason && item.shipmentId === action.shipmentId)),
    { ...action, occurredAt: new Date().toISOString() },
  ]);

/** The courier corrected or dismissed what the server refused for this parcel */
export const dropRefused = (shipmentId: string): Promise<void> =>
  changeQueue((queue) => queue.filter((item) => !(item.refusedReason && item.shipmentId === shipmentId)));

export interface SyncResult {
  synced: number;
  refused: number;
  /** Still on the phone, to be sent again */
  waiting: number;
}

// Photos make actions heavy: small batches fit a weak connection, and each one that gets through is kept
const BATCH_SIZE = 5;

const sendPending = async (): Promise<SyncResult> => {
  const pending = (await getQueuedActions()).filter((item) => !item.refusedReason);
  const total: SyncResult = { synced: 0, refused: 0, waiting: 0 };
  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const result = await sendBatch(pending.slice(i, i + BATCH_SIZE));
    total.synced += result.synced;
    total.refused += result.refused;
    total.waiting += result.waiting;
  }
  return total;
};

const sendBatch = async (pending: QueuedDeliveryAction[]): Promise<SyncResult> => {
  const answers = new Map(
    (await courierPortalApi.syncDeliveryActions(pending)).map((answer) => [answer.localId, answer])
  );
  const isAccepted = (item: QueuedDeliveryAction) => answers.get(item.localId)?.status === 'accepted';
  const isRefused = (item: QueuedDeliveryAction) => {
    const answer = answers.get(item.localId);
    return answer?.status === 'rejected' && !answer.retryable;
  };

  await changeQueue((queue) =>
    queue
      .filter((item) => !isAccepted(item))
      .map((item) =>
        isRefused(item) ? { ...item, refusedReason: answers.get(item.localId)?.reason || 'السيرفر رفض العملية' } : item
      )
  );

  const synced = pending.filter(isAccepted).length;
  const refused = pending.filter(isRefused).length;
  return { synced, refused, waiting: pending.length - synced - refused };
};

let running: Promise<SyncResult> | null = null;

/** Sends everything waiting on the phone. Throws when the server cannot be reached; nothing is lost then. */
export const syncOfflineQueue = (): Promise<SyncResult> => {
  running ??= sendPending().finally(() => {
    running = null;
  });
  return running;
};

const syncQuietly = () => void syncOfflineQueue().catch(() => undefined);

// Auto-sync listener on reconnection
if (typeof window !== 'undefined') {
  window.addEventListener('online', syncQuietly);
}

/**
 * React hook to track offline queue state and triggers
 * @param onSent called when waiting actions left the phone, so the page can reload from the server
 */
export const useOfflineQueue = (onSent?: () => void) => {
  const [queue, setQueue] = useState<QueuedDeliveryAction[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const pending = queue.filter((item) => !item.refusedReason);
  const refused = queue.filter((item) => item.refusedReason);

  useEffect(() => {
    const refresh = async () => setQueue(await getQueuedActions());
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener(QUEUE_CHANGE_EVENT, refresh);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void refresh();
    // The connection may have come back while the app was closed
    if (navigator.onLine) syncQuietly();

    return () => {
      window.removeEventListener(QUEUE_CHANGE_EVENT, refresh);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const pendingBefore = useRef(0);
  const onSentRef = useRef(onSent);
  onSentRef.current = onSent;
  useEffect(() => {
    if (pending.length < pendingBefore.current) onSentRef.current?.();
    pendingBefore.current = pending.length;
  }, [pending.length]);

  const syncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      return await syncOfflineQueue();
    } finally {
      setIsSyncing(false);
    }
  }, []);

  return { pending, refused, isSyncing, isOnline, syncNow };
};
