const crypto = require('crypto');
const { getSharedPrismaClient, executeWithRetry } = require('../services/sharedDatabase');
const FacebookAdsService = require('../services/facebookAdsService');
const agencyMetaSync = require('../services/agencyMetaSyncService');
const { resolveSystemUserDirectToken } = require('../services/facebookSystemUserTokenService');
const agencyFinanceBridge = require('../services/agencyFinanceBridgeService');
const agencyAdCustody = require('../services/agencyAdCustodyConsumptionService');
const agencySyncMergeService = require('../services/agencySyncMergeService');
const agencyArchive = require('../services/agencyArchiveService');
const agencyArchiveFinanceGuard = require('../services/agencyArchiveFinanceGuard');
const agencyInvoiceExport = require('../services/agencyInvoiceExportService');
const agencyClientAccount = require('../services/agencyClientAccountService');
// حاسبة الفواتير المشتركة (نفس المصدر للشاشة والتصدير والكرون).
const { buildClientStatement } = require('../services/agencyStatementService');
const agencyReport = require('../services/agencyReportService');
const companyPublicUrl = require('../utils/companyPublicUrl');
const {
    AGENCY_APPROVAL_ACTION_DEFS,
    normalizeApprovalModes,
    sanitizeApprovalModes,
} = require('../services/agencyApprovalPolicy');
const { filterActiveCompanyAppSlugs } = require('../middleware/checkAppAccess');
const agencyPartnershipService = require('../services/agencyPartnershipService');
const agencyVaultService = require('../services/agencyVaultService');

/** إعادة بناء settings كاملة مع agencyData محدّث — لازم تحافظ على باقي المفاتيح. */
function buildSettingsWithAgencyData(settingsRaw, agencyData) {
    let current = {};
    try {
        current = typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : (settingsRaw || {});
    } catch (e) {
        current = {};
    }
    if (!current || typeof current !== 'object') current = {};
    current.agencyData = agencyData;
    return JSON.stringify(current);
}

function httpError(statusCode, message, code) {
    const err = new Error(message);
    err.statusCode = statusCode;
    err.code = code;
    return err;
}

/** توحيد معرف الحساب الإعلاني يدويًا: يقبل 123 أو act_123 ويرجّع act_123. */
function parseClientAdAccountId(value) {
    const raw = String(value ?? '').trim().replace(/\s+/g, '');
    if (!raw) return { value: '' };
    const digits = raw.replace(/^act_/i, '');
    if (!/^\d{5,}$/.test(digits)) {
        return {
            error: 'معرف الحساب الإعلاني غير صحيح — اكتب أرقام الحساب فقط أو act_123456789',
            code: 'INVALID_AD_ACCOUNT_ID',
        };
    }
    return { value: `act_${digits}` };
}

function parseAgencyData(settingsRaw) {
    if (!settingsRaw) return { clients: [], approvals: [], settings: {} };
    let parsed = {};
    try {
        parsed = typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : settingsRaw;
    } catch (e) {
        parsed = {};
    }
    const agencyData = parsed.agencyData && typeof parsed.agencyData === 'object' ? parsed.agencyData : {};
    return {
        // أي مفتاح تاني (proposals / visualIdentity / archive ...) لازم يمر زي ما هو،
        // وإلا أي حفظ من هنا بيمسحه من settings.
        ...agencyData,
        clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
        approvals: Array.isArray(agencyData.approvals) ? agencyData.approvals : [],
        settings: agencyData.settings || {},
        // كتالوج خدمات الوكالة — لازم يتحفظ مع كل كتابة agencyData وإلا يتمسح
        services: Array.isArray(agencyData.services) ? agencyData.services : [],
        // أنشطة ومهام وتذكيرات الوكالة المجدولة
        tasks: Array.isArray(agencyData.tasks) ? agencyData.tasks : [],
    };
}

/** هوية اللي عمل الحركة — تتسجل مع سجل الأرشيف. */
function archiveActor(req) {
    const user = req.user || {};
    return {
        userId: user.id || user.userId || null,
        userName: [user.firstName, user.lastName].filter(Boolean).join(' ') || null,
    };
}

/**
 * تقليم الأرشيف المنتهي (30 يوم) — يتنفّذ على القراءة عشان الحذف التلقائي يبان فورًا.
 * حارس مالي: أي سجل فيه دفعة لسه فلوسها في الخزينة ما بيتحذفش (المصدر يفضل موجود).
 */
async function purgeArchiveIfNeeded(prisma, companyId, agencyData) {
    try {
        const { removed } = await agencyArchiveFinanceGuard.purgeExpiredSafely(prisma, companyId, agencyData);
        return removed;
    } catch (error) {
        console.error('[AGENCY] purgeExpired archive failed:', error.message);
        return 0;
    }
}

/** إعادة حساب إجماليات الشهر من سجلات الأيام — مشترك بين حذف/استرجاع سجل أداء. */
function recalcMonthlyFromDaily(client, month, options = {}) {
    if (!Array.isArray(client.dailyLogs)) client.dailyLogs = [];
    if (!Array.isArray(client.monthlyLogs)) client.monthlyLogs = [];

    const monthDailyLogs = client.dailyLogs.filter((d) => d.date && d.date.startsWith(month));
    const sum = (key) => monthDailyLogs.reduce((acc, d) => acc + (Number(d[key]) || 0), 0);
    const totals = {
        adSpend: sum('adSpend'),
        salesRevenue: sum('salesRevenue'),
        ordersCount: sum('ordersCount'),
        unitsSold: sum('unitsSold'),
    };

    const logIdx = client.monthlyLogs.findIndex((l) => l.month === month);
    if (logIdx !== -1) {
        client.monthlyLogs[logIdx] = {
            ...client.monthlyLogs[logIdx],
            ...totals,
            updatedAt: new Date().toISOString(),
        };
    } else if (options.createIfMissing) {
        // الاسترجاع بيرجّع أرقام الشهر كاملة حتى لو ملخّص الشهر مش موجود.
        client.monthlyLogs.push({
            month,
            ...totals,
            isPaid: false,
            notes: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });
    }

    if (month === new Date().toISOString().slice(0, 7)) {
        client.currentSpend = totals.adSpend;
        client.monthlySales = totals.salesRevenue;
        client.monthlyOrders = totals.ordersCount;
        client.monthlyUnits = totals.unitsSold;
    }

    client.updatedAt = new Date().toISOString();
    return totals;
}

// ==========================================================================
// Agency settings — هوية الوكالة، الفوترة، التشغيل (JSON داخل agencyData.settings)
// ==========================================================================

const AGENCY_SETTINGS_DEFAULTS = {
    profile: {
        agencyName: '',
        legalName: '',
        phone: '',
        email: '',
        website: '',
        address: '',
        taxId: '',
        commercialRegister: '',
    },
    billing: {
        currency: 'ج.م',
        invoicePrefix: 'INV',
        paymentTermsDays: 7,
        invoiceFooter: '',
    },
    operations: {
        approvalLinkExpiryDays: 0,
        budgetWarningPercent: 85,
        budgetCriticalPercent: 100,
    },
    approvalModes: normalizeApprovalModes({}),
};

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

function cleanAgencyText(value, maxLength) {
    if (value === null || value === undefined) return '';
    return String(value).trim().slice(0, maxLength);
}

function clampAgencyInt(value, fallback, min, max) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

/** دمج الإعدادات المحفوظة مع الافتراضيات — أي JSON قديم أو تالف ما بيكسرش الشاشة. */
function normalizeAgencySettings(rawSettings) {
    const raw = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    const profile = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
    const billing = raw.billing && typeof raw.billing === 'object' ? raw.billing : {};
    const operations = raw.operations && typeof raw.operations === 'object' ? raw.operations : {};

    const warning = clampAgencyInt(operations.budgetWarningPercent, AGENCY_SETTINGS_DEFAULTS.operations.budgetWarningPercent, 1, 100);
    const critical = clampAgencyInt(operations.budgetCriticalPercent, AGENCY_SETTINGS_DEFAULTS.operations.budgetCriticalPercent, warning, 300);

    return {
        profile: {
            agencyName: cleanAgencyText(profile.agencyName, 160),
            legalName: cleanAgencyText(profile.legalName, 160),
            phone: cleanAgencyText(profile.phone, 40),
            email: cleanAgencyText(profile.email, 160),
            website: cleanAgencyText(profile.website, 200),
            address: cleanAgencyText(profile.address, 300),
            taxId: cleanAgencyText(profile.taxId, 80),
            commercialRegister: cleanAgencyText(profile.commercialRegister, 80),
        },
        billing: {
            currency: cleanAgencyText(billing.currency, 8) || AGENCY_SETTINGS_DEFAULTS.billing.currency,
            invoicePrefix:
                cleanAgencyText(billing.invoicePrefix, 8).replace(/[^a-zA-Z0-9]/g, '').toUpperCase() ||
                AGENCY_SETTINGS_DEFAULTS.billing.invoicePrefix,
            paymentTermsDays: clampAgencyInt(
                billing.paymentTermsDays,
                AGENCY_SETTINGS_DEFAULTS.billing.paymentTermsDays,
                0,
                365,
            ),
            invoiceFooter: cleanAgencyText(billing.invoiceFooter, 500),
        },
        operations: {
            approvalLinkExpiryDays: clampAgencyInt(
                operations.approvalLinkExpiryDays,
                AGENCY_SETTINGS_DEFAULTS.operations.approvalLinkExpiryDays,
                0,
                365,
            ),
            budgetWarningPercent: warning,
            budgetCriticalPercent: critical,
        },
        approvalModes: normalizeApprovalModes(raw.approvalModes),
        updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
        updatedBy: raw.updatedBy ? String(raw.updatedBy) : null,
    };
}

function getAgencySettings(agencyData) {
    return normalizeAgencySettings(agencyData?.settings);
}

/** الحقول المسموح للواجهة بتعديلها فقط — مفيش تمرير مباشر لـ req.body. */
function sanitizeAgencySettingsInput(input, previousSettings) {
    const prev = normalizeAgencySettings(previousSettings);
    const src = input && typeof input === 'object' ? input : {};
    const profile = src.profile && typeof src.profile === 'object' ? src.profile : {};
    const billing = src.billing && typeof src.billing === 'object' ? src.billing : {};
    const operations = src.operations && typeof src.operations === 'object' ? src.operations : {};

    const pickText = (source, key, fallback, maxLength) =>
        hasOwn(source, key) ? cleanAgencyText(source[key], maxLength) : fallback;

    const warning = hasOwn(operations, 'budgetWarningPercent')
        ? clampAgencyInt(operations.budgetWarningPercent, prev.operations.budgetWarningPercent, 1, 100)
        : prev.operations.budgetWarningPercent;

    const critical = hasOwn(operations, 'budgetCriticalPercent')
        ? clampAgencyInt(operations.budgetCriticalPercent, prev.operations.budgetCriticalPercent, warning, 300)
        : Math.max(prev.operations.budgetCriticalPercent, warning);

    const prefix = hasOwn(billing, 'invoicePrefix')
        ? cleanAgencyText(billing.invoicePrefix, 8).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
        : prev.billing.invoicePrefix;

    return {
        profile: {
            agencyName: pickText(profile, 'agencyName', prev.profile.agencyName, 160),
            legalName: pickText(profile, 'legalName', prev.profile.legalName, 160),
            phone: pickText(profile, 'phone', prev.profile.phone, 40),
            email: pickText(profile, 'email', prev.profile.email, 160),
            website: pickText(profile, 'website', prev.profile.website, 200),
            address: pickText(profile, 'address', prev.profile.address, 300),
            taxId: pickText(profile, 'taxId', prev.profile.taxId, 80),
            commercialRegister: pickText(profile, 'commercialRegister', prev.profile.commercialRegister, 80),
        },
        billing: {
            currency: hasOwn(billing, 'currency')
                ? cleanAgencyText(billing.currency, 8) || prev.billing.currency
                : prev.billing.currency,
            invoicePrefix: prefix || AGENCY_SETTINGS_DEFAULTS.billing.invoicePrefix,
            paymentTermsDays: hasOwn(billing, 'paymentTermsDays')
                ? clampAgencyInt(billing.paymentTermsDays, prev.billing.paymentTermsDays, 0, 365)
                : prev.billing.paymentTermsDays,
            invoiceFooter: pickText(billing, 'invoiceFooter', prev.billing.invoiceFooter, 500),
        },
        operations: {
            approvalLinkExpiryDays: hasOwn(operations, 'approvalLinkExpiryDays')
                ? clampAgencyInt(
                      operations.approvalLinkExpiryDays,
                      prev.operations.approvalLinkExpiryDays,
                      0,
                      365,
                  )
                : prev.operations.approvalLinkExpiryDays,
            budgetWarningPercent: warning,
            budgetCriticalPercent: critical,
        },
        approvalModes: hasOwn(src, 'approvalModes')
            ? sanitizeApprovalModes(src.approvalModes, prev.approvalModes)
            : prev.approvalModes,
    };
}

/** رابط الاعتماد بينتهي بعد عدد أيام محدد (0 = بدون انتهاء). */
function isApprovalLinkExpired(approval, expiryDays) {
    const days = Number(expiryDays) || 0;
    if (days <= 0) return false;
    const createdAt = new Date(approval?.createdAt || approval?.updatedAt || 0).getTime();
    if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
    return Date.now() - createdAt > days * 86400000;
}

/**
 * مراحل الاعتماد: التصميم بيتعمل مراجعة داخلية الأول (INTERNAL_REVIEW)،
 * وبعدين يتبعت للعميل (CLIENT_REVIEW)، وبعدها APPROVED أو CHANGES_REQUESTED.
 */
const APPROVAL_STAGES = ['INTERNAL_REVIEW', 'CLIENT_REVIEW', 'APPROVED', 'CHANGES_REQUESTED'];

function normalizeApprovalStatus(value, fallback = 'INTERNAL_REVIEW') {
    const raw = String(value || '').trim().toUpperCase();
    if (APPROVAL_STAGES.includes(raw)) return raw;
    // الحالات القديمة (lowercase) اللي اتخزنت قبل المراحل
    const legacy = String(value || '').trim().toLowerCase();
    if (legacy === 'pending') return 'CLIENT_REVIEW';
    if (legacy === 'approved') return 'APPROVED';
    if (legacy === 'changes_requested') return 'CHANGES_REQUESTED';
    return fallback;
}

/** حقول الموافقة اللي العميل/الفريق يقدر يغيّرها من التحديث — الباقي ملك السيرفر. */
const APPROVAL_EDITABLE_FIELDS = [
    'title',
    'description',
    'type',
    'campaignName',
    'platform',
    'channel',
    'creativeUrl',
    'mediaUrl',
    'copyText',
    'targetAudience',
    'deadline',
    'status',
];

/**
 * حقول الأرقام/الفلوس في ملف العميل. أي قيمة سالبة أو غير رقمية مرفوضة —
 * قبل كده عميل بـ baseRetainer = -5000 كان بينزل إيراد الوكالة في النظرة العامة.
 */
const AGENCY_MONEY_FIELDS = [
    'monthlyBudget',
    'currentSpend',
    'baseRetainer',
    'monthlyRetainer',
    'pricingRate',
    'feePerOrder',
    'feePerItem',
    'monthlySales',
    'monthlyOrders',
    'monthlyUnits',
];

const VALID_CLIENT_PRICING_MODELS = new Set([
    'RETAINER',
    'PERCENT_SPEND',
    'PERCENT_SALES',
    'FIXED_ORDER',
    'FIXED_ITEM',
    'HYBRID',
]);

const VALID_CLIENT_HYBRID_TYPES = new Set([
    'PERCENT_SPEND',
    'PERCENT_SALES',
    'FIXED_ORDER',
]);

/** حقول بيملكها السيرفر — التحديث الجزئي مايلمسهاش (منع mass assignment). */
const AGENCY_PROTECTED_CLIENT_FIELDS = [
    'id',
    'payments',
    'extraServices',
    'services',
    'monthlyLogs',
    'dailyLogs',
    'expenses',
    'createdAt',
    'archive',
];

function findInvalidMoneyField(payload) {
    if (!payload || typeof payload !== 'object') return null;
    for (const field of AGENCY_MONEY_FIELDS) {
        const raw = payload[field];
        if (raw === undefined || raw === null || raw === '') continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) return { field, reason: 'invalid' };
        if (value < 0) return { field, reason: 'negative' };
    }
    return null;
}

function invalidMoneyResponse(res, invalid) {
    return res.status(400).json({
        success: false,
        code: invalid.reason === 'negative' ? 'NEGATIVE_AMOUNT' : 'INVALID_AMOUNT',
        message:
            invalid.reason === 'negative'
                ? 'القيم المالية لا تقبل أرقامًا سالبة'
                : 'قيمة رقمية غير صالحة في بيانات العميل',
        field: invalid.field,
    });
}

/**
 * قراءة-تعديل-كتابة تحت قفل الشركة.
 * كل handler بيضيف/يعدّل صفوف (عميل، خدمة، موافقة) لازم يعدي من هنا —
 * وإلا نسخة قديمة بتكتب فوق الجديدة وتضيع الشغل (lost update).
 */
async function mutateAgencyData(prisma, companyId, mutate) {
    let result;
    await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
        const company = await tx.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        result = await mutate(agencyData, tx);

        let currentSettings = {};
        try {
            currentSettings = typeof company?.settings === 'string' ? JSON.parse(company.settings) : (company?.settings || {});
        } catch (e) {
            currentSettings = {};
        }
        currentSettings.agencyData = agencyData;
        await tx.company.update({
            where: { id: companyId },
            data: { settings: JSON.stringify(currentSettings) },
        });
    });
    return result;
}

/**
 * كتابة نتيجة مزامنة الأداء بأمان (P0.5).
 *
 * المزامنة بتحصل بعد نداء ميتا (ثواني)، وأي دفعة/خدمة اتسجلت في النافذة دي لازم تفضل.
 * فبدل ما نكتب المستند كامل بنسخة قديمة، بنقرأ الإعدادات جوّه قفل الشركة وبنعمل
 * دمج لحقول الأداء فقط فوق النسخة الطازجة.
 */
async function saveClientSyncResult(prisma, companyId, clientId, syncedClient, label = 'sync') {
    let saved = false;
    await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
        const company = await tx.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });

        const freshAgencyData = parseAgencyData(company?.settings);
        const freshClient = (freshAgencyData.clients || []).find((c) => c.id === clientId);
        if (!freshClient) {
            const err = new Error('العميل مش موجود');
            err.statusCode = 404;
            throw err;
        }

        agencySyncMergeService.mergeSyncIntoClient(freshClient, syncedClient);
        if (!freshClient.adAccountId && syncedClient?.adAccountId) {
            freshClient.adAccountId = syncedClient.adAccountId;
        }
        freshClient.updatedAt = syncedClient?.updatedAt || new Date().toISOString();

        await tx.company.update({
            where: { id: companyId },
            data: { settings: buildSettingsWithAgencyData(company?.settings, freshAgencyData) },
        });
        saved = true;
    });

    if (!saved) console.warn(`⚠️ [AGENCY] ${label}: لم يتم حفظ نتيجة المزامنة للعميل ${clientId}`);
    return saved;
}

