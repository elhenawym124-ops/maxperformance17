import { CartItem } from "./types";

/**
 * Returns copies of lines that still have quantities not yet sent to the kitchen,
 * with each copy's qty reduced to only the unsent difference.
 */
export function unsentItems(items: CartItem[]): CartItem[] {
  return items
    .filter((item) => item.qty > (item.sentQty || 0))
    .map((item) => ({
      ...item,
      qty: item.qty - (item.sentQty || 0),
    }));
}

/**
 * Returns copies with sentQty updated.
 * When `printed` is provided, only the lines and quantities that were actually
 * printed are added to sentQty so items added during an in-flight request stay unsent.
 */
export function markSent(items: CartItem[], printed?: CartItem[]): CartItem[] {
  if (!printed) {
    return items.map((item) => ({
      ...item,
      sentQty: Math.max(item.sentQty || 0, item.qty),
    }));
  }

  const printedById = new Map<string, number>();
  for (const line of printed) {
    printedById.set(line.id, (printedById.get(line.id) || 0) + line.qty);
  }

  return items.map((item) => {
    const added = printedById.get(item.id);
    if (!added) return item;
    return {
      ...item,
      sentQty: (item.sentQty || 0) + added,
    };
  });
}
