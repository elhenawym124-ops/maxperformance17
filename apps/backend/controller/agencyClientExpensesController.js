/**
 * حركات العميل الصادرة — مصروفات + شحن حسابات إعلانية + رد أمانة.
 *
 * التخزين: agencyData.clients[].expenses (نفس ملف إعدادات الوكالة) — بدون migration.
 * الأنواع (kind):
 *   EXPENSE   => تكلفة على العميل (فريلانسر/أدوات/إنتاج). لو اتدفعت من الخزينة بتترحّل كصرف.
 *   AD_TOPUP  => شحن حساب إعلاني من أمانة العميل (بيقلل النقد، وما بيقللش الأمانة).
 *   AD_REFUND => رد باقي أمانة الإعلانات للعميل (بيقلل الأمانة).
 * قاعدة الحساب: صافي ربح العميل = إيراد الشهر (أتعاب + خدمات + بنود إضافية) − مصروفاته المباشرة.
 * حركات الأمانة (AD_TOPUP / AD_REFUND) مش مصروفات، ومصروف بفلوس العميل (AD_CUSTODY) مش تكلفة على الوكالة.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const agencyFinanceBridge = require('../services/agencyFinanceBridgeService');
const agencyClientAccount = require('../services/agencyClientAccountService');

/**
 * مزامنة محفظة العميل بعد أي تغيير في المصروفات (best-effort).
 * المصروف المدفوع من فلوس العميل بيخصم من رصيد محفظته — بدون المزامنة
 * الرقم المعروض يفضل قديم.
 */
async function syncClientWallet(companyId, clientId) {
    try {
        const prisma = getSharedPrismaClient();
        const company = await prisma.company.findUnique({
            where: { id: companyId },
            select: { settings: true },
        });
        const agencyData = parseAgencyData(company?.settings);
        const client = (agencyData.clients || []).find((c) => c && c.id === clientId);
        if (!client) return null;
        const currency = agencyData?.settings?.billing?.currency || 'EGP';
        return await agencyClientAccount.syncClientAccounts(prisma, companyId, client, currency);
    } catch (err) {
        console.error('❌ [AGENCY] wallet sync failed:', err.message);
        return null;
    }
}

const CATEGORIES = ['ADS', 'FREELANCER', 'TOOLS', 'PRODUCTION', 'MEDIA', 'OTHER'];
const EXPENSE_KINDS = ['EXPENSE', 'AD_TOPUP', 'AD_REFUND'];
const FUND_TYPES = ['FEES', 'AD_CUSTODY'];
const PAYMENT_METHODS = ['CASH', 'BANK', 'WALLET', 'OTHER'];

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

