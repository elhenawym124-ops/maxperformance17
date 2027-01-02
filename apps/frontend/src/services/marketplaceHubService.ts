import { apiClient } from './apiClient';

export type MarketplacePlatform =
  | 'amazon'
  | 'noon'
  | 'jumia'
  | 'trendyol'
  | 'shopify'
  | 'zid'
  | 'woocommerce'
  | 'shein';
export type CountryCode = 'EGY' | 'KSA' | 'UAE';
export type ConnectionStatus = 'CONNECTED' | 'CONFIGURED' | 'ERROR' | 'PENDING_OAUTH';

export interface CountryMeta {
  code: CountryCode;
  nameAr: string;
  nameEn: string;
  currency: string;
  vatRate: number;
  amazonDomain: string;
  noonSlug: string;
  jumiaDomain: string | null;
}

export interface CategoryMeta {
  id: string;
  nameEn: string;
  nameAr: string;
  rate: number;
  types?: string[];
  subs?: string[];
}

export interface MarketplaceHubMetadata {
  countries: CountryMeta[];
  amazonCategories: CategoryMeta[];
  noonFamilies: CategoryMeta[];
  jumiaFamilies: CategoryMeta[];
  trendyolCategories: CategoryMeta[];
  trendyolProviders: string[];
}

export interface CalculateProfitPayload {
  platform: MarketplacePlatform;
  country: CountryCode;
  productCost: number;
  overheadCost?: number;
  storageMonths?: number;
  costGroupItems?: CostGroupItem[];
  profitMarginPct: number;
  shipmentType?: 'EASY_SHIP' | 'SELLER_FLEX' | 'FBA';
  category?: string;
  weightGrams?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  fulfillmentType?: 'FBN' | 'FBP';
  packageType?: 'STANDARD' | 'OVERSIZE';
  productFamily?: string;
  productType?: string;
  weightKg?: number;
  productSize?: 'SMALL' | 'MEDIUM' | 'LARGE';
  warehouseType?: 'YOUR_WAREHOUSE' | 'JUMIA_EXPRESS';
  shippingProvider?: string;
  mainCategory?: string;
  subCategory?: string;
  isNewSeller?: boolean;
}

export interface ProfitCalculationResult {
  platform: MarketplacePlatform;
  country: CountryCode;
  currency: string;
  tierType: string;
  billableWeightKg: number;
  productCost: number;
  profitMarginPct: number;
  roiPct: number;
  basePrice: number;
  netProfit: number;
  finalSellingPrice: number;
  finalPriceExVat: number;
  commissionRatePct: number;
  feesBreakdown: {
    shippingFee: number;
    commissionFee: number;
    vatAmount: number;
    vatOnFees?: number;
    storageFee?: number;
    costGroupPctFee?: number;
    totalFees: number;
  };
  vatBreakdown: {
    vatRatePct: number;
    vatOnProduct: number;
    vatOnShippingAndReferral: number;
  };
}

export interface OpportunityCategory {
  id: string;
  nameEn: string;
  nameAr: string;
  country: CountryCode;
  currency: string;
  amazonUrl: string;
  noonUrl: string;
  jumiaUrl: string | null;
}

export interface WalletSummary {
  wallet: {
    id: string;
    balance: number;
    monthlyAllowance: number;
    planTier: string;
  };
  toolCosts: Record<string, number>;
  plans: Array<{
    id: string;
    name: string;
    priceUsd: number;
    credits: number;
    popular?: boolean;
    unlimitedTools: string[];
  }>;
  transactions: Array<{
    id: string;
    tool: string;
    creditsDelta: number;
    balanceAfter: number;
    description?: string;
    createdAt: string;
  }>;
}

export interface StudioDraft {
  id: string;
  workflow: string;
  title: string;
  status: string;
  updatedAt: string;
}

export interface VendorItem {
  id: string;
  country: CountryCode;
  category: string;
  name: string;
  city: string;
  notes: string;
  verified: boolean;
}

