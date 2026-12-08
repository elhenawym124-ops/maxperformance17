const axios = require('axios');

const getPrisma = () => require('../services/sharedDatabase').getSharedPrismaClient();

const KASHIER_MODE = () => process.env.KASHIER_MODE || 'test';
const KASHIER_BASE_URL = () => getBaseUrlForMode(KASHIER_MODE());
const KASHIER_PAYMENT_URL = () => process.env.KASHIER_PAYMENT_URL || 'https://payments.kashier.io';
const WEBHOOK_BASE_URL = () => process.env.WEBHOOK_BASE_URL || '';

/** Return the correct Kashier API base URL for the given mode (test/live). */
const getBaseUrlForMode = (mode) => {
  if (mode === 'live') {
    return process.env.KASHIER_BASE_URL || 'https://api.kashier.io';
  }
  return process.env.KASHIER_TEST_BASE_URL || 'https://test-api.kashier.io';
};

/**
 * Companies owned by the platform itself (their storefront may bill into the
 * central merchant account by definition — it is the same legal entity).
 */
const PLATFORM_OWN_COMPANY_IDS = new Set(
  String(process.env.PLATFORM_OWN_COMPANY_IDS || 'cmopgxu3a07i4jujj6f1oh32h')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
);

const parseJsonObject = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const parseEnabledMethods = (value) => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : ['cod'];
    } catch {
      return ['cod'];
    }
  }
  return ['cod'];
};

const trimToNull = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/**
 * Central (platform) gateway settings, configured exclusively by the super admin.
 * `allowMerchantCentralGateway` is OFF unless an admin explicitly turns it on.
 */
const getCentralGatewaySettings = async () => {
  let raw = null;
  try {
    const row = await getPrisma().systemSettings.findUnique({
      where: { systemName: 'kashier_gateway_settings' },
    });
    raw = parseJsonObject(row?.config);
  } catch (error) {
    console.error('[KASHIER] Error reading central gateway settings:', error.message);
    raw = {};
  }

  const configuredFee = Number(raw.platformFeePercent);
  const envFee = Number(process.env.PLATFORM_GATEWAY_FEE_PERCENT);
  const feePercent = Number.isFinite(configuredFee)
    ? Math.max(0, configuredFee)
    : Number.isFinite(envFee) && envFee >= 0
      ? envFee
      : 0;

  const merchantId = trimToNull(raw.merchantId) || trimToNull(process.env.KASHIER_MERCHANT_ID);
  const apiKey = trimToNull(raw.apiKey) || trimToNull(process.env.KASHIER_API_KEY);
  const secretKey = trimToNull(raw.secretKey) || trimToNull(process.env.KASHIER_SECRET_KEY);

  return {
    enabled: raw.allowMerchantCentralGateway === true,
    feePercent,
    hasCredentials: Boolean(merchantId && apiKey && secretKey),
    config: {
      merchantId,
      apiKey,
      secretKey,
      mode: raw.mode === 'live' ? 'live' : (raw.mode || KASHIER_MODE()),
    },
  };
};

/**
 * Pure policy evaluation — no DB access, so it can run in tests and inside a
 * request that already loaded the company config.
 *
 * Returns one of:
 *  - { mode: 'own' }       company credentials (fee 0)
 *  - { mode: 'platform' }  approved + globally enabled central gateway (fee applied)
 *  - { mode: 'none' }      card payments are NOT available (reason explains why)
 */
const evaluateCompanyGateway = (gatewayConfig, centralSettings = {}) => {
  const config = parseJsonObject(gatewayConfig);
  const approval =
    config.platformApproval && typeof config.platformApproval === 'object'
      ? config.platformApproval
      : { status: 'none' };
  const ownership = config.ownership === 'platform' ? 'platform' : 'own';
  const central = centralSettings || {};
  const base = {
    ownership,
    approval,
    centralEnabled: central.enabled === true,
    centralFeePercent: Number(central.feePercent) || 0,
  };
  const none = (reason) => ({ ...base, mode: 'none', reason, config: null, feePercent: 0 });

  if (ownership === 'own') {
    const own = {
      merchantId: trimToNull(config.merchantId),
      apiKey: trimToNull(config.apiKey),
      secretKey: trimToNull(config.secretKey),
      mode: config.mode === 'live' ? 'live' : 'test',
    };
    if (own.merchantId && own.apiKey && own.secretKey) {
      return { ...base, mode: 'own', reason: 'company_credentials', config: own, feePercent: 0 };
    }
    return none('no_credentials');
  }

  // ownership === 'platform' — requires an explicit, recorded admin approval.
  if (approval.status !== 'approved') {
    return none(`approval_${approval.status || 'none'}`);
  }
  if (!central.enabled) return none('central_gateway_disabled');
  if (!central.hasCredentials) return none('central_not_configured');

  const approvedFee = Number(approval.feePercent);
  return {
    ...base,
    mode: 'platform',
    reason: 'approved_platform_gateway',
    config: central.config,
    feePercent: Number.isFinite(approvedFee)
      ? Math.max(0, approvedFee)
      : base.centralFeePercent,
  };
};