// Calculation Engine for Agency Profit / Billing Models
// 1. Overview
const getAgencyOverview = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();

        const company = await executeWithRetry(async () => {
            return await prisma.company.findUnique({
                where: { id: companyId },
                include: {
                    platformSubscription: {
                        select: { status: true, nextBillingDate: true },
                    },
                    installedApps: {
                        where: { status: { in: ['ACTIVE', 'TRIAL', 'EXPIRED'] } },
                        select: {
                            status: true,
                            settings: true,
                            activePricingModel: true,
                            trialEndsAt: true,
                            validUntil: true,
                            nextBillingAt: true,
                            app: { select: { slug: true, name: true, monthlyPrice: true, pricingModel: true } },
                        },
                    },
                    _count: {
                        select: {
                            users: true,
                            facebookPages: true,
                        },
                    },
                },
            });
        });

        const agencyData = parseAgencyData(company?.settings);
        const settings = getAgencySettings(agencyData);
        const clients = agencyData.clients;
        const approvals = agencyData.approvals;

        const currentMonth = new Date().toISOString().slice(0, 7); // 'YYYY-MM'

        const totalClients = clients.length;
        // الحالة بتتخزن lowercase من الـ API ('active') — المقارنة لازم تكون case-insensitive
        const activeClients = clients.filter((c) => String(c.status || '').toLowerCase() === 'active').length;
        const totalBudget = clients.reduce((acc, c) => acc + (Number(c.monthlyBudget) || 0), 0);
        const totalSpend = clients.reduce((acc, c) => acc + (Number(c.currentSpend) || 0), 0);

        // الأرقام دي لازم تطابق شاشة الفواتير بالقرش. فبنستخدم نفس الحاسبة (buildClientStatement)
        // بدل حساب تاني هنا — قبل كده النظرة العامة كانت بتتجاهل الدفعات فبتقول "غير محصّل" كامل
        // المبلغ، والفواتير بتقول المتبقي الحقيقي.
        const financePolicy = agencyFinanceBridge.getPolicy(company?.settings);
        const statements = clients.map((client) =>
            buildClientStatement(
                client,
                currentMonth,
                new Map(),
                settings.billing.currency,
                financePolicy.adCustodyAlertThreshold || 0,
            ),
        );

        const totalAgencyRevenue = statements.reduce((sum, s) => sum + (Number(s.totalAmount) || 0), 0);
        const totalRetainers = clients.reduce(
            (acc, c) => acc + (Number(c.baseRetainer !== undefined ? c.baseRetainer : (c.monthlyRetainer || 0)) || 0),
            0,
        );
        const unpaidInvoicesCount = statements.filter((s) => s.paymentStatus !== 'paid').length;
        const totalUncollected = statements.reduce((sum, s) => sum + (Number(s.remainingAmount) || 0), 0);

        const pendingApprovals = approvals.filter(
            (a) => a.status === 'CLIENT_REVIEW' || a.status === 'INTERNAL_REVIEW'
        ).length;

        const installedSlugs = filterActiveCompanyAppSlugs(company?.installedApps || [], company);
        const suiteStatus = {
            hasAgencyPro: installedSlugs.includes('marketing-agency-pro'),
            hasFacebookAds: installedSlugs.includes('facebook-ads-pro'),
            hasUnifiedInbox: installedSlugs.includes('unified-inbox'),
            hasSmartScheduler: installedSlugs.includes('smart-scheduler'),
            hasMindmap: installedSlugs.includes('executable-mindmap'),
            hasAnalytics: installedSlugs.includes('analytics-advanced'),
            hasUgc: installedSlugs.includes('ugc-reviews-pro'),
            hasPixel: installedSlugs.includes('facebook-pixel-capi'),
            hasPages: installedSlugs.includes('facebook-pages-connect'),
            hasAdBudgetPlanner: installedSlugs.includes('ad-budget-planner'),
            hasMonthlyPnl: installedSlugs.includes('monthly-pnl'),
            hasWhatsappBusiness: installedSlugs.includes('whatsapp-business'),
            hasStorePro: installedSlugs.includes('store-pro'),
        };

        // Calculate days left in month for pacing
        const now = new Date();
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const currentDay = now.getDate();
        const expectedPacingPercent = Math.round((currentDay / daysInMonth) * 100);

        // ── صفوف العملاء: إيراد − مصروفات = هامش + توقع + صحة (C1/C2/C3) ──
        const clientIds = new Set(clients.map((c) => c.id));
        const expensesByClient = new Map();
        for (const client of clients) {
            const rows = Array.isArray(client.expenses) ? client.expenses : [];
            const monthExpenses = rows
                .filter((e) => e && (e.kind || 'EXPENSE') === 'EXPENSE')
                .filter((e) => (e.month ? e.month === currentMonth : String(e.date || '').startsWith(currentMonth)))
                .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
            expensesByClient.set(client.id, monthExpenses);
        }

        const approvalsByClient = new Map();
        for (const a of approvals) {
            const key = a.clientId;
            if (!key || !clientIds.has(key)) continue;
            const bucket = approvalsByClient.get(key) || { pending: 0 };
            if (normalizeApprovalStatus(a.status, 'CLIENT_REVIEW') !== 'APPROVED') bucket.pending += 1;
            approvalsByClient.set(key, bucket);
        }

        const monthStatusRank = (status) => (status === 'paid' ? 3 : status === 'partial' ? 2 : 1);
        const clientRows = clients
            .map((client, index) => {
                const statement = statements[index];
                const revenue = Number(statement.totalAmount) || 0;
                const expenses = expensesByClient.get(client.id) || 0;
                const profit = revenue - expenses;
                const marginPct = revenue > 0 ? Math.round((profit / revenue) * 100) : 0;
                const budget = Number(client.monthlyBudget) || 0;
                const spend = Number(statement.performance.spend) || 0;
                const pacingPct = budget > 0 ? Math.round((spend / budget) * 100) : 0;
                const pending = (approvalsByClient.get(client.id) || {}).pending || 0;
                const payStatus = statement.paymentStatus || 'unpaid';

                // صحة العميل: التحصيل + الوتيرة + الهامش + الموافقات العالقة
                let health = 50;
                health += payStatus === 'paid' ? 30 : payStatus === 'partial' ? 15 : -10;
                if (budget > 0) health += pacingPct >= 60 && pacingPct <= 105 ? 10 : pacingPct > 130 ? -10 : 0;
                health += marginPct >= 40 ? 15 : marginPct >= 20 ? 8 : marginPct < 0 ? -20 : 0;
                health -= Math.min(pending, 4) * 5;
                health = Math.max(0, Math.min(100, health));

                const targets = client.targets && typeof client.targets === 'object' ? client.targets : {};
                const targetRoas = Number(targets.roas) || 0;
                const targetCpa = Number(targets.cpa) || 0;
                const actualRoas = Number(statement.performance.roas) || 0;
                const actualCpa = Number(statement.performance.cpa) || 0;

                return {
                    id: client.id,
                    name: client.name,
                    status: String(client.status || '').toLowerCase(),
                    revenue,
                    expenses,
                    profit,
                    marginPct,
                    budget,
                    spend,
                    pacingPct,
                    paymentStatus: payStatus,
                    remainingAmount: Number(statement.remainingAmount) || 0,
                    pendingApprovals: pending,
                    healthScore: health,
                    ownerName: client.ownerName || '',
                    targets: {
                        roas: targetRoas || null,
                        cpa: targetCpa || null,
                        roasHit: targetRoas > 0 ? actualRoas >= targetRoas : null,
                        cpaHit: targetCpa > 0 && actualCpa > 0 ? actualCpa <= targetCpa : null,
                        actualRoas,
                        actualCpa,
                    },
                };
            })
            .sort((a, b) => b.profit - a.profit);

        const totalExpenses = clientRows.reduce((sum, row) => sum + row.expenses, 0);
        const totalProfit = totalAgencyRevenue - totalExpenses;
        const runRate = currentDay > 0 ? totalAgencyRevenue / currentDay : 0;

        const pacingNow = totalBudget > 0 ? Math.round((totalSpend / totalBudget) * 100) : 0;

        res.json({
            success: true,
            data: {
                metrics: {
                    totalClients,
                    activeClients,
                    totalBudget,
                    totalSpend,
                    totalRetainers,
                    totalAgencyRevenue,
                    unpaidInvoicesCount,
                    totalUncollected,
                    pendingApprovals,
                    expectedPacingPercent,
                    currentDay,
                    daysInMonth,
                    currentMonth,
                    totalTeamMembers: company?._count?.users || 1,
                    connectedPagesCount: company?._count?.facebookPages || 0,
                    currency: settings.billing.currency,
                    budgetWarningPercent: settings.operations.budgetWarningPercent,
                    budgetCriticalPercent: settings.operations.budgetCriticalPercent,
                    // C1: ربحية الوكالة
                    totalExpenses,
                    totalProfit,
                    profitMarginPct: totalAgencyRevenue > 0 ? Math.round((totalProfit / totalAgencyRevenue) * 100) : 0,
                    // C3: توقع الشهر
                    forecastRevenue: Math.round(runRate * daysInMonth),
                    forecastSpend: Math.round(daysInMonth > 0 ? (totalSpend / currentDay || 0) * daysInMonth : 0),
                    expectedPacingNowPercent: Math.round((currentDay / daysInMonth) * 100),
                    pacingNowPercent: pacingNow,
                },
                clientRows,
                suiteStatus,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getAgencyOverview error:', error);
        res.status(500).json({ success: false, message: 'فشل جلب بيانات الوكالة', error: error.message });
    }
};

// 2. Clients
const getClients = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        // حذف تلقائي لأي سجل عدّى 30 يوم في الأرشيف — جوّه قفل الشركة عشان مايمسحش كتابة تانية في النص.
        await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const freshCompany = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const freshAgencyData = parseAgencyData(freshCompany?.settings);
            if ((await purgeArchiveIfNeeded(tx, companyId, freshAgencyData)) > 0) {
                await tx.company.update({
                    where: { id: companyId },
                    data: { settings: buildSettingsWithAgencyData(freshCompany?.settings, freshAgencyData) },
                });
            }
        });

        // كشف الشهر بيتحسب على السيرفر بنفس حاسبة الفواتير — الواجهة بتعرض الرقم زي ما هو
        // بدل ما تحسبه تاني بنسخة تالتة من المَعادلة.
        const month = normalizeMonth(req.query.month);
        const settings = getAgencySettings(agencyData);
        const policy = agencyFinanceBridge.getPolicy(company?.settings);
        const ledgerBalances = await safeLedgerBalances(prisma, companyId);
        const clients = agencyData.clients.map((client) => {
            const s = buildClientStatement(
                client,
                month,
                new Map(),
                settings.billing.currency,
                policy.adCustodyAlertThreshold || 0,
            );
            return {
                ...client,
                statement: {
                    month: s.month,
                    baseAgencyFee: s.baseAgencyFee,
                    extraServicesSum: s.extraServicesSum,
                    servicesSum: s.servicesSum,
                    totalAmount: s.totalAmount,
                    paidAmount: s.paidAmount,
                    remainingAmount: s.remainingAmount,
                    paymentStatus: s.paymentStatus,
                    isPaid: s.isPaid,
                    adCustody: s.adCustody,
                },
                ledger: agencyClientAccount.reconcile(client, ledgerBalances.get(client.id), {
                    currency: settings.billing.currency,
                }),
            };
        });

        res.json({ success: true, data: clients });
    } catch (error) {
        console.error('❌ [AGENCY] getClients error:', error);
        res.status(500).json({ success: false, message: 'فشل جلب قائمة العملاء' });
    }
};

// POST /agency/accounts/backfill — بناء دفتر حسابات العملاء من البيانات الحالية (idempotent)
const backfillClientAccounts = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        const settings = getAgencySettings(agencyData);

        let synced = 0;
        const errors = [];
        for (const client of agencyData.clients) {
            try {
                await agencyClientAccount.syncClientAccounts(
                    prisma,
                    companyId,
                    client,
                    settings.billing.currency,
                );
                synced += 1;
            } catch (err) {
                errors.push({ clientId: client.id, error: err.message });
            }
        }

        // تقرير انحراف بعد البناء: الدفتر لازم يساوي البيانات الحالية بالقرش.
        const balances = await safeLedgerBalances(prisma, companyId);
        const drifts = agencyData.clients
            .map((client) => ({
                clientId: client.id,
                name: client.name,
                ...agencyClientAccount.reconcile(client, balances.get(client.id), {
                    currency: settings.billing.currency,
                }),
            }))
            .filter((row) =>
                Object.values(row.drift).some((value) => value !== null && Math.abs(Number(value)) > 0.009),
            );

        res.json({
            success: true,
            data: { totalClients: agencyData.clients.length, synced, errors, drifts },
        });
    } catch (error) {
        console.error('❌ [AGENCY] backfillClientAccounts error:', error);
        res.status(500).json({ success: false, message: 'فشل بناء دفتر الحسابات', error: error.message });
    }
};

