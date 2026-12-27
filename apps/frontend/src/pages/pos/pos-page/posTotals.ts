/** Same arithmetic as the server (services/pos/posMoney.js), in piasters. */
export interface PosTaxSettings {
  taxRate: number;
  pricesIncludeTax: boolean;
}

export function posTotals(
  rawSubtotal: number,
  discount: number,
  { taxRate, pricesIncludeTax }: PosTaxSettings,
) {
  const gross = Math.round(rawSubtotal * 100);
  const net = gross - Math.min(Math.max(Math.round(discount * 100), 0), gross);
  const tax = pricesIncludeTax
    ? Math.round((net * taxRate) / (100 + taxRate))
    : Math.round((net * taxRate) / 100);
  return {
    subtotal: net / 100,
    tax: tax / 100,
    total: (pricesIncludeTax ? net : net + tax) / 100,
  };
}
