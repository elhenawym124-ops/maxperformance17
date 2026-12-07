import { apiClient } from "./apiClient";
import type { StorefrontThemeStylePreset } from "../storefront/themes/catalog";

export type ThemeGateReport = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  score: number;
};

export type ThemeReleasePricing = {
  pricingModel: "FREE" | "ONE_TIME";
  monthlyPrice: number;
  currency?: string;
};

export type ThemeReleaseManifest = {
  name?: string | null;
  description?: string | null;
  galleryImages?: string[];
  presets?: StorefrontThemeStylePreset[];
  highlights?: string[];
  showcaseUrls?: string[];
  category?: string | null;
  pricing?: ThemeReleasePricing | null;
};

export type ThemeReleaseRecord = {
  id: string;
  developerId?: string | null;
  slug: string;
  version: string;
  status: string;
  previewImage?: string | null;
  assetBaseUrl?: string | null;
  changelog?: string | null;
  manifest?: ThemeReleaseManifest | null;
  themeJson?: { name?: string | null; [key: string]: unknown } | null;
  checksum?: string | null;
  gateReport?: ThemeGateReport | null;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
};

export type AdminReleasePreviewPayload = {
  themeId: string;
  version: string;
  status: string;
  previewImage?: string | null;
  assetBaseUrl?: string | null;
  manifest?: ThemeReleaseManifest | null;
  presets?: StorefrontThemeStylePreset[];
  theme: Record<string, unknown> & {
    name?: string;
    description?: string;
    direction?: string;
    customCss?: string;
    tokens?: {
      colors?: Record<string, string>;
      typography?: Record<string, string>;
      shape?: Record<string, string>;
    };
    pages?: Record<string, { sections?: unknown[] }>;
  };
};

export type ThemeDeveloperSpec = {
  requiredRootKeys: string[];
  requiredPages: string[];
  requiredColors: string[];
  requiredTypography: string[];
  requiredShape: string[];
  sectionTypes: string[];
  maxSectionsPerPage: number;
  warnJsonBytes: number;
  errorJsonBytes: number;
  blockedHosts: string[];
  brandTokens: string[];
  maxPresets?: number;
  maxGalleryImages?: number;
  maxHighlights?: number;
  maxShowcaseUrls?: number;
  maxCustomCssBytes?: number;
  maxImageUploadBytes?: number;
  supportedImageMimeTypes?: string[];
  minPaidThemePrice?: number;
  maxPaidThemePrice?: number;
  currency?: string;
};

export type UploadedThemeImage = {
  url: string;
  webp?: Record<number, string>;
  width: number;
  height: number;
  bytes: number;
};

export type ThemeDeveloperAuthResult = {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    companyId: string | null;
    company: null;
  };
  profile: ThemeDeveloperProfile | null;
  token: string;
  refreshToken: string;
};

export type ThemeReleaseVersion = {
  id: string;
  slug: string;
  version: string;
  changelog?: string | null;
  previewImage?: string | null;
  checksum?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
};

export type ThemeDeveloperProfile = {
  id: string;
  userId: string;
  slug: string;
  displayName: string;
  bio: string;
  website: string;
  supportEmail: string;
  status: string;
};

export type ThemeDeveloperCliTokenRecord = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
};

export type ThemeReviewReply = {
  body: string;
  developerName: string;
  repliedAt?: string | null;
  updatedAt?: string | null;
};

export type ThemeReview = {
  id: string;
  companyName?: string;
  rating: number;
  title?: string;
  body?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  reply?: ThemeReviewReply | null;
};

export type ThemeDeveloperReviewItem = ThemeReview & {
  slug: string;
  themeName: string;
};

export type ThemeSupportTicketStatus = "OPEN" | "REPLIED" | "CLOSED";

export type ThemeSupportTicket = {
  id: string;
  slug: string;
  requesterName: string;
  requesterEmail: string;
  storeName: string;
  subject: string;
  message: string;
  status: ThemeSupportTicketStatus;
  replyBody: string;
  repliedAt: string | null;
  createdAt: string | null;
};

export type ThemeDeveloperPayoutMethod = "BANK_TRANSFER" | "INSTAPAY" | "VODAFONE_CASH";

export type ThemeDeveloperPayoutSettings = {
  method: ThemeDeveloperPayoutMethod;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  taxId: string;
  notes: string;
  configured: boolean;
  updatedAt: string | null;
};