/** كتابة agencyData جوه معاملة القفل — كل الكتابات على نفس الـ JSON لازم تعدي من هنا. */
async function persistAgencyData(tx, companyId, agencyData) {
    const company = await tx.company.findUnique({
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
    await tx.company.update({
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
    return { prisma, agencyData, client, settingsRaw: company?.settings };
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

/** ترحيل الحركة لدفتر اليومية (قيد مزدوج) — non-blocking زي الدفعات. */
async function postExpenseToLedger(companyId, expense, meta = {}) {
    try {
        const accountingAutoPosting = require('../services/accountingAutoPostingService');
        await accountingAutoPosting.postAgencyDisbursement(companyId, expense.id, {
            userId: meta.userId || null,
            expenseData: {
                amount: expense.amount,
                date: expense.date,
                kind: expense.kind,
                fundType: expense.fundType || 'FEES',
                category: expense.category || null,
                title: expense.title || null,
                clientName: meta.clientName || null,
                reference: expense.reference || null,
                treasuryType: meta.treasuryAccountType || null,
            },
        });
    } catch (err) {
        console.error('❌ [AGENCY] payout GL posting failed (expense already saved):', err);
    }
}

/** عكس قيد الحركة الصادرة. */
async function reverseExpenseLedger(companyId, expenseId, userId = null, reason = '') {
    try {
        const accountingAutoPosting = require('../services/accountingAutoPostingService');
        await accountingAutoPosting.reverseDocument(companyId, 'AGENCY_CLIENT_EXPENSE', String(expenseId), {
            userId,
            reason: reason || 'حذف حركة صادرة من شاشة الوكالة',
        });
    } catch (err) {
        console.error('❌ [AGENCY] payout GL reversal failed:', err);
    }
}

/** تثبيت حالة الترحيل على الحركة نفسها — عشان الشاشة تعرضها بعد الريفريش. */
async function patchExpenseTreasury(companyId, clientId, expenseId, treasury) {
    try {
        const prisma = getSharedPrismaClient();
        await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const agencyData = parseAgencyData(company?.settings);
            const client = agencyData.clients.find((c) => c && c.id === clientId);
            const expense = (Array.isArray(client?.expenses) ? client.expenses : []).find(
                (e) => e && e.id === expenseId,
            );
            if (!expense) return;
            expense.treasuryStatus = treasury.status;
            expense.treasuryPostingId = treasury.postingId || null;
            expense.treasuryFundType = treasury.fundType || null;
            await persistAgencyData(tx, companyId, agencyData);
        });
    } catch (err) {
        console.warn('[AGENCY] expense treasury status patch failed:', err.message);
    }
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

        const kind = EXPENSE_KINDS.includes(String(body.kind)) ? String(body.kind) : 'EXPENSE';
        const isCustodyMove = kind !== 'EXPENSE';
        // شحن الإعلانات ورد الأمانة حركات نقدية بطبيعتها — لازم تعدي على الخزينة
        const paidFromTreasury = isCustodyMove || body.paidFromTreasury === true;
        const category = CATEGORIES.includes(String(body.category))
            ? String(body.category)
            : (isCustodyMove ? 'ADS' : 'OTHER');
        const fundType = kind === 'AD_TOPUP'
            ? 'AD_CUSTODY'
            : (FUND_TYPES.includes(String(body.fundType)) ? String(body.fundType) : 'FEES');
        const method = PAYMENT_METHODS.includes(String(body.method)) ? String(body.method) : 'CASH';
        const month = normalizeMonth(body.month, body.date);
        const date = normalizeDate(body.date, month);

        const { prisma, client, settingsRaw } = await loadClient(companyId, clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'العميل غير موجود' });
        }

        const policy = agencyFinanceBridge.getPolicy(settingsRaw);

        // شحن حساب إعلاني ليه معنى بس لما الوكالة هي اللي بتدفع
        if (kind === 'AD_TOPUP' && policy.adSpendModel !== 'AGENCY_PAID') {
            return res.status(400).json({
                success: false,
                message: 'شحن حسابات الإعلانات متاح بس لما «الوكالة بتدفع» في سياسة المالية',
                code: 'AD_MODEL_CLIENT_DIRECT',
            });
        }

        // ممنوع رد أكتر من رصيد الأمانة المتبقي (الرصيد السالب = العميل عليه إنفاق غير ممول)
        if (kind === 'AD_REFUND') {
            const summary = agencyFinanceBridge.summarizeCustody(client, 0);
            const available = Math.max(0, summary.balance);
            if (amount > available) {
                return res.status(400).json({
                    success: false,
                    message: `الرصيد المتاح للرد ${available}`,
                    code: 'REFUND_EXCEEDS_CUSTODY',
                    available,
                });
            }
        }

        const saved = await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const agencyData = parseAgencyData(company?.settings);
            const lockedClient = agencyData.clients.find((c) => c && c.id === clientId);
            if (!lockedClient) {
                const err = new Error('العميل غير موجود');
                err.statusCode = 404;
                throw err;
            }

            if (!Array.isArray(lockedClient.expenses)) lockedClient.expenses = [];
            const expense = {
                id: crypto.randomUUID(),
                month,
                date,
                kind,
                category,
                title,
                amount: Math.round(amount * 100) / 100,
                fundType: paidFromTreasury ? fundType : null,
                paidFromTreasury,
                method: paidFromTreasury ? method : null,
                treasuryStatus: paidFromTreasury ? 'PENDING' : 'OFF',
                treasuryPostingId: null,
                notes: body.notes ? String(body.notes).slice(0, 500) : '',
                createdBy: req.user.id || req.user.userId || null,
                createdAt: new Date().toISOString(),
            };
            lockedClient.expenses.push(expense);
            lockedClient.updatedAt = new Date().toISOString();

            await persistAgencyData(tx, companyId, agencyData);

            return { expense, client: { id: lockedClient.id, name: lockedClient.name } };
        });

        // الترحيل المالي في معاملة مستقلة: فشله ما بيرجعش الحركة، والسجل idempotent بمفتاح expense.id
        let treasury = { status: 'OFF', mode: 'OFF', guard: null, postingId: null, fundType: null };
        if (paidFromTreasury) {
            try {
                const result = await agencyFinanceBridge.recordDisbursement(prisma, {
                    companyId,
                    client: saved.client,
                    expense: saved.expense,
                    userId: req.user.id,
                    policy,
                });
                treasury = {
                    status: (result && result.status) || 'OFF',
                    mode: (result && result.mode) || 'OFF',
                    guard: (result && result.guard) || null,
                    postingId: (result && result.posting && result.posting.id) || null,
                    fundType,
                };

                if (treasury.status === 'POSTED') {
                    await postExpenseToLedger(companyId, saved.expense, {
                        userId: req.user.id,
                        clientName: saved.client?.name,
                        treasuryAccountType: result?.treasuryAccountType || null,
                    });
                }
            } catch (treasuryErr) {
                console.error('❌ [AGENCY] recordDisbursement failed (expense already saved):', treasuryErr);
                treasury = { status: 'PENDING_RETRY', mode: 'ERROR', guard: 'POSTING_FAILED', postingId: null, fundType };
            }

            saved.expense.treasuryStatus = treasury.status;
            saved.expense.treasuryPostingId = treasury.postingId;
            await patchExpenseTreasury(companyId, clientId, saved.expense.id, treasury);
        }

        await syncClientWallet(companyId, clientId);

        return res.status(201).json({
            success: true,
            message: 'تم تسجيل الحركة',
            data: saved.expense,
            treasury,
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, message: error.message });
        }
        console.error('❌ [AGENCY] addClientExpense error:', error);
        return res.status(500).json({ success: false, message: 'فشل تسجيل المصروف' });
    }
};

