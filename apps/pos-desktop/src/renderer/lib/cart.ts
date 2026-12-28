import type { Bootstrap, Payment, Product, Receipt, SaleRequest, Shift, Variant } from '../../shared/contract';
import { computeTotals, toCents, type Totals } from '../../shared/money';

/** Prices are read from the catalogue when shown, so a changed price reaches an open cart. */
export interface CartLine {
  productId: string;
  variantId: string | null;
  name: string;
  qty: number;
}

export interface PricedLine extends CartLine {
  key: string;
  price: number;
  /** null = not counted. */
  stock: number | null;
  missing: boolean;
}

export type Discount = { kind: 'PERCENT' | 'AMOUNT'; value: number } | null;

export interface HeldCart {
  id: string;
  heldAt: string;
  lines: CartLine[];
  discount: Discount;
}

export const lineKey = (line: { productId: string; variantId: string | null }) => `${line.productId}:${line.variantId ?? ''}`;

export const priceOf = (product: Product, variant: Variant | null) => variant?.price ?? product.price;

export function stockOf(product: Product, variant: Variant | null): number | null {
  if (!product.trackInventory) return null;
  return variant?.trackInventory ? variant.stock : product.stock;
}

export function addToCart(lines: CartLine[], product: Product, variant: Variant | null): CartLine[] {
  const added: CartLine = {
    productId: product.id,
    variantId: variant?.id ?? null,
    name: variant ? `${product.name} - ${variant.name}` : product.name,
    qty: 1,
  };
  const key = lineKey(added);
  return lines.some((line) => lineKey(line) === key)
    ? lines.map((line) => (lineKey(line) === key ? { ...line, qty: line.qty + 1 } : line))
    : [...lines, added];
}

export function priceLines(lines: CartLine[], products: Map<string, Product>): PricedLine[] {
  return lines.map((line) => {
    const product = products.get(line.productId);
    const variant = product?.variants.find((row) => row.id === line.variantId) ?? null;
    const missing = !product || (line.variantId !== null && !variant);
    return {
      ...line,
      key: lineKey(line),
      price: product && !missing ? priceOf(product, variant) : 0,
      stock: product && !missing ? stockOf(product, variant) : 0,
      missing,
    };
  });
}

export function discountAmount(lines: { price: number; qty: number }[], discount: Discount): number {
  if (!discount) return 0;
  const subtotal = lines.reduce((sum, line) => sum + toCents(line.price) * line.qty, 0);
  const cents = discount.kind === 'PERCENT' ? Math.round((subtotal * discount.value) / 100) : toCents(discount.value);
  return Math.min(cents, subtotal) / 100;
}

/** A shop charges no service, whatever the company's restaurant does. */
export const cartTotals = (lines: PricedLine[], discount: Discount, settings: Bootstrap['settings']): Totals =>
  computeTotals(lines, discountAmount(lines, discount), { ...settings, serviceChargeRate: 0 });

/** The register's code and the second it was sold: unique on one machine, and nothing to keep count of. */
export function receiptNumber(code: string, now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${two(now.getFullYear() % 100)}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  return `${code}-${day}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
}

export function buildSale(input: {
  boot: Bootstrap & { register: NonNullable<Bootstrap['register']> };
  shift: Shift;
  cashier: string;
  lines: { productId: string; variantId: string | null; name: string; qty: number; price: number }[];
  totals: Totals;
  payments: Payment[];
  cashReceived: number | null;
  credit?: number;
  /** What a restaurant order adds. */
  order?: { request: Partial<SaleRequest>; receipt: Partial<Receipt> };
}): { request: SaleRequest; receipt: Receipt } {
  const { boot, shift, cashier, lines, totals, payments, cashReceived, credit = 0, order } = input;
  const number = receiptNumber(boot.register.code);
  return {
    request: {
      clientSaleId: crypto.randomUUID(),
      registerId: boot.register.id,
      clientShiftId: shift.clientShiftId,
      receiptNumber: number,
      cart: lines.map(({ productId, variantId, name, qty, price }) => ({ productId, variantId, name, qty, price })),
      discount: totals.discount,
      total: totals.total,
      payments,
      cashReceived,
      ...order?.request,
    },
    receipt: {
      company: boot.company.name,
      header: boot.settings.receiptHeader,
      footer: boot.settings.receiptFooter,
      receiptNumber: number,
      soldAt: new Date().toISOString(),
      cashier,
      lines: lines.map(({ name, qty, price }) => ({ name, qty, price })),
      ...totals,
      taxRate: boot.settings.taxRate,
      pricesIncludeTax: boot.settings.pricesIncludeTax,
      payments,
      cashReceived,
      change: cashReceived == null ? 0 : (toCents(cashReceived) + toCents(credit) - toCents(totals.total)) / 100,
      ...(credit > 0 && { credit }),
      ...order?.receipt,
    },
  };
}
