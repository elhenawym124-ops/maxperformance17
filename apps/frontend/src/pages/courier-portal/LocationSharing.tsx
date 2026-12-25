import React, { useEffect, useState } from 'react';
import { MapPinIcon } from '@heroicons/react/24/outline';
import courierPortalApi from './services/courierPortalApi';

const REPORT_EVERY_MS = 60_000;

interface LocationSharingProps {
  runId: string;
  /** Only needed on a shared run link, which has its own session */
  token?: string;
}

/**
 * Reports the courier's position to the office while a run page is open, and tells the courier so.
 * A browser page gets no position once the screen is locked or the app is in the background.
 */
export const LocationSharing: React.FC<LocationSharingProps> = ({ runId, token }) => {
  const [state, setState] = useState<'waiting' | 'sharing' | 'blocked' | 'off'>('waiting');

  useEffect(() => {
    if (!navigator.geolocation) {
      setState('blocked');
      return;
    }
    let stopped = false;
    const stop = () => {
      stopped = true;
      clearInterval(timer);
    };
    const report = () =>
      navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
          if (stopped) return;
          try {
            await courierPortalApi.sendLocation(
              { runId, latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy },
              token
            );
            if (!stopped) setState('sharing');
          } catch (err: any) {
            // 409: the run ended or the company switched tracking off. Anything else is tried again.
            if (err?.response?.status === 409 && !stopped) {
              stop();
              setState('off');
            }
          }
        },
        (error) => {
          if (!stopped && error.code === error.PERMISSION_DENIED) setState('blocked');
        },
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 }
      );
    const timer = setInterval(report, REPORT_EVERY_MS);
    report();
    return stop;
  }, [runId, token]);

  if (state !== 'sharing' && state !== 'blocked') return null;

  return (
    <p
      className={`flex items-center gap-1 text-[11px] font-medium ${
        state === 'sharing' ? 'text-success' : 'text-warning'
      }`}
    >
      <MapPinIcon className="h-3.5 w-3.5 shrink-0" />
      {state === 'sharing' ? 'موقعك ظاهر للإدارة أثناء الرحلة' : 'فعّل إذن الموقع ليظهر مكانك للإدارة'}
    </p>
  );
};
