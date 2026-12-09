/**
 * مصروفات العميل المباشرة — جانب التكلفة في تقرير أرباح الوكالة لكل عميل.
 *
 * التخزين: agencyData.clients[].expenses (نفس ملف إعدادات الوكالة) — بدون migration.
 * قاعدة الحساب: صافي ربح العميل = إيراد الشهر (أتعاب + خدمات + بنود إضافية) − مصروفاته المباشرة.
 * الإنفاق الإعلاني مش مصروف افتراضيًا (فلوس العميل)؛ لو الوكالة دفعته يتسجل بتصنيف ADS.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const CATEGORIES = ['ADS', 'FREELANCER', 'TOOLS', 'PRODUCTION', 'MEDIA', 'OTHER'];

/** قراءة agencyData مع الحفاظ على كل المفاتيح التانية (proposals / archive / ...). */
function parseAgencyData(settingsRaw) {
    if (!settingsRaw) return { clients: [], approvals: [], settings: {} };
    let parsed = {};
    try {
        parsed = typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : settingsRaw;
    } catch (e) {
        parsed = {};
    }
    const agencyData = parsed && parsed.agencyData ? parsed.agencyData : {};
    return {
        ...agencyData,
        clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
        approvals: Array.isArray(agencyData.approvals) ? agencyData.approvals : [],
        settings: agencyData.settings || {},
        services: Array.isArray(agencyData.services) ? agencyData.services : [],
    };
}

async function saveAgencyData(prisma, companyId, agencyData) {
    const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { settings: true },
    });
    let settings = {};
    try {
        settings = typeof company?.settings === 'string' ? JSON.parse(company.settings) : (company?.settings || {});
    } catch (e) {
        settings = {};
    }
    if (!settings || typeof settings !== 'object') settings = {};
    settings.agencyData = agencyData;
    await prisma.company.update({
        where: { id: companyId },
        data: { settings: JSON.stringify(settings) },
    });
}

async function loadClient(companyId, clientId) {
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { settings: true },
    });
    const agencyData = parseAgencyData(company?.settings);
    const client = agencyData.clients.find((c) => c && c.id === clientId);
    return { prisma, agencyData, client };
}

function normalizeMonth(value, fallbackDate) {
    const raw = String(value || '').trim();
    if (/^\d{4}-\d{2}$/.test(raw)) return raw;
    if (/^\d{4}-\d{2}-\d{2}/.test(fallbackDate || '')) return String(fallbackDate).slice(0, 7);
    return new Date().toISOString().slice(0, 7);
}

function normalizeDate(value, month) {
    const raw = String(value || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const today = new Date().toISOString().slice(0, 10);
    if (month === today.slice(0, 7)) return today;
    return `${month}-01`;
}

/** POST /agency/clients/:clientId/expenses */
const addClientExpense = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId } = req.params;
        const body = req.body || {};

        const title = String(body.title || '').trim();
        const amount = Number(body.amount);
        if (!title) {
            return res.status(400).json({ success: false, message: 'اسم المصروف مطلوب' });
        }
        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ success: false, message: 'المبلغ لازم يكون أكبر من صفر' });
        }

        const category = CATEGORIES.includes(String(body.category)) ? String(body.category) : 'OTHER';
        const month = normalizeMonth(body.month, body.date);
        const date = normalizeDate(body.date, month);

        const { prisma, agencyData, client } = await loadClient(companyId, clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }

        if (!Array.isArray(client.expenses)) client.expenses = [];
        const expense = {
            id: crypto.randomUUID(),
            month,
            date,
            category,
            title,
            amount: Math.round(amount * 100) / 100,
            notes: body.notes ? String(body.notes).slice(0, 500) : '',
            createdBy: req.user.id || req.user.userId || null,
            createdAt: new Date().toISOString(),
        };
        client.expenses.push(expense);
        client.updatedAt = new Date().toISOString();

        await saveAgencyData(prisma, companyId, agencyData);

        res.json({ success: true, message: 'تم تسجيل المصروف', data: expense });
    } catch (error) {
        console.error('❌ [AGENCY] addClientExpense error:', error);
        res.status(500).json({ success: false, message: 'فشل تسجيل المصروف' });
    }
};

/** DELETE /agency/clients/:clientId/expenses/:expenseId */
const deleteClientExpense = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, expenseId } = req.params;

        const { prisma, agencyData, client } = await loadClient(companyId, clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }
        const list = Array.isArray(client.expenses) ? client.expenses : [];
        const index = list.findIndex((e) => e && e.id === expenseId);
        if (index === -1) {
            return res.status(404).json({ success: false, message: 'المصروف غير موجود' });
        }

        const [removed] = list.splice(index, 1);
        client.expenses = list;
        client.updatedAt = new Date().toISOString();

        await saveAgencyData(prisma, companyId, agencyData);

        res.json({ success: true, message: 'تم حذف المصروف', data: removed });
    } catch (error) {
        console.error('❌ [AGENCY] deleteClientExpense error:', error);
        res.status(500).json({ success: false, message: 'فشل حذف المصروف' });
    }
};

module.exports = {
    addClientExpense,
    deleteClientExpense,
    EXPENSE_CATEGORIES: CATEGORIES,
};
