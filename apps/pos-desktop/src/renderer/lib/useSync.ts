import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReviewSale, SyncStatus } from '../../shared/contract';
import { call } from './bridge';

const FINE: SyncStatus = { online: true, queued: 0, parked: [], blocked: null };
const REVIEW_MS = 5 * 60_000;

export interface Sync {
  status: SyncStatus;
  /** Recorded sales a manager should look at. Always empty for a cashier. */
  reviews: ReviewSale[];
  loadReviews: () => Promise<void>;
}

/** `onSynced`: everything done here has just reached the server. */
export function useSync(canManage: boolean, onSynced: () => void): Sync {
  const [status, setStatus] = useState(FINE);
  const [reviews, setReviews] = useState<ReviewSale[]>([]);
  const queued = useRef(0);
  const synced = useRef(onSynced);
  synced.current = onSynced;

  const loadReviews = useCallback(async () => {
    if (canManage) await call(window.cashier.salesToReview()).then(setReviews, () => {});
  }, [canManage]);

  useEffect(() => {
    const show = (next: SyncStatus) => {
      const done = queued.current > 0 && next.queued === 0;
      queued.current = next.queued;
      setStatus(next);
      if (!done) return;
      synced.current();
      void loadReviews();
    };
    call(window.cashier.status()).then(show, () => {});
    void loadReviews();
    const timer = setInterval(() => void loadReviews(), REVIEW_MS);
    const stop = window.cashier.onStatus(show);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [loadReviews]);

  return { status, reviews, loadReviews };
}
