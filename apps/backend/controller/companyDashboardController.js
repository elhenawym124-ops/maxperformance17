const { getSharedPrismaClient, initializeSharedDatabase, executeWithRetry } = require('../services/sharedDatabase');
const { formatInTimeZone } = require('date-fns-tz');
const metrics = require('../services/companyDashboardMetrics');
const { keepPartnershipSettings } = require('../utils/partnershipSettings');
// const prisma = getSharedPrismaClient(); // ❌ Removed to prevent early loading issues

const { encrypt, decrypt } = require('../utils/encryption');
const { randomUUID } = require('crypto');
const {
    invalidateCompanySettingsCache,
    invalidateCompanyDashboardCache
} = require('../middleware/performanceOptimization');
const {
    parseCompanySettings,
    serializeCompanySettings
} = require('../utils/companyOnboarding');

const safeJsonParse = (value) => {
    if (!value) return {};
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
};

const getCompanyIdFromRequest = (req) => req?.user?.effectiveCompanyId || req?.user?.companyId;
const COMPANY_DASHBOARD_OVERVIEW_SELECT = {
    id: true,
    name: true,
    slug: true,
    currency: true,
    phone: true,
    isActive: true,
    timezone: true,
    settings: true,
    _count: {
        select: {
            users: true,
            customers: true,
            products: true,
            orders: true,
            conversations: true
        }
    }
};

const toRoundedRate = (count, total) => (
    total > 0 ? parseFloat(((count / total) * 100).toFixed(2)) : 0
);

const sanitizeLinkForResponse = (link) => {
    if (!link || typeof link !== 'object') return null;
    const { passwordEncrypted, ...rest } = link;
    return {
        ...rest,
        hasPassword: Boolean(passwordEncrypted)
    };
};



const isDashboardCompatibilityError = (error) => {
    if (!error) {
        return false;
    }

    if (error.code === 'P2021' || error.code === 'P2022') {
        return true;
    }

    const message = String(error.message || '');
    return message.includes('invalid input value for enum');
};

const withDashboardFallback = async (label, operation, fallbackValue) => {
    try {
        return await operation();
    } catch (error) {
        if (!isDashboardCompatibilityError(error)) {
            throw error;
        }

        console.warn(`[DASHBOARD] Falling back for ${label}: ${error.message}`);
        return typeof fallbackValue === 'function' ? fallbackValue(error) : fallbackValue;
    }
};

/** Date columns without a time are stored at UTC midnight of the company's own day. */
const todayRange = (timeZone) => {
    const { from, start, end } = metrics.resolvePeriod({
        startDate: formatInTimeZone(new Date(), timeZone, 'yyyy-MM-dd'),
        endDate: formatInTimeZone(new Date(), timeZone, 'yyyy-MM-dd'),
        timeZone
    });
    return { dateOnly: new Date(`${from}T00:00:00.000Z`), start, end };
};