export interface ChannelConnection {
  id: string;
  platform: MarketplacePlatform;
  country: CountryCode;
  storeName: string | null;
  status: ConnectionStatus;
  authMode: string;
  updatedAt: string;
  accountName?: string | null;
  message?: string | null;
}

export interface AmazonOAuthInfo {
  ready: boolean;
  reason?: string;
  sellerSignupUrl?: string;
  developerRegisterUrl?: string;
  oauthUrl?: string;
}

export interface ChannelAnalyticsResponse {
  connected: boolean;
  mode?: 'sandbox' | 'production';
  region?: string;
  marketplaceId?: string;
  country: CountryCode;
  dateRange: string;
  currency?: string;
  truncated?: boolean;
  overview: {
    totalOrders: number;
    totalRevenue: number;
    itemsOrdered: number;
    unshippedCount: number;
    shippedCount: number;
    canceledCount?: number;
    pendingCount?: number;
    averageOrderValue: number;
  } | null;
  sales: Array<{
    orderId: string;
    purchaseDate: string;
    status: string;
    fulfillmentChannel: string;
    salesChannel: string;
    amount: number;
    currency: string;
    itemsCount: number;
  }>;
  productsPerformance: Array<{
    channel: string;
    ordersCount: number;
    units: number;
    revenue: number;
  }>;
  payments: {
    grossSales: number;
    estimatedCommission: number;
    estimatedShipping: number;
    netPayout: number;
  } | null;
}

export interface PriceCompareEntry {
  id: string;
  country: CountryCode;
  platforms: MarketplacePlatform[];
  query: string;
  searchUrls: { amazon: string; noon: string; jumia: string | null };
  analysis: {
    productTitle: string;
    estimatedRange: { min: number; max: number; currency: string };
    recommendedStrategy: string;
    platformNotes: Array<{ platform: string; positioning: string; tip: string }>;
  };
  createdAt: string;
}

export interface CompanyCatalogProduct {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number;
  cost: number | null;
  stock: number;
  weight: number | null;
}

export interface CompareMarketplacesResult {
  country: CountryCode;
  currency: string;
  productCost: number;
  landedCost: number;
  mostCompetitivePlatform: string | null;
  lowestFeePlatform: string | null;
  comparisons: ProfitCalculationResult[];
}

export interface ListingHealthResult {
  audit: {
    score: number;
    grade: string;
    checks: Array<{
      id: string;
      label: string;
      passed: boolean;
      points: number;
      severity: string;
      hint: string;
    }>;
  };
  fixedListing: {
    titleAr: string;
    titleEn: string;
    descriptionAr: string;
    descriptionEn: string;
    bulletPoints: string[];
    seoKeywords: string[];
  } | null;
  creditsUsed: number;
}

export interface StockDistributionPlan {
  warehouses: Array<{ id: string; name: string; location: string | null; type: string }>;
  safetyBuffer: number;
  shareSum: number;
  shares: Record<string, number>;
  activeChannels: string[];
  conflictCount: number;
  items: Array<{
    productId: string;
    sku: string | null;
    name: string;
    warehouseName: string;
    totalQuantity: number;
    reserved: number;
    available: number;
    distributable: number;
    channelAllocations: Record<string, number>;
    allocatedSum: number;
    conflicts: string[];
  }>;
}

export interface CostGroupItem {
  label: string;
  type: 'FIXED' | 'PERCENT';
  value: number;
}

export interface CostGroup {
  id: string;
  name: string;
  items: CostGroupItem[];
}

export interface CurrencyPolicy {
  reportingCurrency: string;
  amountView: 'NATIVE' | 'REPORTING';
  fxSource: string;
  conversionTiming: string;
  freezeHistoricalRates: boolean;
  ratesToEgp: Record<string, number>;
}

