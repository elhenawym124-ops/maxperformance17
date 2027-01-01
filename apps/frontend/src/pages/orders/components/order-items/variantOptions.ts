import { normalizeText } from "../../workspace/workspaceItemVariantHelpers";

export interface PickableVariant {
  id: string;
  name?: string | null;
  sku?: string | null;
  price?: number | null;
  color?: string | null;
  size?: string | null;
  stock?: number | null;
  trackInventory?: boolean;
  image?: string | null;
}

export interface VariantOption {
  value: string;
  /** Pieces left, or null when stock is not tracked. */
  left: number | null;
}

const same = (a?: string | null, b?: string | null) =>
  normalizeText(a == null ? "" : String(a)) === normalizeText(b == null ? "" : String(b));

const leftOf = (variants: PickableVariant[]): number | null =>
  variants.length > 0 && variants.every((v) => v.trackInventory !== false)
    ? variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock) || 0), 0)
    : null;

const groupBy = (variants: PickableVariant[], field: "color" | "size"): VariantOption[] => {
  const groups = new Map<string, PickableVariant[]>();
  variants.forEach((variant) => {
    const value = variant[field]?.toString().trim();
    if (!value) return;
    const key = [...groups.keys()].find((known) => same(known, value)) ?? value;
    groups.set(key, [...(groups.get(key) ?? []), variant]);
  });
  return [...groups].map(([value, list]) => ({ value, left: leftOf(list) }));
};

export const colorOptions = (variants: PickableVariant[]) => groupBy(variants, "color");

/** Only the sizes that exist in the chosen color. */
export const sizeOptions = (variants: PickableVariant[], color?: string | null) =>
  groupBy(
    color && variants.some((v) => same(v.color, color))
      ? variants.filter((v) => same(v.color, color))
      : variants,
    "size",
  );

export const findVariant = (
  variants: PickableVariant[],
  color?: string | null,
  size?: string | null,
): PickableVariant | null => {
  const fits = variants.filter(
    (v) => (!v.color || same(v.color, color)) && (!v.size || same(v.size, size)),
  );
  return fits.length === 1 ? (fits[0] ?? null) : null;
};

/** The new list price, only for a line that was sold at the list price. An agreed price stays. */
export const nextPrice = (
  current: unknown,
  from: PickableVariant | null | undefined,
  to: PickableVariant | null,
): number | null => {
  const before = Number(from?.price) || 0;
  const after = Number(to?.price) || 0;
  return before > 0 && after > 0 && before !== after && Number(current) === before ? after : null;
};
