export interface CompanySummary {
  id: string;
  name: string;
  slug: string | null;
}

export interface DeveloperHubOverview {
  merchantCredentials: {
    total: number;
    activeApi: number;
    activeMcp: number;
    sandbox: number;
    disabled: number;
  };
  userApiKeys: {
    total: number;
    active: number;
  };
  oauthApps: {
    total: number;
    active: number;
    inReview?: number;
    installationsTotal: number;
    installationsActive: number;
    installationsPkce: number;
  };
  webhooks: {
    total: number;
    active: number;
    autoDisabled: number;
    failing: number;
    logs24h: number;
    logsFailed24h: number;
    pendingRetries: number;
  };
  apiUsage24h: {
    totalRequests: number;
    errorRequests: number;
    avgDurationMs: number;
  };
  metafields: {
    total: number;
    PRODUCT: number;
    ORDER: number;
    CUSTOMER: number;
  };
  ecosystem: {
    agentPartnersPending: number;
    agentPartnersActive: number;
    themeDevelopersPending: number;
    themeDevelopersActive: number;
    themePayoutsPending: number;
    appPayoutsPending?: number;
    sandboxStoresActive?: number;
  };
  companies: CompanySummary[];
}

export interface MerchantCredentialRow {
  id: string;
  companyId: string;
  companyName: string;
  companySlug: string | null;
  name: string;
  keyPrefix: string;
  maskedKey: string;
  credentialType: 'API' | 'MCP';
  environment: 'LIVE' | 'TEST' | string;
  scopes: string[];
  rateLimitPerMin: number;
  isActive: boolean;
  status: 'ACTIVE' | 'DISABLED' | 'EXPIRED' | string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  usageCount: number;
  createdAt: string;
}

export interface UserApiKeyRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string | null;
  companyId: string;
  companyName: string;
  name: string;
  keyPrefix: string;
  maskedKey: string;
  permissionMode: string;
  scopes: string[];
  rateLimitPerMin: number;
  allowedIps: string[];
  isActive: boolean;
  status: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  requestCount: number;
  createdAt: string;
}

export interface OAuthAppRow {
  id: string;
  name: string;
  description: string;
  clientId: string;
  maskedSecret: string;
  ownerCompanyId: string | null;
  ownerCompanyName: string;
  redirectUris: string[];
  scopes: string[];
  webhookUrl: string | null;
  distributionType?: 'PRIVATE' | 'PUBLIC' | string;
  reviewStatus?: 'PRIVATE' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | string;
  reviewNotes?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  pricingModel?: 'FREE' | 'ONE_TIME' | 'MONTHLY' | string;
  price?: number;
  trialDays?: number;
  currency?: string;
  isActive: boolean;
  installationsTotal: number;
  installationsActive: number;
  installationsPkce: number;
  createdAt: string;
  updatedAt: string;
}

export interface OAuthInstallationRow {
  id: string;
  companyId: string;
  companyName: string;
  installedByUserId: string | null;
  scopes: string[];
  usedPkce: boolean;
  maskedToken: string;
  expiresAt: string;
  revokedAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface WebhookConfigRow {
  id: string;
  companyId: string;
  companyName: string;
  companySlug: string | null;
  name: string;
  url: string;
  hasSecret: boolean;
  isActive: boolean;
  events: string[];
  includeFields: string | null;
  hasFilters: boolean;
  consecutiveFailures: number;
  autoDisabledReason: string | null;
  lastTriggeredAt: string | null;
  lastStatusCode: number | null;
  lastError: string | null;
  failureCount: number;
  successCount: number;
  createdAt: string;
}

export interface WebhookLogRow {
  id: string;
  webhookId: string;
  webhookName: string;
  webhookUrl: string | null;
  companyId: string;
  companyName: string;
  event: string;
  orderId: string | null;
  orderNumber: string | null;
  responseStatus: number | null;
  durationMs: number | null;
  isSuccess: boolean;
  attemptCount: number;
  nextRetryAt: string | null;
  status: string;
  error: string | null;
  createdAt: string;
}

export interface ApiUsageRow {
  id: string;
  credentialId: string;
  credentialName: string;
  maskedKey: string | null;
  environment: string;
  companyId: string;
  companyName: string;
  source: string;
  method: string | null;
  path: string | null;
  tool: string | null;
  statusCode: number | null;
  durationMs: number | null;
  ip: string | null;
  createdAt: string;
}

export interface CredentialAuditRow {
  id: string;
  credentialId: string | null;
  companyId: string;
  companyName: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  keyName: string | null;
  maskedKey: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface MetafieldRow {
  id: string;
  companyId: string;
  companyName: string;
  ownerType: "PRODUCT" | "ORDER" | "CUSTOMER" | string;
  ownerId: string;
  namespace: string;
  key: string;
  type: string;
  valuePreview: string;
  valueLength: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMerchantCredentialInput {
  companyId: string;
  name: string;
  credentialType: "API" | "MCP";
  environment: "LIVE" | "TEST";
  rateLimitPerMin: number;
  expiresInDays?: number;
}

export interface AdminAppPayoutRow {
  id: string;
  developerCompanyId: string;
  developerUserId: string | null;
  amount: number;
  currency: string;
  method: string;
  accountHolder: string;
  accountNumber: string;
  status: "PENDING" | "APPROVED" | "PAID" | "REJECTED" | string;
  adminNotes: string;
  transferReference: string;
  requestedAt: string;
  processedAt: string | null;
}
