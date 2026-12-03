import { useEffect } from "react";

/** Max product rows each invoice can show in one printed slot, keyed by invoice key. */
export type SlotRowCapacity = Record<string, number>;

interface Args {
  /** Run a measuring pass (data rendered, no capacity known yet). */
  enabled: boolean;
  /** Extra dependencies that invalidate a measurement (layout, settings…). */
  deps: unknown[];
  onMeasured: (capacity: SlotRowCapacity) => void;
}

/**
 * A printed slot has a fixed height and `overflow: hidden`, so any product row
 * that does not fit is silently clipped. Row height depends on the product name,
 * the address block, custom fields and font — so a constant is never safe.
 *
 * This measures the rendered DOM once per layout: how many table rows actually
 * end above the products area, per invoice. The caller then re-chunks the items
 * over continuation slots using those numbers, so nothing is ever dropped.
 */
export function useSlotRowCapacity({ enabled, deps, onMeasured }: Args) {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const measure = () => {
      if (cancelled) return;
      const cells = Array.from(document.querySelectorAll<HTMLElement>(".a4-cell"));
      const capacity: SlotRowCapacity = {};
      for (const cell of cells) {
        const invoiceKey = cell.dataset["invoiceKey"];
        const table = cell.querySelector("table");
        const holder = table?.parentElement;
        if (!invoiceKey || !table || !holder) continue;
        // Print drops the cell's screen padding, so the products area gains it back.
        const cs = getComputedStyle(cell);
        const extraPrintHeight = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        const available = holder.clientHeight + extraPrintHeight;
        const holderTop = holder.getBoundingClientRect().top;
        const rows = Array.from(table.querySelectorAll("tbody tr"));
        let fit = 0;
        for (const row of rows) {
          if (row.getBoundingClientRect().bottom - holderTop > available + 0.5) break;
          fit += 1;
        }
        const previous = capacity[invoiceKey];
        const measured = rows.length > 0 ? Math.max(1, fit) : 0;
        capacity[invoiceKey] = previous == null ? measured : Math.min(previous, measured);
      }
      if (!cancelled && Object.keys(capacity).length > 0) onMeasured(capacity);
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
  }, [enabled, ...deps]);
}
