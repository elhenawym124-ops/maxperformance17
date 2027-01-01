'use strict';

/**
 * أرشيف الوكالة — حذف على خطوتين.
 *
 * 1) أي حذف في الوكالة بينقل السجل من مكانه في agencyData إلى agencyData.archive
 *    (نفس بياناته محفوظة كاملة) — يعني الحذف بقى قابل للاسترجاع.
 * 2) من الأرشيف المستخدم يقدر يسترجع أو يحذف نهائيًا، وأي سجل بقاله في الأرشيف
 *    RETENTION_DAYS يوم بيتحذف نهائيًا تلقائيًا (lazy purge على القراءة + cron يومي).
 *
 * البيانات كلها JSON في companies.settings.agencyData — مفيش جداول.
 */

const crypto = require('crypto');

const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** كيانات تابعة للجذر (clients / proposals / approvals / services). */
const TOP_LEVEL = {
    client: { array: 'clients', label: 'عميل' },
    proposal: { array: 'proposals', label: 'عرض نمو' },
    approval: { array: 'approvals', label: 'موافقة' },
    service: { array: 'services', label: 'خدمة' },
};

/** كيانات جوّه العميل. */
const NESTED = {
    dailyLog: { array: 'dailyLogs', label: 'سجل أداء' },
    extraService: { array: 'extraServices', label: 'بند إضافي' },
    payment: { array: 'payments', label: 'دفعة' },
};

function archiveArray(agencyData) {
    if (!Array.isArray(agencyData.archive)) agencyData.archive = [];
    return agencyData.archive;
}

/** الأيام المتبقية قبل الحذف النهائي (0 = خلاص بيتحذف). */
function daysLeft(archivedAt, now = Date.now()) {
    const at = new Date(archivedAt).getTime();
    if (!Number.isFinite(at)) return RETENTION_DAYS;
    const left = Math.ceil((at + RETENTION_DAYS * DAY_MS - now) / DAY_MS);
    return Math.max(0, left);
}

function isExpired(entry, now = Date.now()) {
    return daysLeft(entry && entry.archivedAt, now) <= 0;
}

