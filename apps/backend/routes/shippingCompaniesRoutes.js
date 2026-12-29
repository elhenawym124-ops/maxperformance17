const express = require('express');
const router = express.Router();
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const verifyToken = require("../utils/verifyToken");
const shippingProviderService = require('../services/shippingProviderService');
const {
  encryptHashtagSettings,
  decryptHashtagSettings,
  parseSettings: parseHashtagSettings,
} = require('../services/hashtag/hashtagCredentials');
const {
  encryptMegaSettings,
  decryptMegaSettings,
  parseSettings: parseMegaSettings,
} = require('../services/mega/megaCredentials');
const { redactShippingCompany, keepStoredSecrets } = require('../services/shipping/shippingCompanySecrets');
const { manageCarrierSettings } = require('../middleware/shippingFinanceAccess');
const {
  ACCOUNT_PROVIDERS,
  addCarrierAccount,
  describeAccount,
  isAccountRow,
  isCarrierConnected,
  keepAccountMark,
  loadCarrierAccounts,
  setDefaultCarrierAccount,
  shareAccountSettings,
} = require('../services/shipping/carrierAccounts');

const DEFAULT_API_URLS = Object.freeze({
  QP_EXPRESS: 'https://qpxpress.com:8001',
  HASHTAG: 'https://hashtag-express.com/app',
  MEGA: 'https://hazem-halan.com/api/shipment.php',
  LG_EXPRESS: 'https://a2x.lg.accuratess.com:8443/graphql',
});
const normalizeUrl = (value) => String(value || '').trim().replace(/\/+$/, '');

router.use('/distribution', require('./shippingDistributionRoutes'));

const buildSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u064A]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const VALID_SHIPMENT_CREATE_TRIGGERS = Object.freeze(['ON_ORDER', 'ON_CONFIRM', 'ON_READY']);

const validateShipmentCreateTrigger = (body) => {
  const candidates = [];
  if (body?.shipmentCreateTrigger !== undefined) {
    candidates.push(body.shipmentCreateTrigger);
  }
  if (body?.settings !== undefined) {
    const parsedSettings = shippingProviderService.safeJsonParse(body.settings, null);
    if (parsedSettings && typeof parsedSettings === 'object' && parsedSettings.shipmentCreateTrigger !== undefined) {
      candidates.push(parsedSettings.shipmentCreateTrigger);
    }
  }

  // Empty or absent -> keep old behavior as-is (do not alter default)
  for (const rawTrigger of candidates) {
    if (rawTrigger === undefined || rawTrigger === null || String(rawTrigger).trim() === '') {
      continue;
    }
    const normalized = String(rawTrigger).trim().toUpperCase();
    if (!VALID_SHIPMENT_CREATE_TRIGGERS.includes(normalized)) {
      return {
        isValid: false,
        message: 'قيمة توقيت إنشاء البوليصة غير صحيحة',
      };
    }
  }

  return { isValid: true };
};

const syncTurboAiSettingsToCompany = async (prisma, companyId, parsedTurboSettings) => {
  const patch = {};
  if (typeof parsedTurboSettings?.aiAreaResolverEnabled === 'boolean') {
    patch.turboAiAreaResolverEnabled = parsedTurboSettings.aiAreaResolverEnabled;
  }
  if (typeof parsedTurboSettings?.aiAreaResolverOnCreate === 'boolean') {
    patch.turboAiAreaResolverOnCreate = parsedTurboSettings.aiAreaResolverOnCreate;
  }
  if (Object.keys(patch).length === 0 || typeof prisma?.company?.findUnique !== 'function' || typeof prisma?.company?.update !== 'function') {
    return;
  }
  try {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    let compSettings = {};
    try {
      compSettings = company?.settings
        ? (typeof company.settings === 'string' ? JSON.parse(company.settings) : company.settings)
        : {};
    } catch {}
    if (!compSettings || typeof compSettings !== 'object' || Array.isArray(compSettings)) compSettings = {};
    await prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify({ ...compSettings, ...patch }) },
    });
  } catch (err) {
    console.warn('Non-blocking turbo AI settings sync error:', err.message);
  }
};

