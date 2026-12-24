import { useCallback, useEffect, useState } from 'react';
import type { Result, Unsubscribe } from '@shared/bridge';
import type { UpdateStatusPayload } from '@shared/contract';
import { bridge } from '@/lib/desktopTransport';

export interface UpdaterState {
  stage: UpdateStatusPayload['stage'] | 'idle';
  version?: string;
  percent?: number;
  message?: string;
  checking: boolean;
  check(): Promise<void>;
  install(): void;
}

type Seen = { stage: UpdateStatusPayload['stage'] | 'idle'; version?: string; percent?: number; message?: string };

export const UPDATE_MESSAGES: Record<UpdateStatusPayload['stage'], (payload: UpdateStatusPayload) => string> = {
  checking: () => 'جارٍ فحص التحديثات…',
  available: (payload) => `يتوفر الإصدار ${payload.version || ''} — جارٍ التنزيل في الخلفية`,
  downloading: (payload) => `جارٍ تنزيل التحديث (${payload.percent || 0}%)`,
  'up-to-date': (payload) => `أنت على أحدث إصدار (${payload.version || ''})`,
  downloaded: (payload) => `تم تنزيل الإصدار ${payload.version || ''} — أعد التشغيل لتثبيته`,
  error: (payload) => payload.message || 'تعذر التحقق من التحديثات',
};

/** Auto-update status pushed by the main process, plus on-demand check and install. */
export function useUpdater(): UpdaterState {
  const [state, setState] = useState<Seen>({ stage: 'idle' });
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const unsubscribe: Unsubscribe = bridge().updates.onStatus((payload) => {
      if (payload.stage === 'checking') setChecking(true);
      else if (payload.stage !== 'downloading' && payload.stage !== 'available') setChecking(false);
      setState(payload);
    });
    return unsubscribe;
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const result: Result<{ updateInfo: unknown }> = await bridge().updates.check();
      if (!result.success) setState((seen) => (seen.stage === 'downloaded' ? seen : { stage: 'error', message: result.error }));
      // A null updateInfo means "current": the main process emits up-to-date right after.
    } finally {
      setChecking(false);
    }
  }, []);

  const install = useCallback(() => bridge().updates.quitAndInstall(), []);

  return { stage: state.stage, version: state.version, percent: state.percent, message: state.message, checking, check, install };
}
