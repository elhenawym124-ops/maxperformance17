/**
 * Agency Sync Merge — إصلاح سباق "مزامنة ميتا فوق دفعة جديدة" (P0.5).
 *
 * المشكلة: sync-meta / import-csv بيقرأوا `company.settings` في أول الطلب، وبعد
 * نداء ميتا (ثواني) بيكتبوا المستند كامل. أي دفعة اتسجلت في النافذة دي بتتمسح
 * لأن الكتابة القديمة بتحل مكانها.
 *
 * الحل: الكتابة النهائية بتحصل جوّه قفل الشركة، وبندمج **حقول الأداء فقط** فوق
 * النسخة الطازجة — الدفعات والخدمات والبنود والمصاريف وأعلام السداد بتفضل زي ما هي.
 */

/** الحقول اللي مزامنة الأداء فقط هي المسؤولة عنها على مستوى العميل. */
const SYNC_CLIENT_FIELDS = ['currentSpend', 'monthlySales', 'monthlyOrders', 'monthlyUnits'];

/** حقول الـ dailyLog اللي المزامنة بتكتبها (notes ملك المستخدم). */
const SYNC_DAILY_FIELDS = ['adSpend', 'salesRevenue', 'ordersCount', 'unitsSold', 'source', 'syncedAt', 'updatedAt', 'month', 'id', 'createdAt'];

/** حقول الـ monthlyLog اللي المزامنة بتحسبها (isPaid / paidAt / notes ملك المستخدم). */
const SYNC_MONTHLY_FIELDS = ['adSpend', 'salesRevenue', 'ordersCount', 'unitsSold', 'syncedAt', 'updatedAt'];

/** ميتاداتا المزامنة على مستوى العميل. */
const SYNC_META_FIELDS = ['dataSource', 'lastSyncedAt', 'lastSyncSource', 'lastSyncPeriod', 'lastSyncSummary'];

const dateKey = (log) => String(log?.date || '');
const monthKey = (log) => String(log?.month || '');
const sortByDateDesc = (logs) => logs.sort((a, b) => dateKey(b).localeCompare(dateKey(a)));

function mergeDailyLogs(target, synced) {
    const incoming = Array.isArray(synced?.dailyLogs) ? synced.dailyLogs : [];
    if (incoming.length === 0) return;
    if (!Array.isArray(target.dailyLogs)) target.dailyLogs = [];

    const byDate = new Map(target.dailyLogs.map((log) => [dateKey(log), log]));
    for (const row of incoming) {
        const key = dateKey(row);
        if (!key) continue;
        const existing = byDate.get(key);
        if (!existing) {
            target.dailyLogs.push({ ...row });
            continue;
        }
        const manualNotes = existing.notes || row.notes;
        for (const field of SYNC_DAILY_FIELDS) {
            if (row[field] !== undefined) existing[field] = row[field];
        }
        // ملاحظة المستخدم بتفضل — ومنكتبش مفتاح فاضي لو مفيش ملاحظة أصلاً (idempotent)
        if (manualNotes) existing.notes = manualNotes;
        byDate.set(key, existing);
    }
    sortByDateDesc(target.dailyLogs);
}

function mergeMonthlyLogs(target, synced) {
    const incoming = Array.isArray(synced?.monthlyLogs) ? synced.monthlyLogs : [];
    if (incoming.length === 0) return;
    if (!Array.isArray(target.monthlyLogs)) target.monthlyLogs = [];

    const byMonth = new Map(target.monthlyLogs.map((log) => [monthKey(log), log]));
    for (const row of incoming) {
        const key = monthKey(row);
        if (!key) continue;
        const existing = byMonth.get(key);
        if (!existing) {
            target.monthlyLogs.push({ ...row });
            continue;
        }
        const manualNotes = existing.notes || row.notes;
        for (const field of SYNC_MONTHLY_FIELDS) {
            if (row[field] !== undefined) existing[field] = row[field];
        }
        // isPaid / paidAt / ملاحظات المستخدم بتفضل زي ما هي (idempotent — مفيش مفاتيح فاضية)
        if (manualNotes) existing.notes = manualNotes;
        byMonth.set(key, existing);
    }
    target.monthlyLogs.sort((a, b) => monthKey(b).localeCompare(monthKey(a)));
}

/**
 * بيدمج نتيجة مزامنة (نسخة قديمة) فوق نسخة العميل الطازجة.
 * آمن للتنفيذ المتكرر (idempotent).
 *
 * @param {object} target العميل الطازج من الـ settings المقروءة جوّه القفل
 * @param {object} synced العميل اللي المزامنة عدّلته (نسخة القراءة القديمة)
 * @returns {object} target بعد الدمج
 */
function mergeSyncIntoClient(target, synced) {
    if (!target || typeof target !== 'object') return target;
    if (!synced || typeof synced !== 'object') return target;

    for (const field of SYNC_CLIENT_FIELDS) {
        if (synced[field] !== undefined) target[field] = synced[field];
    }
    for (const field of SYNC_META_FIELDS) {
        if (synced[field] !== undefined) target[field] = synced[field];
    }

    mergeDailyLogs(target, synced);
    mergeMonthlyLogs(target, synced);

    if (synced.updatedAt) target.updatedAt = synced.updatedAt;
    return target;
}

module.exports = {
    SYNC_CLIENT_FIELDS,
    SYNC_DAILY_FIELDS,
    SYNC_MONTHLY_FIELDS,
    SYNC_META_FIELDS,
    mergeSyncIntoClient,
};
