import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { postHandover } from "./api";
import { errorMessage } from "./helpers";
import { playScanSound } from "./scanSounds";
import type { ScanResult } from "./types";

export interface ScanEntry {
  id: number;
  code: string;
  result: ScanResult | null;
  error: string | null;
}

// One paper carries two codes, and a scanner can read one twice: that is not a second parcel.
const SAME_PARCEL_MS = 5000;

/** Codes go to the server one after the other, in the order they came. */
export const useHandoverScan = () => {
  const { t } = useTranslation();
  const [last, setLast] = useState<ScanEntry | null>(null);
  const [recent, setRecent] = useState<ScanEntry[]>([]);
  const [handedToday, setHandedToday] = useState<number | null>(null);
  const queue = useRef<string[]>([]);
  const running = useRef(false);
  const counter = useRef(0);
  const passed = useRef<{ orderNumber: string; at: number } | null>(null);

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length > 0) {
      const code = queue.current.shift() as string;
      const id = ++counter.current;
      try {
        const result = await postHandover(code);
        const orderNumber = result.order?.orderNumber ?? "";
        const echo =
          result.reason === "HANDED" &&
          passed.current?.orderNumber === orderNumber &&
          Date.now() - passed.current.at < SAME_PARCEL_MS;
        if (echo) continue;
        if (result.verdict === "OK") passed.current = { orderNumber, at: Date.now() };
        const entry: ScanEntry = { id, code, result, error: null };
        setLast(entry);
        setRecent((list) => [entry, ...list].slice(0, 5));
        setHandedToday(result.handedToday);
        playScanSound(result.verdict);
      } catch (error) {
        setLast({
          id,
          code,
          result: null,
          error: errorMessage(error, t("preparation.batches.networkError")),
        });
        playScanSound("STOP");
      }
    }
    running.current = false;
  }, [t]);

  const submit = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      queue.current.push(code);
      void drain();
    },
    [drain],
  );

  return { last, recent, handedToday, submit };
};