const fetchCompanySpecialtyAndApps = async (companyId, prisma, period, timeZone) => {
    let businessSpecialty = null;
    let installedApps = [];
    let specialtyMetrics = {};

    try {
        const companyWithSpecialty = await prisma.company.findUnique({
            where: { id: companyId },
            select: {
                businessSpecialty: {
                    select: {
                        id: true,
                        slug: true,
                        nameAr: true,
                        nameEn: true,
                        icon: true,
                        appSlugs: true
                    }
                }
            }
        });
        businessSpecialty = companyWithSpecialty?.businessSpecialty || null;
    } catch (e) {
        console.warn('[DASHBOARD] Could not fetch businessSpecialty:', e.message);
    }

    try {
        const rawApps = await prisma.companyApp.findMany({
            where: {
                companyId,
                status: { in: ['ACTIVE', 'TRIAL', 'EXPIRED', 'active', 'trial', 'expired'] }
            },
            include: {
                app: {
                    select: {
                        id: true,
                        slug: true,
                        name: true,
                        category: true,
                        icon: true,
                        monthlyPrice: true,
                        pricingModel: true,
                        description: true,
                        trialDays: true
                    }
                }
            },
            orderBy: { createdAt: 'desc' }
        });

        const now = new Date();
        installedApps = rawApps.map(item => {
            let daysLeft = null;
            if (item.status?.toUpperCase() === 'TRIAL' && item.trialEndsAt) {
                const diffMs = new Date(item.trialEndsAt).getTime() - now.getTime();
                daysLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
            }
            return {
                id: item.id,
                appId: item.appId,
                slug: item.app?.slug || item.appId,
                name: item.app?.name || item.app?.slug || 'App',
                category: item.app?.category || 'general',
                icon: item.app?.icon || null,
                status: item.status,
                pricingModel: item.activePricingModel || item.app?.pricingModel || 'SUBSCRIPTION',
                monthlyPrice: item.app?.monthlyPrice ?? null,
                description: item.app?.description || null,
                trialEndsAt: item.trialEndsAt,
                daysRemainingInTrial: daysLeft,
                installedAt: item.createdAt
            };
        });
    } catch (e) {
        console.warn('[DASHBOARD] Could not fetch installedApps:', e.message);
    }

    const isActiveApp = (...slugs) => installedApps.some(
        (app) => slugs.includes(app.slug) && String(app.status).toUpperCase() !== 'EXPIRED'
    );
    const today = todayRange(timeZone);
    const inPeriod = { gte: period.start, lt: period.end };
    const count = (label, operation) => withDashboardFallback(label, operation, 0);
    const specialty = businessSpecialty?.slug || '';

    if (specialty.includes('education') || isActiveApp('education-app')) {
        const [sessionsToday, activeStudents, newStudents] = await Promise.all([
            count('sessionsToday', () => prisma.educationSession.count({
                where: { companyId, scheduledAt: { gte: today.start, lt: today.end }, status: { not: 'CANCELLED' } }
            })),
            count('activeStudents', () => prisma.educationStudent.count({ where: { companyId, isActive: true } })),
            count('newStudents', () => prisma.educationStudent.count({ where: { companyId, createdAt: inPeriod } }))
        ]);
        specialtyMetrics.education = { sessionsToday, activeStudents, newStudents };
    }

    if (specialty.includes('medical') || isActiveApp('medical-system', 'booking-app')) {
        const [appointmentsToday, waitingConfirmation] = await Promise.all([
            count('appointmentsToday', () => prisma.appointment.count({
                where: { companyId, appointmentDate: today.dateOnly, status: { in: ['pending', 'confirmed'] } }
            })),
            count('waitingConfirmation', () => prisma.appointment.count({
                where: { companyId, appointmentDate: { gte: today.dateOnly }, status: 'pending' }
            }))
        ]);
        specialtyMetrics.medical = { appointmentsToday, waitingConfirmation };
    }

    if (specialty.includes('dental') || isActiveApp('dental-lab-app')) {
        const openCase = { companyId, status: { notIn: ['DELIVERED', 'CLOSED', 'CANCELLED'] } };
        const [activeCases, lateCases] = await Promise.all([
            count('activeCases', () => prisma.dentalLabCase.count({ where: openCase })),
            count('lateCases', () => prisma.dentalLabCase.count({ where: { ...openCase, dueDate: { lt: today.start } } }))
        ]);
        specialtyMetrics.dentalLab = { activeCases, lateCases };
    }

    return { businessSpecialty, installedApps, specialtyMetrics };
};

const withoutFinancials = ({ financials, previousPeriod, topProducts, timeline, ...rest }) => ({
    ...rest,
    previousPeriod: previousPeriod && (({ revenue, aov, ...others }) => others)(previousPeriod),
    topProducts: (topProducts || []).map(({ revenue, ...product }) => product),
    timeline: (timeline || []).map(({ sales, previousSales, ...point }) => point)
});