export type ThemeDeveloperAnalyticsSummary = {
  totalThemes: number;
  publishedThemes: number;
  totalReleases: number;
  publishedReleases: number;
  inReviewReleases: number;
  draftReleases: number;
  rejectedReleases: number;
  totalInstalls: number;
  activeInstalls: number;
  totalPurchases: number;
  grossRevenue: number;
  platformFee: number;
  netEarnings: number;
  availableBalance: number;
  pendingHoldBalance: number;
  pendingPayoutBalance?: number;
  totalPaidOut: number;
  platformFeeRate: number;
  holdDays: number;
  minPayoutAmount?: number;
  averageRating: number;
  totalReviews: number;
  currency: string;
};

export type ThemeDeveloperThemeMetric = {
  slug: string;
  name: string;
  latestVersion: string;
  latestStatus: string;
  publishedVersion: string | null;
  pricingModel: "FREE" | "ONE_TIME";
  price: number;
  currency: string;
  rating: number;
  reviewCount: number;
  installations: number;
  activeInstallations: number;
  purchases: number;
  grossRevenue: number;
  netEarnings: number;
  presetsCount: number;
  previewImage: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
};

export type ThemeDeveloperLedgerItem = {
  id: string;
  themeSlug: string;
  themeName: string;
  type: string;
  grossAmount: number;
  platformFee: number;
  netAmount: number;
  currency: string;
  payoutStatus: "AVAILABLE" | "HOLD";
  createdAt: string;
};

export type ThemeDeveloperPayoutRequestStatus = "PENDING" | "APPROVED" | "PAID" | "REJECTED";

export type ThemeDeveloperPayoutRequest = {
  id: string;
  amount: number;
  currency: string;
  method: ThemeDeveloperPayoutMethod;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  status: ThemeDeveloperPayoutRequestStatus;
  notes: string;
  adminNotes: string;
  transferReference: string;
  requestedAt: string | null;
  processedAt: string | null;
};

export type AdminPayoutRequestItem = ThemeDeveloperPayoutRequest & {
  developerUserId: string;
  developerSlug: string;
  developerName: string;
  developerSupportEmail?: string;
};

export type PublicDeveloperPortfolio = {
  developer: {
    slug: string;
    displayName: string;
    bio: string;
    website: string;
    supportEmail: string;
    joinedAt?: string | null;
  };
  stats: {
    themesCount: number;
    totalInstalls: number;
    totalReviews: number;
    averageRating: number;
  };
  themes: Array<Record<string, unknown>>;
};

export type ThemeDeveloperAnalyticsReport = {
  profile: ThemeDeveloperProfile | null;
  summary: ThemeDeveloperAnalyticsSummary;
  themes: ThemeDeveloperThemeMetric[];
  recentLedger: ThemeDeveloperLedgerItem[];
  payoutSettings: ThemeDeveloperPayoutSettings;
  payoutRequests?: ThemeDeveloperPayoutRequest[];
};

export type ThemeDeveloperPayoutsPayload = {
  summary: ThemeDeveloperAnalyticsSummary;
  ledger: ThemeDeveloperLedgerItem[];
  payoutSettings: ThemeDeveloperPayoutSettings;
  payoutRequests?: ThemeDeveloperPayoutRequest[];
};