/**
 * Async wrapper around evaluateCompanyGateway — resolves the tenant config,
 * applies the platform-owned-company shortcut, and returns the effective policy.
 */
const resolveCompanyGateway = async (companyId) => {
  const central = await getCentralGatewaySettings();

  if (!companyId) {
    return { ...evaluateCompanyGateway(null, central), mode: 'none', reason: 'missing_company' };
  }

  let raw = null;
  try {
    const row = await getPrisma().storefrontSettings.findUnique({
      where: { companyId },
      select: { paymentGatewayConfig: true },
    });
    raw = row?.paymentGatewayConfig;
  } catch (error) {
    console.error('[KASHIER] Error reading company gateway config:', error.message);
    raw = null;
  }

  if (PLATFORM_OWN_COMPANY_IDS.has(String(companyId))) {
    const base = evaluateCompanyGateway(null, central);
    if (!central.hasCredentials) {
      return { ...base, mode: 'none', reason: 'central_not_configured' };
    }
    return {
      ...base,
      mode: 'platform',
      reason: 'platform_owned_company',
      platformOwned: true,
      feePercent: 0,
      config: central.config,
    };
  }

  return evaluateCompanyGateway(raw, central);
};

/** Cached-safe gateway snapshot for the merchant dashboard (masked elsewhere). */
const describeCompanyGateway = async (companyId) => {
  let gateway;
  let options = ['cod'];
  try {
    gateway = await resolveCompanyGateway(companyId);
  } catch (error) {
    console.error('[KASHIER] Gateway resolution failed:', error.message);
    gateway = { mode: 'none', reason: 'resolution_failed', approval: null, feePercent: 0 };
  }

  try {
    const row = await getPrisma().storefrontSettings.findUnique({
      where: { companyId },
      select: { enabledPaymentMethods: true },
    });
    options = parseEnabledMethods(row?.enabledPaymentMethods);
  } catch (error) {
    console.error('[KASHIER] Error reading enabled payment methods:', error.message);
  }

  return {
    mode: gateway.mode,
    reason: gateway.reason || null,
    ownership: gateway.ownership === 'platform' ? 'platform' : 'own',
    requestStatus: gateway.approval?.status || 'none',
    requestNote: gateway.approval?.note || null,
    feePercent: gateway.feePercent || 0,
    centralEnabled: gateway.centralEnabled === true,
    centralFeePercent: gateway.centralFeePercent || 0,
    canUseCard: gateway.mode !== 'none',
    cardEnabledInStore: options.includes('card'),
    platformOwned: gateway.platformOwned === true,
  };
};

const getPlatformKashierConfig = async () => {
  const prisma = getPrisma();
  try {
    const setting = await prisma.systemSettings.findUnique({
      where: { systemName: 'kashier_gateway_settings' }
    });

    if (!setting || !setting.config) {
      return {
        merchantId: process.env.KASHIER_MERCHANT_ID || null,
        apiKey: process.env.KASHIER_API_KEY || null,
        secretKey: process.env.KASHIER_SECRET_KEY || null,
        mode: process.env.KASHIER_MODE || 'test',
        enabledPaymentMethods: ['card', 'wallet']
      };
    }

    const config = typeof setting.config === 'string'
      ? JSON.parse(setting.config)
      : setting.config;

    return {
      merchantId: config.merchantId || null,
      apiKey: config.apiKey || null,
      secretKey: config.secretKey || null,
      mode: config.mode || 'test',
      enabledPaymentMethods: Array.isArray(config.enabledPaymentMethods) ? config.enabledPaymentMethods : ['card', 'wallet']
    };
  } catch (error) {
    console.error('[KASHIER] Error fetching platform kashier config:', error);
    return {
      merchantId: process.env.KASHIER_MERCHANT_ID || null,
      apiKey: process.env.KASHIER_API_KEY || null,
      secretKey: process.env.KASHIER_SECRET_KEY || null,
      mode: process.env.KASHIER_MODE || 'test',
      enabledPaymentMethods: ['card', 'wallet']
    };
  }
};

class KashierService {
  static async getPlatformConfig() {
    return getPlatformKashierConfig();
  }