// GET /agency/clients/:clientId/accounts — محفظة العميل (أتعاب/أمانة) + آخر الحركات
const getClientAccounts = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        const client = (agencyData.clients || []).find((c) => c.id === clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        const settings = getAgencySettings(agencyData);

        const startDate = req.query?.startDate ? String(req.query.startDate) : null;
        const endDate = req.query?.endDate ? String(req.query.endDate) : null;
        const wallet = await agencyClientAccount.getClientWallet(
            prisma,
            companyId,
            clientId,
            req.query.limit,
            { startDate, endDate },
        );
        const expectedEntries = agencyClientAccount.buildExpectedEntries(client, settings.billing.currency);
        const collections = await agencyFinanceBridge.listCollections(prisma, {
            companyId,
            settingsRaw: company?.settings,
            clientId,
            startDate,
            endDate,
            limit: Math.max(1, Math.min(Number(req.query.limit) || 50, 200)),
        });

        res.json({
            success: true,
            data: {
                clientId,
                clientName: client.name,
                currency: settings.billing.currency,
                accounts: wallet.accounts,
                entries: wallet.entries,
                reconcile: agencyClientAccount.reconcile(client, wallet.accounts, {
                    currency: settings.billing.currency,
                }),
                expectedBreakdown: agencyClientAccount.summarizeExpectedByKind(expectedEntries),
                collections,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getClientAccounts error:', error);
        res.status(500).json({ success: false, message: 'فشل جلب محفظة العميل', error: error.message });
    }
};

const createClient = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const {
            name,
            contactPerson,
            email,
            phone,
            monthlyBudget = 0,
            currentSpend = 0,
            monthlyRetainer = 0,
            baseRetainer = 0,
            pricingModel = 'RETAINER',
            pricingRate = 0,
            feePerOrder = 0,
            feePerItem = 0,
            hybridType = 'PERCENT_SPEND',
            monthlySales = 0,
            monthlyOrders = 0,
            monthlyUnits = 0,
            isOffPlatform = false,
            status = 'ACTIVE',
            adAccountId,
            primaryPlatforms = ['facebook', 'instagram'],
            assignedLead,
            ownerId,
            ownerName,
            team,
            targets,
            acquisitionSource,
            whatsappGroupId,
            whatsappGroupName,
            notes,
        } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({ success: false, message: 'اسم العميل / البراند مطلوب' });
        }

        const invalidMoney = findInvalidMoneyField(req.body);
        if (invalidMoney) return invalidMoneyResponse(res, invalidMoney);

        const adAccount = parseClientAdAccountId(adAccountId);
        if (adAccount.error) {
            return res.status(400).json({
                success: false,
                code: adAccount.code,
                message: adAccount.error,
            });
        }

        const prisma = getSharedPrismaClient();
        const resolvedBaseRetainer = Number(baseRetainer || monthlyRetainer) || 0;

        const newClient = {
            id: `cli_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            name: name.trim(),
            contactPerson: (contactPerson || '').trim(),
            email: (email || '').trim(),
            phone: (phone || '').trim(),
            monthlyBudget: Number(monthlyBudget) || 0,
            currentSpend: Number(currentSpend) || 0,
            monthlyRetainer: resolvedBaseRetainer,
            baseRetainer: resolvedBaseRetainer,
            pricingModel: pricingModel || 'RETAINER',
            pricingRate: Number(pricingRate) || 0,
            feePerOrder: Number(feePerOrder) || 0,
            feePerItem: Number(feePerItem) || 0,
            hybridType: hybridType || 'PERCENT_SPEND',
            monthlySales: Number(monthlySales) || 0,
            monthlyOrders: Number(monthlyOrders) || 0,
            monthlyUnits: Number(monthlyUnits) || 0,
            isOffPlatform: Boolean(isOffPlatform),
            status: status || 'ACTIVE',
            adAccountId: adAccount.value,
            primaryPlatforms: Array.isArray(primaryPlatforms) ? primaryPlatforms : ['facebook', 'instagram'],
            assignedLead: (assignedLead || '').trim(),
            // المسؤول عن العميل: المستخدم اللي بيدير الحساب (للفلترة «عملائي») + أسماء الفريق
            ownerId: String(ownerId || req.user?.id || '').trim(),
            ownerName: String(ownerName || req.user?.name || req.user?.email || '').trim(),
            team: Array.isArray(team) ? team.map((t) => String(t || '').trim()).filter(Boolean) : [],
            targets: {
                roas: Math.max(0, Number(targets?.roas) || 0),
                cpa: Math.max(0, Number(targets?.cpa) || 0),
            },
            acquisitionSource: cleanAgencyText(acquisitionSource, 100),
            whatsappGroupId: cleanAgencyText(whatsappGroupId, 120),
            whatsappGroupName: cleanAgencyText(whatsappGroupName, 160),
            notes: (notes || '').trim(),
            extraServices: [],
            services: [],
            monthlyLogs: [],
            dailyLogs: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        await mutateAgencyData(prisma, companyId, (agencyData) => {
            agencyData.clients.unshift(newClient);
        });
        await syncClientLedger(prisma, companyId, newClient.id);

        res.status(201).json({ success: true, message: 'تم إضافة العميل بنجاح', data: newClient });
    } catch (error) {
        console.error('❌ [AGENCY] createClient error:', error);
        res.status(500).json({ success: false, message: 'فشل إضافة العميل', error: error.message });
    }
};

const updateClient = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const updates = req.body;

        const prisma = getSharedPrismaClient();

        const invalidMoney = findInvalidMoneyField(updates);
        if (invalidMoney) return invalidMoneyResponse(res, invalidMoney);

        const normalizedPricingModel = updates?.pricingModel !== undefined && updates.pricingModel !== ''
            ? String(updates.pricingModel).trim().toUpperCase()
            : undefined;
        if (normalizedPricingModel && !VALID_CLIENT_PRICING_MODELS.has(normalizedPricingModel)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_PRICING_MODEL',
                message: 'نموذج التسعير غير صالح',
            });
        }

        const normalizedHybridType = updates?.hybridType !== undefined && updates.hybridType !== ''
            ? String(updates.hybridType).trim().toUpperCase()
            : undefined;
        if (normalizedHybridType && !VALID_CLIENT_HYBRID_TYPES.has(normalizedHybridType)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_HYBRID_TYPE',
                message: 'نوع العمولة الهجينة غير صالح',
            });
        }

        // التحديث الجزئي مايلمسش الحقول اللي بيملكها السيرفر (دفعات/سجلات/أرشيف)
        // وإلا PUT واحد يقدر يمسح أو يزوّر أرقام مالية.
        const safeUpdates = { ...(updates || {}) };
        for (const field of AGENCY_PROTECTED_CLIENT_FIELDS) delete safeUpdates[field];

        const adAccount = updates.adAccountId !== undefined
            ? parseClientAdAccountId(updates.adAccountId)
            : null;
        if (adAccount?.error) {
            return res.status(400).json({
                success: false,
                code: adAccount.code,
                message: adAccount.error,
            });
        }

        // الدمج بيحصل جوّه القفل على نسخة طازة — وإلا تعديلين متزامنين بيمزقوا بعض.
        const updatedClient = await mutateAgencyData(prisma, companyId, (agencyData) => {
            const index = agencyData.clients.findIndex((c) => c.id === clientId);
            if (index === -1) throw httpError(404, 'العميل مش موجود');

            const existing = agencyData.clients[index];
            const baseRetainer = updates.baseRetainer !== undefined ? Number(updates.baseRetainer) : (updates.monthlyRetainer !== undefined ? Number(updates.monthlyRetainer) : (existing.baseRetainer ?? existing.monthlyRetainer ?? 0));

            const next = {
                ...existing,
                ...safeUpdates,
                ...(adAccount ? { adAccountId: adAccount.value } : {}),
                baseRetainer,
                monthlyRetainer: baseRetainer,
                monthlyBudget: updates.monthlyBudget !== undefined ? Number(updates.monthlyBudget) : existing.monthlyBudget,
                currentSpend: updates.currentSpend !== undefined ? Number(updates.currentSpend) : existing.currentSpend,
                pricingModel: normalizedPricingModel || existing.pricingModel || 'RETAINER',
                pricingRate: updates.pricingRate !== undefined ? Number(updates.pricingRate) : (existing.pricingRate || 0),
                feePerOrder: updates.feePerOrder !== undefined ? Number(updates.feePerOrder) : (existing.feePerOrder || 0),
                feePerItem: updates.feePerItem !== undefined ? Number(updates.feePerItem) : (existing.feePerItem || 0),
                hybridType: normalizedHybridType || existing.hybridType || 'PERCENT_SPEND',
                monthlySales: updates.monthlySales !== undefined ? Number(updates.monthlySales) : (existing.monthlySales || 0),
                monthlyOrders: updates.monthlyOrders !== undefined ? Number(updates.monthlyOrders) : (existing.monthlyOrders || 0),
                monthlyUnits: updates.monthlyUnits !== undefined ? Number(updates.monthlyUnits) : (existing.monthlyUnits || 0),
                isOffPlatform: updates.isOffPlatform !== undefined ? Boolean(updates.isOffPlatform) : (existing.isOffPlatform || false),
                ownerId: updates.ownerId !== undefined ? String(updates.ownerId || '').trim() : existing.ownerId,
                ownerName: updates.ownerName !== undefined ? String(updates.ownerName || '').trim() : existing.ownerName,
                team: Array.isArray(updates.team)
                    ? updates.team.map((t) => String(t || '').trim()).filter(Boolean)
                    : existing.team,
                targets:
                    updates.targets && typeof updates.targets === 'object'
                        ? {
                              roas: updates.targets.roas !== undefined
                                  ? Math.max(0, Number(updates.targets.roas) || 0)
                                  : Math.max(0, Number(existing.targets?.roas) || 0),
                              cpa: updates.targets.cpa !== undefined
                                  ? Math.max(0, Number(updates.targets.cpa) || 0)
                                  : Math.max(0, Number(existing.targets?.cpa) || 0),
                          }
                        : existing.targets,
                acquisitionSource:
                    updates.acquisitionSource !== undefined
                        ? cleanAgencyText(updates.acquisitionSource, 100)
                        : (existing.acquisitionSource || ''),
                whatsappGroupId:
                    updates.whatsappGroupId !== undefined
                        ? cleanAgencyText(updates.whatsappGroupId, 120)
                        : (existing.whatsappGroupId || ''),
                whatsappGroupName:
                    updates.whatsappGroupName !== undefined
                        ? cleanAgencyText(updates.whatsappGroupName, 160)
                        : (existing.whatsappGroupName || ''),
                updatedAt: new Date().toISOString(),
            };

            agencyData.clients[index] = next;
            return next;
        });
        await syncClientLedger(prisma, companyId, clientId);

        res.json({ success: true, message: 'تم تحديث بيانات العميل', data: updatedClient });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message });
        }
        console.error('❌ [AGENCY] updateClient error:', error);
        res.status(500).json({ success: false, message: 'فشل تحديث العميل', error: error.message });
    }
};

/** فريق الشركة — لاختيار مسؤول/فريق لكل عميل في الوكالة. */
const getAgencyTeam = async (req, res) => {
    try {
        const prisma = getSharedPrismaClient();
        const users = await prisma.user.findMany({
            where: { companyId: req.user.companyId, isActive: true },
            select: { id: true, firstName: true, lastName: true, email: true, role: true },
            orderBy: [{ firstName: 'asc' }, { email: 'asc' }],
            take: 200,
        });
        res.json({
            success: true,
            data: users.map((u) => ({
                id: u.id,
                name: [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email,
                email: u.email,
                role: u.role || '',
            })),
        });
    } catch (error) {
        console.error('❌ [AGENCY] getAgencyTeam error:', error);
        res.status(500).json({ success: false, message: 'فشل جلب فريق الوكالة' });
    }
};

const deleteClient = async (req, res) => {    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;

        const prisma = getSharedPrismaClient();

        // الأرشفة والتنظيف جوّه قفل واحد: أي قراءة برّه القفل بترجع نسخة قديمة.
        const archived = await mutateAgencyData(prisma, companyId, async (agencyData, tx) => {
            await purgeArchiveIfNeeded(tx, companyId, agencyData);

            // خطوة 1 من الحذف: أرشفة. الاختيار بين الاسترجاع والحذف النهائي من شاشة الأرشيف.
            const entry = agencyArchive.archiveTopLevel(agencyData, 'client', clientId, archiveActor(req));
            if (!entry) throw httpError(404, 'العميل مش موجود');
            return entry;
        });

        res.json({
            success: true,
            message: `تمت أرشفة العميل — هيتحذف نهائيًا بعد ${agencyArchive.RETENTION_DAYS} يوم`,
            data: { archiveId: archived.entry.id, name: archived.entry.name, daysLeft: agencyArchive.RETENTION_DAYS },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message });
        }
        console.error('❌ [AGENCY] deleteClient error:', error);
        res.status(500).json({ success: false, message: 'فشل أرشفة العميل' });
    }
};

// 3. Performance Logs (Daily & Monthly)
const logClientPerformance = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const {
            month = new Date().toISOString().slice(0, 7),
            date,
            type = 'monthly', // 'daily' | 'monthly'
            adSpend = 0,
            salesRevenue = 0,
            ordersCount = 0,
            unitsSold = 0,
            isPaid,
            notes = '',
        } = req.body;

        const prisma = getSharedPrismaClient();
        const isDaily = type === 'daily' || Boolean(date);
        const currentMonthStr = new Date().toISOString().slice(0, 7);

        let custodyArgs = null;
        let responseData = null;
        let responseMessage = '';

        // القراءة والتعديل جوّه قفل الشركة — تسجيل أداء مايمسحش دفعة أو خدمة اتسجلت في نفس اللحظة.
        const savedClient = await mutateAgencyData(prisma, companyId, (agencyData) => {
        const client = agencyData.clients.find((c) => c.id === clientId);
        if (!client) throw httpError(404, 'العميل غير موجود');

        if (!Array.isArray(client.monthlyLogs)) {
            client.monthlyLogs = [];
        }
        if (!Array.isArray(client.dailyLogs)) {
            client.dailyLogs = [];
        }

        if (isDaily) {
            const targetDate = (date || new Date().toISOString().slice(0, 10)).trim();
            const targetMonth = targetDate.slice(0, 7);

            const dailyIdx = client.dailyLogs.findIndex((d) => d.date === targetDate);
            const dailyData = {
                id: dailyIdx !== -1 ? (client.dailyLogs[dailyIdx].id || `dlog_${Date.now()}`) : `dlog_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
                date: targetDate,
                month: targetMonth,
                adSpend: Number(adSpend) || 0,
                salesRevenue: Number(salesRevenue) || 0,
                ordersCount: Number(ordersCount) || 0,
                unitsSold: Number(unitsSold) || 0,
                notes: (notes || '').trim(),
                source: 'MANUAL',
                updatedAt: new Date().toISOString(),
            };

            if (dailyIdx !== -1) {
                client.dailyLogs[dailyIdx] = {
                    ...client.dailyLogs[dailyIdx],
                    ...dailyData,
                };
            } else {
                client.dailyLogs.push({
                    ...dailyData,
                    createdAt: new Date().toISOString(),
                });
            }

            // Keep dailyLogs sorted by date descending
            client.dailyLogs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

            // Auto-rollup: Recalculate monthly totals for targetMonth from all daily logs
            const monthDailyLogs = client.dailyLogs.filter((d) => d.date && d.date.startsWith(targetMonth));
            const sumSpend = monthDailyLogs.reduce((acc, d) => acc + (Number(d.adSpend) || 0), 0);
            const sumSales = monthDailyLogs.reduce((acc, d) => acc + (Number(d.salesRevenue) || 0), 0);
            const sumOrders = monthDailyLogs.reduce((acc, d) => acc + (Number(d.ordersCount) || 0), 0);
            const sumUnits = monthDailyLogs.reduce((acc, d) => acc + (Number(d.unitsSold) || 0), 0);

            const mIdx = client.monthlyLogs.findIndex((l) => l.month === targetMonth);
            if (mIdx !== -1) {
                client.monthlyLogs[mIdx] = {
                    ...client.monthlyLogs[mIdx],
                    adSpend: sumSpend,
                    salesRevenue: sumSales,
                    ordersCount: sumOrders,
                    unitsSold: sumUnits,
                    updatedAt: new Date().toISOString(),
                };
            } else {
                client.monthlyLogs.push({
                    month: targetMonth,
                    adSpend: sumSpend,
                    salesRevenue: sumSales,
                    ordersCount: sumOrders,
                    unitsSold: sumUnits,
                    isPaid: false,
                    notes: '',
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                });
            }

            // If logging for current month, sync to main client spend
            if (targetMonth === currentMonthStr) {
                client.currentSpend = sumSpend;
                client.monthlySales = sumSales;
                client.monthlyOrders = sumOrders;
                client.monthlyUnits = sumUnits;
            }

            client.updatedAt = new Date().toISOString();
            client.dataSource = 'MANUAL';
            client.lastManualEntryAt = client.updatedAt;

            custodyArgs = { dates: [targetDate], months: [targetMonth] };
            responseMessage = 'تم تسجيل أداء اليوم وتحديث إجمالي الشهر بنجاح';
            responseData = {
                dailyLog: client.dailyLogs.find((d) => d.date === targetDate),
                monthlyLog: client.monthlyLogs.find((l) => l.month === targetMonth),
                dailyLogs: client.dailyLogs.filter((d) => d.month === targetMonth),
            };
            return client;
        }

        // Monthly mode
        const targetMonth = month.trim();
        const logIdx = client.monthlyLogs.findIndex((l) => l.month === targetMonth);

        const newLogData = {
            month: targetMonth,
            adSpend: Number(adSpend) || 0,
            salesRevenue: Number(salesRevenue) || 0,
            ordersCount: Number(ordersCount) || 0,
            unitsSold: Number(unitsSold) || 0,
            notes: (notes || '').trim(),
            updatedAt: new Date().toISOString(),
        };

        if (logIdx !== -1) {
            client.monthlyLogs[logIdx] = {
                ...client.monthlyLogs[logIdx],
                ...newLogData,
                isPaid: isPaid !== undefined ? Boolean(isPaid) : client.monthlyLogs[logIdx].isPaid,
            };
        } else {
            client.monthlyLogs.push({
                ...newLogData,
                isPaid: Boolean(isPaid),
                createdAt: new Date().toISOString(),
            });
        }

        // If logging current month, sync to main client spend
        if (targetMonth === currentMonthStr) {
            client.currentSpend = Number(adSpend) || 0;
            client.monthlySales = Number(salesRevenue) || 0;
            client.monthlyOrders = Number(ordersCount) || 0;
            client.monthlyUnits = Number(unitsSold) || 0;
        }

        client.updatedAt = new Date().toISOString();
        client.dataSource = 'MANUAL';
        client.lastManualEntryAt = client.updatedAt;

        custodyArgs = { months: [targetMonth] };
        responseMessage = 'تم تسجيل أداء العميل لهذا الشهر بنجاح';
        responseData = client.monthlyLogs.find((l) => l.month === targetMonth);
        return client;
        });

        // استهلاك أمانة الإعلانات بعد الحفظ (خارج القفل — بيتصرف على الخزينة)
        if (custodyArgs) {
            await syncAdCustodyAfterChange(prisma, companyId, savedClient, custodyArgs, req.user.id);
        }

        res.json({
            success: true,
            message: responseMessage,
            data: responseData,
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] logClientPerformance error:', error);
        res.status(500).json({ success: false, message: 'فشل تسجيل الأداء' });
    }
};

const deleteDailyLog = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, date } = req.params;

        const prisma = getSharedPrismaClient();
        const targetMonth = String(date).slice(0, 7);

        let responseData = null;
        const savedClient = await mutateAgencyData(prisma, companyId, (agencyData) => {
        const client = agencyData.clients.find((c) => c.id === clientId);
        if (!client) throw httpError(404, 'العميل غير موجود');

        if (!Array.isArray(client.dailyLogs)) {
            client.dailyLogs = [];
        }

        // أرشفة كل سجلات اليوم ده (مش حذف نهائي) — الاسترجاع من شاشة الأرشيف.
        const actor = archiveActor(req);
        for (let i = client.dailyLogs.length - 1; i >= 0; i -= 1) {
            if (client.dailyLogs[i] && client.dailyLogs[i].date === date) {
                agencyArchive.archiveNestedAt(agencyData, 'dailyLog', clientId, i, actor);
            }
        }
        client.dailyLogs = client.dailyLogs.filter((d) => d.date !== date);

        recalcMonthlyFromDaily(client, targetMonth);

        responseData = {
            dailyLogs: client.dailyLogs.filter((d) => d.month === targetMonth),
            monthlyLog: client.monthlyLogs.find((l) => l.month === targetMonth),
        };
        return client;
        });

        // عكس استهلاك أمانة الإعلانات لليوم المحذوف (delta سالب)
        await syncAdCustodyAfterChange(prisma, companyId, savedClient, {
            dates: [date],
            months: [targetMonth],
        }, req.user.id);

        res.json({
            success: true,
            message: `تمت أرشفة سجل أداء اليوم — هيتحذف نهائيًا بعد ${agencyArchive.RETENTION_DAYS} يوم`,
            data: responseData,
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] deleteDailyLog error:', error);
        res.status(500).json({ success: false, message: 'فشل حذف سجل أداء اليوم' });
    }
};

