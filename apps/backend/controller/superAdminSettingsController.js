const { getSharedPrismaClient, executeWithRetry } = require('../services/sharedDatabase');
const KashierService = require('../services/kashierService');

const SETTINGS_SYSTEM_NAME = 'kashier_gateway_settings';

const parseConfig = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const invalidateCompanyStorefrontCaches = async (companyId) => {
  try {
    const redisCacheService = require('../services/redisCacheService');
    await Promise.allSettled([
      redisCacheService.del(`storefront_settings:${companyId}`),
      redisCacheService.del(`public_storefront_settings_v1:${companyId}`),
    ]);
  } catch (error) {
    console.warn('[SUPER-ADMIN-SETTINGS] Cache invalidation failed:', error.message);
  }
};

const readEnabledMethods = (raw) => {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : ['cod'];
    } catch {
      return ['cod'];
    }
  }
  return ['cod'];
};

/**
 * GET /api/v1/super-admin/platform/settings/kashier
 * Get platform-wide Kashier settings
 */
exports.getKashierSettings = async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const setting = await executeWithRetry(async () => {
      return await prisma.systemSettings.findUnique({
        where: { systemName: SETTINGS_SYSTEM_NAME }
      });
    });

    if (!setting) {
      return res.json({
        success: true,
        data: {
          merchantId: process.env.KASHIER_MERCHANT_ID || '',
          apiKey: process.env.KASHIER_API_KEY || '',
          secretKey: '',
          mode: process.env.KASHIER_MODE || 'test',
          enabledPaymentMethods: ['card', 'wallet'],
          allowMerchantCentralGateway: false,
          platformFeePercent: 0,
        }
      });
    }

    const config = typeof setting.config === 'string'
      ? JSON.parse(setting.config)
      : setting.config;

    res.json({
      success: true,
      data: {
        merchantId: config.merchantId || '',
        apiKey: config.apiKey || '',
        secretKey: config.secretKey ? '***' : '', // mask secret key for UI safety
        mode: config.mode || 'test',
        enabledPaymentMethods: config.enabledPaymentMethods || ['card', 'wallet'],
        allowMerchantCentralGateway: config.allowMerchantCentralGateway === true,
        platformFeePercent: Number.isFinite(Number(config.platformFeePercent))
          ? Number(config.platformFeePercent)
          : 0,
      }
    });
  } catch (error) {
    console.error('[SUPER-ADMIN-SETTINGS] Error fetching kashier settings:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في جلب إعدادات الدفع المنصية'
    });
  }
};

/**
 * PUT /api/v1/super-admin/platform/settings/kashier
 * Update platform-wide Kashier settings
 */
exports.updateKashierSettings = async (req, res) => {
  try {
    const {
      merchantId,
      apiKey,
      secretKey,
      mode,
      enabledPaymentMethods,
      allowMerchantCentralGateway,
      platformFeePercent,
    } = req.body;

    const prisma = getSharedPrismaClient();

    // Fetch existing settings to preserve credentials that were not re-entered
    const existing = await prisma.systemSettings.findUnique({
      where: { systemName: SETTINGS_SYSTEM_NAME }
    });
    const existingConfig = parseConfig(existing?.config);

    const finalMerchantId = (merchantId || '').trim() || existingConfig.merchantId || process.env.KASHIER_MERCHANT_ID || '';
    const finalApiKey = (apiKey || '').trim() || existingConfig.apiKey || process.env.KASHIER_API_KEY || '';
    const finalSecretKey = (secretKey && secretKey !== '***')
      ? secretKey
      : existingConfig.secretKey || process.env.KASHIER_SECRET_KEY || '';

    if (!finalMerchantId || !finalApiKey || !finalSecretKey) {
      return res.status(400).json({
        success: false,
        message: 'الحقول المطلوبة (Merchant ID, API Key, Secret Key) ناقصة'
      });
    }

    const parsedFee = Number(platformFeePercent);
    if (platformFeePercent !== undefined && (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100)) {
      return res.status(400).json({
        success: false,
        message: 'نسبة عمولة البوابة المركزية يجب أن تكون بين 0 و 100'
      });
    }

    const configToSave = {
      merchantId: finalMerchantId,
      apiKey: finalApiKey,
      secretKey: finalSecretKey,
      mode: mode === 'live' ? 'live' : 'test',
      enabledPaymentMethods: enabledPaymentMethods || existingConfig.enabledPaymentMethods || ['card', 'wallet'],
      // Central gateway for merchants is opt-in, controlled only from here.
      allowMerchantCentralGateway: allowMerchantCentralGateway === true,
      platformFeePercent: Number.isFinite(parsedFee)
        ? parsedFee
        : (Number(existingConfig.platformFeePercent) || 0),
    };

    const setting = await executeWithRetry(async () => {
      return await prisma.systemSettings.upsert({
        where: { systemName: SETTINGS_SYSTEM_NAME },
        update: {
          config: JSON.stringify(configToSave),
          updatedAt: new Date()
        },
        create: {
          systemName: SETTINGS_SYSTEM_NAME,
          displayName: 'Kashier Platform Payment Gateway Settings',
          description: 'Credentials and configs used to bill merchants for their platform subscriptions.',
          category: 'platform',
          isEnabled: true,
          config: JSON.stringify(configToSave)
        }
      });
    });

    res.json({
      success: true,
      message: 'تم حفظ إعدادات الدفع بنجاح',
      data: {
        merchantId: configToSave.merchantId,
        apiKey: configToSave.apiKey,
        secretKey: '***',
        mode: configToSave.mode,
        enabledPaymentMethods: configToSave.enabledPaymentMethods,
        allowMerchantCentralGateway: configToSave.allowMerchantCentralGateway,
        platformFeePercent: configToSave.platformFeePercent,
      }
    });
  } catch (error) {
    console.error('[SUPER-ADMIN-SETTINGS] Error updating kashier settings:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في تحديث إعدادات الدفع المنصية'
    });
  }
};

