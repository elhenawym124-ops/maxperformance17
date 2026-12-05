export interface BundlePricingInput {
  monthlyPrice?: number | string | null;
  apps?: Array<{ monthlyPrice?: number | string | null }>;
}

export interface BundleSavingsResult {
  originalPrice: number;
  bundlePrice: number;
  savings: number;
  pct: number;
  showBadge: boolean;
}

export function calculateBundleSavings(bundle: BundlePricingInput): BundleSavingsResult {
  const originalPrice = (bundle.apps || []).reduce((sum, app) => {
    const price = Number(app.monthlyPrice ?? 0);
    return sum + (Number.isFinite(price) ? price : 0);
  }, 0);
  const rawBundlePrice = Number(bundle.monthlyPrice ?? 0);
  const bundlePrice = Number.isFinite(rawBundlePrice) ? rawBundlePrice : 0;
  const savings = originalPrice - bundlePrice;
  const pct = originalPrice > 0 ? Math.round((1 - bundlePrice / originalPrice) * 100) : 0;
  const showBadge = pct > 0 && savings > 0;

  return {
    originalPrice,
    bundlePrice,
    savings,
    pct,
    showBadge,
  };
}

export function calculateBundleSummaryStats(bundles: BundlePricingInput[]): {
  avgSavingsPct: number;
  bestDealPct: number;
} {
  if (bundles.length === 0) {
    return { avgSavingsPct: 0, bestDealPct: 0 };
  }
  const pcts = bundles.map((bundle) => calculateBundleSavings(bundle).pct);
  const avgSavingsPct = Math.round(
    pcts.reduce((sum, pct) => sum + Math.max(0, pct), 0) / bundles.length,
  );
  const bestDealPct = Math.max(0, ...pcts);

  return { avgSavingsPct, bestDealPct };
}