// 4. Extra Services / Add-on Line Items
const addExtraService = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const {
            month = new Date().toISOString().slice(0, 7),
            title,
            category = 'OTHER',
            amount = 0,
            notes = '',
            date = new Date().toISOString().slice(0, 10),
        } = req.body;

        if (!title || !title.trim()) {
            return res.status(400).json({ success: false, message: 'عنوان البند الإضافي أو الخدمة مطلوب' });
        }

        const numAmount = Number(amount) || 0;
        if (numAmount <= 0) {
            return res.status(400).json({ success: false, message: 'مبلغ الخدمة يجب أن يكون أكبر من صفر' });
        }

        const prisma = getSharedPrismaClient();

        const serviceItem = {
            id: `srv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            month,
            title: title.trim(),
            category: category || 'OTHER',
            amount: numAmount,
            notes: (notes || '').trim(),
            date,
            createdAt: new Date().toISOString(),
        };

        await mutateAgencyData(prisma, companyId, (agencyData) => {
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود');
            if (!Array.isArray(client.extraServices)) {
                client.extraServices = [];
            }
            client.extraServices.unshift(serviceItem);
            client.updatedAt = new Date().toISOString();
        });
        await syncClientLedger(prisma, companyId, clientId);
        res.status(201).json({ success: true, message: 'تم إضافة الخدمة الإضافية بنجاح', data: serviceItem });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] addExtraService error:', error);
        res.status(500).json({ success: false, message: 'فشل إضافة الخدمة الإضافية' });
    }
};

const deleteExtraService = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, serviceId } = req.params;

        const prisma = getSharedPrismaClient();

        const archived = await mutateAgencyData(prisma, companyId, (agencyData) => {
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود');

            const result = agencyArchive.archiveNested(agencyData, 'extraService', clientId, serviceId, archiveActor(req));
            if (!result) throw httpError(404, 'البند غير موجود');

            client.updatedAt = new Date().toISOString();
            return result;
        });
        await syncClientLedger(prisma, companyId, clientId);

        res.json({
            success: true,
            message: `تمت أرشفة البند الإضافي — هيتحذف نهائيًا بعد ${agencyArchive.RETENTION_DAYS} يوم`,
            data: { archiveId: archived.entry.id },
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] deleteExtraService error:', error);
        res.status(500).json({ success: false, message: 'فشل حذف البند الإضافي' });
    }
};

/**
 * دفعات العميل: سجل حقيقي بدل علامة isPaid الواحدة.
 * kind: INVOICE (تحصيل فاتورة) | ADVANCE (دفعة مقدمة) | EXTRA (بند إضافي)
 *     | AD_FUNDING (تمويل إعلانات — أمانة على خزينة منفصلة، مش سداد فاتورة)
 */
/**
 * ترحيل دفعة وكالة لدفتر اليومية (قيد مزدوج) — non-blocking:
 * فشل المحاسبة ما يوقفش تسجيل الدفعة، والـ autoPosting وراه طابور إعادة محاولة.
 */
async function postAgencyCollectionToLedger(companyId, payment, meta = {}) {
    try {
        const accountingAutoPosting = require('../services/accountingAutoPostingService');
        await accountingAutoPosting.postAgencyCollection(companyId, payment.id, {
            userId: meta.userId || null,
            paymentData: {
                amount: payment.amount,
                date: payment.date,
                kind: payment.kind,
                fundType: meta.fundType || 'FEES',
                treasuryType: meta.treasuryAccountType || null,
                clientName: meta.clientName || null,
                reference: payment.reference || null,
            },
        });
    } catch (err) {
        console.error('❌ [AGENCY] GL posting failed (payment already saved):', err);
    }
}

/** عكس قيد الدفعة في دفتر اليومية — بيتنادى بعد عكس الخزينة. */
async function reverseAgencyCollectionLedger(companyId, paymentId, userId = null, reason = '') {
    try {
        const accountingAutoPosting = require('../services/accountingAutoPostingService');
        await accountingAutoPosting.reverseDocument(companyId, 'AGENCY_CLIENT_PAYMENT', String(paymentId), {
            userId,
            reason: reason || 'حذف دفعة وكالة',
        });
    } catch (err) {
        console.error('❌ [AGENCY] GL reversal failed:', err);
    }
}

/** تنبيه نفاد أمانة الإعلانات — non-blocking، مرة واحدة كل 24 ساعة لنفس العميل. */async function notifyLowCustody(companyId, clientId, clientName, userId = null) {
    try {
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        const client = (agencyData.clients || []).find((c) => c.id === clientId);
        if (!client) return;

        const policy = agencyFinanceBridge.getPolicy(company?.settings);
        const summary = agencyFinanceBridge.summarizeCustody(client, policy.adCustodyAlertThreshold);
        if (!summary.lowBalance) return;

        const notificationService = require('../services/notificationService');
        await notificationService.createNotification({
            companyId,
            title: `أمانة إعلانات ${clientName || ''}`.trim(),
            body: `المتبقي ${summary.balance} من أصل ${summary.funded} — اطلب تحويل جديد قبل ما الإعلانات تقف.`,
            type: 'SYSTEM',
            userId: userId || null,
            dedupeKey: `agency_custody_low_${clientId}`,
            windowMinutes: 24 * 60,
            metadata: { kind: 'AGENCY_AD_CUSTODY_LOW', clientId, balance: summary.balance },
        });
    } catch (err) {
        console.error('❌ [AGENCY] low custody notification failed:', err.message);
    }
}

/**
 * مزامنة استهلاك أمانة الإعلانات بعد أي تغيير في أرقام الإنفاق (ميتا/CSV/يدوي/حذف).
 * غير حاجزة: أي فشل هنا ما بيرجعش العملية الأساسية، والتكرار idempotent.
 */
/**
 * مزامنة دفتر حسابات العميل (أتعاب/أمانة إعلانات).
 * best-effort: أي فشل هنا ما بيرجعش العملية الأساسية — الحركة نفسها اتسجلت خلاص
 * في agencyData، والـ backfill بيعوّض أي صف ناقص بعدين.
 */
/**
 * أرصدة دفتر الحسابات لكل العملاء — بترجع Map فاضية لو الجداول لسه ما اتعملتش
 * (نشر أول مرة قبل db push) عشان الشاشات ما تقعش.
 */
async function safeLedgerBalances(prisma, companyId) {
    try {
        return await agencyClientAccount.getBalancesMap(prisma, companyId);
    } catch (err) {
        console.warn('[AGENCY] ledger balances unavailable:', err.message);
        return new Map();
    }
}

async function syncClientLedger(prisma, companyId, clientId) {
    try {
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        const client = (agencyData.clients || []).find((c) => c.id === clientId);
        if (!client) return null;
        const settings = getAgencySettings(agencyData);
        return await agencyClientAccount.syncClientAccounts(
            prisma,
            companyId,
            client,
            settings.billing.currency,
        );
    } catch (err) {
        console.error('❌ [AGENCY] client ledger sync failed:', err.message);
        return null;
    }
}

async function syncAdCustodyAfterChange(prisma, companyId, client, { dates = [], months = [] }, userId = null) {
    try {
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const policy = agencyFinanceBridge.getPolicy(company?.settings);
        const result = await agencyAdCustody.syncClientConsumption(prisma, {
            companyId,
            client,
            dates,
            months,
            policy,
            userId,
        });

        // كل تغيير في الإنفاق أو الأمانة بيسيب صف في دفتر الحسابات.
        await syncClientLedger(prisma, companyId, client.id);

        if (result && result.changed) {
            await notifyLowCustody(companyId, client.id, client.name, userId);
        }
        return result;
    } catch (err) {
        console.error('❌ [AGENCY] ad custody consumption sync failed:', err);
        return { changed: false, error: err.message };
    }
}

const addClientPayment = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const {
            month = new Date().toISOString().slice(0, 7),
            amount = 0,
            method = 'CASH',
            kind = 'INVOICE',
            date = new Date().toISOString().slice(0, 10),
            reference = '',
            note = '',
            receiptUrl = '',
            treasuryAccountId = '',
            clientRequestId = '',
        } = req.body || {};

        if (!/^\d{4}-\d{2}$/.test(String(month))) {
            return res.status(400).json({ success: false, message: 'شهر غير صالح' });
        }

        const numAmount = Number(amount) || 0;
        if (numAmount <= 0) {
            return res.status(400).json({ success: false, message: 'المبلغ يجب أن يكون أكبر من صفر' });
        }

        const allowedMethods = ['CASH', 'BANK', 'WALLET', 'OTHER'];
        const methodAliases = { BANK_TRANSFER: 'BANK' };
        const rawMethod = String(method || '').trim().toUpperCase();
        const normalizedMethod = methodAliases[rawMethod] || rawMethod;

        const allowedKinds = ['INVOICE', 'ADVANCE', 'EXTRA', 'AD_FUNDING'];
        const kindAliases = { AD_CUSTODY: 'AD_FUNDING' };
        const rawKind = String(kind || '').trim().toUpperCase();
        const normalizedKind = kindAliases[rawKind] || rawKind;

        const prisma = getSharedPrismaClient();

        // 1) قفل الشركة + حفظ الدفعة. كل كتابة على agencyData لازم تعدي من القفل
        //    وإلا كتابتين متوازيتين بيمسحوا بعض (الـ JSON كله بيتكتب مرة واحدة).
        const saved = await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });

            const agencyData = parseAgencyData(company?.settings);
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود', 'CLIENT_NOT_FOUND');

            if (!Array.isArray(client.payments)) {
                client.payments = [];
            }

            // Idempotency: لو نفس الطلب اتبعت مرتين (دبل كليك/إعادة إرسال) بنرجع
            // الدفعة الأصلية بدل ما نسجل فلوس مرتين. المفتاح من العميل، ومحدود الطول.
            const requestKey = String(clientRequestId || '').trim().slice(0, 120);
            if (requestKey) {
                const existing = client.payments.find((p) => p && p.clientRequestId === requestKey);
                if (existing) {
                    return {
                        payment: existing,
                        client: { id: client.id, name: client.name },
                        settingsRaw: company?.settings,
                        duplicate: true,
                    };
                }
            }

            // الخزينة المختارة يدويًا: لازم تكون نشطة وتابعة لنفس الشركة (عزل مستأجرين)
            const requestedTreasuryId = String(treasuryAccountId || '').trim();
            let selectedTreasuryId = null;
            if (requestedTreasuryId) {
                const treasuryAccount = await tx.treasuryAccount.findFirst({
                    where: { id: requestedTreasuryId, companyId, isActive: true },
                    select: { id: true },
                });
                if (!treasuryAccount) {
                    throw httpError(400, 'الخزينة المختارة غير موجودة أو غير نشطة', 'TREASURY_ACCOUNT_NOT_FOUND');
                }
                selectedTreasuryId = treasuryAccount.id;
            }

            const payment = {
                id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                month,
                amount: numAmount,
                method: allowedMethods.includes(normalizedMethod) ? normalizedMethod : 'OTHER',
                kind: allowedKinds.includes(normalizedKind) ? normalizedKind : 'INVOICE',
                date,
                reference: String(reference || '').trim(),
                note: String(note || '').trim(),
                receiptUrl: String(receiptUrl || '').trim() || null,
                ...(selectedTreasuryId ? { treasuryAccountId: selectedTreasuryId } : {}),
                ...(requestKey ? { clientRequestId: requestKey } : {}),
                createdAt: new Date().toISOString(),
            };

            client.payments.unshift(payment);
            client.updatedAt = new Date().toISOString();

            await tx.company.update({
                where: { id: companyId },
                data: { settings: buildSettingsWithAgencyData(company?.settings, agencyData) },
            });

            return {
                payment,
                client: { id: client.id, name: client.name },
                settingsRaw: company?.settings,
            };
        });

        // 2) الترحيل للخزينة في معاملة مستقلة: أي فشل هنا ما بيرجعش الدفعة،
        //    والسجل يفضل idempotent بمفتاح payment.id (إعادة المحاولة آمنة).
        //    الدفعة المكررة (نفس clientRequestId) بتتخطى الترحيل — اتعمل أول مرة خلاص.
        if (saved.duplicate) {
            return res.status(200).json({
                success: true,
                message: 'الدفعة مسجلة بالفعل',
                duplicate: true,
                data: saved.payment,
                treasury: { status: 'EXISTING', mode: 'DUPLICATE', guard: null, postingId: null, fundType: null },
            });
        }

        let treasury = { status: 'OFF', mode: 'OFF', guard: null, postingId: null, fundType: null };
        try {
            const policy = agencyFinanceBridge.getPolicy(saved.settingsRaw);
            const result = await agencyFinanceBridge.recordCollection(prisma, {
                companyId,
                client: saved.client,
                payment: saved.payment,
                userId: req.user.id,
                policy,
                treasuryAccountId: saved.payment.treasuryAccountId || null,
            });
            treasury = {
                status: (result && result.status) || 'OFF',
                mode: (result && result.mode) || 'OFF',
                guard: (result && result.guard) || null,
                postingId: (result && result.posting && result.posting.id) || null,
                fundType: (result && result.fundType) || null,
                treasuryAccountId: (result && result.posting && result.posting.treasuryAccountId) || null,
            };

            // 3) قيد اليومية (اختياري حسب بوابة تطبيق المحاسبة للتينانت)
            if (treasury.status === 'POSTED') {
                await postAgencyCollectionToLedger(companyId, saved.payment, {
                    userId: req.user.id,
                    fundType: treasury.fundType,
                    treasuryAccountType: result.treasuryAccountType,
                    clientName: saved.client?.name,
                });
            }

            // 4) تنبيه نفاد الأمانة بعد استلام دفعة إعلانات
            if (treasury.fundType === 'AD_CUSTODY') {
                await notifyLowCustody(companyId, clientId, saved.client?.name, req.user.id);
            }
        } catch (treasuryErr) {
            console.error('❌ [AGENCY] recordCollection failed (payment already saved):', treasuryErr);
            treasury = { status: 'PENDING_RETRY', mode: 'ERROR', guard: 'POSTING_FAILED', postingId: null, fundType: null };
        }

        // الدفعة اتسجلت — الدفتر لازم يعكسها قبل الرد.
        await syncClientLedger(prisma, companyId, clientId);

        return res.status(201).json({
            success: true,
            message: 'تم تسجيل الدفعة',
            data: saved.payment,
            treasury,
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] addClientPayment error:', error);
        return res.status(500).json({ success: false, message: 'فشل تسجيل الدفعة' });
    }
};

const deleteClientPayment = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, paymentId } = req.params;
        const rawReason = (req.body && req.body.reason) || (req.query && req.query.reason) || '';
        const reason = String(rawReason).trim() || 'حذف دفعة من شاشة الوكالة';

        const prisma = getSharedPrismaClient();

        // التحقق من وجود العميل والدفعة قبل عكس الأثر المالي
        const companyCheck = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const checkData = parseAgencyData(companyCheck?.settings);
        const checkClient = checkData.clients.find((c) => c.id === clientId);
        if (!checkClient) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود', code: 'CLIENT_NOT_FOUND' });
        }
        const targetPayment = (Array.isArray(checkClient.payments) ? checkClient.payments : []).find(
            (p) => p && p.id === paymentId
        );
        if (!targetPayment) {
            return res.status(404).json({ success: false, message: 'الدفعة غير موجودة', code: 'PAYMENT_NOT_FOUND' });
        }

        // 1) عكس الأثر المالي أولاً. لو فشل، بنوقف الحذف:
        //    ممنوع تفضل فلوس في الخزينة من غير سجل دفعة يفسّرها.
        let reversal = null;
        try {
            reversal = await agencyFinanceBridge.reverseCollection(prisma, {
                companyId,
                paymentId,
                userId: req.user.id,
                reason,
            });
        } catch (revErr) {
            console.error('❌ [AGENCY] reverseCollection failed:', revErr);
            return res.status(409).json({
                success: false,
                message: 'تعذر عكس الترحيل المالي للدفعة، ولم يتم الحذف. راجع الخزينة.',
                code: 'REVERSAL_FAILED',
                error: revErr.message,
            });
        }

        // 2) عكس قيد اليومية (لو التينانت مفعّل المحاسبة) — غير حاجز للحذف
        if (reversal && reversal.reversed) {
            await reverseAgencyCollectionLedger(companyId, paymentId, req.user.id, reason);
        }

        // 3) حذف السجل
        await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });

            const agencyData = parseAgencyData(company?.settings);
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود', 'CLIENT_NOT_FOUND');

            if (Array.isArray(client.payments)) {
                client.payments = client.payments.filter((p) => p.id !== paymentId);
            }

            client.updatedAt = new Date().toISOString();

            await tx.company.update({
                where: { id: companyId },
                data: { settings: buildSettingsWithAgencyData(company?.settings, agencyData) },
            });
        });

        await syncClientLedger(prisma, companyId, clientId);

        return res.json({
            success: true,
            message: 'تم حذف الدفعة',
            deletedPayment: {
                id: targetPayment.id,
                amount: targetPayment.amount,
                kind: targetPayment.kind,
                method: targetPayment.method,
                month: targetPayment.month,
            },
            treasury: reversal && reversal.reversed
                ? {
                    reversed: true,
                    voidedOnly: Boolean(reversal.voidedOnly),
                    newBalance: reversal.newBalance === undefined ? null : reversal.newBalance,
                    warning: reversal.warning || null,
                }
                : { reversed: false, reason: (reversal && reversal.reason) || 'NO_POSTING' },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] deleteClientPayment error:', error);
        return res.status(500).json({ success: false, message: 'فشل حذف الدفعة' });
    }
};

// 6. كتالوج خدمات الوكالة + الخدمات المتعاقد عليها لكل عميل
const getAgencyServices = async (req, res) => {
    try {
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: req.user.companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        res.json({ success: true, data: agencyData.services });
    } catch (error) {
        console.error('❌ [AGENCY] getAgencyServices error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل كتالوج الخدمات' });
    }
};

const createAgencyService = async (req, res) => {
    try {
        const { name, price = 0, billing = 'MONTHLY', description = '' } = req.body || {};
        if (!name || !String(name).trim()) {
            return res.status(400).json({ success: false, message: 'اسم الخدمة مطلوب' });
        }
        const numPrice = Number(price) || 0;
        if (numPrice < 0) {
            return res.status(400).json({ success: false, message: 'سعر الخدمة لا يقبل قيمة سالبة' });
        }
        const allowedBilling = ['MONTHLY', 'ONE_TIME', 'PERCENT'];

        const prisma = getSharedPrismaClient();

        const service = {
            id: `svc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            name: String(name).trim(),
            price: numPrice,
            billing: allowedBilling.includes(billing) ? billing : 'MONTHLY',
            description: String(description || '').trim(),
            active: true,
            createdAt: new Date().toISOString(),
        };

        await mutateAgencyData(prisma, req.user.companyId, (agencyData) => {
            agencyData.services.unshift(service);
        });
        res.status(201).json({ success: true, message: 'تم إضافة الخدمة للكتالوج', data: service });
    } catch (error) {
        console.error('❌ [AGENCY] createAgencyService error:', error);
        res.status(500).json({ success: false, message: 'فشل إضافة الخدمة' });
    }
};

const deleteAgencyService = async (req, res) => {
    try {
        const { serviceId } = req.params;
        const prisma = getSharedPrismaClient();

        // إزالة الخدمة من اشتراكات العملاء عشان الفواتير ماتفضلش تحسبها — والاشتراكات
        // بتتحفظ جوه سجل الأرشيف عشان ترجع مع الاسترجاع.
        const archived = await mutateAgencyData(prisma, req.user.companyId, (agencyData) => {
            const detachedSubscriptions = agencyArchive.detachServiceSubscriptions(agencyData, serviceId);
            const result = agencyArchive.archiveTopLevel(agencyData, 'service', serviceId, archiveActor(req));
            if (!result) throw httpError(404, 'الخدمة غير موجودة');
            result.entry.detachedSubscriptions = detachedSubscriptions;
            return result;
        });

        res.json({
            success: true,
            message: `تمت أرشفة الخدمة — هتتحذف نهائيًا بعد ${agencyArchive.RETENTION_DAYS} يوم`,
            data: { archiveId: archived.entry.id },
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] deleteAgencyService error:', error);
        res.status(500).json({ success: false, message: 'فشل حذف الخدمة' });
    }
};

const updateClientServices = async (req, res) => {
    try {
        const { clientId } = req.params;
        const incoming = Array.isArray(req.body?.services) ? req.body.services : null;
        if (!incoming) {
            return res.status(400).json({ success: false, message: 'قائمة الخدمات مطلوبة' });
        }

        const prisma = getSharedPrismaClient();

        const normalized = await mutateAgencyData(prisma, req.user.companyId, (agencyData) => {
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود');

            const next = [];
            incoming.forEach((item) => {
                const catalogItem = agencyData.services.find((s) => s.id === item.serviceId);
                if (!catalogItem) return;
                next.push({
                    serviceId: catalogItem.id,
                    name: catalogItem.name,
                    price: Number(item.price) >= 0 ? Number(item.price) : Number(catalogItem.price) || 0,
                    billing: catalogItem.billing || 'MONTHLY',
                    status: item.status === 'paused' ? 'paused' : 'active',
                    addedAt: new Date().toISOString(),
                });
            });

            client.services = next;
            client.updatedAt = new Date().toISOString();
            return next;
        });
        await syncClientLedger(prisma, req.user.companyId, clientId);

        res.json({ success: true, message: 'تم تحديث خدمات العميل', data: normalized });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] updateClientServices error:', error);
        res.status(500).json({ success: false, message: 'فشل تحديث خدمات العميل' });
    }
};

/** كل كشوف الشهر + الإجماليات — نفس المصدر اللي شاشة الفواتير بتقرا منه. */
async function buildInvoicesPayload(companyId, month) {
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { name: true, phone: true, logo: true, slug: true, customDomain: true, settings: true },
    });

    const agencyData = parseAgencyData(company?.settings);
    const settings = getAgencySettings(agencyData);
    const clients = agencyData.clients;

    // حالة الترحيل للخزينة لكل دفعة (استعلام واحد — مش N+1)
    const treasuryStatusMap = await agencyFinanceBridge.getPaymentStatusMap(prisma, companyId);
    const policy = agencyFinanceBridge.getPolicy(company?.settings);
    const custodyThreshold = policy.adCustodyAlertThreshold || 0;
    const ledgerBalances = await safeLedgerBalances(prisma, companyId);
    const statements = clients.map((client) => {
        const statement = buildClientStatement(
            client,
            month,
            treasuryStatusMap,
            settings.billing.currency,
            custodyThreshold,
        );
        statement.ledger = agencyClientAccount.reconcile(client, ledgerBalances.get(client.id), {
            currency: settings.billing.currency,
        });
        return statement;
    });

    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalUnpaid = 0;
    for (const statement of statements) {
        totalInvoiced += statement.totalAmount;
        totalPaid += statement.isPaid && !statement.paidAmount ? statement.totalAmount : statement.paidAmount;
        totalUnpaid += statement.isPaid && !statement.paidAmount ? 0 : statement.remainingAmount;
    }

    const profile = settings.profile;
    const agency = {
        name: profile.agencyName || company?.name || 'وكالتنا للتسويق',
        legalName: profile.legalName || '',
        phone: profile.phone || company?.phone || '',
        email: profile.email || '',
        website: profile.website || '',
        address: profile.address || '',
        taxId: profile.taxId || '',
        commercialRegister: profile.commercialRegister || '',
        logo: company?.logo || null,
    };

    return {
        month,
        agencyName: agency.name,
        agency,
        agencySlug: company?.slug || null,
        agencyCustomDomain: company?.customDomain || null,
        agencyPhone: agency.phone || null,
        billing: settings.billing,
        currency: settings.billing.currency,
        summary: {
            totalClientsCount: clients.length,
            totalInvoiced,
            totalPaid,
            totalUnpaid,
            ledgerDriftCount: statements.filter((s) => {
                const drift = s.ledger?.drift || {};
                return Object.values(drift).some((v) => v !== null && Math.abs(Number(v)) > 0.009);
            }).length,
            adCustody: {
                funded: Math.round(statements.reduce((sum, s) => sum + (s.adCustody?.funded || 0), 0) * 100) / 100,
                spent: Math.round(statements.reduce((sum, s) => sum + (s.adCustody?.spent || 0), 0) * 100) / 100,
                balance: Math.round(statements.reduce((sum, s) => sum + (s.adCustody?.balance || 0), 0) * 100) / 100,
                lowBalanceCount: statements.filter((s) => s.adCustody?.lowBalance).length,
            },
        },
        statements,
    };
}

const getInvoices = async (req, res) => {
    try {
        const month = normalizeMonth(req.query.month);
        const payload = await buildInvoicesPayload(req.user.companyId, month);
        res.json({ success: true, data: payload });
    } catch (error) {
        console.error('❌ [AGENCY] getInvoices error:', error);
        res.status(500).json({ success: false, message: 'فشل استخراج كشوف الحساب والفواتير' });
    }
};

// ---- تصدير الفواتير PDF / Excel ----
const EXPORT_FORMATS = new Set(['pdf', 'xlsx']);
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function normalizeMonth(value) {
    const month = String(value || '').trim();
    return MONTH_PATTERN.test(month) ? month : new Date().toISOString().slice(0, 7);
}

function normalizeExportFormat(raw) {
    const format = String(raw || '').toLowerCase();
    return EXPORT_FORMATS.has(format) ? format : null;
}

function sendExportFile(res, buffer, { format, baseName }) {
    const contentType =
        format === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const fileName = `${baseName}.${format}`;
    res.setHeader('Content-Type', contentType);
    res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
    );
    res.send(buffer);
}

const downloadInvoiceExport = async (req, res) => {
    try {
        const format = normalizeExportFormat(req.params.format);
        if (!format) {
            return res.status(400).json({ success: false, message: 'صيغة التصدير غير مدعومة' });
        }
        const month = normalizeMonth(req.query.month);
        const payload = await buildInvoicesPayload(req.user.companyId, month);
        const statement = payload.statements.find((item) => item.clientId === req.params.clientId);
        if (!statement) {
            return res.status(404).json({ success: false, message: 'الفاتورة غير موجودة' });
        }
        const invoicePrefix = String(payload.billing?.invoicePrefix || 'INV').trim().toUpperCase() || 'INV';
        const baseName = `${invoicePrefix}-${month.replace('-', '')}-${String(statement.clientId)
            .slice(-6)
            .toUpperCase()}`;
        const buffer =
            format === 'pdf'
                ? await agencyInvoiceExport.buildAgencyInvoicesPdf({
                      statements: [statement],
                      agencyName: payload.agencyName,
                      month,
                      currency: payload.currency,
                      invoicePrefix,
                  })
                : await agencyInvoiceExport.buildAgencyInvoiceExcel({
                      statement,
                      agencyName: payload.agencyName,
                      currency: payload.currency,
                  });
        sendExportFile(res, buffer, { format, baseName });
    } catch (error) {
        console.error('❌ [AGENCY] downloadInvoiceExport error:', error);
        res.status(500).json({ success: false, message: 'فشل تصدير الفاتورة' });
    }
};

const downloadInvoicesExport = async (req, res) => {
    try {
        const format = normalizeExportFormat(req.params.format);
        if (!format) {
            return res.status(400).json({ success: false, message: 'صيغة التصدير غير مدعومة' });
        }
        const month = normalizeMonth(req.query.month);
        const payload = await buildInvoicesPayload(req.user.companyId, month);
        const baseName = `agency-invoices-${month}`;
        const buffer =
            format === 'pdf'
                ? await agencyInvoiceExport.buildAgencyInvoicesPdf({
                      statements: payload.statements,
                      agencyName: payload.agencyName,
                      month,
                      currency: payload.currency,
                      invoicePrefix: payload.billing?.invoicePrefix,
                  })
                : await agencyInvoiceExport.buildAgencyInvoicesExcel({
                      statements: payload.statements,
                      agencyName: payload.agencyName,
                      month,
                      currency: payload.currency,
                  });
        sendExportFile(res, buffer, { format, baseName });
    } catch (error) {
        console.error('❌ [AGENCY] downloadInvoicesExport error:', error);
        res.status(500).json({ success: false, message: 'فشل تصدير الفواتير' });
    }
};

