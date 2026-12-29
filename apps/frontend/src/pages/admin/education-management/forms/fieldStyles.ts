// Same look as INPUT_CLS in ../types. Written out here: a value read from there while
// this file loads can come from a chunk that is not ready yet, and the build refuses it.
export const FIELD_CLS =
  "w-full bg-background border border-input rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary";
export const TEXTAREA_CLS = `${FIELD_CLS} resize-none`;
export const LABEL_CLS = "block text-xs font-medium text-foreground";
export const ERROR_CLS = "mt-1 text-xs text-destructive";

export const BTN_SECONDARY_CLS =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-border/70 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] sm:min-h-9";

export const BTN_PRIMARY_CLS =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60 sm:min-h-9";

export const EGYPT_PHONE_RE = /^01[0125]\d{8}$/;

export const isValidEgyptPhone = (value: string): boolean =>
  EGYPT_PHONE_RE.test(value.trim());

export const focusAndScroll = (el: HTMLElement | null): void => {
  if (!el) return;
  el.scrollIntoView?.({ behavior: "smooth", block: "center" });
  el.focus?.();
};