const companyDashboardOverview = async (req, res) => {
    try {
        const companyId = req.user.companyId;

        // Get company info
        console.log(`🔍 [DASHBOARD] Fetching dashboard for companyId: ${companyId}`);
        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: COMPANY_DASHBOARD_OVERVIEW_SELECT
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const prisma = getSharedPrismaClient();
        const timeZone = company.timezone || 'Africa/Cairo';
        const period = metrics.resolvePeriod({
            startDate: req.query.startDate,
            endDate: req.query.endDate,
            timeZone
        });
        const inPeriod = { gte: period.start, lt: period.end };
        const inPrevious = { gte: period.previousStart, lt: period.previousEnd };
        const count = (label, operation) => withDashboardFallback(label, operation, 0);
        const scope = { companyId, unit: period.unit, timeZone };

        const [
            currentRows,
            previousRows,
            topProducts,
            attention,
            newCustomers,
            newConversations,
            visits,
            previousCustomers,
            previousConversations,
            previousVisits,
            firstVisit,
            { businessSpecialty, installedApps, specialtyMetrics }
        ] = await Promise.all([
            metrics.loadOrderRows(prisma, { ...scope, start: period.start, end: period.end }),
            metrics.loadOrderRows(prisma, { ...scope, start: period.previousStart, end: period.previousEnd }),
            metrics.loadTopProducts(prisma, { companyId, start: period.start, end: period.end }),
            metrics.loadAttention(prisma, { companyId }),
            count('newCustomers', () => prisma.customer.count({ where: { companyId, createdAt: inPeriod } })),
            count('newConversations', () => prisma.conversation.count({ where: { companyId, createdAt: inPeriod } })),
            count('visits', () => prisma.storeVisit.count({ where: { companyId, visitedAt: inPeriod } })),
            count('previousCustomers', () => prisma.customer.count({ where: { companyId, createdAt: inPrevious } })),
            count('previousConversations', () => prisma.conversation.count({ where: { companyId, createdAt: inPrevious } })),
            count('previousVisits', () => prisma.storeVisit.count({ where: { companyId, visitedAt: inPrevious } })),
            withDashboardFallback('firstVisit', () => prisma.storeVisit.findFirst({
                where: { companyId }, select: { id: true }
            }), null),
            fetchCompanySpecialtyAndApps(companyId, prisma, period, timeZone)
        ]);

        const current = metrics.summarizeOrders(currentRows);
        const previous = metrics.summarizeOrders(previousRows);
        const now = current.totals;
        const before = previous.totals;
        const conversionRate = (orders, views) => (views > 0 ? toRoundedRate(orders, views) : 0);
        const tracksVisits = Boolean(firstVisit);

        const dashboardData = {
            company: {
                id: company.id,
                name: company.name,
                slug: company.slug,
                currency: company.currency,
                phone: company.phone,
                isActive: company.isActive
            },
            dateRange: {
                start: period.start.toISOString(),
                end: period.end.toISOString(),
                from: period.from,
                to: period.to,
                unit: period.unit
            },
            counts: company._count,
            financials: {
                totalRevenue: now.sales,
                // Only lines whose product has a cost: the rest would count as pure profit.
                grossProfit: now.costedSales > 0 ? now.costedSales - now.cost : null,
                costCoverage: toRoundedRate(now.costedSales, now.sales),
                aov: now.soldOrders > 0 ? now.sales / now.soldOrders : 0
            },
            inventory: { lowStockCount: attention.lowStock, outOfStockCount: attention.outOfStock },
            recentActivity: { newCustomers, newConversations },
            metrics: {
                orders: now.orders,
                items: now.items,
                visits: tracksVisits ? visits : null,
                conversionRate: tracksVisits ? conversionRate(now.orders, visits) : null,
                piecesPerOrder: now.orders > 0 ? Number((now.items / now.orders).toFixed(2)) : 0
            },
            orderHealth: {
                trackedOrders: now.orders,
                confirmedOrders: now.confirmed,
                confirmedRate: toRoundedRate(now.confirmed, now.orders),
                cancelledOrders: now.cancelled,
                cancellationRate: toRoundedRate(now.cancelled, now.orders),
                returnedOrders: now.returned,
                returnRate: toRoundedRate(now.returned, now.orders)
            },
            orderStages: current.stages,
            timeline: metrics.buildTimeline(period, current, previous),
            attention,
            topProducts,
            previousPeriod: {
                trackedOrders: before.orders,
                confirmedRate: toRoundedRate(before.confirmed, before.orders),
                revenue: before.sales,
                aov: before.soldOrders > 0 ? before.sales / before.soldOrders : 0,
                visits: previousVisits,
                conversionRate: conversionRate(before.orders, previousVisits),
                newCustomers: previousCustomers,
                newConversations: previousConversations
            },
            businessSpecialty,
            installedApps,
            specialtyMetrics
        };

        res.json({
            success: true,
            message: 'تم جلب بيانات لوحة التحكم بنجاح',
            data: req.canViewFinancials === true ? dashboardData : withoutFinancials(dashboardData)
        });

    } catch (error) {
        console.error('❌ Error fetching dashboard:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في جلب بيانات لوحة التحكم',
            error: error.message
        });
    }
};