// ---- رابط عام (HTML) لفاتورة العميل — توكن موقّع، بدون تسجيل دخول ----
const PUBLIC_INVOICE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function invoiceShareSecret() {
    const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET;
    if (!secret) throw httpError(500, 'مفتاح التوقيع غير مُعد على السيرفر', 'NO_SHARE_SECRET');
    return secret;
}

function signInvoiceToken({ companyId, clientId, month }) {
    const expiresAt = Date.now() + PUBLIC_INVOICE_TTL_MS;
    const payload = Buffer.from(
        JSON.stringify({ c: companyId, cl: clientId, m: month, exp: expiresAt })
    ).toString('base64url');
    const signature = crypto.createHmac('sha256', invoiceShareSecret()).update(payload).digest('base64url');
    return { token: `${payload}.${signature}`, expiresAt: new Date(expiresAt).toISOString() };
}

function verifyInvoiceToken(token) {
    const [payload, signature] = String(token || '').split('.');
    if (!payload || !signature) return null;
    const expected = crypto.createHmac('sha256', invoiceShareSecret()).update(payload).digest('base64url');
    const provided = Buffer.from(signature);
    const computed = Buffer.from(expected);
    if (provided.length !== computed.length || !crypto.timingSafeEqual(provided, computed)) return null;
    let data = null;
    try {
        data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch (e) {
        return null;
    }
    if (!data || !data.c || !data.cl || !data.m || !data.exp || Date.now() > data.exp) return null;
    return data;
}

async function buildPublicInvoice(token) {
    const data = verifyInvoiceToken(token);
    if (!data) return null;
    const payload = await buildInvoicesPayload(data.c, data.m);
    const statement = payload.statements.find((item) => item.clientId === data.cl);
    if (!statement) return null;
    return {
        month: payload.month,
        agencyName: payload.agencyName,
        agencyPhone: payload.agencyPhone,
        agency: payload.agency,
        billing: payload.billing,
        currency: payload.currency,
        statement,
    };
}

// ---- تقرير أداء العميل (White-label) — شاشة + PDF + رابط عام موقّع ----
const AGENCY_REPORT_MONTHS = 6;

/** آخر N شهر منتهية بالشهر المطلوب (من الأقدم للأحدث). */
function recentMonths(month, count) {
    const [yearRaw, monthRaw] = String(month || '').split('-');
    let year = Number(yearRaw);
    let idx = Number(monthRaw) - 1;
    if (!Number.isFinite(year) || !Number.isFinite(idx) || idx < 0 || idx > 11) {
        const now = new Date();
        year = now.getUTCFullYear();
        idx = now.getUTCMonth();
    }
    const out = [];
    for (let i = count - 1; i >= 0; i -= 1) {
        let m = idx - i;
        let y = year;
        while (m < 0) {
            m += 12;
            y -= 1;
        }
        out.push(`${y}-${String(m + 1).padStart(2, '0')}`);
    }
    return out;
}

/**
 * بيانات تقرير العميل: كل الأرقام من `buildClientStatement` (نفس مصدر الفواتير)،
 * فالتقرير مايقدرش يختلف عن الكشف.
 */
async function buildClientReportPayload(companyId, clientId, month) {
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { name: true, phone: true, logo: true, slug: true, customDomain: true, settings: true },
    });

    const agencyData = parseAgencyData(company?.settings);
    const settings = getAgencySettings(agencyData);
    const client = (agencyData.clients || []).find((c) => c.id === clientId);
    if (!client) return null;

    const treasuryStatusMap = await agencyFinanceBridge.getPaymentStatusMap(prisma, companyId);
    const policy = agencyFinanceBridge.getPolicy(company?.settings);
    const custodyThreshold = policy.adCustodyAlertThreshold || 0;
    const currency = settings.billing.currency;

    const months = recentMonths(month, AGENCY_REPORT_MONTHS);
    const history = months.map((m) => {
        const statement = buildClientStatement(client, m, treasuryStatusMap, currency, custodyThreshold);
        return {
            month: m,
            spend: statement.performance.spend,
            sales: statement.performance.sales,
            orders: statement.performance.orders,
            units: statement.performance.units,
            roas: statement.performance.roas,
            cpa: statement.performance.cpa,
            aov: statement.performance.aov,
            fee: statement.baseAgencyFee,
            totalAmount: statement.totalAmount,
            paymentStatus: statement.paymentStatus,
        };
    });

    const current = history[history.length - 1] || null;
    const prev = history[history.length - 2] || null;
    const growth = (now, before) => {
        const a = Number(now) || 0;
        const b = Number(before) || 0;
        if (b <= 0) return null;
        return Math.round(((a - b) / b) * 100);
    };

    const profile = settings.profile;
    return {
        month,
        months,
        currency,
        brand: {
            name: profile.agencyName || company?.name || 'وكالة التسويق',
            legalName: profile.legalName || '',
            phone: profile.phone || company?.phone || '',
            email: profile.email || '',
            website: profile.website || '',
            address: profile.address || '',
            logo: company?.logo || null,
        },
        client: {
            name: client.name,
            contactPerson: client.contactPerson || '',
            pricingModel: client.pricingModel || 'RETAINER',
            acquisitionSource: client.acquisitionSource || '',
            linkedCompanyId: client.linkedCompanyId || null,
        },
        current,
        history,
        growth: {
            spend: prev ? growth(current?.spend, prev.spend) : null,
            sales: prev ? growth(current?.sales, prev.sales) : null,
            orders: prev ? growth(current?.orders, prev.orders) : null,
        },
        agencySlug: company?.slug || null,
        agencyCustomDomain: company?.customDomain || null,
        generatedAt: new Date().toISOString(),
    };
}

const getClientReport = async (req, res) => {
    try {
        const month = normalizeMonth(req.query.month);
        const payload = await buildClientReportPayload(req.user.companyId, req.params.clientId, month);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        res.json({ success: true, data: payload });
    } catch (error) {
        console.error('❌ [AGENCY] getClientReport error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل تقرير الأداء' });
    }
};

/** PDF للوكالة نفسها (بدون رابط عام). */
const downloadClientReportPdf = async (req, res) => {
    try {
        const month = normalizeMonth(req.query.month);
        const payload = await buildClientReportPayload(req.user.companyId, req.params.clientId, month);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        const buffer = await agencyReport.buildClientPerformancePdf(payload);
        sendExportFile(res, buffer, { format: 'pdf', baseName: `agency-report-${payload.client.name}-${month}` });
    } catch (error) {
        console.error('❌ [AGENCY] downloadClientReportPdf error:', error);
        res.status(500).json({ success: false, message: 'فشل تصدير التقرير' });
    }
};

/** رابط عام للعميل — نفس توكن الفاتورة الموقّع (نفس نطاق القراءة). */
const createReportShareLink = async (req, res) => {
    try {
        const body = req.body || {};
        const clientId = body.clientId || req.params.clientId;
        if (!clientId) {
            return res.status(400).json({ success: false, message: 'العميل مطلوب لتوليد الرابط' });
        }
        const month = normalizeMonth(body.month || req.query.month);
        const payload = await buildClientReportPayload(req.user.companyId, clientId, month);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        const { token, expiresAt } = signInvoiceToken({
            companyId: req.user.companyId,
            clientId,
            month,
        });
        const publicHost = companyPublicUrl.resolveCompanyPublicHost({
            slug: payload.agencySlug,
            customDomain: payload.agencyCustomDomain,
        });
        const routePath = `/agency/report/${token}`;
        res.json({
            success: true,
            data: {
                token,
                path: routePath,
                host: publicHost,
                url: `https://${publicHost}${routePath}`,
                expiresAt,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] createReportShareLink error:', error);
        res.status(500).json({ success: false, message: 'فشل توليد رابط التقرير' });
    }
};

async function buildPublicReport(token) {
    const data = verifyInvoiceToken(token);
    if (!data) return null;
    return buildClientReportPayload(data.c, data.cl, data.m);
}

// ---- بوابة العميل العامة — تقرير + فواتير + موافقات على توكن واحد ----
async function buildPublicClientPortal(token) {
    const data = verifyInvoiceToken(token);
    if (!data) return null;

    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
        where: { id: data.c },
        select: { name: true, phone: true, logo: true, settings: true },
    });
    const agencyData = parseAgencyData(company?.settings);
    const settings = getAgencySettings(agencyData);
    const client = (agencyData.clients || []).find((c) => c.id === data.cl);
    if (!client) return null;

    const report = await buildClientReportPayload(data.c, data.cl, data.m);
    if (!report) return null;

    const monthSet = new Set(report.months);
    const approvals = (agencyData.approvals || [])
        .filter(
            (a) =>
                a.clientId === client.id &&
                normalizeApprovalStatus(a.status, 'CLIENT_REVIEW') !== 'INTERNAL_REVIEW',
        )
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 12)
        .map((a) => ({
            id: a.id,
            title: a.title || '',
            platform: a.platform || a.channel || '',
            status: normalizeApprovalStatus(a.status, 'CLIENT_REVIEW'),
            deadline: a.deadline || null,
            clientFeedback: a.clientFeedback || '',
            reviewedAt: a.reviewedAt || null,
            createdAt: a.createdAt || null,
            linkToken: a.shareToken || a.publicToken || null,
        }));

    const invoices = report.history
        .filter((row) => monthSet.has(row.month))
        .map((row) => ({
            month: row.month,
            totalAmount: row.totalAmount,
            fee: row.fee,
            paymentStatus: row.paymentStatus,
            // تفصيل الفاتورة موجود في صفحة الفاتورة العامة لو حب يفتحها
            statement: null,
        }))
        .reverse();

    return {
        month: report.month,
        currency: report.currency,
        brand: report.brand,
        client: { name: report.client.name, contactPerson: report.client.contactPerson },
        report,
        invoices,
        approvals,
        generatedAt: report.generatedAt,
    };
}

const getPublicClientPortal = async (req, res) => {
    try {
        const payload = await buildPublicClientPortal(req.params.token);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'الرابط غير صالح أو منتهي' });
        }
        res.json({ success: true, data: payload });
    } catch (error) {
        console.error('❌ [AGENCY] getPublicClientPortal error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل بوابة العميل' });
    }
};

/** رابط بوابة العميل — نفس توكن الفاتورة لكن بمسار البوابة. */
const createClientPortalLink = async (req, res) => {
    try {
        const clientId = (req.body && req.body.clientId) || req.params.clientId;
        if (!clientId) {
            return res.status(400).json({ success: false, message: 'العميل مطلوب' });
        }
        const month = normalizeMonth((req.body && req.body.month) || req.query.month);
        const payload = await buildClientReportPayload(req.user.companyId, clientId, month);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        const { token, expiresAt } = signInvoiceToken({
            companyId: req.user.companyId,
            clientId,
            month,
        });
        const publicHost = companyPublicUrl.resolveCompanyPublicHost({
            slug: payload.agencySlug,
            customDomain: payload.agencyCustomDomain,
        });
        const routePath = `/agency/portal/${token}`;
        res.json({
            success: true,
            data: {
                token,
                path: routePath,
                host: publicHost,
                url: `https://${publicHost}${routePath}`,
                expiresAt,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] createClientPortalLink error:', error);
        res.status(500).json({ success: false, message: 'فشل توليد رابط البوابة' });
    }
};

const getPublicReport = async (req, res) => {
    try {
        const payload = await buildPublicReport(req.params.token);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'الرابط غير صالح أو منتهي' });
        }
        res.json({ success: true, data: payload });
    } catch (error) {
        console.error('❌ [AGENCY] getPublicReport error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل التقرير' });
    }
};

const downloadPublicReportPdf = async (req, res) => {
    try {
        const payload = await buildPublicReport(req.params.token);
        if (!payload) {
            return res.status(404).json({ success: false, message: 'الرابط غير صالح أو منتهي' });
        }
        const buffer = await agencyReport.buildClientPerformancePdf(payload);
        sendExportFile(res, buffer, {
            format: 'pdf',
            baseName: `agency-report-${payload.client.name}-${payload.month}`,
        });
    } catch (error) {
        console.error('❌ [AGENCY] downloadPublicReportPdf error:', error);
        res.status(500).json({ success: false, message: 'فشل تصدير التقرير' });
    }
};

const createInvoiceShareLink = async (req, res) => {
    try {
        const body = req.body || {};
        const clientId = body.clientId;
        if (!clientId) {
            return res.status(400).json({ success: false, message: 'العميل مطلوب لتوليد الرابط' });
        }
        const month = normalizeMonth(body.month || req.query.month);
        const payload = await buildInvoicesPayload(req.user.companyId, month);
        if (!payload.statements.some((item) => item.clientId === clientId)) {
            return res.status(404).json({ success: false, message: 'الفاتورة غير موجودة' });
        }
        const { token, expiresAt } = signInvoiceToken({
            companyId: req.user.companyId,
            clientId,
            month,
        });
        // الرابط بيطلع على دومين الشركة (المخصص لو موجود) أو صب-دومينها،
        // مش دومين المنصة — عشان يبان باسم الوكالة عند العميل.
        const publicHost = companyPublicUrl.resolveCompanyPublicHost({
            slug: payload.agencySlug,
            customDomain: payload.agencyCustomDomain,
        });
        const path = `/agency/invoice/${token}`;
        res.json({
            success: true,
            data: {
                token,
                path,
                host: publicHost,
                url: `https://${publicHost}${path}`,
                expiresAt,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] createInvoiceShareLink error:', error);
        res.status(500).json({ success: false, message: 'فشل توليد رابط الفاتورة' });
    }
};

const getPublicInvoice = async (req, res) => {
    try {
        const data = await buildPublicInvoice(req.params.token);
        if (!data) {
            return res.status(404).json({ success: false, message: 'الرابط غير صالح أو منتهي' });
        }
        res.json({ success: true, data });
    } catch (error) {
        console.error('❌ [AGENCY] getPublicInvoice error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل الفاتورة' });
    }
};

const downloadPublicInvoicePdf = async (req, res) => {
    try {
        const data = await buildPublicInvoice(req.params.token);
        if (!data) {
            return res.status(404).json({ success: false, message: 'الرابط غير صالح أو منتهي' });
        }
        const buffer = await agencyInvoiceExport.buildAgencyInvoicesPdf({
            statements: [data.statement],
            agencyName: data.agencyName,
            month: data.month,
            currency: data.currency,
            invoicePrefix: data.billing?.invoicePrefix,
        });
        const invoicePrefix = String(data.billing?.invoicePrefix || 'INV').trim().toUpperCase() || 'INV';
        sendExportFile(res, buffer, {
            format: 'pdf',
            baseName: `${invoicePrefix}-${data.month.replace('-', '')}-${String(data.statement.clientId)
                .slice(-6)
                .toUpperCase()}`,
        });
    } catch (error) {
        console.error('❌ [AGENCY] downloadPublicInvoicePdf error:', error);
        res.status(500).json({ success: false, message: 'فشل تصدير الفاتورة' });
    }
};

const toggleInvoiceStatus = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, month } = req.params;
        const { isPaid } = req.body;

        const prisma = getSharedPrismaClient();
        const paidStatus = Boolean(isPaid);
        const paidAt = paidStatus ? new Date().toISOString() : null;

        await mutateAgencyData(prisma, companyId, (agencyData) => {
            const client = agencyData.clients.find((c) => c.id === clientId);
            if (!client) throw httpError(404, 'العميل غير موجود');

            if (!Array.isArray(client.monthlyLogs)) {
                client.monthlyLogs = [];
            }

            const logIdx = client.monthlyLogs.findIndex((l) => l.month === month);

            if (logIdx !== -1) {
                client.monthlyLogs[logIdx].isPaid = paidStatus;
                client.monthlyLogs[logIdx].paidAt = paidAt;
            } else {
                client.monthlyLogs.push({
                    month,
                    adSpend: client.currentSpend || 0,
                    salesRevenue: client.monthlySales || 0,
                    ordersCount: client.monthlyOrders || 0,
                    unitsSold: client.monthlyUnits || 0,
                    isPaid: paidStatus,
                    paidAt,
                    createdAt: new Date().toISOString(),
                });
            }

            client.updatedAt = new Date().toISOString();
        });

        res.json({
            success: true,
            message: paidStatus ? 'تم تأكيد تحصيل الفاتورة بنجاح' : 'تم تعيين الفاتورة كـ غير مسددة',
            isPaid: paidStatus,
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] toggleInvoiceStatus error:', error);
        res.status(500).json({ success: false, message: 'فشل تغيير حالة الفاتورة' });
    }
};

// 6. Approvals
const getApprovals = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        res.json({ success: true, data: agencyData.approvals });
    } catch (error) {
        console.error('❌ [AGENCY] getApprovals error:', error);
        res.status(500).json({ success: false, message: 'فشل جلب قائمة الاعتمادات' });
    }
};

