import { barcodeSvg, barcodePath, MODULE_MM } from './barcode';
import type { Label, LabelSize, Product, Variant } from './contract';
import { money } from './money';
import { escapeHtml } from './receipt';

/** Width and height, in millimetres. */
export const LABEL_MM: Record<LabelSize, [number, number]> = { '38x25': [38, 25], '50x25': [50, 25], '50x30': [50, 30], '58x40': [58, 40] };
/** Ten empty modules on each side, or a scanner does not see where the code starts. */
const QUIET_MM = 10 * MODULE_MM;

/** Everything that is sold on its own: each size of a product that has sizes, else the product. */
export interface LabelItem {
  id: string;
  name: string;
  detail: string | null;
  sku: string | null;
  barcode: string | null;
  price: number;
  /** null = not counted. */
  stock: number | null;
}

export function labelItems(products: Iterable<Product>): LabelItem[] {
  const item = (product: Product, variant: Variant | null): LabelItem => {
    const { id, sku, barcode, stock, trackInventory } = variant ?? product;
    return { id, name: product.name, detail: variant?.name ?? null, sku, barcode, price: variant?.price ?? product.price, stock: trackInventory ? stock : null };
  };
  return [...products].flatMap((product) => (product.variants.length ? product.variants.map((variant) => item(product, variant)) : [item(product, null)]));
}

/** A code of our own, made from the id, so it is the same on every machine and nothing has to be saved. */
export function shopCode(id: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const char of id) {
    a = Math.imul(a ^ char.charCodeAt(0), 2654435761);
    b = Math.imul(b ^ char.charCodeAt(0), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `2${String((4294967296 * (b & 0x1fffff) + (a >>> 0)) % 1e11).padStart(11, '0')}`;
}
export const isShopCode = (code: string): boolean => /^2\d{11}$/.test(code);

const key = (code: string) => code.trim().toLowerCase();

/** Codes that more than one thing carries. */
export function sharedCodes(products: Iterable<Product>): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const product of products) {
    for (const row of [product, ...product.variants]) {
      for (const code of new Set([row.sku, row.barcode].filter((value): value is string => Boolean(value)).map(key))) (seen.has(code) ? shared : seen).add(code);
    }
  }
  return shared;
}

const fits = (code: string, size: LabelSize) => barcodePath(code).width * MODULE_MM <= LABEL_MM[size][0] - 2 * QUIET_MM;

/**
 * Its own barcode, else its SKU, else ours. Ours too when the code belongs to something else as well, is too long for
 * the label, is short enough to pass for an amount, or has letters a scanner loses while Windows types Arabic.
 */
export function labelCode({ id, barcode, sku }: Pick<LabelItem, 'id' | 'barcode' | 'sku'>, shared: Set<string>, size: LabelSize): string {
  const good = (code: string | null) => {
    const text = code?.trim() ?? '';
    return /^[\w./-]{6,}$/.test(text) && !shared.has(key(text)) && fits(text, size) ? text : null;
  };
  return good(barcode) ?? good(sku) ?? shopCode(id);
}

/** One label a page. A label is a little shorter than its page, so rounding never pushes out an empty one. */
export function labelsHtml(labels: Label[], size: LabelSize): string {
  const [width, height] = LABEL_MM[size];
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
@page{margin:0}
*{margin:0;padding:0;box-sizing:border-box}
body{width:${width}mm;color:#000;background:#fff;font:600 ${height > 30 ? 12 : 10}px/1.2 "Segoe UI",Tahoma,Arial,sans-serif}
section{height:${height - 0.5}mm;padding:1mm 1.5mm;display:flex;flex-direction:column;justify-content:space-between;align-items:center;overflow:hidden;break-after:page}
section:last-child{break-after:auto}
.n{max-height:2.4em;overflow:hidden;text-align:center;overflow-wrap:anywhere}
.f{display:flex;width:100%;justify-content:space-between;align-items:baseline;gap:2mm}.f>:only-child{margin:0 auto}
.d{overflow:hidden;white-space:nowrap}.p{font-size:1.4em;font-weight:700;direction:ltr;white-space:nowrap}
.c{direction:ltr;text-align:center;font-size:.9em}svg{display:block;margin:0 auto}
</style></head><body>${labels.map(({ name, detail, code, price }) => [
    `<section><div class="n">${escapeHtml(name)}</div>`,
    `<div>${barcodeSvg(code, width, height - 17)}<div class="c">${escapeHtml(code)}</div></div>`,
    `<div class="f">${detail ? `<span class="d">${escapeHtml(detail)}</span>` : ''}${price === null ? '' : `<span class="p">${money(price)}</span>`}</div></section>`,
  ].join('')).join('')}</body></html>`;
}
