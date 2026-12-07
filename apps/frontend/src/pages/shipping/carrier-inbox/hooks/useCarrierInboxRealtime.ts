import { useEffect, useRef } from 'react';
import useSocket from '../../../../hooks/useSocket';

export interface CarrierInboxEvent {
  threadId?: string | null;
  status?: string | null;
  direction?: string | null;
  newMessagesCount?: number;
}

/**
 * Only `carrier:ticket:updated` is consumed. Listening to the read-receipt event
 * as well created a loop: markRead → server emits read → refresh → markRead again.
 */
const EVENTS = ['carrier:ticket:updated'] as const;

/**
 * Live inbox updates. Falls back silently to manual refresh when the socket is
 * unavailable — the page must never depend on realtime to stay correct.
 */
export function useCarrierInboxRealtime(onEvent: (payload: CarrierInboxEvent) => void) {
  const { socket, isConnected } = useSocket();
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!socket) return undefined;

    const handler = (payload: CarrierInboxEvent) => handlerRef.current(payload || {});
    EVENTS.forEach((event) => socket.on(event, handler));

    return () => {
      EVENTS.forEach((event) => socket.off(event, handler));
    };
  }, [socket, isConnected]);

  return { connected: isConnected };
}