const createApproval = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const {
            clientId,
            clientName,
            title,
            type = 'IMAGE',
            campaignName,
            platform = 'facebook',
            status,
            creativeUrl,
            copyText,
            targetAudience,
            deadline,
        } = req.body;

        if (!title || !title.trim()) {
            return res.status(400).json({ success: false, message: 'عنوان التصميم أو الإعلان مطلوب' });
        }

        const prisma = getSharedPrismaClient();
        const shareToken = `apr_${crypto.randomBytes(16).toString('hex')}`;

        const newApproval = {
            id: `aprv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            clientId: clientId || null,
            clientName: (clientName || 'عميل').trim(),
            title: title.trim(),
            type: type || 'IMAGE',
            campaignName: (campaignName || '').trim(),
            platform: platform || 'facebook',
            // المراجعة الداخلية أولاً — العميل مايشوفش التصميم قبل ما الفريق يعتمده داخلياً
            status: normalizeApprovalStatus(status, 'INTERNAL_REVIEW'),
            creativeUrl: (creativeUrl || '').trim(),
            copyText: (copyText || '').trim(),
            targetAudience: (targetAudience || '').trim(),
            shareToken,
            // سجل الجولات: كل إرسال/تعديل/قرار بيتسجل بالترتيب مع الجولة بتاعته
            round: 1,
            rounds: [
                {
                    round: 1,
                    at: new Date().toISOString(),
                    action: 'CREATED',
                    status: normalizeApprovalStatus(status, 'INTERNAL_REVIEW'),
                    feedback: '',
                },
            ],
            deadline: deadline || null,
            clientFeedback: '',
            reviewedAt: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        await mutateAgencyData(prisma, companyId, (agencyData) => {
            agencyData.approvals.unshift(newApproval);
        });

        res.status(201).json({ success: true, message: 'تم إنشاء عنصر المراجعة والاعتماد', data: newApproval });
    } catch (error) {
        console.error('❌ [AGENCY] createApproval error:', error);
        res.status(500).json({ success: false, message: 'فشل إنشاء عنصر الاعتماد', error: error.message });
    }
};

const updateApproval = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { approvalId } = req.params;
        const updates = req.body;

        const prisma = getSharedPrismaClient();

        const updatedApproval = await mutateAgencyData(prisma, companyId, (agencyData) => {
            const index = agencyData.approvals.findIndex((a) => a.id === approvalId);
            if (index === -1) throw httpError(404, 'عنصر الاعتماد غير موجود');

            const safeUpdates = {};
            for (const field of APPROVAL_EDITABLE_FIELDS) {
                if (updates && Object.prototype.hasOwnProperty.call(updates, field)) {
                    safeUpdates[field] = updates[field];
                }
            }

            const prev = agencyData.approvals[index];
            const nowIso = new Date().toISOString();
            const rounds = Array.isArray(prev.rounds) ? prev.rounds.slice() : [];
            let roundNo = Number(prev.round) || 1;
            let nextStatus = prev.status;

            // جولة جديدة: نسخة معدّلة من نفس العنصر — بترجع للمراجعة الداخلية من أول وجديد
            if (updates && updates.action === 'NEW_ROUND') {
                roundNo += 1;
                nextStatus = 'INTERNAL_REVIEW';
                safeUpdates.status = nextStatus;
                safeUpdates.sentToClientAt = null;
                safeUpdates.reviewedAt = null;
                safeUpdates.clientFeedback = '';
                rounds.push({ round: roundNo, at: nowIso, action: 'NEW_ROUND', status: nextStatus, feedback: '' });
            } else if (Object.prototype.hasOwnProperty.call(safeUpdates, 'status')) {
                safeUpdates.status = normalizeApprovalStatus(safeUpdates.status, prev.status);
                nextStatus = safeUpdates.status;
                if (safeUpdates.status === 'CLIENT_REVIEW' && !prev.sentToClientAt) {
                    safeUpdates.sentToClientAt = nowIso;
                }
                if (safeUpdates.status === 'APPROVED' || safeUpdates.status === 'CHANGES_REQUESTED') {
                    safeUpdates.reviewedAt = nowIso;
                }
                if (nextStatus !== prev.status) {
                    rounds.push({ round: roundNo, at: nowIso, action: nextStatus, status: nextStatus, feedback: '' });
                }
            }

            const next = {
                ...prev,
                ...safeUpdates,
                round: roundNo,
                rounds,
                updatedAt: nowIso,
            };
            agencyData.approvals[index] = next;
            return next;
        });

        res.json({ success: true, message: 'تم تحديث حالة الاعتماد', data: updatedApproval });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] updateApproval error:', error);
        res.status(500).json({ success: false, message: 'فشل تحديث عنصر الاعتماد' });
    }
};

const deleteApproval = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { approvalId } = req.params;

        const prisma = getSharedPrismaClient();

        const archived = await mutateAgencyData(prisma, companyId, (agencyData) => {
            const result = agencyArchive.archiveTopLevel(agencyData, 'approval', approvalId, archiveActor(req));
            if (!result) throw httpError(404, 'الموافقة غير موجودة');
            return result;
        });

        res.json({
            success: true,
            message: `تمت أرشفة الموافقة — هتتحذف نهائيًا بعد ${agencyArchive.RETENTION_DAYS} يوم`,
            data: { archiveId: archived.entry.id },
        });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error('❌ [AGENCY] deleteApproval error:', error);
        res.status(500).json({ success: false, message: 'فشل الحذف' });
    }
};

// 6.5 الأرشيف — كل حذف بيتحوّل لأرشفة، ومن هنا استرجاع أو حذف نهائي.
const getArchive = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();

        let agencyData = parseAgencyData(null);
        // التقليم التلقائي: أي سجل عدّى 30 يوم في الأرشيف بيتحذف نهائيًا — جوّه قفل الشركة.
        await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const freshCompany = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            agencyData = parseAgencyData(freshCompany?.settings);
            if ((await purgeArchiveIfNeeded(tx, companyId, agencyData)) > 0) {
                await tx.company.update({
                    where: { id: companyId },
                    data: { settings: buildSettingsWithAgencyData(freshCompany?.settings, agencyData) },
                });
            }
        });

        const items = agencyArchive.listArchive(agencyData);
        res.json({
            success: true,
            data: { items, total: items.length, retentionDays: agencyArchive.RETENTION_DAYS },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getArchive error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل الأرشيف' });
    }
};

const restoreArchived = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { entryId } = req.params;

        const prisma = getSharedPrismaClient();

        const messages = {
            NOT_FOUND: 'السجل مش موجود في الأرشيف — ممكن اتحذف نهائيًا',
            ALREADY_EXISTS: 'السجل موجود بالفعل، مفيش حاجة تتسترجع',
            PARENT_MISSING: 'العميل الأصلي مش موجود — استرجع العميل الأول',
            UNKNOWN_TYPE: 'نوع السجل غير معروف',
        };

        const restored = await mutateAgencyData(prisma, companyId, async (agencyData, tx) => {
            await purgeArchiveIfNeeded(tx, companyId, agencyData);

            const result = agencyArchive.restoreEntry(agencyData, entryId);
            if (!result.ok) {
                const status = result.code === 'ALREADY_EXISTS' ? 409 : 404;
                throw httpError(status, messages[result.code] || 'تعذر الاسترجاع', result.code);
            }

            // سجل أداء رجع => إجماليات الشهر تتحسب تاني من الأيام.
            if (result.entry.type === 'dailyLog' && result.client) {
                const date = String(result.entry.data?.date || '');
                if (/^\d{4}-\d{2}/.test(date)) {
                    recalcMonthlyFromDaily(result.client, date.slice(0, 7), { createIfMissing: true });
                }
            }

            return result;
        });

        res.json({
            success: true,
            message: `تم استرجاع ${restored.entry.typeLabel || 'السجل'}`,
            data: {
                type: restored.entry.type,
                id: restored.entry.type === 'client'
                    ? (restored.entry.data?.id || restored.entry.targetId || null)
                    : (restored.entry.targetId || null),
                clientId: restored.entry.type === 'client'
                    ? (restored.entry.data?.id || restored.entry.targetId || null)
                    : (restored.entry.parentId || null),
                name: restored.entry.name || null,
                ...(restored.clientSummary || {}),
            },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
        }
        console.error('❌ [AGENCY] restoreArchived error:', error);
        res.status(500).json({ success: false, message: 'فشل استرجاع السجل' });
    }
};

const restoreClient = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const archiveEntryId = String(req.body?.archiveEntryId || req.body?.entryId || '').trim() || null;
        const clientId = String(req.body?.clientId || req.params?.clientId || '').trim() || null;
        const clientName = String(req.body?.clientName || req.body?.name || '').trim() || null;

        if (!archiveEntryId && !clientId && !clientName) {
            return res.status(400).json({
                success: false,
                code: 'CLIENT_IDENTIFIER_REQUIRED',
                message: 'يرجى تحديد معرف العميل أو معرف سجل الأرشيف أو اسم العميل للاسترجاع',
            });
        }

        const prisma = getSharedPrismaClient();
        const restored = await mutateAgencyData(prisma, companyId, async (agencyData, tx) => {
            await purgeArchiveIfNeeded(tx, companyId, agencyData);

            const found = agencyArchive.findClientArchiveEntry(agencyData, {
                entryId: archiveEntryId,
                clientId,
                clientName,
            });
            if (!found.ok) {
                if (found.code === 'AMBIGUOUS_NAME') {
                    const err = httpError(
                        409,
                        'يوجد أكثر من عميل مؤرشف بنفس الاسم — حدد معرف العميل أو سجل الأرشيف',
                        'AMBIGUOUS_CLIENT_NAME',
                    );
                    err.matches = found.matches;
                    throw err;
                }
                const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
                const alreadyActive = clients.find(
                    (c) =>
                        c &&
                        ((clientId && String(c.id) === clientId) ||
                            (clientName && String(c.name || '').trim().toLowerCase() === clientName.toLowerCase())),
                );
                if (alreadyActive) {
                    throw httpError(409, 'العميل موجود بالفعل في القائمة النشطة', 'ALREADY_EXISTS');
                }
                throw httpError(404, 'العميل غير موجود في الأرشيف — ممكن اتحذف نهائيًا', 'ARCHIVED_CLIENT_NOT_FOUND');
            }

            const result = agencyArchive.restoreEntry(agencyData, found.entry.id);
            if (!result.ok) {
                const status = result.code === 'ALREADY_EXISTS' ? 409 : 404;
                throw httpError(status, 'تعذر استرجاع العميل من الأرشيف', result.code);
            }

            return result;
        });

        const summary = restored.clientSummary || {
            id: restored.entry.data?.id || restored.entry.targetId || null,
            clientId: restored.entry.data?.id || restored.entry.targetId || null,
            name: restored.entry.name || null,
        };
        if (summary.clientId) {
            await syncClientLedger(prisma, companyId, summary.clientId);
        }

        return res.json({
            success: true,
            message: `تم استرجاع العميل${summary.name ? ` «${summary.name}»` : ''} من الأرشيف`,
            data: {
                archiveEntryId: restored.entry.id,
                ...summary,
            },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                code: error.code,
                message: error.message,
                ...(error.matches ? { matches: error.matches } : {}),
            });
        }
        console.error('❌ [AGENCY] restoreClient error:', error);
        return res.status(500).json({ success: false, message: 'فشل استرجاع العميل من الأرشيف' });
    }
};

const purgeArchived = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { entryId } = req.params;

        const prisma = getSharedPrismaClient();

        const entry = await mutateAgencyData(prisma, companyId, async (agencyData, tx) => {
            // حارس مالي: ممنوع الحذف النهائي لسجل فيه دفعة لسه فلوسها في الخزينة —
            // وإلا الخزينة تفضل فيها فلوس بلا مصدر يفسّرها.
            const targetEntry = (agencyData.archive || []).find(
                (item) => String(item.id) === String(entryId),
            );
            if (!targetEntry) throw httpError(404, 'السجل مش موجود في الأرشيف');

            const entryPaymentIds = agencyArchive.entryPaymentIds(targetEntry);
            if (entryPaymentIds.length > 0) {
                const protectedIds = await agencyArchiveFinanceGuard.collectProtectedPaymentIds(
                    tx,
                    companyId,
                    [targetEntry],
                );
                if (entryPaymentIds.some((id) => protectedIds.has(id))) {
                    throw httpError(
                        409,
                        'السجل فيه دفعة لسه فلوسها في الخزينة. اعكس الترحيل أولًا أو استرجع السجل.',
                        'ARCHIVE_FINANCE_LOCKED',
                    );
                }
            }

            const purged = agencyArchive.purgeEntry(agencyData, entryId);
            if (!purged) throw httpError(404, 'السجل مش موجود في الأرشيف');
            return purged;
        });

        res.json({
            success: true,
            message: `تم الحذف النهائي — ${entry.typeLabel || 'السجل'}${entry.name ? `: ${entry.name}` : ''}`,
            data: { type: entry.type, name: entry.name || null },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
        }
        console.error('❌ [AGENCY] purgeArchived error:', error);
        res.status(500).json({ success: false, message: 'فشل الحذف النهائي' });
    }
};

// 7. Meta Ads spend sync (real Meta Marketing API) + CSV fallback
// ═══════════════════════════════════════════════════
// المصدر الوحيد للتوكن: Company.facebookAdsAccessToken / facebookUserAccessToken
// (نفس مصدر facebookAdsBudgetAlertService.getCompanyAdsAccessToken) — ممنوع توكن جديد.

function resolveRequestedRange(req) {
    const today = new Date().toISOString().slice(0, 10);
    const fallback = agencyMetaSync.defaultDateRange(today);
    const from = String((req.body && req.body.from) || req.query?.from || fallback.from).trim();
    const to = String((req.body && req.body.to) || req.query?.to || fallback.to).trim();

    if (!agencyMetaSync.isValidIsoDate(from) || !agencyMetaSync.isValidIsoDate(to)) {
        return { error: 'صيغة التاريخ غير صحيحة، استخدم YYYY-MM-DD' };
    }
    if (from > to) {
        return { error: 'تاريخ البداية يجب أن يكون قبل تاريخ النهاية' };
    }
    return { from, to };
}

function applyDailyRowsToClient(client, rows, source, period = {}) {
    const dates = new Set(rows.map((row) => row.date));
    const months = new Set(rows.map((row) => row.date.slice(0, 7)));
    const metrics = ['adSpend', 'salesRevenue', 'ordersCount', 'unitsSold'];

    const sumForMonth = (month, key) => {
        const monthDates = new Set(Array.from(dates).filter((date) => date.startsWith(month)));
        return (client.dailyLogs || []).reduce(
            (acc, log) => (monthDates.has(log?.date) ? acc + (Number(log[key]) || 0) : acc),
            0
        );
    };

    // لقطة «قبل» للأيام اللي هنكتبها — أساس حساب الـ delta للشهور المغطاة جزئيًا
    const before = {};
    months.forEach((month) => {
        before[month] = {};
        metrics.forEach((key) => {
            before[month][key] = sumForMonth(month, key);
        });
    });

    const monthsFullSummary = {};
    let spend = 0;
    let orders = 0;
    let salesRevenue = 0;
    let salesReportedDays = 0;

    rows.forEach((row) => {
        const ordersValue = row.ordersReported === false ? null : row.ordersCount;
        const salesValue = row.salesReported === false || row.salesRevenue === undefined ? null : row.salesRevenue;

        agencyMetaSync.upsertDailyLog(client, {
            date: row.date,
            adSpend: row.adSpend,
            ordersCount: ordersValue,
            salesRevenue: salesValue,
            unitsSold: null,
            source,
        });

        spend += Number(row.adSpend) || 0;
        orders += Number(row.ordersCount) || 0;
        if (salesValue !== null) {
            salesRevenue += Number(salesValue) || 0;
            salesReportedDays += 1;
        }
    });

    const deltas = {};
    months.forEach((month) => {
        deltas[month] = {};
        metrics.forEach((key) => {
            deltas[month][key] = round2Safe(sumForMonth(month, key) - before[month][key]);
        });
        monthsFullSummary[month] = agencyMetaSync.isMonthFullyCovered(month, period.from, period.to);
    });

    const fullMonths = new Set(Object.keys(monthsFullSummary).filter((month) => monthsFullSummary[month]));
    const rollup = agencyMetaSync.rollupMonthlyLogs(client, Array.from(months), { fullMonths, deltas });

    return {
        spend: agencyMetaSync.round2(spend),
        orders,
        salesRevenue: agencyMetaSync.round2(salesRevenue),
        salesReportedDays,
        months: rollup.updatedMonths,
        monthsSummary: rollup.monthsSummary,
        dailyCounts: rollup.dailyCounts,
    };
}

function round2Safe(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

const syncClientMetaSpend = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const prisma = getSharedPrismaClient();

        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: {
                settings: true,
                facebookAdsAccessToken: true,
                facebookUserAccessToken: true,
            },
        });

        const agencyData = parseAgencyData(company?.settings);
        const client = agencyData.clients.find((c) => c.id === clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }

        let partnerAccess = null;
        let partnerAssets = null;
        if (client.linkedCompanyId) {
            partnerAccess = await agencyPartnershipService
                .resolvePartnerClientAccess(prisma, {
                    agencyCompanyId: companyId,
                    client,
                    requiredModule: 'ads',
                    minLevel: 'REPORT_ONLY',
                })
                .catch(() => null);
            if (partnerAccess?.allowed) {
                partnerAssets = await agencyPartnershipService
                    .fetchPartnerMetaAssets(prisma, partnerAccess.clientCompanyId)
                    .catch(() => null);
            }
        }

        const requestedAdAccount = req.body?.adAccountId
            ? agencyMetaSync.normalizeAdAccountId(req.body.adAccountId)
            : '';
        const adAccountId = agencyMetaSync.normalizeAdAccountId(
            requestedAdAccount ||
                client.adAccountId ||
                client.adProfile?.platforms?.meta?.adAccountId ||
                partnerAssets?.primaryAdAccountId ||
                '',
        );
        if (!adAccountId || adAccountId === 'act_') {
            return res.status(400).json({
                success: false,
                code: 'MISSING_AD_ACCOUNT_ID',
                message: `العميل "${client.name}" مش مربوط بحساب إعلاني على ميتا. ضيف "معرف الحساب الإعلاني" (act_...) من تعديل العميل الأول، وبعدها أعد السحب.`,
                clientId,
            });
        }
        if (!client.adAccountId && adAccountId) {
            client.adAccountId = adAccountId;
        }

        let accessToken = (partnerAccess?.allowed && partnerAssets?.metaToken) || null;
        let vaultCredentialId = null;

        if (!accessToken) {
            const clientVault = await agencyVaultService
                .resolveSecretForInternalUse(companyId, {
                    credentialType: 'META_ACCESS_TOKEN',
                    clientId,
                    allowAgencyFallback: false,
                    purpose: 'sync_client_meta_spend',
                    actorUserId: req.user?.id || null,
                    actorName: req.user?.name || req.user?.email || null,
                    prisma,
                })
                .catch(() => null);
            if (clientVault?.secret) {
                accessToken = clientVault.secret;
                vaultCredentialId = clientVault.id;
            }
        }

        if (!accessToken) {
            accessToken = await resolveSystemUserDirectToken(companyId, null, {
                dedicatedToken: company?.facebookAdsAccessToken || null,
                weakFallbackToken: company?.facebookUserAccessToken || null,
                requiredScopes: ['ads_read', 'ads_management'],
            });
        }

        if (!accessToken) {
            const agencyVault = await agencyVaultService
                .resolveSecretForInternalUse(companyId, {
                    credentialType: 'META_ACCESS_TOKEN',
                    clientId: null,
                    allowAgencyFallback: true,
                    purpose: 'sync_client_meta_spend',
                    actorUserId: req.user?.id || null,
                    actorName: req.user?.name || req.user?.email || null,
                    prisma,
                })
                .catch(() => null);
            if (agencyVault?.secret) {
                accessToken = agencyVault.secret;
                vaultCredentialId = agencyVault.id;
            }
        }

        if (!accessToken) {
            return res.status(400).json({
                success: false,
                code: 'MISSING_META_TOKEN',
                message: 'مفيش توكن ميتا محفوظ للعميل أو الوكالة. أضف Meta Access Token في خزنة الاعتمادات (إعدادات الوكالة) أو اربط حساب Meta Ads من إعدادات الشركة وبعدها أعد المحاولة. مفيش أي أرقام تم تسجيلها.',
                clientId,
            });
        }

        const range = resolveRequestedRange(req);
        if (range.error) {
            return res.status(400).json({ success: false, code: 'INVALID_DATE_RANGE', message: range.error });
        }

        let insightResult;
        try {
            const adsService = new FacebookAdsService(accessToken, adAccountId);
            insightResult = await adsService.getCampaignInsightsSummary(
                adAccountId,
                { since: range.from, until: range.to },
                { timeIncrement: 1 }
            );
        } catch (metaError) {
            if (vaultCredentialId) {
                await agencyVaultService
                    .markVaultCredentialFailure(companyId, vaultCredentialId, {
                        errorMessage: metaError?.message || 'meta_sync_throw',
                        isAuthExpired: agencyVaultService.isMetaAuthExpiredError(metaError),
                        actorUserId: req.user?.id || null,
                        actorName: req.user?.name || req.user?.email || null,
                        prisma,
                    })
                    .catch(() => {});
            }
            console.error(`❌ [AGENCY] sync-meta threw for client ${clientId} (company ${companyId}):`, metaError?.message || metaError);
            return res.status(502).json({
                success: false,
                code: 'META_SYNC_FAILED',
                message: 'فشل الاتصال بواجهة ميتا الإعلانية. لم يتم تعديل أي أرقام — راجع سجل السيرفر للسبب الحقيقي.',
                reason: metaError?.message || 'unknown_error',
            });
        }

        if (!insightResult?.success) {
            const rawError = insightResult?.error;
            const reason = typeof rawError === 'string' ? rawError : JSON.stringify(rawError || { message: 'unknown_error' });
            if (vaultCredentialId) {
                await agencyVaultService
                    .markVaultCredentialFailure(companyId, vaultCredentialId, {
                        errorMessage: reason,
                        isAuthExpired: agencyVaultService.isMetaAuthExpiredError(rawError),
                        actorUserId: req.user?.id || null,
                        actorName: req.user?.name || req.user?.email || null,
                        prisma,
                    })
                    .catch(() => {});
            }
            console.error(`❌ [AGENCY] sync-meta failed for client ${clientId} (company ${companyId}, ${adAccountId}):`, reason);
            return res.status(502).json({
                success: false,
                code: 'META_SYNC_FAILED',
                message: 'ميتا رجّعت خطأ أثناء سحب الإنفاق. لم يتم تعديل أي أرقام — راجع سجل السيرفر لسبب الخطأ.',
                reason,
                adAccountId,
            });
        }

        const dailyRows = agencyMetaSync.aggregateInsightsByDate(insightResult.data);
        const lastSyncedAt = new Date().toISOString();

        if (dailyRows.length === 0) {
            const emptySummary = {
                synced: 0,
                spend: 0,
                orders: 0,
                period: { from: range.from, to: range.to },
                source: agencyMetaSync.META_SOURCE,
                adAccountId,
                note: 'ميتا لم ترجع أي صفوف إنفاق لهذه الفترة (الحساب متوقف أو الفترة فاضية) — لم يُكتب أي صف.',
            };
            Object.assign(client, agencyMetaSync.buildClientSyncMeta(client, {
                source: agencyMetaSync.META_SOURCE,
                period: { from: range.from, to: range.to },
                lastSyncedAt,
                summary: emptySummary,
            }));
            client.updatedAt = lastSyncedAt;
            await saveClientSyncResult(prisma, companyId, clientId, client, 'sync-meta-empty');

            return res.json({
                success: true,
                message: 'تم الاتصال بميتا لكن مفيش بيانات إنفاق في الفترة المطلوبة، لم يُسجَّل أي صف.',
                data: { summary: emptySummary, lastSyncedAt },
            });
        }

        const totals = applyDailyRowsToClient(client, dailyRows, agencyMetaSync.META_SOURCE, {
            from: range.from,
            to: range.to,
        });

        const summary = {
            synced: dailyRows.length,
            spend: totals.spend,
            orders: totals.orders,
            period: { from: range.from, to: range.to },
            source: agencyMetaSync.META_SOURCE,
            adAccountId,
            salesRevenue: totals.salesRevenue,
            months: totals.months,
            monthsSummary: totals.monthsSummary,
            dailyCounts: totals.dailyCounts,
        };

        if (totals.salesReportedDays === 0) {
            summary.unavailableMetrics = ['salesRevenue', 'unitsSold'];
            summary.note = 'ميتا لم ترجع قيمة المبيعات/القطع لهذه الفترة — تم تحديث الإنفاق والأوردرات فقط والحفاظ على قيم المبيعات والقطع اليدوية.';
        }

        Object.assign(client, agencyMetaSync.buildClientSyncMeta(client, {
            source: agencyMetaSync.META_SOURCE,
            period: { from: range.from, to: range.to },
            lastSyncedAt,
            summary,
        }));
        client.updatedAt = lastSyncedAt;

        await saveClientSyncResult(prisma, companyId, clientId, client, 'sync-meta');

        // استهلاك أمانة الإعلانات للأيام اللي اتغيرت (يومي، idempotent)
        await syncAdCustodyAfterChange(prisma, companyId, client, {
            dates: dailyRows.map((row) => row.date),
            months: totals.months || [],
        }, req.user.id);

        console.log(`✅ [AGENCY] sync-meta client=${clientId} company=${companyId} days=${dailyRows.length} spend=${totals.spend}`);

        return res.json({
            success: true,
            message: `تم سحب ${dailyRows.length} يوم من ميتا وتحديث سجلات العميل بدون تكرار.`,
            data: {
                summary,
                lastSyncedAt,
                dataSource: agencyMetaSync.META_SOURCE,
                client: {
                    id: client.id,
                    name: client.name,
                    adAccountId: client.adAccountId,
                    currentSpend: client.currentSpend,
                    monthlySales: client.monthlySales,
                    monthlyOrders: client.monthlyOrders,
                    dataSource: client.dataSource,
                    lastSyncedAt: client.lastSyncedAt,
                },
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] syncClientMetaSpend error:', error);
        return res.status(500).json({ success: false, message: 'فشل سحب بيانات ميتا', error: error.message });
    }
};

function extractCsvText(req) {
    if (req.file && req.file.buffer) return req.file.buffer.toString('utf8');
    if (typeof req.body === 'string') return req.body;
    if (req.body && typeof req.body.csv === 'string') return req.body.csv;
    if (req.body && typeof req.body.csvText === 'string') return req.body.csvText;
    if (req.body && typeof req.body.data === 'string') return req.body.data;
    if (req.body && Array.isArray(req.body.rows)) {
        const cell = (value) => `"${String(value === undefined || value === null ? '' : value).replace(/"/g, '""')}"`;
        const lines = ['Date,Campaign Name,Amount Spent,Purchases'];
        req.body.rows.forEach((row) => {
            if (!row || typeof row !== 'object') return;
            lines.push([
                row.Date ?? row.date,
                row['Campaign Name'] ?? row.campaignName ?? row.campaign ?? '',
                row['Amount Spent'] ?? row.amountSpent ?? row.spend,
                row.Purchases ?? row.purchases ?? row.orders ?? '',
            ].map(cell).join(','));
        });
        return lines.join('\n');
    }
    return '';
}