/** DELETE /agency/clients/:clientId/expenses/:expenseId */
const deleteClientExpense = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, expenseId } = req.params;

        const prisma = getSharedPrismaClient();

        // 1) عكس الأثر المالي أولًا. لو فشل، بنوقف الحذف:
        //    ممنوع تفضل حركة في الخزينة من غير سجل يفسّرها.
        let reversal = null;
        try {
            reversal = await agencyFinanceBridge.reverseDisbursement(prisma, {
                companyId,
                expenseId,
                userId: req.user.id,
                reason: 'حذف حركة من شاشة الوكالة',
            });
        } catch (revErr) {
            console.error('❌ [AGENCY] reverseDisbursement failed:', revErr);
            return res.status(409).json({
                success: false,
                message: 'تعذر عكس الترحيل المالي للحركة، ولم يتم الحذف. راجع الخزينة.',
                code: 'REVERSAL_FAILED',
                error: revErr.message,
            });
        }

        // 2) عكس قيد اليومية (لو التينانت مفعّل المحاسبة) — غير حاجز للحذف
        if (reversal && reversal.reversed) {
            await reverseExpenseLedger(companyId, expenseId, req.user.id, 'حذف حركة من شاشة الوكالة');
        }

        // 3) الحذف من الـ JSON تحت القفل
        const removed = await agencyFinanceBridge.withAgencyLock(prisma, companyId, async (tx) => {
            const company = await tx.company.findUnique({
                where: { id: companyId },
                select: { settings: true },
            });
            const agencyData = parseAgencyData(company?.settings);
            const client = agencyData.clients.find((c) => c && c.id === clientId);
            if (!client) return null;

            const list = Array.isArray(client.expenses) ? client.expenses : [];
            const index = list.findIndex((e) => e && e.id === expenseId);
            if (index === -1) return null;

            const [entry] = list.splice(index, 1);
            client.expenses = list;
            client.updatedAt = new Date().toISOString();

            await persistAgencyData(tx, companyId, agencyData);
            return entry;
        });

        if (!removed) {
            return res.status(404).json({ success: false, message: 'المصروف غير موجود' });
        }

        await syncClientWallet(companyId, clientId);

        res.json({ success: true, message: 'تم حذف المصروف', data: removed, reversal });
    } catch (error) {
        console.error('❌ [AGENCY] deleteClientExpense error:', error);
        res.status(500).json({ success: false, message: 'فشل حذف المصروف' });
    }
};

