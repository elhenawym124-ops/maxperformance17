'use strict';

const agencyArchive = require('../../services/agencyArchiveService');

const DAY = 24 * 60 * 60 * 1000;

function makeAgencyData() {
    return {
        clients: [
            { id: 'cli_1', name: 'سوفي', dailyLogs: [{ id: 'dl_1', date: '2026-11-01', adSpend: 100 }] },
            { id: 'cli_2', name: 'سوان' },
        ],
        proposals: [{ id: 'prop_1', clientName: 'CodeTreps' }],
        approvals: [{ id: 'apr_1', title: 'تصميم بوست' }],
        services: [{ id: 'svc_1', name: 'إدارة سوشيال', price: 3000 }],
    };
}

describe('agencyArchiveService — حذف على خطوتين', () => {
    test('أرشفة العميل بتنقله من القائمة للأرشيف مع حفظ بياناته', () => {
        const data = makeAgencyData();
        const result = agencyArchive.archiveTopLevel(data, 'client', 'cli_1', { userId: 'u1', userName: 'منى' });

        expect(result).not.toBeNull();
        expect(data.clients.map((c) => c.id)).toEqual(['cli_2']);
        expect(data.archive).toHaveLength(1);
        expect(data.archive[0]).toMatchObject({
            type: 'client',
            targetId: 'cli_1',
            name: 'سوفي',
            archivedBy: { id: 'u1', name: 'منى' },
        });
        expect(data.archive[0].data.dailyLogs).toHaveLength(1);
    });

    test('أرشفة عميل مش موجود بترجع null (مفيش أرشيف فاضي)', () => {
        const data = makeAgencyData();
        expect(agencyArchive.archiveTopLevel(data, 'client', 'nope')).toBeNull();
        expect(data.archive || []).toHaveLength(0);
    });

    test('الاسترجاع بيرجّع العميل لمكانه وبيشيله من الأرشيف', () => {
        const data = makeAgencyData();
        const { entry } = agencyArchive.archiveTopLevel(data, 'client', 'cli_1');

        const restored = agencyArchive.restoreEntry(data, entry.id);

        expect(restored.ok).toBe(true);
        expect(data.clients.map((c) => c.id)).toEqual(['cli_1', 'cli_2']);
        expect(data.archive).toHaveLength(0);
    });

    test('الاسترجاع المكرر بيرجع ALREADY_EXISTS من غير تكرار', () => {
        const data = makeAgencyData();
        const { entry } = agencyArchive.archiveTopLevel(data, 'client', 'cli_1');
        agencyArchive.restoreEntry(data, entry.id);
        data.archive.unshift(entry);

        const again = agencyArchive.restoreEntry(data, entry.id);

        expect(again.ok).toBe(false);
        expect(again.code).toBe('ALREADY_EXISTS');
        expect(data.clients.filter((c) => c.id === 'cli_1')).toHaveLength(1);
    });

    test('الحذف النهائي بيشيل السجل من الأرشيف نهائي', () => {
        const data = makeAgencyData();
        const { entry } = agencyArchive.archiveTopLevel(data, 'proposal', 'prop_1');

        const purged = agencyArchive.purgeEntry(data, entry.id);

        expect(purged.type).toBe('proposal');
        expect(data.archive).toHaveLength(0);
        expect(data.proposals).toHaveLength(0);
    });

    test('التقليم التلقائي بيحذف اللي عدّى 30 يوم فقط', () => {
        const now = Date.now();
        const data = makeAgencyData();
        data.archive = [
            { id: 'arc_old', type: 'approval', archivedAt: new Date(now - 31 * DAY).toISOString() },
            { id: 'arc_edge', type: 'approval', archivedAt: new Date(now - 29 * DAY).toISOString() },
            { id: 'arc_new', type: 'approval', archivedAt: new Date(now - 1 * DAY).toISOString() },
        ];

        const removed = agencyArchive.purgeExpired(data, now);

        expect(removed).toBe(1);
        expect(data.archive.map((e) => e.id)).toEqual(['arc_edge', 'arc_new']);
    });

    test('daysLeft بتنتهي عند صفر بعد 30 يوم', () => {
        const now = Date.now();
        expect(agencyArchive.daysLeft(new Date(now).toISOString(), now)).toBe(30);
        expect(agencyArchive.daysLeft(new Date(now - 30 * DAY).toISOString(), now)).toBe(0);
        expect(agencyArchive.daysLeft('غير صالح', now)).toBe(30);
    });

    test('سجل الأداء بيتأرشف ويسترجع جوّه العميل', () => {
        const data = makeAgencyData();
        const archived = agencyArchive.archiveNested(data, 'dailyLog', 'cli_1', 'dl_1');
        expect(archived).not.toBeNull();
        expect(data.clients[0].dailyLogs).toHaveLength(0);
        expect(archived.entry).toMatchObject({ type: 'dailyLog', parentId: 'cli_1', parentName: 'سوفي' });

        const restored = agencyArchive.restoreEntry(data, archived.entry.id);
        expect(restored.ok).toBe(true);
        expect(data.clients[0].dailyLogs).toHaveLength(1);
    });

    test('أرشفة سجل أداء من غير id بتشتغل بالترتيب', () => {
        const data = { clients: [{ id: 'cli_3', name: 'بدون id', dailyLogs: [{ date: '2026-10-05', adSpend: 10 }] }] };
        const archived = agencyArchive.archiveNestedAt(data, 'dailyLog', 'cli_3', 0);
        expect(archived).not.toBeNull();
        expect(data.clients[0].dailyLogs).toHaveLength(0);
        expect(data.archive[0].data.date).toBe('2026-10-05');
    });

    test('استرجاع خدمة بيرجّع اشتراكات العملاء اللي اتفصلت', () => {
        const data = makeAgencyData();
        data.clients[1].services = [{ serviceId: 'svc_1', name: 'إدارة سوشيال', price: 3000, billing: 'MONTHLY', status: 'active' }];

        const detached = agencyArchive.detachServiceSubscriptions(data, 'svc_1');
        expect(detached).toHaveLength(1);
        expect(data.clients[1].services).toHaveLength(0);

        const { entry } = agencyArchive.archiveTopLevel(data, 'service', 'svc_1');
        entry.detachedSubscriptions = detached;

        const restored = agencyArchive.restoreEntry(data, entry.id);
        expect(restored.ok).toBe(true);
        expect(data.services).toHaveLength(1);
        expect(data.clients[1].services).toHaveLength(1);
        expect(data.clients[1].services[0].serviceId).toBe('svc_1');
    });

    test('قائمة الأرشيف مرتبة من الأحدث ومعاها الأيام المتبقية', () => {
        const now = Date.now();
        const data = makeAgencyData();
        data.archive = [
            { id: 'arc_a', type: 'client', name: 'قديم', archivedAt: new Date(now - 10 * DAY).toISOString() },
            { id: 'arc_b', type: 'client', name: 'حديث', archivedAt: new Date(now - 2 * DAY).toISOString() },
        ];

        const items = agencyArchive.listArchive(data, now);

        expect(items.map((i) => i.id)).toEqual(['arc_b', 'arc_a']);
        expect(items[0]).toMatchObject({ typeLabel: 'عميل', daysLeft: 28 });
        expect(items[1]).toMatchObject({ name: 'قديم', daysLeft: 20 });
    });
});