/**
 * POST /api/v1/super-admin/platform/settings/kashier/test-connection
 * Test connection with temporary config (before saving)
 */
exports.testKashierConnection = async (req, res) => {
  try {
    const { merchantId, apiKey, secretKey, mode } = req.body;

    if (!merchantId || !apiKey) {
      return res.status(400).json({
        success: false,
        message: 'الحقول المطلوبة (Merchant ID, API Key) ناقصة'
      });
    }

    // Handle masked secret key from existing config
    let finalSecretKey = secretKey;
    if (secretKey === '***' || !secretKey) {
      const prisma = getSharedPrismaClient();
      const existing = await prisma.systemSettings.findUnique({
        where: { systemName: SETTINGS_SYSTEM_NAME }
      });
      if (existing && existing.config) {
        const existingConfig = typeof existing.config === 'string'
          ? JSON.parse(existing.config)
          : existing.config;
        finalSecretKey = existingConfig.secretKey;
      }
    }

    if (!finalSecretKey) {
      return res.status(400).json({
        success: false,
        message: 'يرجى إدخال الـ Secret Key لإجراء الاتصال الاختباري'
      });
    }

    // Call createPaymentSession with custom override config (Null companyId)
    const session = await KashierService.createPaymentSession(
      {
        amount: 1,
        currency: 'EGP',
        orderId: `test-platform-${Date.now()}`,
        customer: { email: 'test-platform@maxp.online', reference: 'test-platform' },
        redirectUrl: 'https://maxp.online/success',
        webhookUrl: 'https://maxp.online/webhook',
        description: 'Platform Connection Test Connection',
      },
      null,
      { merchantId, apiKey, secretKey: finalSecretKey, mode: mode || 'test' }
    );

    if (session.success) {
      res.json({
        success: true,
        message: 'تم الاتصال بالبوابة بنجاح! 🚀'
      });
    } else {
      res.status(400).json({
        success: false,
        error: session.error || 'فشل الاتصال ببوابة كاشير. يرجى مراجعة المفاتيح.'
      });
    }
  } catch (error) {
    console.error('[SUPER-ADMIN-SETTINGS] Error testing kashier connection:', error);
    res.status(500).json({
      success: false,
      message: 'حدث خطأ غير متوقع أثناء فحص الاتصال: ' + error.message
    });
  }
};

/**
 * GET /api/v1/super-admin/platform/settings/kashier/central-requests
 * Stores asking to collect cards through the central merchant account.
 */
