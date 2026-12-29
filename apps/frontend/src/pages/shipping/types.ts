export interface ShippingCompany {
  id: string;
  companyId?: string;
  name: string;
  slug?: string;
  phone?: string;
  email?: string;
  website?: string;
  apiUrl?: string;
  providerKey?: string;
  integrationMode?: string;
  linkedCompanyId?: string;
  settings?: string | null;
  isActive: boolean;
  createdAt: string;
  hasApiCredentials?: boolean;
  hasWebhookKey?: boolean;
  accountRole?: "primary" | "extra";
  isDefaultAccount?: boolean;
}

export interface MultiAccountProviderConfig {
  title: string;
  slug: string;
  addTitle: string;
}

export const MULTI_ACCOUNT_PROVIDERS: Record<string, MultiAccountProviderConfig> = {
  TURBO: { title: "Turbo", slug: "turbo", addTitle: "إضافة حساب تربو" },
  BOSTA: { title: "بوستا (Bosta)", slug: "bosta", addTitle: "إضافة حساب بوستا" },
};

export interface ShippingCompanyFormData {
  name: string;
  slug: string;
  phone: string;
  email: string;
  website: string;
  apiKey: string;
  apiUrl: string;
  providerKey: string;
  integrationMode: string;
  linkedCompanyId?: string;
  routingPriority?: string | number;
  coverageGovernorates?: string;
  maxCodAmount?: string | number;
  dailyLimit?: string | number;
  autoCreateShipments: boolean;
  aiAreaResolverEnabled?: boolean;
  aiAreaResolverOnCreate?: boolean;
  shipmentCreateTrigger?: string;
  logoUrl?: string;
  isActive: boolean;
  username: string;
  password: string;
  apiName?: string;
  apiPassword?: string;
  customerId: string;
  defaultNotes: string;
  pickupAddress: string;
  mainClientCode: string;
  senderNumber: string;
  companyId?: string;
  webhookApiKeyName?: string;
  webhookApiKeyValue?: string;
  megaSenderName?: string;
  megaSenderPhone?: string;
  megaSenderAddress?: string;
  megaSenderSector?: string;
  megaSectorKeyword?: string;
  megaServiceType?: string;
  megaAllowOpen?: boolean;
  megaAllowPartial?: boolean;
  megaPod?: boolean;
  megaPaidOnline?: boolean;
  hasWebhookKey?: boolean;
}

export interface TestedProfile {
  customerId?: number | string;
  customerName?: string;
  address?: string;
}

export const parseSettings = (value?: string | null): Record<string, any> => {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

export const BUILTIN_SHIPPING_PROVIDER_KEYS = new Set([
  'TURBO',
  'BOSTA',
  'QP_EXPRESS',
  'HASHTAG',
  'MEGA',
  'LG_EXPRESS',
  'BOSTA_DEMO',
  'MYLERZ_DEMO',
  'ARAMEX_DEMO',
]);

export const BUILTIN_SHIPPING_SLUGS = new Set([
  'turbo',
  'bosta',
  'qp-express',
  'qp_express',
  'hashtag',
  'hashtag-express',
  'mega',
  'lg-express',
]);

export const isBuiltInShippingCompany = (
  company?: { providerKey?: string | null; slug?: string | null } | null
): boolean => {
  if (!company) return false;
  const key = String(company.providerKey || '').trim().toUpperCase();
  const slug = String(company.slug || '').trim().toLowerCase();
  return BUILTIN_SHIPPING_PROVIDER_KEYS.has(key) || BUILTIN_SHIPPING_SLUGS.has(slug);
};