export interface ProductCustomField {
  id: string;
  name: string;
  fieldKey: string;
  fieldType: 'TEXT' | 'NUMBER' | 'PERCENT' | 'SELECT';
  scope: 'PRODUCT' | 'VARIANT';
  options: string[];
}

export interface InventorySyncPolicy {
  frequencyMin: number;
  toleranceQty: number;
  zeroAction: 'IGNORE' | 'DISABLE' | 'MARK_OUT_OF_STOCK';
  conflictPolicy: 'MANUAL_REVIEW' | 'AUTO_RESOLVE';
}

export interface StockTicket {
  id: string;
  sku: string;
  productName: string;
  channel: string;
  country?: string | null;
  maxpQty: number;
  channelQty: number;
  diff: number;
  status: 'UNRESOLVED' | 'RESOLVED';
  resolution: string | null;
  pushedQty?: number | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface StockScanChannelResult {
  platform: string;
  country: string;
  scanned: number;
  error: string | null;
}

export interface BulkSkuZipGroup {
  sku: string;
  mainImage: { fileName: string; previewDataUrl: string | null } | null;
  gallery: Array<{ fileName: string; previewDataUrl: string | null }>;
  matchedProduct?: { id: string; name: string } | null;
}

export interface TelegramSource {
  accountId: string;
  title: string;
  username?: string | null;
  updatedAt: string;
}

export interface TelegramSourceAccount {
  id: string;
  label: string;
  phone: string;
  connected: boolean;
}

export interface TelegramSourceState {
  source: TelegramSource | null;
  accounts: TelegramSourceAccount[];
}

export interface TelegramSourceChannel {
  id: string;
  title: string;
  username?: string | null;
  kind: 'channel' | 'group';
}

export interface AmazonTemplate {
  id: string;
  fileName: string;
  country: CountryCode;
  productTypes: string[];
  columnCount: number;
  requiredCount: number;
  uploadedAt: string | null;
}

export interface ChannelListing {
  id: string;
  platform: MarketplacePlatform;
  country: CountryCode;
  status: string;
  productName?: string;
  sku?: string;
  draft?: { category?: string; titleAr?: string; titleEn?: string } | null;
  fileExport?: { at: string; templateId: string } | null;
}

export interface AmazonFileIssue {
  field?: string;
  message: string;
}

export interface AmazonFileResult {
  url: string;
  fileName: string;
  exported: Array<{ listingId: string; sku: string; name: string }>;
  skipped: Array<{ listingId: string; name: string; blockers: AmazonFileIssue[] }>;
  warnings: Array<{ listingId: string; name: string; message: string }>;
}

export const marketplaceHubService = {
  async getMetadata(): Promise<MarketplaceHubMetadata> {
    const res = await apiClient.get<{ data: MarketplaceHubMetadata }>('/marketplace-hub/metadata');
    return res.data.data;
  },

  async calculateProfit(payload: CalculateProfitPayload): Promise<ProfitCalculationResult> {
    const res = await apiClient.post<{ data: ProfitCalculationResult }>('/marketplace-hub/calculate', payload);
    return res.data.data;
  },

  async getOpportunities(country: CountryCode, search = ''): Promise<OpportunityCategory[]> {
    const res = await apiClient.get<{ data: OpportunityCategory[] }>('/marketplace-hub/opportunities', {
      params: { country, search },
    });
    return res.data.data;
  },

  async getWallet(): Promise<WalletSummary> {
    const res = await apiClient.get<{ data: WalletSummary }>('/marketplace-hub/wallet');
    return res.data.data;
  },

  async calculateCustomPlan(usage: { studio: number; alpha: number; leo: number; emma: number; bekam: number }) {
    const res = await apiClient.post<{
      data: {
        totalCredits: number;
        discountPct: number;
        listPriceUsd: number;
        discountedPriceUsd: number;
        billingDays: number;
      };
    }>('/marketplace-hub/wallet/calculate-plan', usage);
    return res.data.data;
  },

  async generateCopy(payload: {
    mode: 'text' | 'image';
    productInfo: string;
    contextLine?: string;
    imageDataUrl?: string;
    language?: 'ar' | 'en';
  }) {
    const res = await apiClient.post<{
      data: {
        copy: { title: string; bulletPoints: string[]; description: string; searchKeywords: string[] };
        wallet: WalletSummary['wallet'];
        modelUsed: string;
      };
    }>('/marketplace-hub/ai/copy', payload, { timeout: 120000 });
    return res.data.data;
  },

  async generateImageBrief(payload: {
    action: 'image_to_image' | 'text_to_image' | 'remove_text' | 'remove_bg' | 'enhance' | 'pack5';
    prompt?: string;
    style?: string;
    removalMode?: 'standard' | 'ai_premium';
    imageDataUrl?: string;
  }) {
    const res = await apiClient.post<{
      data: {
        artDirection: {
          enhancedPrompt: string;
          lightingSetup: string;
          angles: string[];
          complianceChecklist: string[];
        };
        images: string[];
        creditsUsed: number;
        wallet: WalletSummary['wallet'];
        modelUsed: string;
      };
    }>('/marketplace-hub/ai/image', payload, { timeout: 240000 });
    return res.data.data;
  },

  async generatePrefill(payload: { title: string; description: string; marketplaces: MarketplacePlatform[] }) {
    const res = await apiClient.post<{
      data: { payloads: Record<string, unknown>; creditsUsed: number; wallet: WalletSummary['wallet'] };
    }>('/marketplace-hub/ai/prefill', payload, { timeout: 120000 });
    return res.data.data;
  },

  async sellerCopilot(message: string) {
    const res = await apiClient.post<{
      data: { reply: string; wallet: WalletSummary['wallet'] };
    }>('/marketplace-hub/ai/copilot', { message }, { timeout: 120000 });
    return res.data.data;
  },

  async listDrafts(): Promise<StudioDraft[]> {
    const res = await apiClient.get<{ data: StudioDraft[] }>('/marketplace-hub/studio/drafts');
    return res.data.data;
  },

  async saveDraft(payload: {
    workflow: string;
    title: string;
    seoContent?: unknown;
    marketplacePayloads?: unknown;
  }): Promise<StudioDraft> {
    const res = await apiClient.post<{ data: StudioDraft }>('/marketplace-hub/studio/drafts', payload);
    return res.data.data;
  },

  async getVendors(country: CountryCode, category = '', search = '') {
    const res = await apiClient.get<{ data: { categories: string[]; vendors: VendorItem[] } }>('/marketplace-hub/vendors', {
      params: { country, category, search },
    });
    return res.data.data;
  },

  async importCsv(platform: MarketplacePlatform, csvText: string) {
    const res = await apiClient.post<{
      data: {
        platform: string;
        totalRowsParsed: number;
        truncated: boolean;
        headers: string[];
        previewRows: Array<{ rowNumber: number; sku: string; title: string; price: number | null; stock: number | null }>;
      };
    }>('/marketplace-hub/import-csv', { platform, csvText });
    return res.data.data;
  },

  async getConnections(country: CountryCode = 'EGY') {
    const res = await apiClient.get<{ data: { connections: ChannelConnection[]; amazonOAuth: AmazonOAuthInfo } }>(
      '/marketplace-hub/connections',
      { params: { country } },
    );
    return res.data.data;
  },

  async saveConnection(payload: {
    platform: MarketplacePlatform;
    country: CountryCode;
    storeName: string;
    authMode: string;
    credentials: Record<string, string>;
  }): Promise<ChannelConnection> {
    const res = await apiClient.post<{ data: ChannelConnection }>('/marketplace-hub/connections', payload, { _skipErrorToast: true, timeout: 60000 });
    return res.data.data;
  },

  async deleteConnection(platform: MarketplacePlatform, country: CountryCode) {
    const res = await apiClient.delete<{ data: { removed: boolean } }>(
      `/marketplace-hub/connections/${platform}/${country}`,
    );
    return res.data.data;
  },

  async getTelegramSource(): Promise<TelegramSourceState> {
    const res = await apiClient.get<{ data: TelegramSourceState }>('/marketplace-hub/telegram-source', {
      _skipErrorToast: true,
    });
    return res.data.data;
  },

  async getTelegramSourceChannels(accountId: string): Promise<TelegramSourceChannel[]> {
    const res = await apiClient.get<{ data: { channels: TelegramSourceChannel[] } }>(
      '/marketplace-hub/telegram-source/channels',
      { params: { accountId }, _skipErrorToast: true },
    );
    return res.data.data.channels;
  },

  async saveTelegramSource(payload: { accountId: string; chatId: string }): Promise<TelegramSource> {
    const res = await apiClient.put<{ data: TelegramSource }>(
      '/marketplace-hub/telegram-source',
      payload,
      { _skipErrorToast: true },
    );
    return res.data.data;
  },

  async deleteTelegramSource(): Promise<{ removed: boolean }> {
    const res = await apiClient.delete<{ data: { removed: boolean } }>(
      '/marketplace-hub/telegram-source',
      { _skipErrorToast: true },
    );
    return res.data.data;
  },

  async verifyConnection(platform: MarketplacePlatform, country: CountryCode): Promise<ChannelConnection> {
    const res = await apiClient.post<{ data: ChannelConnection }>(
      `/marketplace-hub/connections/${platform}/${country}/verify`,
      undefined,
      { _skipErrorToast: true, timeout: 60000 },
    );
    return res.data.data;
  },

  async testAmazonSandbox(payload: {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    region?: 'na' | 'eu' | 'fe';
  }) {
    const res = await apiClient.post<{
      data: {
        connected: boolean;
        region: string;
        marketplaceId: string;
        tokenExpiresIn: number;
        ordersCount: number;
        sampleOrders: Array<Record<string, unknown>>;
      };
    }>('/marketplace-hub/connections/test-amazon-sandbox', payload, { _skipErrorToast: true });
    return res.data.data;
  },

  async getDashboardAnalytics(params: {
    country: CountryCode;
    dateRange: string;
    region?: 'na' | 'eu';
    mode?: 'sandbox' | 'production';
    credentials?: { apiKey: string; apiSecret: string; refreshToken: string };
  }): Promise<ChannelAnalyticsResponse> {
    const payload = { ...params, mode: params.mode || 'production' };
    if (params.credentials) {
      const res = await apiClient.post<{ data: ChannelAnalyticsResponse }>('/marketplace-hub/dashboard/analytics', payload);
      return res.data.data;
    }
    const res = await apiClient.get<{ data: ChannelAnalyticsResponse }>('/marketplace-hub/dashboard/analytics', {
      params: {
        country: params.country,
        dateRange: params.dateRange,
        region: params.region || 'eu',
        mode: payload.mode,
      },
    });
    return res.data.data;
  },

  async comparePrices(payload: { country: CountryCode; platforms: MarketplacePlatform[]; query: string }) {
    const res = await apiClient.post<{
      data: { entry: PriceCompareEntry; wallet: WalletSummary['wallet']; modelUsed: string };
    }>('/marketplace-hub/price-compare', payload, { timeout: 120000 });
    return res.data.data;
  },

  async getPriceHistory(): Promise<PriceCompareEntry[]> {
    const res = await apiClient.get<{ data: PriceCompareEntry[] }>('/marketplace-hub/price-compare/history');
    return res.data.data;
  },

  async exchangeAmazonOAuth(payload: { code: string; sellingPartnerId?: string; country: CountryCode; state: string }) {
    const res = await apiClient.post<{ data: ChannelConnection }>('/marketplace-hub/connections/amazon-oauth-exchange', payload, { _skipErrorToast: true, timeout: 60000 });
    return res.data.data;
  },

  async getCompanyCatalog(search = ''): Promise<CompanyCatalogProduct[]> {
    const res = await apiClient.get<{ data: CompanyCatalogProduct[] }>('/marketplace-hub/catalog/products', {
      params: { search },
    });
    return res.data.data;
  },

  async pushCsvToCompanyCatalog(rows: Array<{ sku: string; title: string; price: number | null; stock: number | null }>) {
    const res = await apiClient.post<{
      data: {
        created: number;
        updated: number;
        skipped: number;
        skippedRows: Array<{ sku: string; reason: string }>;
        mode: string;
      };
    }>('/marketplace-hub/catalog/push-products', { rows });
    return res.data.data;
  },

  async compareMarketplaces(payload: CalculateProfitPayload & { platforms?: MarketplacePlatform[] }): Promise<CompareMarketplacesResult> {
    const res = await apiClient.post<{ data: CompareMarketplacesResult }>('/marketplace-hub/calculate/compare', payload);
    return res.data.data;
  },

  async assessListingHealth(payload: {
    titleAr: string;
    titleEn: string;
    brand?: string;
    category?: string;
    descriptionAr?: string;
    descriptionEn?: string;
    bulletPoints?: string[];
    imageCount?: number;
    imageAltCoveragePct?: number;
    attributesJson?: string;
    fixWithAi?: boolean;
  }): Promise<ListingHealthResult> {
    const res = await apiClient.post<{ data: ListingHealthResult }>('/marketplace-hub/ai/health-assess', payload, { timeout: 120000 });
    return res.data.data;
  },

  async testStoreConnection(payload: {
    platform: MarketplacePlatform;
    storeUrl?: string;
    apiKey?: string;
    apiSecret?: string;
  }) {
    const res = await apiClient.post<{
      data: { connected: boolean; platform: string; storeTitle: string; currency: string | null };
    }>('/marketplace-hub/connections/test-store', payload);
    return res.data.data;
  },

  async getStockDistribution(): Promise<StockDistributionPlan> {
    const res = await apiClient.get<{ data: StockDistributionPlan }>('/marketplace-hub/inventory/distribution');
    return res.data.data;
  },

  async saveStockDistribution(payload: { safetyBuffer: number; channelShares: Record<string, number> }): Promise<StockDistributionPlan> {
    const res = await apiClient.post<{ data: StockDistributionPlan }>('/marketplace-hub/inventory/distribute', payload);
    return res.data.data;
  },

  async listCostGroups(): Promise<CostGroup[]> {
    const res = await apiClient.get<{ data: CostGroup[] }>('/marketplace-hub/cost-groups');
    return res.data.data;
  },

  async saveCostGroup(payload: { id?: string; name: string; items: CostGroupItem[] }): Promise<CostGroup> {
    const res = await apiClient.post<{ data: CostGroup }>('/marketplace-hub/cost-groups', payload);
    return res.data.data;
  },

  async deleteCostGroup(id: string) {
    const res = await apiClient.delete<{ data: { removed: boolean } }>(`/marketplace-hub/cost-groups/${id}`);
    return res.data.data;
  },

  async getCurrencyPolicy(): Promise<CurrencyPolicy> {
    const res = await apiClient.get<{ data: CurrencyPolicy }>('/marketplace-hub/currency-policy');
    return res.data.data;
  },

  async saveCurrencyPolicy(payload: Partial<CurrencyPolicy>): Promise<CurrencyPolicy> {
    const res = await apiClient.post<{ data: CurrencyPolicy }>('/marketplace-hub/currency-policy', payload);
    return res.data.data;
  },

  async importSkuZip(zipBase64: string) {
    const res = await apiClient.post<{ data: { totalImages: number; skuCount: number; groups: BulkSkuZipGroup[] } }>(
      '/marketplace-hub/import-sku-zip',
      { zipBase64 },
    );
    return res.data.data;
  },

  async listCustomFields(): Promise<ProductCustomField[]> {
    const res = await apiClient.get<{ data: ProductCustomField[] }>('/marketplace-hub/custom-fields');
    return res.data.data;
  },

  async saveCustomField(payload: { name: string; fieldType: ProductCustomField['fieldType']; scope: ProductCustomField['scope']; options?: string[] }): Promise<ProductCustomField> {
    const res = await apiClient.post<{ data: ProductCustomField }>('/marketplace-hub/custom-fields', payload);
    return res.data.data;
  },

  async deleteCustomField(id: string) {
    const res = await apiClient.delete<{ data: { removed: boolean } }>(`/marketplace-hub/custom-fields/${id}`);
    return res.data.data;
  },

  async getInventorySyncPolicy(): Promise<InventorySyncPolicy> {
    const res = await apiClient.get<{ data: InventorySyncPolicy }>('/marketplace-hub/inventory/sync-policy');
    return res.data.data;
  },

  async saveInventorySyncPolicy(payload: Partial<InventorySyncPolicy>): Promise<InventorySyncPolicy> {
    const res = await apiClient.post<{ data: InventorySyncPolicy }>('/marketplace-hub/inventory/sync-policy', payload);
    return res.data.data;
  },

  async listStockTickets(): Promise<StockTicket[]> {
    const res = await apiClient.get<{ data: StockTicket[] }>('/marketplace-hub/inventory/tickets');
    return res.data.data;
  },

  async scanStockDiscrepancies() {
    const res = await apiClient.post<{
      data: {
        scannedCount: number;
        ticketsCreatedOrUpdated: number;
        channels: StockScanChannelResult[];
        tickets: StockTicket[];
      };
    }>('/marketplace-hub/inventory/tickets/scan');
    return res.data.data;
  },

  async resolveStockTicket(id: string): Promise<StockTicket> {
    const res = await apiClient.post<{ data: StockTicket }>(`/marketplace-hub/inventory/tickets/${id}/resolve`);
    return res.data.data;
  },

  async resolveAllStockTickets() {
    const res = await apiClient.post<{
      data: { resolvedCount: number; failed: Array<{ id: string; message: string }>; tickets: StockTicket[] };
    }>('/marketplace-hub/inventory/tickets/resolve-all');
    return res.data.data;
  },

  async uploadProductImages(productId: string, images: File[]) {
    const formData = new FormData();
    images.forEach((image) => formData.append('images', image));
    const res = await apiClient.post<{
      data: { uploadedImages: string[]; totalImages: number; mainImage: string | null };
    }>(`/products/${productId}/images`, formData, { _skipErrorToast: true, timeout: 120000 });
    return res.data.data;
  },

  async listAmazonTemplates(): Promise<AmazonTemplate[]> {
    const res = await apiClient.get<{ data: { templates: AmazonTemplate[] } }>(
      '/marketplace-hub/listings/templates',
      { _skipErrorToast: true },
    );
    return res.data.data.templates;
  },

  async uploadAmazonTemplate(payload: {
    fileName: string;
    contentBase64: string;
    country?: CountryCode;
  }): Promise<AmazonTemplate> {
    const res = await apiClient.post<{ data: AmazonTemplate }>(
      '/marketplace-hub/listings/templates',
      payload,
      { _skipErrorToast: true, timeout: 120000 },
    );
    return res.data.data;
  },

  async listAmazonListings(country: CountryCode): Promise<ChannelListing[]> {
    const res = await apiClient.get<{ data: { listings: ChannelListing[] } }>(
      '/marketplace-hub/listings',
      { params: { platform: 'amazon', country }, _skipErrorToast: true },
    );
    return res.data.data.listings;
  },

  async exportAmazonFile(templateId: string, listingIds: string[]): Promise<AmazonFileResult> {
    const res = await apiClient.post<{ data: AmazonFileResult }>(
      `/marketplace-hub/listings/templates/${templateId}/export`,
      { listingIds },
      { _skipErrorToast: true, timeout: 180000 },
    );
    return res.data.data;
  },
};
