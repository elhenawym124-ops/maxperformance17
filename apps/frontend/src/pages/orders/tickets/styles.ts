import { useTranslation } from "react-i18next";
import type { TFn } from "./helpers";
import type { TicketStatus } from "./types";

/** `t` with free keys (the kind or status is part of the key) and the language. */
export const useT = (): { t: TFn; lang: string } => {
  const { t, i18n } = useTranslation();
  return { t: t as unknown as TFn, lang: i18n?.language ?? "ar" };
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";
const BASE = `inline-flex min-h-11 sm:min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 ${FOCUS}`;

export const BTN = `${BASE} border border-border/70 bg-card text-foreground hover:bg-muted`;
export const BTN_PRIMARY = `${BASE} border border-primary bg-primary text-primary-foreground hover:bg-primary/90`;
export const FIELD = `min-h-11 sm:min-h-9 w-full rounded-lg border border-border/70 bg-card px-3 text-sm text-foreground ${FOCUS}`;
export const AREA = `w-full resize-y rounded-lg border border-border/70 bg-card px-3 py-2 text-sm text-foreground ${FOCUS}`;
export const DIALOG = "rounded-xl border border-border/70 bg-card shadow-none backdrop-blur-none dark:bg-card sm:max-w-md";
export const MONO = "font-mono tabular-nums";

export const STATUS_TONE: Record<TicketStatus, string> = {
  NEW: "bg-info/10 text-info",
  WORKING: "bg-primary/10 text-primary",
  WAITING: "bg-warning/10 text-warning",
  SOLVED: "bg-success/10 text-success",
};
