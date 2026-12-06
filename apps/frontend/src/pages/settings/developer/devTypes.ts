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
  isActive: boolean;
  createdAt: string;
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