const buildProviderFields = (body, carrier = {}) => {
  const providerKey = shippingProviderService.normalizeProviderKey(body.providerKey || carrier.providerKey, {
    ...carrier,
    name: body.name || carrier.name,
    slug: body.slug || carrier.slug,
  });
  const integrationMode = shippingProviderService.normalizeIntegrationMode(
    body.integrationMode || carrier.integrationMode,
    providerKey,
  );
  const settings = shippingProviderService.normalizeSettings(
    body.settings !== undefined ? body.settings : carrier.settings,
    providerKey,
    integrationMode,
  );

  if (body.autoCreateShipments !== undefined) {
    settings.autoCreateShipments = Boolean(body.autoCreateShipments);
  }
  if (body.shipmentCreateTrigger !== undefined && body.shipmentCreateTrigger !== null && String(body.shipmentCreateTrigger).trim() !== '') {
    const normalizedTrigger = String(body.shipmentCreateTrigger).trim().toUpperCase();
    if (VALID_SHIPMENT_CREATE_TRIGGERS.includes(normalizedTrigger)) {
      settings.shipmentCreateTrigger = normalizedTrigger;
    }
  } else if (body.settings !== undefined) {
    const rawBodySettings = shippingProviderService.safeJsonParse(body.settings, null);
    if (
      rawBodySettings &&
      typeof rawBodySettings === 'object' &&
      rawBodySettings.shipmentCreateTrigger !== undefined &&
      rawBodySettings.shipmentCreateTrigger !== null &&
      String(rawBodySettings.shipmentCreateTrigger).trim() !== ''
    ) {
      const normalizedSettingsTrigger = String(rawBodySettings.shipmentCreateTrigger).trim().toUpperCase();
      if (VALID_SHIPMENT_CREATE_TRIGGERS.includes(normalizedSettingsTrigger)) {
        settings.shipmentCreateTrigger = normalizedSettingsTrigger;
      }
    }
  }
  if (body.logoUrl !== undefined) {
    settings.logoUrl = String(body.logoUrl).trim();
  }

  // Merge carrier-specific parameters
  if (body.username !== undefined) settings.username = String(body.username).trim();
  if (body.password !== undefined && String(body.password).trim()) settings.password = String(body.password).trim();
  if (body.apiName !== undefined) settings.apiName = String(body.apiName).trim();
  if (body.apiPassword !== undefined && String(body.apiPassword).trim()) settings.apiPassword = String(body.apiPassword).trim();
  if (body.customerId !== undefined && body.customerId !== '') settings.customerId = Number(body.customerId) || body.customerId;
  if (body.defaultNotes !== undefined) settings.defaultNotes = String(body.defaultNotes).trim();
  if (body.pickupAddress !== undefined) settings.pickupAddress = String(body.pickupAddress).trim();
  if (body.mainClientCode !== undefined) settings.mainClientCode = body.mainClientCode;
  if (body.senderNumber !== undefined) settings.senderNumber = body.senderNumber;
  if (body.apiKey !== undefined && body.apiKey) settings.apiKey = String(body.apiKey).trim();
  if (body.linkedCompanyId !== undefined) settings.linkedCompanyId = String(body.linkedCompanyId).trim();

  // Deterministic auto-dispatch routing rules (stored in settings JSON, no migration).
  if (body.routingPriority !== undefined) {
    const priority = Number(body.routingPriority);
    if (body.routingPriority === '' || body.routingPriority === null) delete settings.routingPriority;
    else if (Number.isFinite(priority) && priority >= 0) settings.routingPriority = priority;
  }
  if (body.coverageGovernorates !== undefined) {
    let rawList = body.coverageGovernorates;
    if (typeof rawList === 'string' && rawList.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(rawList);
        if (Array.isArray(parsed)) rawList = parsed;
      } catch (_) {}
    }
    const list = Array.isArray(rawList)
      ? rawList
      : String(rawList || '').split(/[,،\n]+/);
    settings.coverageGovernorates = list
      .map((item) => String(item || '').trim())
      .filter(Boolean);
  }
  if (body.maxCodAmount !== undefined) {
    const maxCod = Number(body.maxCodAmount);
    if (body.maxCodAmount === '' || body.maxCodAmount === null) delete settings.maxCodAmount;
    else if (Number.isFinite(maxCod) && maxCod > 0) settings.maxCodAmount = maxCod;
  }
  if (body.dailyLimit !== undefined) {
    const dailyLimit = Number(body.dailyLimit);
    if (body.dailyLimit === '' || body.dailyLimit === null) delete settings.dailyLimit;
    else if (Number.isFinite(dailyLimit) && dailyLimit > 0) settings.dailyLimit = Math.floor(dailyLimit);
  }

  // Mega carrier-specific wire fields
  if (body.webhookApiKeyName !== undefined) settings.webhookApiKeyName = String(body.webhookApiKeyName).trim();
  if (body.webhookApiKeyValue !== undefined && String(body.webhookApiKeyValue).trim()) {
    settings.webhookApiKeyValue = String(body.webhookApiKeyValue).trim();
  }
  const MEGA_TOP_LEVEL_TEXT_FIELDS = [
    'senderName', 'senderPhone', 'senderAddress', 'senderSector', 'sectorKeyword', 'nationalId',
  ];
  for (const field of MEGA_TOP_LEVEL_TEXT_FIELDS) {
    if (body[field] !== undefined) settings[field] = String(body[field]).trim();
  }
  if (body.serviceType !== undefined && body.serviceType !== '') {
    settings.serviceType = Number(body.serviceType) || 1;
  }
  for (const field of ['allowOpen', 'allowPartial', 'pod', 'paidOnline']) {
    if (body[field] !== undefined) settings[field] = Boolean(body[field]);
  }

  const resFields = {
    providerKey,
    integrationMode,
    settings: shippingProviderService.safeJsonStringify(settings),
  };
  if (body.linkedCompanyId || settings.linkedCompanyId) {
    resFields.linkedCompanyId = body.linkedCompanyId || settings.linkedCompanyId;
  }
  return resFields;
};

const CHOOSE_DEFAULT_FIRST = 'ده الحساب الافتراضي. اختر حسابًا افتراضيًا تاني قبل ما توقفه';

/** Stopping the default while others run would leave new orders with no account. */
const mustChooseDefaultFirst = ({ multi, accounts, defaultAccount }, id) =>
  multi && defaultAccount.id === id && accounts.some((account) => account.isActive && account.id !== id);