exports.listCentralGatewayRequests = async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const central = await KashierService.getCentralGatewaySettings();

    const rows = await prisma.$queryRawUnsafe(`
      SELECT s."companyId" AS company_id,
             s."paymentGatewayConfig" AS gateway_config,
             s."enabledPaymentMethods" AS enabled_methods,
             s."updatedAt" AS updated_at,
             c.name AS company_name,
             c.slug AS company_slug
      FROM storefront_settings s
      JOIN companies c ON c.id = s."companyId"
      WHERE s."paymentGatewayConfig"->'platformApproval'->>'status' IS NOT NULL
        AND s."paymentGatewayConfig"->'platformApproval'->>'status' <> 'none'
      ORDER BY s."updatedAt" DESC
      LIMIT 200
    `);

    const requests = (rows || []).map((row) => {
      const config = parseConfig(row.gateway_config);
      const approval = config.platformApproval || {};
      return {
        companyId: row.company_id,
        companyName: row.company_name,
        companySlug: row.company_slug,
        status: approval.status || 'none',
        feePercent: Number.isFinite(Number(approval.feePercent))
          ? Number(approval.feePercent)
          : null,
        note: approval.note || null,
        requestedAt: approval.requestedAt || null,
        reviewedAt: approval.reviewedAt || null,
        hasOwnCredentials: Boolean(config.merchantId && config.apiKey && config.secretKey),
        cardEnabledInStore: readEnabledMethods(row.enabled_methods).includes('card'),
        updatedAt: row.updated_at,
      };
    });

    res.json({
      success: true,
      data: {
        centralGateway: {
          enabled: central.enabled,
          hasCredentials: central.hasCredentials,
          feePercent: central.feePercent,
        },
        requests,
      },
    });
  } catch (error) {
    console.error('[SUPER-ADMIN-SETTINGS] Error listing central gateway requests:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في جلب طلبات البوابة المركزية',
    });
  }
};

/**
 * POST /api/v1/super-admin/platform/settings/kashier/central-requests/:companyId/review
 * body: { action: 'approve' | 'reject' | 'revoke', feePercent?, note? }
 * Approval always carries an explicit commission rate — never silent.
 */
exports.reviewCentralGatewayRequest = async (req, res) => {
  try {
    const companyId = String(req.params.companyId || '').trim();
    const action = String(req.body?.action || '').toLowerCase();

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'companyId مطلوب' });
    }
    if (!['approve', 'reject', 'revoke'].includes(action)) {
      return res.status(400).json({ success: false, message: 'action غير صالح' });
    }

    const prisma = getSharedPrismaClient();
    const settings = await prisma.storefrontSettings.findUnique({
      where: { companyId },
      select: { paymentGatewayConfig: true, enabledPaymentMethods: true },
    });

    if (!settings) {
      return res.status(404).json({ success: false, message: 'إعدادات المتجر غير موجودة' });
    }

    const config = parseConfig(settings.paymentGatewayConfig);
    const approval = config.platformApproval && typeof config.platformApproval === 'object'
      ? config.platformApproval
      : {};
    const reviewedAt = new Date().toISOString();
    const reviewedBy = req.user?.id || null;

    let nextConfig;

    if (action === 'approve') {
      const central = await KashierService.getCentralGatewaySettings();
      if (!central.enabled) {
        return res.status(409).json({
          success: false,
          message: 'السماح للتجار باستخدام البوابة المركزية مقفول من إعدادات المنصة',
        });
      }
      if (!central.hasCredentials) {
        return res.status(409).json({
          success: false,
          message: 'البوابة المركزية لا تحتوي على بيانات اعتماد',
        });
      }

      const feePercent = Number(req.body?.feePercent);
      if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) {
        return res.status(400).json({
          success: false,
          message: 'نسبة العمولة مطلوبة (0 - 100)',
        });
      }

      nextConfig = {
        ...config,
        ownership: 'platform',
        platformApproval: {
          ...approval,
          status: 'approved',
          feePercent,
          note: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : approval.note || null,
          reviewedAt,
          reviewedBy,
        },
      };
    } else {
      nextConfig = {
        ...config,
        ownership: config.merchantId && config.apiKey && config.secretKey ? 'own' : 'platform',
        platformApproval: {
          ...approval,
          status: action === 'reject' ? 'rejected' : 'revoked',
          feePercent: null,
          note: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : approval.note || null,
          reviewedAt,
          reviewedBy,
        },
      };
    }

    await prisma.storefrontSettings.update({
      where: { companyId },
      data: { paymentGatewayConfig: nextConfig },
    });

    // Without a usable gateway, "card" must not stay enabled in the storefront.
    if (action !== 'approve') {
      const methods = readEnabledMethods(settings.enabledPaymentMethods);
      if (methods.includes('card')) {
        const remaining = methods.filter((method) => method !== 'card');
        await prisma.storefrontSettings.update({
          where: { companyId },
          data: { enabledPaymentMethods: JSON.stringify(remaining.length ? remaining : ['cod']) },
        });
      }
    }

    await invalidateCompanyStorefrontCaches(companyId);

    res.json({
      success: true,
      message:
        action === 'approve'
          ? 'تم اعتماد البوابة المركزية للمتجر'
          : action === 'reject'
            ? 'تم رفض الطلب'
            : 'تم سحب صلاحية البوابة المركزية',
      data: await KashierService.describeCompanyGateway(companyId),
    });
  } catch (error) {
    console.error('[SUPER-ADMIN-SETTINGS] Error reviewing central gateway request:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في مراجعة الطلب',
    });
  }
};
