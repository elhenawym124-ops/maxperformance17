/** Shared types for the Developer Hub feature. */

export interface DevCredential {
  id: string;
  name: string;
  keyPrefix: string;
  maskedKey: string;
  credentialType: "API" | "MCP";
  environment?: "LIVE" | "TEST";
  scopes: string[];
  rateLimitPerMin: number;
  isActive: boolean;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DevOAuthApp {
  id: string;
  name: string;
  description: string;
  clientId: string;
  maskedClientSecret: string;
  clientSecretOnce?: string;
  redirectUris: string[];
  scopes: string[];
  webhookUrl?: string | null;
  distributionType?: "PRIVATE" | "PUBLIC" | string;
  reviewStatus?: "PRIVATE" | "IN_REVIEW" | "APPROVED" | "REJECTED" | string;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  pricingModel?: "FREE" | "ONE_TIME" | "MONTHLY" | string;
  price?: number;
  trialDays?: number;
  currency?: string;
  isActive: boolean;
  createdAt: string;
}

export interface DevPublicOAuthApp {
  id: string;
  name: string;
  description: string;
  clientId: string;
  redirectUri: string | null;
  scopes: string[];
  distributionType: string;
  reviewStatus: string;
  reviewedAt: string | null;
  pricingModel?: "FREE" | "ONE_TIME" | "MONTHLY" | string;
  price?: number;
  trialDays?: number;
  currency?: string;
}

export interface DevOAuthAppEarningsSummary {
  grossRevenue: number;
  platformFee: number;
  netEarnings: number;
  pendingHoldBalance: number;
  pendingPayoutBalance: number;
  totalPaidOut: number;
  availableBalance: number;
  minPayoutAmount: number;
  platformFeeRate: number;
  holdDays: number;
  currency: string;
  totalCharges: number;
}

export interface DevOAuthAppChargeRow {
  id: string;
  appId: string;
  appName?: string;
  clientId: string;
  merchantCompanyId: string;
  chargeType: string;
  grossAmount: number;
  platformFee: number;
  developerNetAmount: number;
  currency: string;
  status: string;
  payoutStatus: string;
  createdAt: string;
}

export interface DevOAuthPayoutRequestRow {
  id: string;
  amount: number;
  currency: string;
  method: string;
  accountHolder: string;
  accountNumber: string;
  status: string;
  adminNotes: string;
  transferReference: string;
  requestedAt: string;
  processedAt: string | null;
}

export interface DevOAuthInstallation {
  id: string;
  clientId: string;
  appName: string;
  description: string;
  scopes: string[];
  expiresAt: string;
  createdAt: string;
}

export interface PartnerEcosystemOverview {
  merchantApi: { credentialsCount: number; liveKeys: number; testKeys: number; portalPath: string };
  agentPartner: { registered: boolean; status: string | null; revenueSharePct: number; portalPath: string };
  themeDeveloper: { registered: boolean; status: string | null; studioName: string | null; slug: string | null; portalPath: string };
}

export interface DevScopeDef {
  key: string;
  group: string;
  label_ar: string;
  label_en: string;
}

export interface DevCredentialAuditLog {
  id: string;
  credentialId: string | null;
  companyId: string;
  actorUserId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: "CREATED" | "UPDATED" | "ENABLED" | "DISABLED" | "ROTATED" | "DELETED" | string;
  keyName: string | null;
  keyPrefix: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface DevUsageSummary {
  windowDays: number;
  retentionDays?: number;
  aggregatedInDb?: boolean;
  totals: { requests: number; ok: number; errors: number };
  daily: Array<{ date: string; count: number }>;
  byCredential: Array<{
    credentialId: string;
    count: number;
    name: string;
    maskedKey: string | null;
    credentialType: "API" | "MCP" | null;
  }>;
  topEndpoints: Array<{ label: string; count: number }>;
}

export interface DevMetafield {
  id: string;
  companyId: string;
  ownerType: "PRODUCT" | "ORDER" | "CUSTOMER";
  ownerId: string;
  namespace: string;
  key: string;
  type:
    | "single_line_text_field"
    | "multi_line_text_field"
    | "number_integer"
    | "number_decimal"
    | "boolean"
    | "json"
    | string;
  value: string;
  parsedValue?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface DevMetafieldOwnerOption {
  id: string;
  label: string;
  subtitle?: string;
}

export const formatDateTime = (value: string | null, lang: string | undefined): string => {
  if (!value) return "…";
  try {
    return new Date(value).toLocaleString(lang === "en" ? "en-GB" : "ar-EG", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return value;
  }
};

export const formatNumber = (value: number | string | null | undefined): string => {
  const numeric = typeof value === "string" ? Number(value) : (value ?? 0);
  if (Number.isNaN(numeric)) return String(value);
  return numeric.toLocaleString("en-US");
};