const ensureDefaultShippingCompanies = async (prisma, companyId) => {
  if (!companyId) return;

  try {
    const existing = await prisma.shippingCompany.findMany({
      where: { companyId },
      select: { providerKey: true, slug: true },
    });

    const existingKeys = new Set(existing.map((c) => c.providerKey));
    const existingSlugs = new Set(existing.map((c) => c.slug));

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { bostaApiKey: true, bostaEnabled: true, turboApiKey: true, turboEnabled: true },
    });

    // 1. Ensure Turbo (default inactive unless company already has active Turbo config)
    if (!existingKeys.has('TURBO') && !existingSlugs.has('turbo')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'Turbo',
          slug: 'turbo',
          providerKey: 'TURBO',
          integrationMode: 'LIVE',
          website: 'https://turbo-eg.com',
          phone: '19685',
          apiKey: company?.turboApiKey || null,
          isActive: Boolean(company?.turboEnabled && company?.turboApiKey),
        },
      }).catch((e) => console.warn('Could not auto-seed Turbo:', e.message));
    }

    // 2. Ensure Bosta (default inactive unless company already has active Bosta config)
    if (!existingKeys.has('BOSTA') && !existingSlugs.has('bosta')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'بوستا (Bosta)',
          slug: 'bosta',
          providerKey: 'BOSTA',
          integrationMode: 'LIVE',
          website: 'https://bosta.co',
          phone: '19000',
          apiKey: company?.bostaApiKey || null,
          isActive: Boolean(company?.bostaEnabled && company?.bostaApiKey),
        },
      }).catch((e) => console.warn('Could not auto-seed Bosta:', e.message));
    }

    // 3. Ensure QP Express (default inactive)
    if (!existingKeys.has('QP_EXPRESS') && !existingSlugs.has('qp-express')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'كيو بي إكسبريس (QP Express)',
          slug: 'qp-express',
          providerKey: 'QP_EXPRESS',
          integrationMode: 'LIVE',
          website: 'https://qpxpress.com',
          phone: '19252',
          isActive: false,
        },
      }).catch((e) => console.warn('Could not auto-seed QP Express:', e.message));
    }

    // 4. Ensure Hashtag Express (default inactive)
    if (!existingKeys.has('HASHTAG') && !existingSlugs.has('hashtag') && !existingSlugs.has('hashtag-express')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'هاشتاج إكسبريس (Hashtag Express)',
          slug: 'hashtag',
          providerKey: 'HASHTAG',
          integrationMode: 'LIVE',
          website: 'https://hashtag-express.com',
          apiUrl: 'https://hashtag-express.com/app',
          phone: '',
          isActive: false,
        },
      }).catch((e) => console.warn('Could not auto-seed Hashtag:', e.message));
    }

    // 5. Ensure LG Express (default inactive)
    if (!existingKeys.has('LG_EXPRESS') && !existingSlugs.has('lg-express')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'LG Express (Accurate Logistics)',
          slug: 'lg-express',
          providerKey: 'LG_EXPRESS',
          integrationMode: 'LIVE',
          website: 'https://accuratess.com',
          apiUrl: 'https://a2x.lg.accuratess.com:8443/graphql',
          phone: '',
          isActive: false,
        },
      }).catch((e) => console.warn('Could not auto-seed LG Express:', e.message));
    }

    // 6. Ensure Mega (default inactive)
    if (!existingKeys.has('MEGA') && !existingSlugs.has('mega')) {
      await prisma.shippingCompany.create({
        data: {
          companyId,
          name: 'Mega (ميجا)',
          slug: 'mega',
          providerKey: 'MEGA',
          integrationMode: 'LIVE',
          website: 'https://hazem-halan.com',
          apiUrl: 'https://hazem-halan.com/api/shipment.php',
          phone: '',
          isActive: false,
        },
      }).catch((e) => console.warn('Could not auto-seed Mega:', e.message));
    }

    if (company?.turboApiKey) {
      await prisma.shippingCompany.updateMany({
        where: {
          companyId,
          providerKey: 'TURBO',
          OR: [{ apiKey: null }, { apiKey: '' }],
        },
        data: {
          apiKey: company.turboApiKey,
          integrationMode: 'LIVE',
        },
      }).catch(() => {});
    }

    if (company?.bostaApiKey) {
      await prisma.shippingCompany.updateMany({
        where: {
          companyId,
          providerKey: 'BOSTA',
          OR: [{ apiKey: null }, { apiKey: '' }],
        },
        data: {
          apiKey: company.bostaApiKey,
          integrationMode: 'LIVE',
        },
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('⚠️ [SHIPPING-COMPANIES] Error ensuring default companies:', err.message);
  }
};

/** Screens preselect the first row of a carrier, so the default account leads the others. */
const defaultAccountsFirst = (list) => {
  for (const providerKey of new Set(list.filter(isAccountRow).map((item) => item.providerKey))) {
    const isAccount = (item) => item.providerKey === providerKey && isAccountRow(item);
    const first = list.findIndex(isAccount);
    const current = list.findIndex((item) => isAccount(item) && describeAccount(item).isDefaultAccount);
    if (current > first) list.splice(first, 0, ...list.splice(current, 1));
  }
  return list;
};

const deduplicateShippingCompanies = (list) => {
  if (!Array.isArray(list) || list.length === 0) return [];
  const seenStandardKeys = new Set();
  const deduped = [];
  // Accounts the merchant added are all real; only older duplicate rows stay hidden.
  const withAccounts = new Set(list.filter(isAccountRow).map((item) => item.providerKey));
  const sorted = [...list].sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    const byCreatedAt = new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    if (byCreatedAt !== 0) return byCreatedAt;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
  for (const item of sorted) {
    if (withAccounts.has(item.providerKey)) {
      if (isAccountRow(item)) deduped.push(item);
      continue;
    }
    if (item.providerKey && ['QP_EXPRESS', 'BOSTA', 'TURBO', 'HASHTAG', 'MEGA'].includes(item.providerKey)) {
      if (seenStandardKeys.has(item.providerKey)) continue;
      seenStandardKeys.add(item.providerKey);
    }
    deduped.push(item);
  }
  return defaultAccountsFirst(deduped);
};

// Get only active shipping companies for current tenant (for dropdowns, order fulfillment, preparation queue)
router.get('/active-carriers', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    await ensureDefaultShippingCompanies(prisma, companyId);

    const companies = await prisma.shippingCompany.findMany({
      where: { companyId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    const includeAllAccounts = String(req.query.includeAllAccounts || '') === 'true';
    const list = includeAllAccounts ? companies : deduplicateShippingCompanies(companies);
    res.json({ success: true, data: list.map(redactShippingCompany) });
  } catch (error) {
    console.error('Error fetching active shipping companies:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get all shipping companies for the current company with pagination and filters
router.get('/', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    await ensureDefaultShippingCompanies(prisma, companyId);
    const { page, limit, search, status, integrationMode, all } = req.query;

    const where = { companyId };

    if (status === 'active') {
      where.isActive = true;
    } else if (status === 'inactive') {
      where.isActive = false;
    }

    if (integrationMode && integrationMode !== 'ALL') {
      where.integrationMode = integrationMode;
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
      ];
    }

    // If 'all' is explicitly requested or no pagination query is passed, return full list (for dropdowns)
    const isPaginated = page !== undefined || (limit !== undefined && all !== 'true');

    const includeAllAccounts = String(req.query.includeAllAccounts || '') === 'true';
    if (!isPaginated) {
      const companies = await prisma.shippingCompany.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });
      return res.json({
        success: true,
        data: (includeAllAccounts ? companies : deduplicateShippingCompanies(companies)).map(redactShippingCompany),
      });
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const take = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * take;

    const [total, companies] = await Promise.all([
      prisma.shippingCompany.count({ where }),
      prisma.shippingCompany.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
    ]);

    const dedupedCompanies = (includeAllAccounts ? companies : deduplicateShippingCompanies(companies)).map(redactShippingCompany);
    const totalPages = Math.ceil(total / take) || 1;

    res.json({
      success: true,
      data: dedupedCompanies,
      pagination: {
        total,
        page: pageNum,
        limit: take,
        totalPages,
      },
    });
  } catch (error) {
    console.error('Error fetching shipping companies:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Add temporary demo providers for UAT/sandbox flows.
router.post('/demo-carriers', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;

    const carriers = await shippingProviderService.ensureDemoShippingCompanies(prisma, companyId);

    res.json({
      success: true,
      message: 'تم تجهيز شركات الشحن الديمو',
      data: carriers.map(redactShippingCompany),
    });
  } catch (error) {
    console.error('Error ensuring demo shipping carriers:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Ensure standard shipping providers (QP Express, Bosta, Turbo) are created for company
router.post('/ensure-defaults', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    await ensureDefaultShippingCompanies(prisma, companyId);
    const companies = await prisma.shippingCompany.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      success: true,
      message: 'تم تجهيز شركات الشحن المعتمدة بنجاح',
      data: companies.map(redactShippingCompany),
    });
  } catch (error) {
    console.error('Error ensuring default shipping carriers:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/v1/shipping-companies/network - Get available shipping companies on MaxP Network
router.get('/network', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;

    const policies = await prisma.shippingPolicySettings.findMany({
      where: {
        companyId: { not: companyId },
      },
    });

    if (!policies || policies.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const companyIds = policies.map((p) => p.companyId).filter(Boolean);
    const companies = await prisma.company.findMany({
      where: {
        id: { in: companyIds },
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        logo: true,
        phone: true,
        email: true,
        website: true,
      },
    });

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const activePolicies = policies.filter((p) => companyMap.has(p.companyId));

    if (!activePolicies.length) {
      return res.json({ success: true, data: [] });
    }

    const networkCarriers = await Promise.all(
      activePolicies.map(async (p) => {
        const comp = companyMap.get(p.companyId);
        const clientMerchant = await prisma.merchant.findFirst({
          where: {
            companyId: p.companyId,
            linkedCompanyId: companyId,
            isActive: true,
          },
          select: { id: true, name: true, commissionRate: true },
        });

        return {
          companyId: p.companyId,
          name: comp?.name || 'شركة شحن MaxP',
          logo: comp?.logo || null,
          phone: comp?.phone || null,
          email: comp?.email || null,
          website: comp?.website || null,
          operatingModel: p.operatingModel,
          intakeMode: p.intakeMode,
          isLinked: Boolean(clientMerchant),
          merchantId: clientMerchant?.id || null,
        };
      })
    );

    return res.json({ success: true, data: networkCarriers });
  } catch (error) {
    console.error('Error fetching network shipping companies:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Get single shipping company by ID or slug
router.get('/:idOrSlug', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { idOrSlug } = req.params;
    const { companyId } = req.user;

    let company;
    
    // Try to find by slug first (if it looks like a slug - no cuid format)
    if (!idOrSlug.startsWith('cml') && !idOrSlug.startsWith('clr')) {
      company = await prisma.shippingCompany.findFirst({
        where: { 
          slug: idOrSlug,
          companyId 
        }
      });
    }
    
    // If not found by slug, try by ID
    if (!company) {
      company = await prisma.shippingCompany.findFirst({
        where: { 
          id: idOrSlug,
          companyId 
        }
      });
    }

    if (!company) {
      return res.status(404).json({ success: false, error: 'لم يتم العثور على الشركة' });
    }

    res.json({ success: true, data: redactShippingCompany(company) });
  } catch (error) {
    console.error('Error fetching shipping company:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create a new shipping company
router.post('/', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const { name, slug, phone, email, website, apiKey, apiUrl, isActive } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, error: 'اسم الشركة مطلوب' });
    }

    const triggerValidation = validateShipmentCreateTrigger(req.body);
    if (!triggerValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: triggerValidation.message,
        error: triggerValidation.message,
      });
    }

    // Auto-generate slug if not provided
    const companySlug = slug || buildSlug(name);
    const providerFields = buildProviderFields({ ...req.body, slug: companySlug });

    // The carrier is already connected: this is another account, it must not replace the first one's key.
    if (ACCOUNT_PROVIDERS[providerFields.providerKey]) {
      const { label } = ACCOUNT_PROVIDERS[providerFields.providerKey];
      if (await isCarrierConnected(prisma, companyId, providerFields.providerKey)) {
        const incoming = shippingProviderService.safeJsonParse(providerFields.settings, {});
        const account = await addCarrierAccount(prisma, companyId, providerFields.providerKey, {
          ...incoming,
          name,
          apiKey: apiKey || incoming.apiKey,
        });
        return res.json({ success: true, data: redactShippingCompany(account), message: `تمت إضافة حساب ${label}` });
      }
    }

    if (providerFields.providerKey === 'MAXP_NETWORK') {
      const parsedSettings = shippingProviderService.safeJsonParse(providerFields.settings, {});
      const linkedCompanyId = req.body.linkedCompanyId || parsedSettings.linkedCompanyId;
      if (!linkedCompanyId) {
        return res.status(400).json({ success: false, error: 'يجب تحديد شركة الشحن المزوّدة من شبكة MaxP' });
      }

      const clientMerchant = await prisma.merchant.findFirst({
        where: {
          companyId: linkedCompanyId,
          linkedCompanyId: companyId,
          isActive: true,
        },
      });

      if (!clientMerchant) {
        return res.status(400).json({ success: false, error: 'غير مربوط بشركة شحن', reason: 'MERCHANT_NOT_LINKED' });
      }
    }

    let finalApiUrl = apiUrl;
    if (providerFields.providerKey === 'QP_EXPRESS' && !finalApiUrl) {
      finalApiUrl = 'https://qpxpress.com:8001';
    }

    if (providerFields.providerKey === 'QP_EXPRESS') {
      const parsedSettings = shippingProviderService.safeJsonParse(providerFields.settings, {});
      const username = parsedSettings.username || req.body.username;
      const password = parsedSettings.password || req.body.password;
      if (username && password && !parsedSettings.customerId) {
        try {
          const QpExpressApiClient = require('../services/qpExpress/qpExpressApiClient');
          const client = new QpExpressApiClient({
            username,
            password,
            baseUrl: finalApiUrl || 'https://qpxpress.com:8001',
          });
          await client.getAccessToken();
          const profile = await client.fetchCustomerProfile();
          if (profile && profile.id) {
            parsedSettings.customerId = Number(profile.id);
            if (!parsedSettings.pickupAddress && profile.address) {
              parsedSettings.pickupAddress = profile.address;
            }
            parsedSettings.customerName = profile.company_name || profile.full_name;
            providerFields.settings = shippingProviderService.safeJsonStringify(parsedSettings);
          }
        } catch (e) {
          console.warn('⚠️ [QP_EXPRESS] Non-blocking auto-detect profile error on create:', e.message);
        }
      }
    }

    if (providerFields.providerKey === 'HASHTAG' && !finalApiUrl) {
      finalApiUrl = 'https://hashtag-express.com/app';
    }

    if (providerFields.providerKey === 'HASHTAG') {
      providerFields.settings = encryptHashtagSettings(providerFields.settings, null);
    }

    if (providerFields.providerKey === 'MEGA' && !finalApiUrl) {
      finalApiUrl = 'https://hazem-halan.com/api/shipment.php';
    }

    if (providerFields.providerKey === 'MEGA') {
      providerFields.settings = encryptMegaSettings(providerFields.settings, null);
    }

    const company = await prisma.shippingCompany.create({
      data: {
        name,
        slug: companySlug,
        phone,
        email,
        website,
        apiKey: providerFields.providerKey === 'HASHTAG' || providerFields.providerKey === 'MEGA' ? null : apiKey,
        apiUrl: finalApiUrl,
        ...providerFields,
        isActive: isActive !== undefined ? isActive : true,
        companyId
      }
    });

    if (providerFields.providerKey === 'BOSTA' && apiKey) {
      await prisma.company.update({
        where: { id: companyId },
        data: { bostaApiKey: apiKey, bostaEnabled: isActive !== undefined ? isActive : true },
      }).catch(err => console.warn('Non-blocking bosta sync error:', err.message));
    }

    if (providerFields.providerKey === 'TURBO') {
      const parsedSettings = shippingProviderService.safeJsonParse(providerFields.settings, {});
      if (apiKey) {
        const autoCreate = parsedSettings.autoCreateShipments !== undefined
          ? Boolean(parsedSettings.autoCreateShipments)
          : false;
        const clientCode = parsedSettings.mainClientCode || parsedSettings.clientCode || parsedSettings.customerId;
        const parsedClientCode = clientCode ? parseInt(String(clientCode).replace(/\D/g, ''), 10) : undefined;
        const senderNum = parsedSettings.senderNumber || parsedSettings.phone || parsedSettings.senderPhone || undefined;

        await prisma.company.update({
          where: { id: companyId },
          data: {
            turboApiKey: apiKey,
            turboEnabled: isActive !== undefined ? isActive : true,
            turboAutoCreate: autoCreate,
            ...(parsedClientCode && !isNaN(parsedClientCode) ? { turboMainClientCode: parsedClientCode } : {}),
            ...(senderNum ? { turboSenderNumber: String(senderNum) } : {}),
          },
        }).catch(err => console.warn('Non-blocking turbo sync error:', err.message));
      }
      await syncTurboAiSettingsToCompany(prisma, companyId, parsedSettings);
    }

    res.json({ success: true, data: redactShippingCompany(company) });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, error: error.message });
    console.error('Error creating shipping company:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update a shipping company
router.put('/:id', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { id } = req.params;
    const { companyId } = req.user;
    const { name, slug, phone, email, website, apiKey, apiUrl, isActive } = req.body;

    // Check if company exists and belongs to user
    const existing = await prisma.shippingCompany.findFirst({
      where: { id, companyId }
    });

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Company not found' });
    }

    const triggerValidation = validateShipmentCreateTrigger(req.body);
    if (!triggerValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: triggerValidation.message,
        error: triggerValidation.message,
      });
    }

    // Auto-generate slug if name changed and no slug provided
    let companySlug = slug;
    if (!companySlug && name && name !== existing.name && !isAccountRow(existing)) {
      companySlug = buildSlug(name);
    }
    const providerFields = buildProviderFields(
      { ...req.body, slug: companySlug || existing.slug },
      existing,
    );
    // The form is not given the stored secrets, so a blank one means "unchanged".
    const nextApiKey = apiKey || existing.apiKey;
    providerFields.settings = keepAccountMark(
      keepStoredSecrets(providerFields.settings, existing.settings),
      existing,
    );
    const carrierAccounts = await loadCarrierAccounts(prisma, companyId, existing.providerKey);
    // The company fields mirror the default account only.
    const isOtherAccount = carrierAccounts.multi && carrierAccounts.defaultAccount.id !== id;
    if (isActive === false && mustChooseDefaultFirst(carrierAccounts, id)) {
      return res.status(400).json({ success: false, error: CHOOSE_DEFAULT_FIRST });
    }

    if (providerFields.providerKey === 'MAXP_NETWORK') {
      const parsedSettings = shippingProviderService.safeJsonParse(providerFields.settings, {});
      const linkedCompanyId = req.body.linkedCompanyId || parsedSettings.linkedCompanyId || existing.linkedCompanyId;
      if (!linkedCompanyId) {
        return res.status(400).json({ success: false, error: 'يجب تحديد شركة الشحن المزوّدة من شبكة MaxP' });
      }

      const clientMerchant = await prisma.merchant.findFirst({
        where: {
          companyId: linkedCompanyId,
          linkedCompanyId: companyId,
          isActive: true,
        },
      });

      if (!clientMerchant) {
        return res.status(400).json({ success: false, error: 'غير مربوط بشركة شحن', reason: 'MERCHANT_NOT_LINKED' });
      }
    }

    let finalApiUrl = apiUrl !== undefined ? apiUrl : existing.apiUrl;
    if (providerFields.providerKey === 'QP_EXPRESS' && !finalApiUrl) {
      finalApiUrl = 'https://qpxpress.com:8001';
    }

    if (providerFields.providerKey === 'QP_EXPRESS') {
      const parsedSettings = shippingProviderService.safeJsonParse(providerFields.settings, {});
      const username = parsedSettings.username || req.body.username;
      const password = parsedSettings.password || req.body.password;
      if (username && password && !parsedSettings.customerId) {
        try {
          const QpExpressApiClient = require('../services/qpExpress/qpExpressApiClient');
          const client = new QpExpressApiClient({
            username,
            password,
            baseUrl: finalApiUrl || 'https://qpxpress.com:8001',
          });
          await client.getAccessToken();
          const profile = await client.fetchCustomerProfile();
          if (profile && profile.id) {
            parsedSettings.customerId = Number(profile.id);
            if (!parsedSettings.pickupAddress && profile.address) {
              parsedSettings.pickupAddress = profile.address;
            }
            parsedSettings.customerName = profile.company_name || profile.full_name;
            providerFields.settings = shippingProviderService.safeJsonStringify(parsedSettings);
          }
        } catch (e) {
          console.warn('⚠️ [QP_EXPRESS] Non-blocking auto-detect profile error on update:', e.message);
        }
      }
    }

    if (providerFields.providerKey === 'HASHTAG' && !finalApiUrl) {
      finalApiUrl = 'https://hashtag-express.com/app';
    }

    if (providerFields.providerKey === 'HASHTAG') {
      providerFields.settings = encryptHashtagSettings(providerFields.settings, existing.settings);
    }

    if (providerFields.providerKey === 'MEGA' && !finalApiUrl) {
      finalApiUrl = 'https://hazem-halan.com/api/shipment.php';
    }

    if (providerFields.providerKey === 'MEGA') {
      providerFields.settings = encryptMegaSettings(providerFields.settings, existing.settings);
    }

    const updated = await prisma.shippingCompany.update({
      where: { id },
      data: {
        name: name !== undefined ? name : existing.name,
        slug: companySlug !== undefined ? companySlug : existing.slug,
        phone: phone !== undefined ? phone : existing.phone,
        email: email !== undefined ? email : existing.email,
        website: website !== undefined ? website : existing.website,
        apiKey: providerFields.providerKey === 'HASHTAG' || providerFields.providerKey === 'MEGA' ? null : nextApiKey,
        apiUrl: finalApiUrl,
        ...providerFields,
        isActive: isActive !== undefined ? isActive : existing.isActive,
      },
    });

    if (carrierAccounts.multi) await shareAccountSettings(prisma, companyId, updated);

    if (providerFields.providerKey === 'BOSTA' && !isOtherAccount) {
      if (nextApiKey) {
        await prisma.company.update({
          where: { id: companyId },
          data: { bostaApiKey: nextApiKey, bostaEnabled: isActive !== undefined ? isActive : existing.isActive },
        }).catch(err => console.warn('Non-blocking bosta sync error:', err.message));
      }
    }

    if (!isOtherAccount && (providerFields.providerKey === 'TURBO' || existing.providerKey === 'TURBO')) {
      const activeStatus = isActive !== undefined ? isActive : existing.isActive;
      const parsedSettings = shippingProviderService.safeJsonParse(
        providerFields.settings !== undefined ? providerFields.settings : existing.settings,
        {}
      );
      const autoCreate = parsedSettings.autoCreateShipments !== undefined
        ? Boolean(parsedSettings.autoCreateShipments)
        : undefined;
      const clientCode = parsedSettings.mainClientCode || parsedSettings.clientCode || parsedSettings.customerId;
      const parsedClientCode = clientCode ? parseInt(String(clientCode).replace(/\D/g, ''), 10) : undefined;
      const senderNum = parsedSettings.senderNumber || parsedSettings.phone || parsedSettings.senderPhone || undefined;

      await prisma.company.update({
        where: { id: companyId },
        data: {
          turboApiKey: nextApiKey || undefined,
          turboEnabled: Boolean(activeStatus && nextApiKey),
          ...(autoCreate !== undefined ? { turboAutoCreate: autoCreate } : {}),
          ...(parsedClientCode && !isNaN(parsedClientCode) ? { turboMainClientCode: parsedClientCode } : {}),
          ...(senderNum ? { turboSenderNumber: String(senderNum) } : {}),
        },
      }).catch(err => console.warn('Non-blocking turbo sync error:', err.message));
      await syncTurboAiSettingsToCompany(prisma, companyId, parsedSettings);
    }

    res.json({ success: true, data: redactShippingCompany(updated), message: 'تم تحديث إعدادات الشركة بنجاح' });
  } catch (error) {
    console.error('Error updating shipping company:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Make an account the one its carrier ships new orders with
router.post('/:id/default-account', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const row = await setDefaultCarrierAccount(getSharedPrismaClient(), req.user.companyId, req.params.id);
    res.json({ success: true, data: redactShippingCompany(row), message: `بقى ${row.name} هو الحساب الافتراضي` });
  } catch (error) {
    if (!error.statusCode) console.error('Error setting default carrier account:', error);
    res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

// Toggle company active status directly
router.patch('/:id/toggle', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { id } = req.params;
    const { companyId } = req.user;
    const { isActive } = req.body;

    const existing = await prisma.shippingCompany.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return res.status(404).json({ success: false, error: 'لم يتم العثور على الشركة' });
    }

    const newStatus = isActive !== undefined ? Boolean(isActive) : !existing.isActive;
    const carrierAccounts = await loadCarrierAccounts(prisma, companyId, existing.providerKey);
    const isOtherAccount = carrierAccounts.multi && carrierAccounts.defaultAccount.id !== id;
    if (!newStatus && mustChooseDefaultFirst(carrierAccounts, id)) {
      return res.status(400).json({ success: false, error: CHOOSE_DEFAULT_FIRST });
    }

    const updated = await prisma.shippingCompany.update({
      where: { id },
      data: { isActive: newStatus },
    });

    if (existing.providerKey === 'TURBO' && !isOtherAccount) {
      await prisma.company.update({
        where: { id: companyId },
        data: { turboEnabled: Boolean(newStatus && existing.apiKey) },
      }).catch(err => console.warn('Non-blocking turbo toggle sync error:', err.message));
    }

    if (existing.providerKey === 'BOSTA' && !isOtherAccount) {
      await prisma.company.update({
        where: { id: companyId },
        data: { bostaEnabled: Boolean(newStatus && existing.apiKey) },
      }).catch(err => console.warn('Non-blocking bosta toggle sync error:', err.message));
    }

    res.json({
      success: true,
      data: redactShippingCompany(updated),
      message: newStatus ? 'تم تفعيل العمل مع الشركة بنجاح' : 'تم إيقاف العمل مع الشركة مؤقتاً',
    });
  } catch (error) {
    console.error('Error toggling company status:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Test connection with carrier API
router.post('/:id/test-connection', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { id } = req.params;
    const { companyId } = req.user;

    const company = await prisma.shippingCompany.findFirst({
      where: { id, companyId },
    });

    if (!company) {
      return res.status(404).json({ success: false, error: 'لم يتم العثور على شركة الشحن' });
    }

    const providerKey = company.providerKey || 'MANUAL';
    const mode = company.integrationMode || 'MANUAL';

    if (mode === 'MANUAL') {
      return res.json({
        success: true,
        status: 'CONNECTED',
        message: 'الأسطول اليدوي جاهز ومفعل للعمل',
      });
    }

    if (mode === 'DEMO') {
      return res.json({
        success: true,
        status: 'CONNECTED',
        message: 'بيئة الشحن التجريبية (Demo Sandbox) متصلة وجاهزة للعمل',
      });
    }

    if (providerKey === 'MAXP_NETWORK') {
      const parsedSettings = shippingProviderService.safeJsonParse(company.settings, {});
      const targetId = company.linkedCompanyId || parsedSettings.linkedCompanyId;
      if (!targetId) {
        return res.status(400).json({ success: false, error: 'غير مربوط بشركة شحن' });
      }
      const clientMerchant = await prisma.merchant.findFirst({
        where: { companyId: targetId, linkedCompanyId: companyId, isActive: true },
      });
      if (!clientMerchant) {
        return res.status(400).json({ success: false, error: 'غير مربوط بشركة شحن' });
      }
      return res.json({
        success: true,
        status: 'CONNECTED',
        data: { customerId: clientMerchant.id, customerName: clientMerchant.name },
        message: 'الاتصال ناجح ومكتمل مع شركة الشحن عبر شبكة MaxP',
      });
    }

    // Saved credentials only ever go to the saved address: a new one needs its own login.
    const requestedUrl = normalizeUrl(req.body?.apiUrl);
    const knownUrls = [company.apiUrl, DEFAULT_API_URLS[providerKey]].map(normalizeUrl);
    const typedLogin =
      (req.body?.username || req.body?.apiName) && (req.body?.password || req.body?.apiPassword);
    if (requestedUrl && !knownUrls.includes(requestedUrl) && !typedLogin) {
      return res.status(400).json({ success: false, error: 'اكتب اسم المستخدم وكلمة المرور لفحص الرابط الجديد' });
    }

    if (providerKey === 'QP_EXPRESS') {
      const settings = shippingProviderService.safeJsonParse(company.settings, {});
      const username = req.body?.username || settings.username || company.apiKey;
      const password = req.body?.password || settings.password;

      if (!username || !password) {
        return res.status(400).json({ success: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور الخاصة بحساب كيو بي إكسبريس' });
      }

      try {
        const QpExpressApiClient = require('../services/qpExpress/qpExpressApiClient');
        const client = new QpExpressApiClient({
          username,
          password,
          baseUrl: req.body?.apiUrl || company.apiUrl || 'https://qpxpress.com:8001',
        });
        await client.getAccessToken();
        const profile = await client.fetchCustomerProfile();

        let customerId = settings.customerId;
        let customerName = settings.customerName || '';
        let address = settings.pickupAddress || '';

        if (profile && profile.id) {
          customerId = Number(profile.id);
          customerName = profile.company_name || profile.full_name || '';
          address = profile.address || address;

          const updatedSettings = {
            ...settings,
            username,
            password,
            customerId,
            customerName,
            pickupAddress: address,
          };

          await prisma.shippingCompany.update({
            where: { id: company.id },
            data: {
              settings: shippingProviderService.safeJsonStringify(updatedSettings),
              isActive: true,
            },
          }).catch((err) => console.warn('Non-blocking settings update error:', err.message));
        }

        return res.json({
          success: true,
          status: 'CONNECTED',
          message: customerName
            ? `تم التحقق والاتصال بنجاح! حساب (${customerName}) - كود عميل #${customerId || 'تلقائي'}`
            : `تم التحقق والاتصال بنجاح بـ QP Express`,
          data: {
            customerId,
            customerName,
            address,
          },
        });
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: `فشل الاتصال بـ QP Express: ${err.message}`,
        });
      }
    }

    if (providerKey === 'BOSTA') {
      const settings = shippingProviderService.safeJsonParse(company.settings, {});
      const apiKey = company.apiKey || settings.apiKey;
      if (!apiKey) {
        return res.status(400).json({ success: false, error: 'يرجى إدخال مفتاح الـ API Key الخاص ببوستا أولاً' });
      }

      try {
        const BostaService = require('../services/bostaService');
        const bosta = new BostaService(apiKey, companyId);
        await bosta.getAllCities();
        return res.json({
          success: true,
          status: 'CONNECTED',
          message: 'تم التحقق من صلاحية مفتاح الـ API والاتصال بشركة بوستا (Bosta) بنجاح',
        });
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: `فشل الاتصال ببوستا: ${err.message}`,
        });
      }
    }

    if (providerKey === 'TURBO') {
      const settings = shippingProviderService.safeJsonParse(company.settings, {});
      const apiKey = (req.body?.apiKey || company.apiKey || settings.apiKey || '').trim();
      const mainClientCode = req.body?.mainClientCode || settings.mainClientCode || company.mainClientCode;

      if (!apiKey) {
        return res.status(400).json({ success: false, error: 'يرجى إدخال مفتاح الـ API Key أولاً' });
      }

      try {
        const TurboService = require('../services/turboService');
        const turbo = new TurboService(apiKey, companyId);
        const axios = require('axios');
        const url = `${turbo.baseUrl}/get-government?main_client_code=${mainClientCode || 37321}&authentication_key=${encodeURIComponent(apiKey)}`;
        const resp = await axios.get(url, {
          headers: { authentication_key: apiKey },
          timeout: 15000,
        });

        const respData = resp.data;
        if (respData && (respData.error || (typeof respData.message === 'string' && respData.message.includes('Invalid authentication key')))) {
          throw new Error(respData.message || respData.error || 'Invalid authentication key');
        }

        return res.json({
          success: true,
          status: 'CONNECTED',
          message: 'تم التحقق والاتصال بنجاح بسيرفر شركة تربو (Turbo)',
        });
      } catch (err) {
        const errMsg = err.response?.data?.message || err.response?.data?.error || err.message;
        return res.status(400).json({
          success: false,
          error: `فحص الاتصال بشركة تربو: ${errMsg}`,
        });
      }
    }

    if (providerKey === 'HASHTAG') {
      const settings = decryptHashtagSettings(company.settings);
      const apiName = req.body?.apiName || req.body?.username || settings.apiName || settings.username || company.apiKey;
      const apiPassword = req.body?.apiPassword || req.body?.password || settings.apiPassword || settings.password;

      if (!apiName || !apiPassword) {
        return res.status(400).json({
          success: false,
          error: 'يرجى إدخال اسم الـ API (API NAME) وكلمة المرور (API PASSWORD) الخاصة بشركة هاشتاج',
        });
      }

      try {
        const HashtagService = require('../services/hashtagService');
        const hashtag = new HashtagService({
          apiName,
          apiPassword,
          apiUrl: req.body?.apiUrl || company.apiUrl,
          createPath: settings.createPath,
          trackPath: settings.trackPath,
          testPath: settings.testPath,
        }, companyId);

        const result = await hashtag.testConnection({ apiName, apiPassword });

        // Durable audit trail of the real provider ping (time + HTTP status), while
        // keeping the encrypted credentials untouched.
        const storedSettings = parseHashtagSettings(company.settings);
        await prisma.shippingCompany.update({
          where: { id: company.id },
          data: {
            settings: JSON.stringify({
              ...storedSettings,
              lastConnectionTestAt: result.testedAt || new Date().toISOString(),
              lastConnectionTestOk: true,
              lastConnectionTestHttpStatus: result.httpStatus || null,
            }),
          },
        }).catch((e) => console.warn('Non-blocking hashtag test-log save error:', e.message));

        return res.json({
          success: true,
          status: 'CONNECTED',
          message: result.message || 'تم التحقق من بيانات الاتصال بشركة هاشتاج بنجاح',
          data: {
            testedAt: result.testedAt,
            httpStatus: result.httpStatus,
          },
        });
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: `فحص الاتصال بشركة هاشتاج: ${err.message}`,
        });
      }
    }

    if (providerKey === 'MEGA') {
      const settings = decryptMegaSettings(company.settings);
      const apiName =
        req.body?.apiName ||
        req.body?.username ||
        req.body?.apiKey ||
        settings.apiName ||
        settings.username ||
        company.apiKey;
      const apiPassword =
        req.body?.apiPassword ||
        req.body?.password ||
        settings.apiPassword ||
        settings.password;

      if (!apiName || !apiPassword) {
        return res.status(400).json({
          success: false,
          error: 'يرجى إدخال اسم الـ API (API NAME) وكلمة المرور (API PASSWORD) الخاصة بشركة ميجا',
        });
      }

      try {
        const MegaService = require('../services/megaService');
        const mega = new MegaService({
          apiName,
          apiPassword,
          apiUrl: req.body?.apiUrl || company.apiUrl,
        }, companyId);

        const result = await mega.testConnection({ apiName, apiPassword });

        // Durable audit trail of the real provider ping (time + HTTP status), while
        // keeping the encrypted credentials untouched.
        const storedSettings = parseMegaSettings(company.settings);
        await prisma.shippingCompany.update({
          where: { id: company.id },
          data: {
            settings: JSON.stringify({
              ...storedSettings,
              lastConnectionTestAt: result.testedAt || new Date().toISOString(),
              lastConnectionTestOk: true,
              lastConnectionTestHttpStatus: result.httpStatus || null,
            }),
          },
        }).catch((e) => console.warn('Non-blocking mega test-log save error:', e.message));

        return res.json({
          success: true,
          status: 'CONNECTED',
          message: result.message || 'تم التحقق من بيانات الاتصال بشركة ميجا بنجاح',
          data: {
            testedAt: result.testedAt,
            httpStatus: result.httpStatus,
          },
        });
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: `فحص الاتصال بشركة ميجا: ${err.message}`,
        });
      }
    }

    if (providerKey === 'LG_EXPRESS') {
      const settings = shippingProviderService.safeJsonParse(company.settings, {});
      const username = req.body?.username || req.body?.apiName || settings.username || settings.apiName || company.apiKey;
      const password = req.body?.password || req.body?.apiPassword || settings.password || settings.apiPassword;
      const apiUrl = req.body?.apiUrl || company.apiUrl || 'https://a2x.lg.accuratess.com:8443/graphql';

      if (!username || !password) {
        return res.status(400).json({
          success: false,
          error: 'يرجى إدخال اسم المستخدم (Username) وكلمة المرور (Password) لـ LG Express',
        });
      }

      try {
        const LgService = require('../services/lgService');
        const lgService = new LgService({ username, password, apiUrl }, companyId);
        const result = await lgService.testConnection({ username, password, apiUrl });
        return res.json({
          success: true,
          status: 'CONNECTED',
          message: result.message || 'تم التحقق من بيانات الاتصال بشركة LG Express بنجاح',
        });
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: `فحص الاتصال بـ LG Express: ${err.message}`,
        });
      }
    }

    if (!company.apiKey) {
      return res.status(400).json({ success: false, error: 'مفتاح الـ API Key غير مكتمل' });
    }

    res.json({
      success: true,
      status: 'CONNECTED',
      message: `تم التحقق من إعدادات الاتصال بشركة ${company.name} بنجاح`,
    });
  } catch (error) {
    console.error('Error testing connection:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete a shipping company
router.delete('/:id', verifyToken.authenticateToken, manageCarrierSettings, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { id } = req.params;
    const { companyId } = req.user;

    // Check if company exists and belongs to user
    const existing = await prisma.shippingCompany.findFirst({
      where: { id, companyId }
    });

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Company not found' });
    }

    // 403 Forbidden for built-in / integrated providers
    const BUILTIN_PROVIDER_KEYS = new Set(['TURBO', 'BOSTA', 'QP_EXPRESS', 'HASHTAG', 'MEGA', 'LG_EXPRESS', 'BOSTA_DEMO', 'MYLERZ_DEMO', 'ARAMEX_DEMO']);
    const BUILTIN_SLUGS = new Set(['turbo', 'bosta', 'qp-express', 'qp_express', 'hashtag', 'hashtag-express', 'mega', 'lg-express']);
    const normKey = String(existing.providerKey || '').trim().toUpperCase();
    const normSlug = String(existing.slug || '').trim().toLowerCase();
    const { accountRole, isDefaultAccount } = describeAccount(existing);
    const isRemovableAccount = accountRole === 'extra' && !isDefaultAccount;
    if (isRemovableAccount) {
      const used = await prisma.shipment.count({ where: { companyId, shippingCompanyId: id } });
      if (used > 0) {
        return res.status(400).json({ success: false, error: 'الحساب عليه شحنات، ممكن توقفه بدل ما تحذفه' });
      }
    } else if (BUILTIN_PROVIDER_KEYS.has(normKey) || BUILTIN_SLUGS.has(normSlug)) {
      return res.status(403).json({
        success: false,
        message: 'شركات الشحن المدمجة لا يمكن حذفها',
        error: 'شركات الشحن المدمجة لا يمكن حذفها'
      });
    }

    await prisma.shippingCompany.delete({
      where: { id }
    });

    res.json({ success: true, message: 'Company deleted successfully' });
  } catch (error) {
    console.error('Error deleting shipping company:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