const companySettings = async (req, res) => {
    try {
        const companyId = req.user.companyId;

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: {
                id: true,
                publicCode: true,
                name: true,
                email: true,
                phone: true,
                website: true,
                address: true,

                currency: true,
                timezone: true,
                isActive: true,
                settings: true,
                createdAt: true
            }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        // Parse settings
        const settings = parseCompanySettings(company.settings);

        res.json({
            success: true,
            message: 'تم جلب إعدادات الشركة بنجاح',
            data: {
                ...company,
                settings
            }
        });

    } catch (error) {
        console.error('❌ Error fetching company settings:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في جلب إعدادات الشركة',
            error: error.message
        });
    }
};

const updateCompanySettings = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const {
            name,
            email,
            phone,
            website,
            address,
            settings,
            timezone
        } = req.body;

        let nextSettings = null;
        if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
            const stored = await getSharedPrismaClient().company.findUnique({ where: { id: companyId }, select: { settings: true } });
            let storedSettings = {};
            try { storedSettings = JSON.parse(stored?.settings || '{}') || {}; } catch { /* unreadable: nothing to keep */ }
            nextSettings = keepPartnershipSettings(settings, storedSettings);
        }

        const updatedCompany = await getSharedPrismaClient().company.update({
            where: { id: companyId },
            data: {
                ...(name && { name }),
                ...(email && { email }),
                ...(phone !== undefined && { phone }),
                ...(website !== undefined && { website }),
                ...(address !== undefined && { address }),
                ...(nextSettings && { settings: JSON.stringify(nextSettings) }),
                ...(timezone && { timezone })
            },
            select: {
                id: true,
                publicCode: true,
                name: true,
                email: true,
                phone: true,
                website: true,
                address: true,

                currency: true,
                timezone: true,
                isActive: true,
                settings: true,
                updatedAt: true
            }
        });

        invalidateCompanySettingsCache(companyId);
        invalidateCompanyDashboardCache(companyId);

        res.json({
            success: true,
            message: 'تم تحديث إعدادات الشركة بنجاح',
            data: {
                ...updatedCompany,
                settings: parseCompanySettings(updatedCompany.settings)
            }
        });

    } catch (error) {
        console.error('❌ Error updating company settings:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في تحديث إعدادات الشركة',
            error: error.message
        });
    }
};





const getCompanyLinks = async (req, res) => {
    try {
        const companyId = getCompanyIdFromRequest(req);
        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'companyId مفقود'
            });
        }

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: { settings: true }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const settings = safeJsonParse(company.settings);
        const links = Array.isArray(settings.companyLinks) ? settings.companyLinks : [];

        res.json({
            success: true,
            message: 'تم جلب الروابط بنجاح',
            data: links.map(sanitizeLinkForResponse).filter(Boolean)
        });
    } catch (error) {
        console.error('❌ Error fetching company links:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في جلب روابط الشركة',
            error: error.message
        });
    }
};

const createCompanyLink = async (req, res) => {
    try {
        const companyId = getCompanyIdFromRequest(req);
        const { name, url, username, password, openMode } = req.body || {};

        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'companyId مفقود'
            });
        }

        if (!name || !url) {
            return res.status(400).json({
                success: false,
                message: 'اسم اللينك و URL مطلوبين'
            });
        }

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: { settings: true }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const settings = safeJsonParse(company.settings);
        const links = Array.isArray(settings.companyLinks) ? settings.companyLinks : [];

        const now = new Date().toISOString();
        const id = typeof randomUUID === 'function' ? randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const link = {
            id,
            name: String(name),
            url: String(url),
            username: username ? String(username) : '',
            passwordEncrypted: password ? encrypt(String(password)) : null,
            openMode: openMode ? String(openMode) : 'new_tab',
            createdAt: now,
            updatedAt: now
        };

        settings.companyLinks = [...links, link];

        await getSharedPrismaClient().company.update({
            where: { id: companyId },
            data: { settings: JSON.stringify(settings) }
        });

        res.json({
            success: true,
            message: 'تم إضافة الرابط بنجاح',
            data: sanitizeLinkForResponse(link)
        });
    } catch (error) {
        console.error('❌ Error creating company link:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في إضافة الرابط',
            error: error.message
        });
    }
};

