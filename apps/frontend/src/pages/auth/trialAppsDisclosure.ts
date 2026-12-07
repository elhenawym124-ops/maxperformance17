export interface BusinessSpecialty {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  appSlugs?: string[];
  autoInstallOnSignup?: boolean;
}

export interface MarketplaceAppSummary {
  slug: string;
  name?: string | null;
  monthlyPrice?: number | string | null;
  pricingModel?: string | null;
}

export interface TrialDisclosureApp {
  slug: string;
  name: string;
  monthlyPrice: number;
  pricingModel: string;
  isPayPerUse: boolean;
  priceKnown: boolean;
}

export interface TrialDisclosureSummary {
  shouldDisclose: boolean;
  requiresConsent: boolean;
  apps: TrialDisclosureApp[];
  appCount: number;
  monthlyTotal: number;
  pricesAvailable: boolean;
}

export const extractMarketplaceApps = (payload: unknown): MarketplaceAppSummary[] => {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.data)) {
    return record.data as MarketplaceAppSummary[];
  }
  if (record.data && typeof record.data === "object") {
    const nested = record.data as Record<string, unknown>;
    if (Array.isArray(nested.apps)) return nested.apps as MarketplaceAppSummary[];
    if (Array.isArray(nested.items)) return nested.items as MarketplaceAppSummary[];
  }
  if (Array.isArray(record.apps)) {
    return record.apps as MarketplaceAppSummary[];
  }
  return [];
};

export const formatTrialAmount = (amount: number): string =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
    Number.isFinite(amount) ? amount : 0,
  );

export const buildTrialDisclosure = (
  specialty: BusinessSpecialty | null | undefined,
  marketplaceApps: MarketplaceAppSummary[],
  options?: {
    landingBundle?: string;
    marketplaceFailed?: boolean;
  },
): TrialDisclosureSummary => {
  const pricesAvailable = !options?.marketplaceFailed && marketplaceApps.length > 0;

  if (options?.landingBundle?.trim()) {
    return {
      shouldDisclose: false,
      requiresConsent: false,
      apps: [],
      appCount: 0,
      monthlyTotal: 0,
      pricesAvailable,
    };
  }

  if (!specialty || specialty.autoInstallOnSignup === false) {
    return {
      shouldDisclose: false,
      requiresConsent: false,
      apps: [],
      appCount: 0,
      monthlyTotal: 0,
      pricesAvailable,
    };
  }

  const rawSlugs = Array.isArray(specialty.appSlugs) ? specialty.appSlugs : [];
  const slugs = Array.from(
    new Set(
      rawSlugs
        .filter((slug): slug is string => typeof slug === "string")
        .map((slug) => slug.trim())
        .filter(Boolean),
    ),
  );

  if (slugs.length === 0) {
    return {
      shouldDisclose: false,
      requiresConsent: false,
      apps: [],
      appCount: 0,
      monthlyTotal: 0,
      pricesAvailable,
    };
  }

  const appsBySlug = new Map<string, MarketplaceAppSummary>();
  for (const app of marketplaceApps) {
    if (app && typeof app.slug === "string" && app.slug.trim()) {
      appsBySlug.set(app.slug.trim(), app);
    }
  }

  const apps: TrialDisclosureApp[] = slugs.map((slug) => {
    const matched = appsBySlug.get(slug);
    const parsedPrice =
      matched && matched.monthlyPrice !== null && matched.monthlyPrice !== undefined && matched.monthlyPrice !== ""
        ? Number(matched.monthlyPrice)
        : NaN;
    const priceKnown = Boolean(matched) && Number.isFinite(parsedPrice);
    const pricingModel = String(matched?.pricingModel || "");

    return {
      slug,
      name: matched?.name?.trim() || slug,
      monthlyPrice: priceKnown ? parsedPrice : 0,
      pricingModel,
      isPayPerUse: pricingModel.toUpperCase() === "PAY_PER_USE",
      priceKnown,
    };
  });

  const monthlyTotal = apps.reduce((sum, item) => sum + item.monthlyPrice, 0);

  return {
    shouldDisclose: true,
    requiresConsent: true,
    apps,
    appCount: apps.length,
    monthlyTotal,
    pricesAvailable,
  };
};