/** POST /agency/clients/:clientId/expenses/:expenseId/confirm — ترحيل حركة معلّقة للخزينة */
const confirmClientExpense = async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const { clientId, expenseId } = req.params;
        const prisma = getSharedPrismaClient();

        const { posting, sourceType } = await agencyFinanceBridge.getDisbursementPosting(prisma, companyId, expenseId);
        if (!posting) {
            return res.status(404).json({
                success: false,
                message: 'لا يوجد ترحيل مالي لهذه الحركة',
                code: 'POSTING_NOT_FOUND',
            });
        }
        if (posting.status === 'POSTED') {
            return res.status(409).json({ success: false, message: 'الحركة مُرحّلة بالفعل', code: 'ALREADY_POSTED' });
        }
        if (posting.status === 'VOID') {
            return res.status(409).json({ success: false, message: 'الترحيل ملغى ولا يمكن تأكيده', code: 'ALREADY_VOID' });
        }

        // شحن الإعلانات لازم ينزل على خزينة الأمانات الحالية — مش على الخزينة الافتراضية
        let treasuryAccountId = posting.treasuryAccountId || null;
        if (sourceType === agencyFinanceBridge.SOURCE_TYPES.AGENCY_AD_TOPUP) {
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

        let account = null;
        if (treasuryAccountId) {
            account = await prisma.treasuryAccount.findFirst({
                where: { id: treasuryAccountId, companyId, isActive: true },
            });
        }
        if (!account) {
            account = await prisma.treasuryAccount.findFirst({
                where: { companyId, isActive: true, isDefault: true },
            });
        }
        if (!account) {
            account = await prisma.treasuryAccount.findFirst({
                where: { companyId, isActive: true },
                orderBy: { createdAt: 'asc' },
            });
        }
        if (!account) {
            return res.status(422).json({
                success: false,
                message: 'مفيش حساب خزينة نشط لترحيل الحركة',
                code: 'NO_TREASURY_ACCOUNT',
            });
        }
        if (Number(account.balance) < Number(posting.amount)) {
            return res.status(409).json({
                success: false,
                message: `رصيد الخزينة لا يكفي (${account.balance})`,
                code: 'INSUFFICIENT_TREASURY',
            });
        }

        const financialPostingService = require('../services/financialPostingService');
        const result = await financialPostingService.confirmFinancialPosting(companyId, posting.id, {
            userId: req.user.id,
            treasuryAccountId: account.id,
            treasuryTransactionType: sourceType === agencyFinanceBridge.SOURCE_TYPES.AGENCY_EXTRA_EXPENSE
                ? 'EXPENSE'
                : 'WITHDRAWAL',
        });

        // قيد اليومية المقابل — نفس بيانات الحركة المحفوظة في agencyData
        let confirmedExpense = null;
        let confirmedClient = null;
        try {
            const loaded = await loadClient(companyId, clientId);
            confirmedClient = loaded.client;
            confirmedExpense = (Array.isArray(loaded.client?.expenses) ? loaded.client.expenses : []).find(
                (e) => e && e.id === expenseId,
            );
            if (confirmedExpense) {
                await postExpenseToLedger(companyId, confirmedExpense, {
                    userId: req.user.id,
                    clientName: confirmedClient?.name,
                    treasuryAccountType: result?.posting?.treasuryAccount?.type || null,
                });
            }
        } catch (glErr) {
            console.error('❌ [AGENCY] GL posting after confirm failed:', glErr);
        }

        // وصف مقروء في دفتر الخزينة بدل الرقم المرجعي
        try {
            const txId = result?.treasuryTransaction?.id;
            if (txId && confirmedExpense) {
                const who = confirmedClient?.name ? ` — ${confirmedClient.name}` : '';
                const label = confirmedExpense.kind === 'AD_TOPUP'
                    ? `شحن حساب إعلاني من أمانة العميل${who}`
                    : confirmedExpense.kind === 'AD_REFUND'
                        ? `رد أمانة إعلانات للعميل${who}`
                        : `مصروف على عميل الوكالة${confirmedExpense.title ? `: ${confirmedExpense.title}` : ''}${who}`;
                await prisma.treasuryTransaction.update({
                    where: { id: txId },
                    data: { description: label },
                });
            }
        } catch (labelErr) {
            console.warn('[AGENCY] treasury description update failed:', labelErr.message);
        }

        await patchExpenseTreasury(companyId, clientId, expenseId, {
            status: 'POSTED',
            postingId: posting.id,
            fundType: posting.metadata?.fundType || null,
        });

        return res.json({
            success: true,
            message: 'تم ترحيل الحركة للخزينة',
            data: {
                expenseId,
                status: 'POSTED',
                treasuryAccountId: result?.posting?.treasuryAccountId || null,
                newBalance: result?.treasuryTransaction
                    ? Number(result.treasuryTransaction.runningBalance)
                    : null,
            },
        });
    } catch (error) {
        if (error.code === 'NO_TREASURY_ACCOUNT' || error.code === 'NOT_FOUND' || error.code === 'ALREADY_VOID') {
            return res.status(409).json({ success: false, message: error.message, code: error.code });
        }
        console.error('❌ [AGENCY] confirmClientExpense error:', error);
        return res.status(500).json({ success: false, message: 'فشل ترحيل الحركة للخزينة' });
    }
};

module.exports = {
    addClientExpense,
    deleteClientExpense,
    confirmClientExpense,
    EXPENSE_CATEGORIES: CATEGORIES,
    EXPENSE_KINDS,
};