const updateCompanyLink = async (req, res) => {
    try {
        const companyId = getCompanyIdFromRequest(req);
        const { linkId } = req.params;
        const { name, url, username, password, openMode } = req.body || {};

        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'companyId مفقود'
            });
        }

        if (!linkId) {
            return res.status(400).json({
                success: false,
                message: 'linkId مطلوب'
            });
        }

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: { settings: true }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const settings = safeJsonParse(company.settings);
        const links = Array.isArray(settings.companyLinks) ? settings.companyLinks : [];
        const idx = links.findIndex((l) => l && String(l.id) === String(linkId));

        if (idx === -1) {
            return res.status(404).json({
                success: false,
                message: 'الرابط غير موجود'
            });
        }

        const existing = links[idx];
        const now = new Date().toISOString();

        const next = {
            ...existing,
            ...(name !== undefined ? { name: String(name) } : {}),
            ...(url !== undefined ? { url: String(url) } : {}),
            ...(username !== undefined ? { username: String(username || '') } : {}),
            ...(openMode !== undefined ? { openMode: String(openMode || 'new_tab') } : {}),
            ...(password !== undefined
                ? { passwordEncrypted: password ? encrypt(String(password)) : null }
                : {}),
            updatedAt: now
        };

        const updatedLinks = [...links];
        updatedLinks[idx] = next;
        settings.companyLinks = updatedLinks;

        await getSharedPrismaClient().company.update({
            where: { id: companyId },
            data: { settings: JSON.stringify(settings) }
        });

        res.json({
            success: true,
            message: 'تم تحديث الرابط بنجاح',
            data: sanitizeLinkForResponse(next)
        });
    } catch (error) {
        console.error('❌ Error updating company link:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في تحديث الرابط',
            error: error.message
        });
    }
};

const deleteCompanyLink = async (req, res) => {
    try {
        const companyId = getCompanyIdFromRequest(req);
        const { linkId } = req.params;

        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'companyId مفقود'
            });
        }

        if (!linkId) {
            return res.status(400).json({
                success: false,
                message: 'linkId مطلوب'
            });
        }

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: { settings: true }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const settings = safeJsonParse(company.settings);
        const links = Array.isArray(settings.companyLinks) ? settings.companyLinks : [];
        const nextLinks = links.filter((l) => l && String(l.id) !== String(linkId));

        if (nextLinks.length === links.length) {
            return res.status(404).json({
                success: false,
                message: 'الرابط غير موجود'
            });
        }

        settings.companyLinks = nextLinks;

        await getSharedPrismaClient().company.update({
            where: { id: companyId },
            data: { settings: JSON.stringify(settings) }
        });

        res.json({
            success: true,
            message: 'تم حذف الرابط بنجاح'
        });
    } catch (error) {
        console.error('❌ Error deleting company link:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في حذف الرابط',
            error: error.message
        });
    }
};

const getCompanyLinkPassword = async (req, res) => {
    try {
        const companyId = getCompanyIdFromRequest(req);
        const { linkId } = req.params;

        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'companyId مفقود'
            });
        }

        if (!linkId) {
            return res.status(400).json({
                success: false,
                message: 'linkId مطلوب'
            });
        }

        const company = await getSharedPrismaClient().company.findUnique({
            where: { id: companyId },
            select: { settings: true }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'الشركة غير موجودة'
            });
        }

        const settings = safeJsonParse(company.settings);
        const links = Array.isArray(settings.companyLinks) ? settings.companyLinks : [];
        const link = links.find((l) => l && String(l.id) === String(linkId));

        if (!link) {
            return res.status(404).json({
                success: false,
                message: 'الرابط غير موجود'
            });
        }

        const password = link.passwordEncrypted ? decrypt(link.passwordEncrypted) : null;
        res.json({
            success: true,
            message: 'تم جلب كلمة المرور بنجاح',
            data: { password }
        });
    } catch (error) {
        console.error('❌ Error fetching company link password:', error);
        res.status(500).json({
            success: false,
            message: 'فشل في جلب كلمة المرور',
            error: error.message
        });
    }
};