const importClientCsv = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const prisma = getSharedPrismaClient();

        const csvText = extractCsvText(req);
        if (!csvText || !String(csvText).trim()) {
            return res.status(400).json({
                success: false,
                code: 'MISSING_CSV',
                message: 'مفيش ملف CSV في الطلب. ابعته كـ multipart (حقل file) أو كنص في الحقل csv.',
            });
        }

        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });

        const agencyData = parseAgencyData(company?.settings);
        const client = agencyData.clients.find((c) => c.id === clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }

        let parsed;
        try {
            parsed = agencyMetaSync.parseMetaCsv(csvText, { maxRejectedSamples: 20 });
        } catch (parseError) {
            return res.status(400).json({
                success: false,
                code: parseError.code || 'INVALID_CSV',
                message: parseError.message,
                missingHeaders: parseError.missingHeaders,
                receivedHeaders: parseError.headerCells,
            });
        }

        if (parsed.rows.length === 0) {
            return res.status(400).json({
                success: false,
                code: 'NO_VALID_ROWS',
                message: `مفيش صفوف صالحة في الملف (${parsed.rejectedCount} صف مرفوض من ${parsed.totalLines}). لم يتم تعديل أي أرقام.`,
                data: {
                    rejectedRows: parsed.rejectedCount,
                    rejectedSamples: parsed.rejected,
                    warnings: parsed.warnings,
                },
            });
        }

        const totals = applyDailyRowsToClient(client, parsed.rows, agencyMetaSync.CSV_SOURCE, {
            from: parsed.rows[0].date,
            to: parsed.rows[parsed.rows.length - 1].date,
        });
        const lastSyncedAt = new Date().toISOString();
        const summary = {
            synced: parsed.rows.length,
            spend: totals.spend,
            orders: totals.orders,
            period: {
                from: parsed.rows[0].date,
                to: parsed.rows[parsed.rows.length - 1].date,
            },
            source: agencyMetaSync.CSV_SOURCE,
            rejectedRows: parsed.rejectedCount,
            totalRows: parsed.totalLines,
            months: totals.months,
            monthsSummary: totals.monthsSummary,
            dailyCounts: totals.dailyCounts,
            warnings: parsed.warnings,
        };

        Object.assign(client, agencyMetaSync.buildClientSyncMeta(client, {
            source: agencyMetaSync.CSV_SOURCE,
            period: summary.period,
            lastSyncedAt,
            summary,
        }));
        client.updatedAt = lastSyncedAt;

        await saveClientSyncResult(prisma, companyId, clientId, client, 'import-csv');

        // استهلاك أمانة الإعلانات لأيام ملف CSV (يومي، idempotent)
        await syncAdCustodyAfterChange(prisma, companyId, client, {
            dates: parsed.rows.map((row) => row.date),
            months: totals.months || [],
        }, req.user.id);

        console.log(`✅ [AGENCY] import-csv client=${clientId} company=${companyId} days=${parsed.rows.length} rejected=${parsed.rejectedCount}`);

        return res.json({
            success: true,
            message: parsed.rejectedCount > 0
                ? `تم استيراد ${parsed.rows.length} يوم من ملف ميتا، وتم رفض ${parsed.rejectedCount} صف.`
                : `تم استيراد ${parsed.rows.length} يوم من ملف ميتا بنجاح.`,
            data: {
                summary,
                lastSyncedAt,
                dataSource: agencyMetaSync.CSV_SOURCE,
                rejectedRows: parsed.rejectedCount,
                rejectedSamples: parsed.rejected,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] importClientCsv error:', error);
        return res.status(500).json({ success: false, message: 'فشل استيراد ملف CSV', error: error.message });
    }
};

// 8. Public Portal for Client (No Login Needed)
const getPublicApproval = async (req, res) => {
    try {
        const { token } = req.params;
        const prisma = getSharedPrismaClient();

        // Search company containing this approval token
        const companies = await prisma.company.findMany({
            where: {
                settings: {
                    contains: token,
                },
            },
            select: { id: true, name: true, logo: true, settings: true },
            take: 5,
        });

        let foundItem = null;
        let agencyInfo = null;
        let expired = false;

        for (const comp of companies) {
            const agencyData = parseAgencyData(comp.settings);
            const settings = getAgencySettings(agencyData);
            const match = agencyData.approvals.find((a) => a.shareToken === token);
            if (match) {
                if (isApprovalLinkExpired(match, settings.operations.approvalLinkExpiryDays)) {
                    expired = true;
                    break;
                }
                foundItem = match;
                agencyInfo = {
                    agencyName: settings.profile.agencyName || comp.name,
                    agencyLogo: comp.logo,
                };
                break;
            }
        }

        if (!foundItem) {
            if (expired) {
                return res.status(410).json({
                    success: false,
                    code: 'APPROVAL_LINK_EXPIRED',
                    message: 'رابط الاعتماد منتهي الصلاحية',
                });
            }
            return res.status(404).json({ success: false, message: 'رابط الاعتماد غير صالح أو منتهي الصلاحية' });
        }

        // التصميم لسه في المراجعة الداخلية — العميل مايشوفهوش قبل ما الوكالة تبعته
        if (normalizeApprovalStatus(foundItem.status, 'CLIENT_REVIEW') === 'INTERNAL_REVIEW') {
            return res.status(409).json({
                success: false,
                code: 'APPROVAL_NOT_SENT',
                message: 'العنصر لسه قيد المراجعة الداخلية للوكالة',
            });
        }

        res.json({
            success: true,
            data: {
                approval: foundItem,
                agency: agencyInfo,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getPublicApproval error:', error);
        res.status(500).json({ success: false, message: 'فشل تحميل تفاصيل الاعتماد' });
    }
};

const respondPublicApproval = async (req, res) => {
    try {
        const { token } = req.params;
        const { action, feedback } = req.body; // action: 'APPROVED' | 'CHANGES_REQUESTED'

        if (!action || !['APPROVED', 'CHANGES_REQUESTED'].includes(action)) {
            return res.status(400).json({ success: false, message: 'إجراء غير صالح' });
        }

        const prisma = getSharedPrismaClient();
        const companies = await prisma.company.findMany({
            where: {
                settings: {
                    contains: token,
                },
            },
            select: { id: true, settings: true },
            take: 5,
        });

        let targetCompanyId = null;
        let targetApprovalIndex = -1;
        let expired = false;

        for (const comp of companies) {
            const data = parseAgencyData(comp.settings);
            const settings = getAgencySettings(data);
            const idx = data.approvals.findIndex((a) => a.shareToken === token);
            if (idx !== -1) {
                if (isApprovalLinkExpired(data.approvals[idx], settings.operations.approvalLinkExpiryDays)) {
                    expired = true;
                    break;
                }
                targetCompanyId = comp.id;
                targetApprovalIndex = idx;
                break;
            }
        }

        if (!targetCompanyId || targetApprovalIndex === -1) {
            if (expired) {
                return res.status(410).json({
                    success: false,
                    code: 'APPROVAL_LINK_EXPIRED',
                    message: 'رابط الاعتماد منتهي الصلاحية',
                });
            }
            return res.status(404).json({ success: false, message: 'رابط الاعتماد غير موجود' });
        }

        // القرار بيتكتب على نسخة طازة جوّه قفل الشركة — العميل ممكن يضغط مرتين في نفس اللحظة
        // أو الوكالة تعدّل العنصر في النص، والنسخة القديمة كانت بتمسح التعديل ده.
        const { approval, clientName } = await mutateAgencyData(prisma, targetCompanyId, (freshData) => {
            const freshSettings = getAgencySettings(freshData);
            const idx = freshData.approvals.findIndex((a) => a.shareToken === token);
            if (idx === -1) throw httpError(404, 'رابط الاعتماد غير موجود');

            const target = freshData.approvals[idx];
            if (isApprovalLinkExpired(target, freshSettings.operations.approvalLinkExpiryDays)) {
                throw httpError(410, 'رابط الاعتماد منتهي الصلاحية', 'APPROVAL_LINK_EXPIRED');
            }

            // قرار على عنصر لسه في المراجعة الداخلية مرفوض — العميل ماوصلهوش حاجة أصلاً
            if (normalizeApprovalStatus(target.status, 'CLIENT_REVIEW') === 'INTERNAL_REVIEW') {
                throw httpError(409, 'العنصر لسه قيد المراجعة الداخلية للوكالة', 'APPROVAL_NOT_SENT');
            }

            const nowIso = new Date().toISOString();
            const history = Array.isArray(target.rounds) ? target.rounds.slice() : [];
            history.push({
                round: Number(target.round) || 1,
                at: nowIso,
                action,
                status: action,
                feedback: (feedback || '').trim(),
                actor: 'CLIENT',
            });

            freshData.approvals[idx] = {
                ...target,
                status: action,
                clientFeedback: (feedback || '').trim(),
                reviewedAt: nowIso,
                updatedAt: nowIso,
                rounds: history,
            };

            return {
                approval: freshData.approvals[idx],
                clientName: (freshData.clients || []).find((c) => c.id === target.clientId)?.name || '',
            };
        });

        // رد العميل كان بيقعد مستني حد يفتح تاب الموافقات. الإشعار بيوصل الوكالة فورًا،
        // وفشله ما بيكسرش رد العميل أبدًا.
        try {
            const notificationService = require('../services/notificationService');
            await notificationService.createNotification({
                companyId: targetCompanyId,
                title:
                    action === 'APPROVED'
                        ? `العميل اعتمد «${approval.title || 'تصميم'}»`
                        : `العميل طلب تعديلات على «${approval.title || 'تصميم'}»`,
                body:
                    [clientName, (feedback || '').trim()].filter(Boolean).join(' — ') ||
                    'رد جديد من بوابة العميل',
                type: 'SYSTEM',
                dedupeKey: `agency_approval_${approval.id}_${action}`,
                windowMinutes: 5,
                metadata: {
                    kind: 'AGENCY_APPROVAL_RESPONSE',
                    approvalId: approval.id,
                    clientId: approval.clientId,
                    action,
                },
            });
        } catch (notifyError) {
            console.error('❌ [AGENCY] approval notification failed:', notifyError.message);
        }

        res.json({
            success: true,
            message: action === 'APPROVED' ? 'تم اعتماد التصميم بنجاح، شكراً لك!' : 'تم إرسال ملاحظاتك للوكالة بنجاح!',
            data: approval,
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, code: error.code, message: error.message });
        }
        console.error('❌ [AGENCY] respondPublicApproval error:', error);
        res.status(500).json({ success: false, message: 'فشل تسجيل الرد' });
    }
};

const getVisualIdentity = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });

        const agencyData = parseAgencyData(company?.settings);
        const visualIdentity = agencyData.visualIdentity || null;

        return res.json({
            success: true,
            data: visualIdentity,
        });
    } catch (error) {
        console.error('❌ [AGENCY] getVisualIdentity error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب الهوية البصرية' });
    }
};

const updateVisualIdentity = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        const prisma = getSharedPrismaClient();

        const visualIdentity = await mutateAgencyData(prisma, companyId, (agencyData) => {
            agencyData.visualIdentity = {
                ...(agencyData.visualIdentity || {}),
                ...req.body,
                updatedAt: new Date().toISOString(),
            };
            return agencyData.visualIdentity;
        });

        return res.json({
            success: true,
            message: 'تم حفظ وتحديث الهوية البصرية بنجاح',
            data: visualIdentity,
        });
    } catch (error) {
        console.error('❌ [AGENCY] updateVisualIdentity error:', error);
        return res.status(500).json({ success: false, message: 'فشل حفظ الهوية البصرية' });
    }
};

// ==========================================================================
// Agency settings — إعدادات الوكالة (ملف / فوترة / تشغيل)
// ==========================================================================

const getAgencySettingsHandler = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });

        const agencyData = parseAgencyData(company?.settings);
        return res.json({
            success: true,
            data: {
                settings: getAgencySettings(agencyData),
                approvalActionCatalog: AGENCY_APPROVAL_ACTION_DEFS,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getAgencySettings error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب إعدادات الوكالة' });
    }
};

const updateAgencySettings = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();

        const settings = await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });

            if (!company) throw httpError(404, 'الشركة غير موجودة', 'COMPANY_NOT_FOUND');

            const agencyData = parseAgencyData(company?.settings);
            const next = sanitizeAgencySettingsInput(req.body || {}, agencyData.settings);
            const currentSettings =
                agencyData.settings && typeof agencyData.settings === 'object' ? agencyData.settings : {};

            agencyData.settings = {
                ...currentSettings,
                ...next,
                updatedAt: new Date().toISOString(),
                updatedBy: req.user.id || null,
            };

            await tx.company.update({
                where: { id: companyId },
                data: { settings: buildSettingsWithAgencyData(company?.settings, agencyData) },
            });

            return getAgencySettings(agencyData);
        });

        return res.json({
            success: true,
            message: 'تم حفظ إعدادات الوكالة',
            data: {
                settings,
                approvalActionCatalog: AGENCY_APPROVAL_ACTION_DEFS,
            },
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] updateAgencySettings error:', error);
        return res.status(500).json({ success: false, message: 'فشل حفظ إعدادات الوكالة' });
    }
};

// ==========================================================================
// Finance bridge — ربط الوكالة بالخزينة (سياسة / قائمة / تأكيد / رفض)
// ==========================================================================

const TREASURY_SLUGS = ['treasury-expenses-pro', 'treasury-expenses', 'treasury-pro', 'treasury'];
const ACCOUNTING_SLUGS = ['accounting', 'accounting-app'];

const getFinancePolicy = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();

        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: {
                settings: true,
                installedApps: {
                    where: { status: { in: ['ACTIVE', 'TRIAL'] } },
                    select: { app: { select: { slug: true } } },
                },
            },
        });

        const policy = agencyFinanceBridge.getPolicy(company?.settings);
        const installedSlugs = (company?.installedApps || []).map((ca) => ca?.app?.slug).filter(Boolean);
        const treasuryAppActive = installedSlugs.some((slug) => TREASURY_SLUGS.includes(slug));

        // بوابة المحاسبة: بدونها الدفعة بتترحّل للخزينة بس ومفيش قيد في دفتر اليومية.
        // بنرجّعها للواجهة بدل ما الترحيل يتخطّى بصمت.
        const accountingAppActive = installedSlugs.some((slug) => ACCOUNTING_SLUGS.includes(slug));
        let autoPostingEnabled = false;
        try {
            const accountingSettings = await prisma.accountingSettings.findUnique({
                where: { companyId },
                select: { autoPostingEnabled: true },
            });
            autoPostingEnabled = Boolean(accountingSettings?.autoPostingEnabled);
        } catch (settingsErr) {
            console.warn('⚠️ [AGENCY] accounting settings unavailable:', settingsErr.message);
        }

        let accounts = [];
        try {
            accounts = await prisma.treasuryAccount.findMany({
                where: { companyId, isActive: true },
                select: { id: true, name: true, type: true, currency: true, balance: true, isDefault: true },
                orderBy: { createdAt: 'asc' },
            });
        } catch (accountsErr) {
            console.warn('⚠️ [AGENCY] treasury accounts unavailable:', accountsErr.message);
        }

        const effective = agencyFinanceBridge.resolveMode(policy, accounts.length > 0);

        return res.json({
            success: true,
            data: {
                policy,
                treasuryAppActive,
                accountingAppActive,
                autoPostingEnabled,
                glPostingActive: accountingAppActive && autoPostingEnabled,
                treasuryAccounts: accounts,
                modeEffective: effective.mode,
                guard: effective.guard || null,
                daysRemaining: effective.daysRemaining || null,
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] getFinancePolicy error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب إعدادات الربط المالي' });
    }
};