export const themeMarketplaceService = {
  // Public
  listPublishedVersions: async (slug: string): Promise<ThemeReleaseVersion[]> => {
    const response = await apiClient.get(`/public/themes/${encodeURIComponent(slug)}/releases`);
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  listThemeReviews: async (slug: string): Promise<ThemeReview[]> => {
    const response = await apiClient.get(`/public/themes/${encodeURIComponent(slug)}/reviews`);
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  createThemeReview: async (
    themeId: string,
    payload: { rating: number; title?: string; body?: string },
  ): Promise<{ review: ThemeReview; rating: number; reviewCount: number; reviews: ThemeReview[] }> => {
    const response = await apiClient.post(
      `/marketplace/themes/${encodeURIComponent(themeId)}/reviews`,
      payload,
    );
    return response?.data?.data;
  },

  createPreviewToken: async (releaseId: string): Promise<{ token: string; expiresIn: number }> => {
    const response = await apiClient.post(
      `/super-admin/theme-marketplace/releases/${releaseId}/preview-token`,
    );
    return response?.data?.data;
  },

  createDeveloperPreviewToken: async (releaseId: string): Promise<{ token: string; expiresIn: number }> => {
    const response = await apiClient.post(
      `/theme-developer/releases/${releaseId}/preview-token`,
    );
    return response?.data?.data;
  },

  // Admin
  listDevelopers: async (): Promise<ThemeDeveloperProfile[]> => {
    const response = await apiClient.get("/super-admin/theme-marketplace/developers");
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  approveDeveloper: async (userId: string): Promise<ThemeDeveloperProfile> => {
    const response = await apiClient.post(
      `/super-admin/theme-marketplace/developers/${encodeURIComponent(userId)}/approve`,
    );
    return response?.data?.data;
  },

  rejectDeveloper: async (userId: string): Promise<ThemeDeveloperProfile> => {
    const response = await apiClient.post(
      `/super-admin/theme-marketplace/developers/${encodeURIComponent(userId)}/reject`,
    );
    return response?.data?.data;
  },

  listReleases: async (params?: { slug?: string; status?: string; limit?: number }): Promise<ThemeReleaseRecord[]> => {
    const response = await apiClient.get("/super-admin/theme-marketplace/releases", { params });
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  getAdminReleasePreview: async (releaseId: string): Promise<AdminReleasePreviewPayload | null> => {
    const response = await apiClient.get(
      `/super-admin/theme-marketplace/releases/${encodeURIComponent(releaseId)}/preview`,
    );
    return response?.data?.data ?? null;
  },

  createRelease: async (payload: unknown): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post("/super-admin/theme-marketplace/releases", payload);
    return response?.data?.data;
  },

  publishRelease: async (
    releaseId: string,
    pricingOverride?: ThemeReleasePricing | null,
  ): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(
      `/super-admin/theme-marketplace/releases/${releaseId}/publish`,
      pricingOverride ? { pricingOverride } : undefined,
    );
    return response?.data?.data;
  },

  yankAdminRelease: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/super-admin/theme-marketplace/releases/${releaseId}/yank`);
    return response?.data?.data;
  },

  listAdminPayoutRequests: async (status?: string): Promise<AdminPayoutRequestItem[]> => {
    const response = await apiClient.get("/super-admin/theme-marketplace/payout-requests", {
      params: status ? { status } : undefined,
    });
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  updateAdminPayoutRequest: async (
    developerUserId: string,
    requestId: string,
    payload: {
      status: "APPROVED" | "PAID" | "REJECTED";
      transferReference?: string;
      adminNotes?: string;
    },
  ): Promise<ThemeDeveloperPayoutRequest> => {
    const response = await apiClient.post(
      `/super-admin/theme-marketplace/payout-requests/${encodeURIComponent(developerUserId)}/${encodeURIComponent(requestId)}`,
      payload,
    );
    return response?.data?.data;
  },

  getPublicDeveloperPortfolio: async (slug: string): Promise<PublicDeveloperPortfolio | null> => {
    const response = await apiClient.get(`/public/themes/developers/${encodeURIComponent(slug)}`);
    return response?.data?.data ?? null;
  },

  approveRelease: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/super-admin/theme-marketplace/releases/${releaseId}/approve`);
    return response?.data?.data;
  },

  rejectRelease: async (releaseId: string, notes?: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/super-admin/theme-marketplace/releases/${releaseId}/reject`, { notes });
    return response?.data?.data;
  },

  requestChanges: async (releaseId: string, notes?: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/super-admin/theme-marketplace/releases/${releaseId}/request-changes`, { notes });
    return response?.data?.data;
  },

  // Developer Auth & Public Spec
  registerDeveloperAccount: async (payload: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    displayName?: string;
    slug?: string;
    supportEmail?: string;
    website?: string;
    bio?: string;
  }): Promise<ThemeDeveloperAuthResult> => {
    const response = await apiClient.post<{ data: ThemeDeveloperAuthResult }>(
      "/theme-developer/auth/register",
      payload,
    );
    return response?.data?.data;
  },

  loginDeveloperAccount: async (payload: {
    email: string;
    password: string;
  }): Promise<ThemeDeveloperAuthResult> => {
    const response = await apiClient.post<{ data: ThemeDeveloperAuthResult }>(
      "/theme-developer/auth/login",
      payload,
    );
    return response?.data?.data;
  },

  getDeveloperSpec: async (): Promise<ThemeDeveloperSpec> => {
    const response = await apiClient.get<{ data: ThemeDeveloperSpec }>(
      "/public/themes/developer-spec",
    );
    return response?.data?.data;
  },

  // Developer
  getDeveloperProfile: async (): Promise<ThemeDeveloperProfile | null> => {
    const response = await apiClient.get("/theme-developer/profile");
    return response?.data?.data ?? null;
  },

  saveDeveloperProfile: async (payload: Partial<ThemeDeveloperProfile>): Promise<ThemeDeveloperProfile> => {
    const response = await apiClient.put("/theme-developer/profile", payload);
    return response?.data?.data;
  },

  listDeveloperReleases: async (): Promise<ThemeReleaseRecord[]> => {
    const response = await apiClient.get("/theme-developer/releases");
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  createDeveloperRelease: async (payload: unknown): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post("/theme-developer/releases", payload);
    return response?.data?.data;
  },

  uploadDeveloperImage: async (file: File): Promise<UploadedThemeImage> => {
    const formData = new FormData();
    formData.append("file", file);
    const response = await apiClient.post<{ data: UploadedThemeImage }>(
      "/theme-developer/uploads/image",
      formData,
    );
    return response?.data?.data;
  },

  submitForReview: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/theme-developer/releases/${releaseId}/submit`);
    return response?.data?.data;
  },

  withdrawDeveloperRelease: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/theme-developer/releases/${releaseId}/withdraw`);
    return response?.data?.data;
  },

  yankDeveloperRelease: async (releaseId: string): Promise<ThemeReleaseRecord> => {
    const response = await apiClient.post(`/theme-developer/releases/${releaseId}/yank`);
    return response?.data?.data;
  },

  deleteDeveloperDraft: async (releaseId: string): Promise<{ id: string; deleted: boolean }> => {
    const response = await apiClient.delete(`/theme-developer/releases/${releaseId}`);
    return response?.data?.data;
  },

  listDeveloperReviews: async (): Promise<ThemeDeveloperReviewItem[]> => {
    const response = await apiClient.get("/theme-developer/reviews");
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  createSupportTicket: async (
    slug: string,
    payload: {
      requesterName: string;
      requesterEmail: string;
      storeName?: string;
      subject: string;
      message: string;
    },
  ): Promise<ThemeSupportTicket> => {
    const response = await apiClient.post(
      `/public/themes/${encodeURIComponent(slug)}/support`,
      payload,
    );
    return response?.data?.data;
  },

  listDeveloperSupportTickets: async (): Promise<ThemeSupportTicket[]> => {
    const response = await apiClient.get("/theme-developer/support-tickets");
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  replyDeveloperSupportTicket: async (
    ticketId: string,
    payload: { replyBody?: string; status?: ThemeSupportTicketStatus },
  ): Promise<ThemeSupportTicket> => {
    const response = await apiClient.post(
      `/theme-developer/support-tickets/${encodeURIComponent(ticketId)}/reply`,
      payload,
    );
    return response?.data?.data;
  },

  replyToThemeReview: async (
    slug: string,
    reviewId: string,
    reply: string,
  ): Promise<ThemeReview> => {
    const response = await apiClient.post(
      `/theme-developer/reviews/${encodeURIComponent(slug)}/${encodeURIComponent(reviewId)}/reply`,
      { reply },
    );
    return response?.data?.data;
  },

  getDeveloperAnalytics: async (): Promise<ThemeDeveloperAnalyticsReport> => {
    const response = await apiClient.get("/theme-developer/analytics");
    return response?.data?.data;
  },

  getDeveloperPayouts: async (): Promise<ThemeDeveloperPayoutsPayload> => {
    const response = await apiClient.get("/theme-developer/payouts");
    return response?.data?.data;
  },

  requestDeveloperPayout: async (payload: {
    amount?: number;
    notes?: string;
  }): Promise<ThemeDeveloperPayoutRequest> => {
    const response = await apiClient.post("/theme-developer/payout-requests", payload);
    return response?.data?.data;
  },

  saveDeveloperPayoutSettings: async (payload: {
    method: ThemeDeveloperPayoutMethod;
    accountHolder: string;
    bankName?: string;
    accountNumber: string;
    taxId?: string;
    notes?: string;
  }): Promise<ThemeDeveloperPayoutSettings> => {
    const response = await apiClient.put("/theme-developer/payout-settings", payload);
    return response?.data?.data;
  },

  listDeveloperCliTokens: async (): Promise<ThemeDeveloperCliTokenRecord[]> => {
    const response = await apiClient.get<{ data: ThemeDeveloperCliTokenRecord[] }>(
      "/theme-developer/cli-tokens",
    );
    return Array.isArray(response?.data?.data) ? response.data.data : [];
  },

  createDeveloperCliToken: async (payload: {
    name: string;
    expiresInDays?: number;
  }): Promise<{ token: string; tokenRecord: ThemeDeveloperCliTokenRecord }> => {
    const response = await apiClient.post<{
      data: { token: string; tokenRecord: ThemeDeveloperCliTokenRecord };
    }>("/theme-developer/cli-tokens", payload);
    return response?.data?.data;
  },

  revokeDeveloperCliToken: async (tokenId: string): Promise<{ id: string; revoked: boolean }> => {
    const response = await apiClient.delete<{ data: { id: string; revoked: boolean } }>(
      `/theme-developer/cli-tokens/${encodeURIComponent(tokenId)}`,
    );
    return response?.data?.data;
  },
};