  static async getHeaders(companyId = null, overrideConfig = null) {
    let apiKey = process.env.KASHIER_API_KEY;
    let secretKey = process.env.KASHIER_SECRET_KEY;

    if (companyId) {
      // Verification calls must keep working for sessions created before a
      // gateway change, so they may read through the central account. This is
      // read-only and never routes money.
      const gateway = await resolveCompanyGateway(companyId);
      if (gateway.mode !== 'none' && gateway.config?.apiKey && gateway.config?.secretKey) {
        apiKey = gateway.config.apiKey;
        secretKey = gateway.config.secretKey;
      }
    }
    if (overrideConfig) {
      if (overrideConfig.apiKey) apiKey = overrideConfig.apiKey;
      if (overrideConfig.secretKey) secretKey = overrideConfig.secretKey;
    }

    return {
      Authorization: secretKey,
      'api-key': apiKey,
      'Content-Type': 'application/json',
    };
  }

  static async createPaymentSession(
    { amount, currency, orderId, customer, redirectUrl, webhookUrl, description, expireAt },
    companyId = null,
    overrideConfig = null,
    options = {},
  ) {
    const strictGateway = options.strictGateway === true;
    let merchantId, apiKey, secretKey, mode;
    let gateway = { mode: 'platform', feePercent: 0 };

    if (overrideConfig?.apiKey && overrideConfig?.secretKey) {
      merchantId = overrideConfig.merchantId;
      apiKey = overrideConfig.apiKey;
      secretKey = overrideConfig.secretKey;
      mode = overrideConfig.mode || KASHIER_MODE();
      gateway = { mode: 'override', feePercent: 0 };
    } else if (companyId) {
      gateway = await resolveCompanyGateway(companyId);

      if (gateway.mode === 'none') {
        // Card payments were never approved for this store: never route the
        // money into the shared central account behind the merchant's back.
        if (strictGateway) {
          return {
            success: false,
            code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
            reason: gateway.reason || 'no_credentials',
            error: gateway.reason === 'approval_pending'
              ? 'طلب استخدام بوابة المنصة ما زال قيد المراجعة'
              : 'الدفع الإلكتروني غير مفعّل لهذا المتجر',
          };
        }

        const platformConfig = await getPlatformKashierConfig();
        merchantId = platformConfig.merchantId || process.env.KASHIER_MERCHANT_ID;
        apiKey = platformConfig.apiKey || process.env.KASHIER_API_KEY;
        secretKey = platformConfig.secretKey || process.env.KASHIER_SECRET_KEY;
        mode = platformConfig.mode || KASHIER_MODE();
        gateway = { mode: 'platform_legacy_fallback', feePercent: 0 };
        console.warn(
          `[KASHIER] Legacy central-gateway fallback used for company ${companyId} (${gateway.reason || 'no_credentials'}). ` +
            'Storefront card payments are gated; migrate this flow to an explicit gateway.',
        );
      } else {
        merchantId = gateway.config.merchantId;
        apiKey = gateway.config.apiKey;
        secretKey = gateway.config.secretKey;
        mode = gateway.config.mode || KASHIER_MODE();
      }
    } else {
      const platformConfig = await getPlatformKashierConfig();
      merchantId = platformConfig.merchantId || process.env.KASHIER_MERCHANT_ID;
      apiKey = platformConfig.apiKey || process.env.KASHIER_API_KEY;
      secretKey = platformConfig.secretKey || process.env.KASHIER_SECRET_KEY;
      mode = platformConfig.mode || KASHIER_MODE();
      gateway = { mode: 'platform', feePercent: 0 };
    }

    if (overrideConfig) {
      if (overrideConfig.merchantId) merchantId = overrideConfig.merchantId;
      if (overrideConfig.apiKey) apiKey = overrideConfig.apiKey;
      if (overrideConfig.secretKey) secretKey = overrideConfig.secretKey;
      if (overrideConfig.mode) mode = overrideConfig.mode;
    }

    if (!merchantId || !apiKey || !secretKey) {
      return {
        success: false,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        error: 'Missing required Kashier configuration',
      };
    }

    const sessionTtlMinutes = Math.max(1, Number(process.env.KASHIER_SESSION_EXPIRY_MINUTES || 60));
    const resolvedExpireAt = expireAt || new Date(Date.now() + sessionTtlMinutes * 60 * 1000).toISOString();

    const body = {
      amount: Number(amount).toFixed(2),
      currency: currency || 'EGP',
      order: orderId,
      merchantRedirect: redirectUrl,
      serverWebhook: webhookUrl,
      display: 'ar',
      type: 'one-time',
      allowedMethods: 'card,wallet',
      enable3DS: true,
      expireAt: resolvedExpireAt,
      merchantId,
      customer: {
        email: customer?.email || '',
        reference: customer?.reference || orderId,
      },
      description: description || `Payment for order ${orderId}`,
      metaData: {
        orderId,
        ...(companyId ? { companyId } : {}),
        ...(customer?.reference?.startsWith('wallet:') ? {
          type: 'WALLET_RECHARGE',
          companyId: customer.reference.split(':')[1],
          rechargeAmount: customer.reference.split(':')[2],
        } : {}),
        ...(overrideConfig?.metaData || {}),
      },
      interactionSource: 'ECOMMERCE',
    };

    try {
      const headers = {
        Authorization: secretKey,
        'api-key': apiKey,
        'Content-Type': 'application/json',
      };
      const effectiveMode = mode || KASHIER_MODE();
      const baseUrl = getBaseUrlForMode(effectiveMode);
      console.log(`[KASHIER] Creating session — mode: ${effectiveMode}, baseUrl: ${baseUrl}`);
      const { data } = await axios.post(
        `${baseUrl}/v3/payment/sessions`,
        body,
        { headers, timeout: 10000 },
      );

      const testMode = mode || KASHIER_MODE();
      const sessionUrl = data.sessionUrl
        ? `${data.sessionUrl}${(testMode === 'test' && !data.sessionUrl.includes('mode=')) ? '?mode=test' : ''}`
        : null;

      return {
        success: true,
        sessionId: data._id,
        sessionUrl,
        paymentParams: data.paymentParams,
        status: data.status,
        mode: effectiveMode,
        expiresAt: data.expireAt || resolvedExpireAt,
        gateway: { mode: gateway.mode, feePercent: gateway.feePercent || 0 },
      };
    } catch (error) {
      const errMsg = error.response?.data?.message || error.message;
      console.error('[KASHIER] createPaymentSession failed:', errMsg, error.response?.data);
      return {
        success: false,
        error: errMsg,
      };
    }
  }