function makeEntry({ type, targetId, name, data, parentId = null, parentName = null, actor = null, extra = null }) {
    const labels = TOP_LEVEL[type] || NESTED[type] || {};
    return {
        id: `arc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        type,
        typeLabel: labels.label || String(type),
        targetId: targetId ? String(targetId) : null,
        name: name ? String(name).slice(0, 200) : null,
        parentId: parentId ? String(parentId) : null,
        parentName: parentName ? String(parentName).slice(0, 200) : null,
        archivedAt: new Date().toISOString(),
        archivedBy: actor
            ? { id: actor.userId || null, name: actor.userName || null }
            : null,
        ...(extra || {}),
        data: data || null,
    };
}

function nameOf(type, item) {
    if (!item) return null;
    switch (type) {
        case 'client':
            return item.name || item.contactPerson || null;
        case 'proposal':
            return item.clientName || item.title || item.industry || null;
        case 'approval':
            return item.title || item.clientName || null;
        case 'service':
            return item.name || null;
        case 'dailyLog':
            return item.date || null;
        case 'extraService':
            return item.title || null;
        case 'payment':
            return item.amount !== undefined ? String(item.amount) : null;
        default:
            return item.name || item.title || null;
    }
}

/** أرشفة كيان جذر. بيرجع null لو مش موجود. */
function archiveTopLevel(agencyData, type, id, actor = null) {
    const spec = TOP_LEVEL[type];
    if (!spec) return null;
    const list = Array.isArray(agencyData[spec.array]) ? agencyData[spec.array] : [];
    const index = list.findIndex((item) => item && String(item.id) === String(id));
    if (index === -1) return null;

    const [item] = list.splice(index, 1);
    agencyData[spec.array] = list;

    const entry = makeEntry({ type, targetId: id, name: nameOf(type, item), data: item, actor });
    archiveArray(agencyData).unshift(entry);
    return { entry, item };
}

/** أرشفة كيان تابع لعميل. بيرجع null لو العميل أو السجل مش موجود. */
function archiveNested(agencyData, type, parentId, id, actor = null) {
    const spec = NESTED[type];
    if (!spec) return null;

    const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
    const client = clients.find((c) => c && String(c.id) === String(parentId));
    if (!client) return null;

    const list = Array.isArray(client[spec.array]) ? client[spec.array] : [];
    const index = list.findIndex((item) => item && String(item.id) === String(id));
    if (index === -1) return null;

    const [item] = list.splice(index, 1);
    client[spec.array] = list;

    const entry = makeEntry({
        type,
        targetId: id,
        name: nameOf(type, item),
        data: item,
        parentId,
        parentName: client.name || null,
        actor,
    });
    archiveArray(agencyData).unshift(entry);
    return { entry, item, client };
}

/** أرشفة كيان تابع لعميل بالترتيب (للسجلات القديمة اللي ممكن تكون من غير id). */
function archiveNestedAt(agencyData, type, parentId, index, actor = null) {
    const spec = NESTED[type];
    if (!spec) return null;

    const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
    const client = clients.find((c) => c && String(c.id) === String(parentId));
    if (!client) return null;

    const list = Array.isArray(client[spec.array]) ? client[spec.array] : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return null;

    const [item] = list.splice(index, 1);
    client[spec.array] = list;

    const entry = makeEntry({
        type,
        targetId: item?.id || null,
        name: nameOf(type, item),
        data: item,
        parentId,
        parentName: client.name || null,
        actor,
    });
    archiveArray(agencyData).unshift(entry);
    return { entry, item, client };
}

/** حذف نهائي لسجل من الأرشيف. */
function purgeEntry(agencyData, entryId) {
    const archive = archiveArray(agencyData);
    const index = archive.findIndex((entry) => String(entry.id) === String(entryId));
    if (index === -1) return null;
    const [entry] = archive.splice(index, 1);
    return entry;
}

/** معرفات الدفعات الجوّه سجل أرشيف (عميل كامل أو دفعة لوحدها). */
function entryPaymentIds(entry) {
    if (!entry || typeof entry !== 'object') return [];
    const ids = [];
    if (entry.type === 'payment' && entry.data && entry.data.id) {
        ids.push(String(entry.data.id));
    }
    if (entry.type === 'client' && entry.data && Array.isArray(entry.data.payments)) {
        for (const payment of entry.data.payments) {
            if (payment && payment.id) ids.push(String(payment.id));
        }
    }
    return ids;
}

/**
 * سجل محمي من الحذف النهائي: فيه دفعة لسه ليها فلوس في الخزينة (net != 0).
 * الحماية دي بتمنع "فلوس بلا مصدر" بعد ما الـ 30 يوم يخلصوا.
 */
function isProtectedEntry(entry, protectedPaymentIds) {
    if (!protectedPaymentIds || typeof protectedPaymentIds.has !== 'function') return false;
    return entryPaymentIds(entry).some((id) => protectedPaymentIds.has(id));
}

/**
 * حذف نهائي لكل اللي عدّى الـ 30 يوم. بيرجع عدد المحذوف.
 * @param {Set<string>|null} protectedPaymentIds دفعات ممنوع حذفها (فلوسها لسه في الخزينة)
 */
function purgeExpired(agencyData, now = Date.now(), protectedPaymentIds = null) {
    const archive = archiveArray(agencyData);
    const alive = [];
    let removed = 0;
    for (const entry of archive) {
        if (!isExpired(entry, now)) {
            alive.push(entry);
            continue;
        }
        // فلوس اتحصّلت ولسه في الخزينة → السجل يفضل (والفلوس ليها مصدر)
        if (isProtectedEntry(entry, protectedPaymentIds)) {
            alive.push(entry);
            continue;
        }
        removed += 1;
    }
    if (removed > 0) agencyData.archive = alive;
    return removed;
}

function syncRestoredClientPartnership(agencyData, client) {
    if (!client || typeof client !== 'object') return null;
    const partnerships = Array.isArray(agencyData.partnerships) ? agencyData.partnerships : [];
    const activeMatch = partnerships.find((p) => {
        if (!p || p.status !== 'ACTIVE') return false;
        if (client.partnershipId && p.id === client.partnershipId) return true;
        if (p.clientId && p.clientId === client.id) return true;
        if (client.linkedCompanyId && p.clientCompanyId === client.linkedCompanyId) return true;
        return false;
    });
    if (activeMatch) {
        client.partnershipId = activeMatch.id;
        if (activeMatch.clientCompanyId) {
            client.linkedCompanyId = activeMatch.clientCompanyId;
        }
        activeMatch.clientId = client.id;
        activeMatch.updatedAt = new Date().toISOString();
        return {
            id: activeMatch.id,
            status: activeMatch.status,
            clientCompanyId: activeMatch.clientCompanyId || null,
        };
    }
    if (client.partnershipId) {
        const existing = partnerships.find((p) => p && p.id === client.partnershipId);
        if (existing) {
            return {
                id: existing.id,
                status: existing.status || null,
                clientCompanyId: existing.clientCompanyId || null,
            };
        }
    }
    return null;
}

function summarizeRestoredClient(client, partnership = null) {
    const payments = Array.isArray(client?.payments) ? client.payments : [];
    const paymentsTotal = Math.round(
        payments.reduce((sum, p) => sum + (Number(p?.amount) || 0), 0) * 100,
    ) / 100;
    return {
        id: client?.id || null,
        clientId: client?.id || null,
        name: client?.name || null,
        status: client?.status || 'ACTIVE',
        partnershipId: client?.partnershipId || partnership?.id || null,
        partnershipStatus: partnership?.status || null,
        linkedCompanyId: client?.linkedCompanyId || partnership?.clientCompanyId || null,
        paymentsCount: payments.length,
        paymentsTotal,
    };
}

/**
 * البحث عن سجل عميل مؤرشف بالـ archiveEntryId أو clientId أو الاسم.
 */
function findClientArchiveEntry(agencyData, { entryId = null, clientId = null, clientName = null } = {}) {
    const clientsInArchive = archiveArray(agencyData).filter((e) => e && e.type === 'client');
    const eid = entryId ? String(entryId).trim() : '';
    if (eid) {
        const byEntryId = clientsInArchive.find((e) => String(e.id) === eid);
        if (byEntryId) return { ok: true, entry: byEntryId };
    }
    const cid = clientId ? String(clientId).trim() : '';
    if (cid) {
        const byClientId = clientsInArchive.find(
            (e) => String(e.targetId || e.data?.id || '') === cid,
        );
        if (byClientId) return { ok: true, entry: byClientId };
    }
    const cname = clientName ? String(clientName).trim().toLowerCase() : '';
    if (cname) {
        const matches = clientsInArchive.filter((e) => {
            const candidate = String(e.name || e.data?.name || '').trim().toLowerCase();
            return candidate === cname;
        });
        if (matches.length === 1) return { ok: true, entry: matches[0] };
        if (matches.length > 1) {
            return {
                ok: false,
                code: 'AMBIGUOUS_NAME',
                matches: matches.map((m) => ({
                    archiveEntryId: m.id,
                    clientId: m.targetId || m.data?.id || null,
                    name: m.name || m.data?.name || null,
                    archivedAt: m.archivedAt || null,
                })),
            };
        }
    }
    return { ok: false, code: 'NOT_FOUND' };
}

/**
 * استرجاع سجل من الأرشيف لمكانه الأصلي.
 * بيرجع { ok, code } — والمستخدم بيشوف رسالة مفهومة في الكنترولر.
 */
function restoreEntry(agencyData, entryId) {
    const archive = archiveArray(agencyData);
    const index = archive.findIndex((entry) => String(entry.id) === String(entryId));
    if (index === -1) return { ok: false, code: 'NOT_FOUND' };

    const entry = archive[index];
    const payload = entry.data;

    if (TOP_LEVEL[entry.type]) {
        const arrayName = TOP_LEVEL[entry.type].array;
        const list = Array.isArray(agencyData[arrayName]) ? agencyData[arrayName] : [];
        if (payload && list.some((item) => item && String(item.id) === String(payload.id))) {
            return { ok: false, code: 'ALREADY_EXISTS', entry };
        }
        if (payload) {
            if (entry.type === 'client') {
                payload.updatedAt = new Date().toISOString();
            }
            list.unshift(payload);
        }
        agencyData[arrayName] = list;

        let clientSummary = null;
        let partnership = null;
        if (entry.type === 'client' && payload) {
            partnership = syncRestoredClientPartnership(agencyData, payload);
            clientSummary = summarizeRestoredClient(payload, partnership);
        }

        // الخدمة بترجع لكتالوج الوكالة ومعاها اشتراكات العملاء اللي اتفصلت وقت الأرشفة.
        if (entry.type === 'service' && Array.isArray(entry.detachedSubscriptions)) {
            for (const detached of entry.detachedSubscriptions) {
                const client = (Array.isArray(agencyData.clients) ? agencyData.clients : []).find(
                    (c) => c && String(c.id) === String(detached.clientId)
                );
                if (!client) continue;
                if (!Array.isArray(client.services)) client.services = [];
                const already = client.services.some((s) => s && s.serviceId === entry.targetId);
                if (!already && detached.service) client.services.push(detached.service);
            }
        }

        archive.splice(index, 1);
        return {
            ok: true,
            entry,
            ...(entry.type === 'client' ? { client: payload || null, partnership, clientSummary } : {}),
        };
    }

    if (NESTED[entry.type]) {
        const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
        const client = clients.find((c) => c && String(c.id) === String(entry.parentId));
        if (!client) return { ok: false, code: 'PARENT_MISSING', entry };

        const arrayName = NESTED[entry.type].array;
        const list = Array.isArray(client[arrayName]) ? client[arrayName] : [];
        if (payload && payload.id && list.some((item) => item && String(item.id) === String(payload.id))) {
            return { ok: false, code: 'ALREADY_EXISTS', entry };
        }
        if (payload) list.unshift(payload);
        client[arrayName] = list;
        client.updatedAt = new Date().toISOString();

        archive.splice(index, 1);
        return { ok: true, entry, client };
    }

    return { ok: false, code: 'UNKNOWN_TYPE', entry };
}

/** قائمة الأرشيف للعرض — مرتبة من الأحدث، ومعاها الأيام المتبقية. */
function listArchive(agencyData, now = Date.now()) {
    const archive = archiveArray(agencyData);
    return archive
        .filter((entry) => entry && entry.id)
        .map((entry) => {
            const base = {
                id: entry.id,
                type: entry.type,
                typeLabel: entry.typeLabel || (TOP_LEVEL[entry.type] || NESTED[entry.type] || {}).label || entry.type,
                targetId: entry.targetId || entry.data?.id || null,
                name: entry.name || null,
                parentId: entry.parentId || null,
                parentName: entry.parentName || null,
                archivedAt: entry.archivedAt || null,
                archivedBy: entry.archivedBy?.name || null,
                daysLeft: daysLeft(entry.archivedAt, now),
            };
            if (entry.type === 'client' && entry.data && typeof entry.data === 'object') {
                const payments = Array.isArray(entry.data.payments) ? entry.data.payments : [];
                base.partnershipId = entry.data.partnershipId || null;
                base.linkedCompanyId = entry.data.linkedCompanyId || null;
                base.paymentsCount = payments.length;
                base.paymentsTotal = Math.round(
                    payments.reduce((sum, p) => sum + (Number(p?.amount) || 0), 0) * 100,
                ) / 100;
            }
            return base;
        })
        .sort((a, b) => String(b.archivedAt || '').localeCompare(String(a.archivedAt || '')));
}

/** فصل اشتراكات العملاء المرتبطة بخدمة قبل أرشفتها (عشان الفواتير تبطّل تحسبها). */
function detachServiceSubscriptions(agencyData, serviceId) {
    const detached = [];
    const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
    for (const client of clients) {
        if (!client || !Array.isArray(client.services)) continue;
        const kept = [];
        for (const service of client.services) {
            if (service && service.serviceId === serviceId) {
                detached.push({ clientId: client.id, service });
            } else {
                kept.push(service);
            }
        }
        if (kept.length !== client.services.length) {
            client.services = kept;
            client.updatedAt = new Date().toISOString();
        }
    }
    return detached;
}

module.exports = {
    RETENTION_DAYS,
    DAY_MS,
    TOP_LEVEL,
    NESTED,
    daysLeft,
    isExpired,
    archiveTopLevel,
    archiveNested,
    archiveNestedAt,
    purgeEntry,
    purgeExpired,
    entryPaymentIds,
    isProtectedEntry,
    restoreEntry,
    findClientArchiveEntry,
    listArchive,
    detachServiceSubscriptions,
};
