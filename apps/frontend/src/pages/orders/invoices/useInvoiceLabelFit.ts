import { useEffect } from "react";

/** How one invoice label was fitted to its printed cell. */
export interface LabelFit {
  /** Font/padding multiplier for the products table (1 = untouched). */
  scale?: number;
  /** Product rows that still fit after scaling; anything above spills to another label. */
  capacity?: number;
}

export type LabelFitMap = Record<string, LabelFit>;

/** Never shrink the products table below this — smaller than that is unreadable. */
export const MIN_LABEL_SCALE = 0.55;

/**
 * Font scale that makes a products table fit its label cell.
 * Shrinking the font also rewraps text, so this uses the natural height as the
 * starting estimate and pass 2 verifies the real result.
 */
export function computeLabelScale(available: number, natural: number): number {
  if (natural <= 0 || available >= natural) return 1;
  return Math.max(MIN_LABEL_SCALE, Math.min(1, Math.floor(((available - 2) / natural) * 100) / 100));
}

interface Args {
  /** A measuring pass is still owed. */
  enabled: boolean;
  /** Fit state of the previous pass — drives which of the two passes runs now. */
  fit: LabelFitMap;
  onMeasured: (next: LabelFitMap) => void;
  /** Extra invalidation keys (layout, data…). */
  deps: unknown[];
}

/**
 * A printed label cell has a fixed height with `overflow: hidden`, so rows that
 * do not fit are clipped. Row height depends on the product name, address block,
 * custom fields and font, so a constant can never be safe.
 *
 * Pass 1 — measure the natural table height and derive a font scale that makes
 *          every product fit on one label.
 * Pass 2 — measure at that scale; if rows still overflow (the scale hit the
 *          floor), report how many fit so the caller can spill the rest onto a
 *          continuation label instead of dropping them.
 */
export function useInvoiceLabelFit({ enabled, fit, onMeasured, deps }: Args) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const measure = () => {
      if (cancelled) return;
      const cells = Array.from(document.querySelectorAll<HTMLElement>(".a4-cell"));
      const next: LabelFitMap = {};
      for (const cell of cells) {
        const invoiceKey = cell.dataset["invoiceKey"];
        const table = cell.querySelector("table");
        const holder = table?.parentElement;
        if (!invoiceKey || !table || !holder) continue;

        // Print drops the cell's screen padding, so the products area gains it back.
        const cs = getComputedStyle(cell);
        const extraPrintHeight = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        const available = holder.clientHeight + extraPrintHeight;
        const known = fit[invoiceKey] || {};

        if (known.scale == null) {
          next[invoiceKey] = { scale: computeLabelScale(available, table.scrollHeight) };
          continue;
        }

        const holderTop = holder.getBoundingClientRect().top;
        const rows = Array.from(table.querySelectorAll("tbody tr"));
        let rowCount = 0;
        for (const row of rows) {
          if (row.getBoundingClientRect().bottom - holderTop > available + 0.5) break;
          rowCount += 1;
        }
        next[invoiceKey] = {
          scale: known.scale,
          // Always allow at least one row per label, otherwise the caller would
          // fall back to dumping everything on a single clipped label.
          capacity: rows.length > 0 ? Math.max(1, rowCount) : 0,
        };
      }
      if (!cancelled && Object.keys(next).length > 0) onMeasured(next);
    };

    const fontsReady = (document as Document & { fonts?: FontFaceSet }).fonts;
    const run = () => requestAnimationFrame(measure);
    if (fontsReady?.ready) {
      fontsReady.ready.then(run).catch(run);
    } else {
      run();
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fit, ...deps]);
}
