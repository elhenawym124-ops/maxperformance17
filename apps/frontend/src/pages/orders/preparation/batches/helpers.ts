import type { Batch, BatchState } from "./types";

/** READY first, then the states that need a person, then the rest. */
export const STATE_ORDER: BatchState[] = [
  "READY",
  "CANCELLED",
  "WAITING",
  "REPRINT",
  "HELD",
  "PULLED",
  "MOVED",
  "OUT",
];

export const stateTone = (state: BatchState): string => {
  if (state === "CANCELLED") return "text-destructive";
  if (state === "WAITING" || state === "REPRINT") return "text-warning";
  return state === "READY" ? "text-foreground" : "text-muted-foreground";
};

export const equationParts = (counts: Record<BatchState, number>) =>
  STATE_ORDER.filter((state) => (counts[state] ?? 0) > 0).map((state) => ({
    state,
    count: counts[state],
  }));

export const sumBatches = (batches: Batch[]) => {
  const counts = Object.fromEntries(STATE_ORDER.map((s) => [s, 0])) as Record<BatchState, number>;
  let total = 0;
  batches.forEach((b) => {
    total += b.total;
    STATE_ORDER.forEach((s) => {
      counts[s] += b.counts?.[s] ?? 0;
    });
  });
  return { total, counts };
};

export const formatTime = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "";

export const formatDay = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });

export const errorMessage = (error: unknown, fallback: string): string => {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === "string" && message ? message : fallback;
};