// ─── Widget Data (per-app live metrics) ───────────────────────────────
const getWidgetData = async (req, res) => {
    try {
        const companyId = req.user.effectiveCompanyId || req.user.companyId;
        if (!companyId) {
            return res.status(400).json({ success: false, message: 'Company context required' });
        }

        const prisma = getSharedPrismaClient();
        const activeInstalls = await prisma.companyApp.findMany({
            where: { companyId, status: { in: ['TRIAL', 'ACTIVE'] } },
            include: { app: true }
        });
        const slugs = new Set(activeInstalls.map(i => i.app.slug));
        const hasAll = slugs.size === 0;

        // The marketplace names of the apps behind each section.
        const APP_FAMILIES = {
            hr: ['hr-basic', 'hr-core', 'hr-pro', 'hr-attendance', 'hr-attendance-pro', 'hr-payroll'],
            medical: ['medical-system'],
            education: ['education-app'],
            hotel: ['hotel-app'],
            booking: ['booking-app', 'appointments-pro'],
            procurement: ['procurement-pro'],
            wholesale: ['wholesale-pro'],
            affiliate: ['affiliate-pro', 'affiliate-program'],
            competitors: ['competitor-analysis'],
            tasks: ['business-tools'],
            telegram: ['telegram-business', 'telegram-integration']
        };
        for (const [family, apps] of Object.entries(APP_FAMILIES)) {
            if (apps.some((slug) => slugs.has(slug))) slugs.add(family);
        }

        const { dateOnly, start: today, end: tomorrow } = todayRange('Africa/Cairo');
        const weekAgo = new Date(today); weekAgo.setDate(weekAgo.getDate() - 7);

        const data = {};

        const tasks = [];

        if (hasAll || slugs.has('whatsapp-business') || slugs.has('whatsapp')) {
            tasks.push((async () => {
                try {
                    const [conversations, unread, sessions] = await Promise.all([
                        prisma.conversation.count({ where: { companyId, channel: 'WHATSAPP', status: { not: 'CLOSED' } } }),
                        prisma.conversation.count({ where: { companyId, channel: 'WHATSAPP', isRead: false } }),
                        prisma.whatsAppSession.count({ where: { companyId, status: 'CONNECTED' } }),
                    ]);
                    data.whatsapp = { conversations, unread, sessions };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('ai-chat-basic') || slugs.has('ai')) {
            tasks.push((async () => {
                try {
                    const [interactionsToday, sessions] = await Promise.all([
                        prisma.aiInteraction.count({ where: { companyId, createdAt: { gte: today } } }),
                        prisma.aiSandboxSession.count({ where: { companyId, isDeleted: false } }),
                    ]);
                    data.ai = { interactionsToday, sessions };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('hr') || slugs.has('hr-payroll')) {
            tasks.push((async () => {
                try {
                    const [active, present, onLeave] = await Promise.all([
                        prisma.employee.count({ where: { companyId, status: 'ACTIVE' } }),
                        prisma.attendance.count({ where: { companyId, date: dateOnly, checkIn: { not: null } } }),
                        prisma.leaveRequest.count({ where: { companyId, status: 'APPROVED', startDate: { lte: dateOnly }, endDate: { gte: dateOnly } } }),
                    ]);
                    data.hr = { activeEmployees: active, presentToday: present, onLeave };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('facebook-ads-pro') || slugs.has('marketing')) {
            tasks.push((async () => {
                try {
                    const [total, active] = await Promise.all([
                        prisma.facebookCampaign.count({ where: { companyId } }),
                        prisma.facebookCampaign.count({ where: { companyId, status: 'ACTIVE' } }),
                    ]);
                    data.marketing = { campaigns: total, activeCampaigns: active };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('medical') || slugs.has('clinic')) {
            tasks.push((async () => {
                try {
                    const todayAppts = await prisma.appointment.count({
                        where: { companyId, appointmentDate: dateOnly, status: { in: ['pending', 'confirmed'] } }
                    });
                    data.medical = { appointmentsToday: todayAppts };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('education') || slugs.has('courses')) {
            tasks.push((async () => {
                try {
                    const [students, sessionsToday] = await Promise.all([
                        prisma.educationStudent.count({ where: { companyId, isActive: true } }),
                        prisma.educationSession.count({ where: { companyId, scheduledAt: { gte: today, lt: tomorrow } } }),
                    ]);
                    data.education = { activeStudents: students, sessionsToday };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('hotel') || slugs.has('hospitality')) {
            tasks.push((async () => {
                try {
                    const [checkedIn, occupied, available] = await Promise.all([
                        prisma.hotelReservation.count({ where: { companyId, status: 'CHECKED_IN' } }),
                        prisma.hotelRoom.count({ where: { companyId, status: 'OCCUPIED' } }),
                        prisma.hotelRoom.count({ where: { companyId, status: 'AVAILABLE' } }),
                    ]);
                    data.hotel = { checkedIn, occupiedRooms: occupied, availableRooms: available };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('booking') || slugs.has('appointments')) {
            tasks.push((async () => {
                try {
                    const todayAppts = await prisma.appointment.count({
                        where: { companyId, appointmentDate: dateOnly, status: { in: ['pending', 'confirmed'] } }
                    });
                    data.booking = { appointmentsToday: todayAppts };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('procurement') || slugs.has('purchasing')) {
            tasks.push((async () => {
                try {
                    const [pending, suppliers] = await Promise.all([
                        prisma.purchaseOrder.count({ where: { companyId, status: { in: ['PENDING', 'ORDERED'] } } }),
                        prisma.supplier.count({ where: { companyId, isActive: true } }),
                    ]);
                    data.procurement = { pendingOrders: pending, activeSuppliers: suppliers };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('wholesale') || slugs.has('b2b')) {
            tasks.push((async () => {
                try {
                    const customers = await prisma.wholesaleCustomer.count({ where: { companyId, isActive: true } });
                    data.wholesale = { activeCustomers: customers };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('affiliate') || slugs.has('affiliates')) {
            tasks.push((async () => {
                try {
                    const [affiliates, pendingCommissions] = await Promise.all([
                        prisma.affiliate.count({ where: { companyId, status: 'ACTIVE' } }),
                        prisma.commission.count({ where: { companyId, status: 'PENDING' } }),
                    ]);
                    data.affiliate = { activeAffiliates: affiliates, pendingCommissions };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('competitors') || slugs.has('market-research')) {
            tasks.push((async () => {
                try {
                    const tracked = await prisma.competitor.count({ where: { companyId, isActive: true } });
                    data.competitors = { tracked };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('tasks') || slugs.has('workspace')) {
            tasks.push((async () => {
                try {
                    const [open, completedWeek] = await Promise.all([
                        prisma.task.count({ where: { companyId, status: { not: 'COMPLETED' }, parentTaskId: null } }),
                        prisma.task.count({ where: { companyId, status: 'COMPLETED', completedDate: { gte: weekAgo } } }),
                    ]);
                    data.tasks = { openTasks: open, completedThisWeek: completedWeek };
                } catch (_) {}
            })());
        }

        if (hasAll || slugs.has('telegram') || slugs.has('telegram-bot')) {
            tasks.push((async () => {
                try {
                    const groups = await prisma.telegramGroup.count({ where: { companyId, managedByUs: true } });
                    data.telegram = { groups };
                } catch (_) {}
            })());
        }

        await Promise.allSettled(tasks);

        return res.json({ success: true, data });
    } catch (error) {
        console.error('❌ [WIDGET-DATA] Error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load widget data', error: error.message });
    }
};

module.exports = {
    companyDashboardOverview,
    withoutFinancials,
    companySettings,
    updateCompanySettings,
    getCompanyLinks,
    createCompanyLink,
    updateCompanyLink,
    deleteCompanyLink,
    getCompanyLinkPassword,
    getWidgetData
}