const updateFinancePolicy = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const patch = agencyFinanceBridge.sanitizePolicyInput(req.body || {});

        const updated = await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });

            const agencyData = parseAgencyData(company?.settings);
            const previous = agencyFinanceBridge.getPolicy(company?.settings);

            // خزينة أمانات الإعلانات لازم تكون خزينة نشطة تبع نفس الشركة (عزل مستأجرين)
            if (patch.adsTreasuryAccountId) {
                const adsAccount = await tx.treasuryAccount.findFirst({
                    where: { id: patch.adsTreasuryAccountId, companyId, isActive: true },
                    select: { id: true },
                });
                if (!adsAccount) {
                    throw httpError(
                        400,
                        'خزينة أمانات الإعلانات غير موجودة أو غير نشطة',
                        'ADS_TREASURY_NOT_FOUND',
                    );
                }
            }

            const nextFinance = {
                ...(agencyData.settings?.finance || {}),
                ...patch,
            };

            // بداية فترة السماح 7 أيام تُحسب مرة واحدة عند أول تفعيل تلقائي
            if (nextFinance.mode === 'AUTO_CONFIRM' && previous.mode !== 'AUTO_CONFIRM') {
                nextFinance.autoPostEnabledAt = new Date().toISOString();
            }
            if (nextFinance.mode !== 'AUTO_CONFIRM') {
                nextFinance.autoPostEnabledAt = null;
            }
            nextFinance.updatedAt = new Date().toISOString();
            nextFinance.updatedBy = req.user.id || null;

            agencyData.settings = { ...(agencyData.settings || {}), finance: nextFinance };

            await tx.company.update({
                where: { id: companyId },
                data: { settings: buildSettingsWithAgencyData(company?.settings, agencyData) },
            });

            return agencyFinanceBridge.getPolicy(buildSettingsWithAgencyData(company?.settings, agencyData));
        });

        return res.json({ success: true, message: 'تم حفظ إعدادات الربط المالي', data: { policy: updated } });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] updateFinancePolicy error:', error);
        return res.status(500).json({ success: false, message: 'فشل حفظ إعدادات الربط المالي' });
    }
};

const getFinanceCollections = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId = null, month = null, startDate = null, endDate = null } = req.query || {};
        const prisma = getSharedPrismaClient();

        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });

        const data = await agencyFinanceBridge.listCollections(prisma, {
            companyId,
            settingsRaw: company?.settings,
            clientId: clientId ? String(clientId) : null,
            month: month ? String(month) : null,
            startDate: startDate ? String(startDate) : null,
            endDate: endDate ? String(endDate) : null,
        });

        const policy = agencyFinanceBridge.getPolicy(company?.settings);

        // رصيد أمانات الإعلانات لكل العملاء (نظرة سريعة على المشرف المالي)
        const agencyData = parseAgencyData(company?.settings);
        const custodySummary = (agencyData.clients || []).reduce(
            (acc, client) => {
                const row = agencyFinanceBridge.summarizeCustody(client, policy.adCustodyAlertThreshold);
                acc.funded += row.funded;
                acc.spent += row.spent;
                acc.balance += row.balance;
                if (row.lowBalance) acc.lowBalanceCount += 1;
                return acc;
            },
            { funded: 0, spent: 0, balance: 0, lowBalanceCount: 0 },
        );
        custodySummary.funded = Math.round(custodySummary.funded * 100) / 100;
        custodySummary.spent = Math.round(custodySummary.spent * 100) / 100;
        custodySummary.balance = Math.round(custodySummary.balance * 100) / 100;

        return res.json({ success: true, data: { ...data, policy, mode: policy.mode, custodySummary } });
    } catch (error) {
        console.error('❌ [AGENCY] getFinanceCollections error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب ترحيلات الخزينة' });
    }
};

/**
 * إعادة محاولة ترحيل دفعة فشل ترحيلها (POSTING_RETRY / NONE).
 * idempotent: نفس الدفعة ما بتتكررش — recordCollection مفتاحه payment.id.
 */
const retryCollection = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { paymentId } = req.params;
        const prisma = getSharedPrismaClient();

        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);

        let payment = null;
        let clientName = null;
        for (const client of agencyData.clients || []) {
            const found = (Array.isArray(client.payments) ? client.payments : [])
                .find((p) => p && String(p.id) === String(paymentId));
            if (found) {
                payment = found;
                clientName = client.name || null;
                break;
            }
        }

        if (!payment) {
            return res.status(404).json({ success: false, message: 'الدفعة غير موجودة', code: 'PAYMENT_NOT_FOUND' });
        }

        const policy = agencyFinanceBridge.getPolicy(company?.settings);
        const result = await agencyFinanceBridge.recordCollection(prisma, {
            companyId,
            client: { id: null, name: clientName },
            payment,
            userId: req.user.id,
            policy,
            treasuryAccountId: payment.treasuryAccountId || null,
        });

        if (result && result.status === 'POSTED') {
            await postAgencyCollectionToLedger(companyId, payment, {
                userId: req.user.id,
                fundType: result.fundType,
                treasuryAccountType: result.treasuryAccountType,
                clientName,
            });
        }

        return res.json({
            success: true,
            message: result && result.status === 'POSTED' ? 'تم ترحيل الدفعة للخزينة' : 'الدفعة لسه محتاجة مراجعة',
            data: {
                paymentId,
                status: (result && result.status) || 'OFF',
                mode: (result && result.mode) || 'OFF',
                guard: (result && result.guard) || null,
                postingId: (result && result.posting && result.posting.id) || null,
                fundType: (result && result.fundType) || null,
                isDuplicate: Boolean(result && result.isDuplicate),
            },
        });
    } catch (error) {
        console.error('❌ [AGENCY] retryCollection error:', error);
        return res.status(500).json({ success: false, message: 'فشل إعادة محاولة الترحيل' });
    }
};

const confirmCollection = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { paymentId } = req.params;
        const prisma = getSharedPrismaClient();

        const posting = await prisma.financialPosting.findFirst({
            where: {
                companyId,
                sourceType: agencyFinanceBridge.SOURCE_TYPES.AGENCY_CLIENT_PAYMENT,
                sourceId: String(paymentId),
            },
        });

        if (!posting) {
            return res.status(404).json({
                success: false,
                message: 'لا يوجد ترحيل مالي لهذه الدفعة',
                code: 'POSTING_NOT_FOUND',
            });
        }
        if (posting.status === 'POSTED') {
            return res.status(409).json({ success: false, message: 'الدفعة مُرحّلة بالفعل', code: 'ALREADY_POSTED' });
        }
        if (posting.status === 'VOID') {
            return res.status(409).json({ success: false, message: 'الترحيل ملغى ولا يمكن تأكيده', code: 'ALREADY_VOID' });
        }

        // أمانة الإعلانات: التأكيد لازم ينزل على خزينة الأمانات الحالية — مش على الخزينة الافتراضية
        let treasuryAccountId = posting.treasuryAccountId || undefined;
        if (posting.metadata?.fundType === agencyFinanceBridge.FUND_TYPES.AD_CUSTODY) {
            const company = await prisma.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const policy = agencyFinanceBridge.getPolicy(company?.settings);
            if (!policy.adsTreasuryAccountId) {
                return res.status(422).json({
                    success: false,
                    message: 'حدد خزينة أمانات الإعلانات الأول من إعدادات الربط المالي',
                    code: 'NO_ADS_TREASURY',
                });
            }
            treasuryAccountId = policy.adsTreasuryAccountId;
        }

        const financialPostingService = require('../services/financialPostingService');
        const result = await financialPostingService.confirmFinancialPosting(companyId, posting.id, {
            userId: req.user.id,
            treasuryAccountId,
            treasuryTransactionType: 'COLLECTION',
        });

        // قيد اليومية المقابل — نفس بيانات الدفعة المحفوظة في agencyData
        try {
            const company = await prisma.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const agencyData = parseAgencyData(company?.settings);
            const payment = (agencyData.clients || [])
                .flatMap((c) => (Array.isArray(c.payments) ? c.payments : []))
                .find((p) => p && String(p.id) === String(paymentId));
            if (payment) {
                await postAgencyCollectionToLedger(companyId, payment, {
                    userId: req.user.id,
                    fundType: posting.metadata?.fundType || 'FEES',
                    treasuryAccountType: result?.posting?.treasuryAccount?.type || null,
                });
            }
        } catch (glErr) {
            console.error('❌ [AGENCY] GL posting after confirm failed:', glErr);
        }

        return res.json({
            success: true,
            message: 'تم ترحيل التحصيل للخزينة',
            data: {
                paymentId,
                postingId: posting.id,
                status: 'POSTED',
                treasuryAccountId: result?.posting?.treasuryAccountId || null,
                newBalance: result?.treasuryTransaction
                    ? Number(result.treasuryTransaction.runningBalance)
                    : null,
            },
        });
    } catch (error) {
        if (error.code === 'NO_TREASURY_ACCOUNT') {
            return res.status(422).json({ success: false, message: error.message, code: error.code });
        }
        if (error.code === 'NOT_FOUND' || error.code === 'ALREADY_VOID') {
            return res.status(409).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] confirmCollection error:', error);
        return res.status(500).json({ success: false, message: 'فشل ترحيل التحصيل للخزينة' });
    }
};

const voidCollection = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { paymentId } = req.params;
        const reason = String(req.body?.reason || 'رفض الترحيل من شاشة الوكالة').trim();
        const prisma = getSharedPrismaClient();

        const posting = await prisma.financialPosting.findFirst({
            where: {
                companyId,
                sourceType: agencyFinanceBridge.SOURCE_TYPES.AGENCY_CLIENT_PAYMENT,
                sourceId: String(paymentId),
            },
        });

        if (!posting) {
            return res.status(404).json({ success: false, message: 'لا يوجد ترحيل مالي لهذه الدفعة', code: 'POSTING_NOT_FOUND' });
        }
        if (posting.status === 'POSTED') {
            return res.status(409).json({
                success: false,
                message: 'الدفعة مُرحّلة بالفعل. استخدم حذف الدفعة لعكسها.',
                code: 'CANNOT_VOID_POSTED',
            });
        }

        const financialPostingService = require('../services/financialPostingService');
        const result = await financialPostingService.voidFinancialPosting(companyId, posting.id, {
            reason,
            userId: req.user.id,
        });

        return res.json({
            success: true,
            message: 'تم رفض ترحيل الدفعة',
            data: { paymentId, postingId: posting.id, status: result?.posting?.status || 'VOID' },
        });
    } catch (error) {
        if (error.code === 'CANNOT_VOID_POSTED') {
            return res.status(409).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] voidCollection error:', error);
        return res.status(500).json({ success: false, message: 'فشل رفض ترحيل الدفعة' });
    }
};

const AGENCY_TASK_TYPES = new Set(['TASK', 'REMINDER', 'VISIT']);
const AGENCY_TASK_STATUSES = new Set(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
const AGENCY_TASK_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

function normalizeAgencyTaskDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const getAgencyTasks = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        let tasks = [...(agencyData.tasks || [])];

        const { status, activityType, clientId, assigneeId, limit } = req.query || {};
        if (status) {
            const st = String(status).trim().toUpperCase();
            tasks = tasks.filter((t) => String(t.status || '').toUpperCase() === st);
        }
        if (activityType) {
            const at = String(activityType).trim().toUpperCase();
            tasks = tasks.filter((t) => String(t.activityType || '').toUpperCase() === at);
        }
        if (clientId) {
            const cid = String(clientId).trim();
            tasks = tasks.filter((t) => t.clientId === cid);
        }
        if (assigneeId) {
            const aid = String(assigneeId).trim();
            tasks = tasks.filter((t) => t.assigneeId === aid);
        }

        tasks.sort((a, b) => {
            const da = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
            const db = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
            if (da !== db) return da - db;
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });

        const maxItems = Math.max(1, Math.min(200, Number(limit) || 50));
        return res.json({ success: true, data: tasks.slice(0, maxItems), total: tasks.length });
    } catch (error) {
        console.error('❌ [AGENCY] getAgencyTasks error:', error);
        return res.status(500).json({ success: false, message: 'فشل جلب أنشطة ومهام الوكالة' });
    }
};

const createAgencyTask = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const body = req.body || {};
        const title = String(body.title || '').trim();
        if (!title) {
            return res.status(400).json({ success: false, message: 'عنوان المهمة أو النشاط مطلوب' });
        }

        const activityType = AGENCY_TASK_TYPES.has(String(body.activityType || '').toUpperCase())
            ? String(body.activityType).toUpperCase()
            : 'TASK';
        const status = AGENCY_TASK_STATUSES.has(String(body.status || '').toUpperCase())
            ? String(body.status).toUpperCase()
            : 'PENDING';
        const priority = AGENCY_TASK_PRIORITIES.has(String(body.priority || '').toUpperCase())
            ? String(body.priority).toUpperCase()
            : 'MEDIUM';

        const dueAt = body.dueAt ? normalizeAgencyTaskDate(body.dueAt) : null;
        if (body.dueAt && !dueAt) {
            return res.status(400).json({ success: false, message: 'صيغة تاريخ الاستحقاق غير صحيحة' });
        }

        let remindAt = body.remindAt ? normalizeAgencyTaskDate(body.remindAt) : null;
        if (!remindAt && dueAt && body.reminderMinutesBefore !== undefined && body.reminderMinutesBefore !== null) {
            const mins = Math.max(0, Number(body.reminderMinutesBefore) || 0);
            remindAt = new Date(new Date(dueAt).getTime() - mins * 60 * 1000).toISOString();
        }

        const prisma = getSharedPrismaClient();
        let resolvedAssigneeId = body.assigneeId ? String(body.assigneeId).trim() : null;
        let resolvedAssigneeName = body.assigneeName ? String(body.assigneeName).trim() : null;

        if (resolvedAssigneeId || resolvedAssigneeName) {
            const teamUsers = await prisma.user.findMany({
                where: { companyId, isActive: true },
                select: { id: true, firstName: true, lastName: true, email: true },
                take: 200,
            });
            const match = resolvedAssigneeId
                ? teamUsers.find((u) => u.id === resolvedAssigneeId)
                : teamUsers.find((u) => {
                    const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim().toLowerCase();
                    const q = resolvedAssigneeName.toLowerCase();
                    return full === q || full.includes(q) || String(u.email || '').toLowerCase() === q;
                });
            if (match) {
                resolvedAssigneeId = match.id;
                resolvedAssigneeName = [match.firstName, match.lastName].filter(Boolean).join(' ').trim() || match.email;
            }
        }

        const actor = archiveActor(req);
        const created = await mutateAgencyData(prisma, companyId, async (agencyData) => {
            if (!Array.isArray(agencyData.tasks)) agencyData.tasks = [];

            let clientId = body.clientId ? String(body.clientId).trim() : null;
            let clientName = body.clientName ? String(body.clientName).trim() : null;
            if (clientId || clientName) {
                const clientObj = clientId
                    ? (agencyData.clients || []).find((c) => c.id === clientId)
                    : (agencyData.clients || []).find((c) => String(c.name || '').trim().toLowerCase() === clientName.toLowerCase());
                if (clientObj) {
                    clientId = clientObj.id;
                    clientName = clientObj.name;
                }
            }

            const nowIso = new Date().toISOString();
            const task = {
                id: `agtask_${crypto.randomBytes(6).toString('hex')}`,
                title,
                activityType,
                status,
                priority,
                dueAt,
                remindAt,
                clientId,
                clientName,
                assigneeId: resolvedAssigneeId,
                assigneeName: resolvedAssigneeName,
                notes: body.notes ? String(body.notes).trim() : null,
                createdBy: actor.userId,
                createdByName: actor.userName,
                createdAt: nowIso,
                updatedAt: nowIso,
                completedAt: status === 'COMPLETED' ? nowIso : null,
                remindedAt: null,
            };
            agencyData.tasks.unshift(task);
            return task;
        });

        return res.status(201).json({ success: true, data: created });
    } catch (error) {
        console.error('❌ [AGENCY] createAgencyTask error:', error);
        return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'فشل إنشاء نشاط الوكالة' });
    }
};

const updateAgencyTask = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { taskId } = req.params;
        const body = req.body || {};
        const prisma = getSharedPrismaClient();

        const updated = await mutateAgencyData(prisma, companyId, async (agencyData) => {
            if (!Array.isArray(agencyData.tasks)) agencyData.tasks = [];
            const idx = agencyData.tasks.findIndex((t) => t.id === taskId);
            if (idx === -1) {
                throw httpError(404, 'النشاط غير موجود', 'TASK_NOT_FOUND');
            }
            const current = { ...agencyData.tasks[idx] };
            if (body.title !== undefined && String(body.title).trim()) {
                current.title = String(body.title).trim();
            }
            if (body.activityType !== undefined && AGENCY_TASK_TYPES.has(String(body.activityType).toUpperCase())) {
                current.activityType = String(body.activityType).toUpperCase();
            }
            if (body.status !== undefined && AGENCY_TASK_STATUSES.has(String(body.status).toUpperCase())) {
                current.status = String(body.status).toUpperCase();
                current.completedAt = current.status === 'COMPLETED' ? new Date().toISOString() : null;
            }
            if (body.priority !== undefined && AGENCY_TASK_PRIORITIES.has(String(body.priority).toUpperCase())) {
                current.priority = String(body.priority).toUpperCase();
            }
            if (body.dueAt !== undefined) {
                const parsedDue = body.dueAt ? normalizeAgencyTaskDate(body.dueAt) : null;
                if (body.dueAt && !parsedDue) throw httpError(400, 'صيغة تاريخ الاستحقاق غير صحيحة', 'INVALID_DUE_AT');
                current.dueAt = parsedDue;
            }
            if (body.remindAt !== undefined) {
                const parsedRem = body.remindAt ? normalizeAgencyTaskDate(body.remindAt) : null;
                if (body.remindAt && !parsedRem) throw httpError(400, 'صيغة وقت التذكير غير صحيحة', 'INVALID_REMIND_AT');
                current.remindAt = parsedRem;
                current.remindedAt = null;
            }
            if (body.assigneeId !== undefined) current.assigneeId = body.assigneeId || null;
            if (body.assigneeName !== undefined) current.assigneeName = body.assigneeName || null;
            if (body.clientId !== undefined) {
                current.clientId = body.clientId || null;
                const matchedClient = current.clientId ? (agencyData.clients || []).find((c) => c.id === current.clientId) : null;
                if (matchedClient) current.clientName = matchedClient.name;
            }
            if (body.notes !== undefined) current.notes = body.notes ? String(body.notes).trim() : null;
            current.updatedAt = new Date().toISOString();
            agencyData.tasks[idx] = current;
            return current;
        });

        return res.json({ success: true, data: updated });
    } catch (error) {
        console.error('❌ [AGENCY] updateAgencyTask error:', error);
        return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'فشل تحديث نشاط الوكالة' });
    }
};

const deleteAgencyTask = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { taskId } = req.params;
        const prisma = getSharedPrismaClient();
        await mutateAgencyData(prisma, companyId, async (agencyData) => {
            if (!Array.isArray(agencyData.tasks)) agencyData.tasks = [];
            const idx = agencyData.tasks.findIndex((t) => t.id === taskId);
            if (idx === -1) {
                throw httpError(404, 'النشاط غير موجود', 'TASK_NOT_FOUND');
            }
            agencyData.tasks.splice(idx, 1);
            return true;
        });
        return res.json({ success: true, message: 'تم حذف النشاط بنجاح' });
    } catch (error) {
        console.error('❌ [AGENCY] deleteAgencyTask error:', error);
        return res.status(error.statusCode || 500).json({ success: false, message: error.message || 'فشل حذف نشاط الوكالة' });
    }
};

module.exports = {
    getAgencyOverview,
    getClients,
    backfillClientAccounts,
    getClientAccounts,
    createClient,
    updateClient,
    getAgencyTeam,
    deleteClient,
    restoreClient,
    logClientPerformance,
    deleteDailyLog,
    addExtraService,
    deleteExtraService,
    addClientPayment,
    deleteClientPayment,
    getAgencyServices,
    createAgencyService,
    deleteAgencyService,
    updateClientServices,
    getInvoices,
    downloadInvoiceExport,
    downloadInvoicesExport,
    createInvoiceShareLink,
    getClientReport,
    downloadClientReportPdf,
    createReportShareLink,
    getPublicReport,
    downloadPublicReportPdf,
    getPublicClientPortal,
    createClientPortalLink,
    getPublicInvoice,
    downloadPublicInvoicePdf,
    toggleInvoiceStatus,
    getApprovals,
    createApproval,
    updateApproval,
    deleteApproval,
    getArchive,
    restoreArchived,
    purgeArchived,
    getPublicApproval,
    respondPublicApproval,
    syncClientMetaSpend,
    importClientCsv,
    getVisualIdentity,
    updateVisualIdentity,
    getAgencySettings: getAgencySettingsHandler,
    updateAgencySettings,
    getFinancePolicy,
    updateFinancePolicy,
    getFinanceCollections,
    retryCollection,
    confirmCollection,
    voidCollection,
    getAgencyTasks,
    createAgencyTask,
    updateAgencyTask,
    deleteAgencyTask,
};
