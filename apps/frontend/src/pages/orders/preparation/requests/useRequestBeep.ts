import { useEffect, useRef } from "react";
import { playTicketNotificationChime } from "../../../tickets/turbo/ticketSoundUtils";

/** Beeps when a pending request id shows up that was not seen before. */
export const useRequestBeep = (pendingIds: string[], loaded: boolean) => {
  const seen = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!loaded) return;
    let fresh = false;
    for (const id of pendingIds) {
      if (!seen.current.has(id)) {
        seen.current.add(id);
        fresh = true;
      }
    }
    if (fresh) playTicketNotificationChime();
  }, [pendingIds.join("|"), loaded]); // eslint-disable-line react-hooks/exhaustive-deps
};