  static async getSessionStatus(sessionId, companyId = null, overrideMode = null) {
    try {
      const headers = await this.getHeaders(companyId);
      let companyMode = null;
      if (companyId) {
        const gateway = await resolveCompanyGateway(companyId);
        companyMode = gateway.mode !== 'none' ? gateway.config?.mode || null : null;
      }
      const platformConfig = await getPlatformKashierConfig();
      const effectiveMode = overrideMode || companyMode || platformConfig.mode || KASHIER_MODE();
      const baseUrl = getBaseUrlForMode(effectiveMode);
      const { data } = await axios.get(
        `${baseUrl}/v3/payment/sessions/${sessionId}/payment`,
        { headers, timeout: 10000 },
      );
      const payload = data?.data || data || {};
      return {
        success: true,
        mode: effectiveMode,
        status: payload.status,
        method: payload.method || payload.sourceOfFunds?.type,
        amount: payload.amount,
        capturedAmount: payload.capturedAmount,
        currency: payload.currency,
        merchantOrderId: payload.merchantOrderId || payload.order,
        transactionId: payload.transactionId || payload.kashierOrderId || null,
        transactionResponseCode: payload.transactionResponseCode || null,
        orderReference: payload.orderReference || null,
        sourceOfFunds: payload.sourceOfFunds || null,
        settlementInfo: payload.settlementInfo || null,
        data: payload,
      };
    } catch (error) {
      const httpStatus = error.response?.status || null;
      const errMsg = error.response?.data?.message || error.message;
      const isNotFound = httpStatus === 404;
      const isTransientError =
        !httpStatus ||
        httpStatus >= 500 ||
        httpStatus === 429 ||
        error.code === 'ECONNABORTED' ||
        error.code === 'ETIMEDOUT';
      console.error('[KASHIER] getSessionStatus failed:', { sessionId, httpStatus, errMsg });
      return {
        success: false,
        httpStatus,
        isNotFound,
        isTransientError,
        error: errMsg,
      };
    }
  }

  static async getCompanyPaymentConfig(companyId) {
    const gateway = await describeCompanyGateway(companyId);
    return {
      ...gateway,
      // Legacy keys kept for existing call sites.
      hasConfig: gateway.canUseCard,
      mode: gateway.canUseCard ? 'configured' : 'not_configured',
    };
  }

  static async isKashierEnabled(companyId) {
    const gateway = await describeCompanyGateway(companyId);
    return gateway.canUseCard && gateway.cardEnabledInStore;
  }

  static async resolveCompanyGateway(companyId) {
    return resolveCompanyGateway(companyId);
  }

  static async describeCompanyGateway(companyId) {
    return describeCompanyGateway(companyId);
  }

  static async getCentralGatewaySettings() {
    return getCentralGatewaySettings();
  }
}

module.exports = KashierService;
module.exports.evaluateCompanyGateway = evaluateCompanyGateway;
module.exports.resolveCompanyGateway = resolveCompanyGateway;
module.exports.getCentralGatewaySettings = getCentralGatewaySettings;
module.exports.describeCompanyGateway = describeCompanyGateway;
