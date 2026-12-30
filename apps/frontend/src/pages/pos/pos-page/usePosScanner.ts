import { useEffect, useRef, type RefObject } from "react";

/** A scanner types much faster than a hand, into whatever has the focus, and ends with Enter or Tab. */
const GAP_MS = 50;
const SHORTEST = 6;
/** Shorter codes can be an amount typed by hand, so only a speed no hand reaches counts. */
const SHORT_GAP_MS = 30;
const SHORTEST_FAST = 3;
/** A code typed with nothing focused is forgotten after this. */
const FORGET_MS = 500;

/** With Windows set to Arabic a scanner's letters arrive as Arabic ones; the physical key says what it sent. */
function physicalKey({ code, shiftKey }: KeyboardEvent): string {
  if (/^Key[A-Z]$/.test(code)) return shiftKey ? code.slice(3) : code.slice(3).toLowerCase();
  if (/^(Digit|Numpad)\d$/.test(code)) return code.slice(-1);
  return ({ Minus: shiftKey ? "_" : "-", NumpadSubtract: "-", Slash: "/", Period: ".", NumpadDecimal: "." } as Record<string, string>)[code] ?? "";
}

/** The way React hears about it. */
function setValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

interface PosScannerOptions {
  searchRef: RefObject<HTMLInputElement | null>;
  /** A window is open: a scan is not a sale, an amount, or a press on its button. */
  blocked: boolean;
  /** The same scan read in different ways, the likeliest first. */
  onCode: (codes: string[]) => void;
  onBlocked: () => void;
}

export function usePosScanner(options: PosScannerOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    let typed = "";
    let shown = "";
    /** Everything since the last long pause, for a scanner that stops half way. */
    let whole = "";
    let last = -Infinity;
    let slowest = 0;
    let before = "";

    const onKey = (event: KeyboardEvent) => {
      const { searchRef, blocked, onCode, onBlocked } = latest.current;
      const gap = event.timeStamp - last;
      const fast = gap < GAP_MS && !event.repeat;
      last = event.timeStamp;
      const target = event.target as HTMLElement | null;
      const field = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
      const inSearch = field !== null && field === searchRef.current;

      if (event.key !== "Enter" && event.key !== "Tab") {
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        if (gap > FORGET_MS) whole = "";
        if (!fast) {
          typed = "";
          shown = "";
          slowest = 0;
          before = field?.value ?? "";
        } else slowest = Math.max(slowest, gap);
        const key = physicalKey(event);
        typed += key;
        whole += key;
        if (event.key.length === 1) shown += event.key;
        return;
      }

      const scanned = fast && typed.length >= (Math.max(slowest, gap) < SHORT_GAP_MS ? SHORTEST_FAST : SHORTEST);
      const codes = [shown, typed, field?.value ?? "", gap > FORGET_MS ? "" : whole].filter(Boolean);
      const byHand = event.key === "Enter" && !blocked && (inSearch ? Boolean(field.value) : target === document.body && whole !== "" && gap <= FORGET_MS);
      typed = "";
      shown = "";
      whole = "";
      if (!scanned && !byHand) return;

      event.preventDefault();
      event.stopPropagation();
      if (!scanned) return onCode(inSearch ? [field.value] : codes);
      if (field && (blocked || !inSearch)) setValue(field, before);
      if (blocked || (field && !inSearch)) return onBlocked();
      onCode(codes);
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
