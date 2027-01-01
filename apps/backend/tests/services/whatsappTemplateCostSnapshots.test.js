const {
  storeTemplateCostSnapshots,
  loadTemplateCostSnapshots,
} = require('../../services/whatsapp/whatsappTemplateCostSnapshots');

describe('whatsappTemplateCostSnapshots', () => {
  test('stores older days as immutable rows and upserts mutable days', async () => {
    const prisma = {
      whatsAppTemplateCostSnapshot: {
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    const dailyByTemplate = new Map([[
      'tpl-1',
      new Map([
        ['2026-12-01', { cost: 0.1, delivered: 1, sent: 2 }],
        ['2026-12-02', { cost: 0.2, delivered: 2, sent: 3 }],
        ['2026-12-03', { cost: 0.3, delivered: 3, sent: 4 }],
      ]),
    ]]);
    const templatesById = new Map([[
      'tpl-1',
      { name: 'order_update', language: 'ar', category: 'UTILITY', status: 'APPROVED' },
    ]]);

    const stored = await storeTemplateCostSnapshots(prisma, {
      companyId: 'company-1',
      wabaId: 'waba-1',
      currency: 'USD',
      dailyByTemplate,
      templatesById,
      mutableDays: new Set(['2026-12-03']),
    });

    expect(stored).toEqual({ stored: 3, immutable: 2, mutable: 1 });
    const createMany = prisma.whatsAppTemplateCostSnapshot.createMany;
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany.mock.calls[0][0].skipDuplicates).toBe(true);
    expect(createMany.mock.calls[0][0].data.map((row) => row.day.toISOString().slice(0, 10))).toEqual([
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(prisma.whatsAppTemplateCostSnapshot.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.whatsAppTemplateCostSnapshot.upsert.mock.calls[0][0]).toMatchObject({
      where: {
        companyId_wabaId_templateId_day: {
          companyId: 'company-1',
          wabaId: 'waba-1',
          templateId: 'tpl-1',
          day: new Date('2026-12-03T00:00:00.000Z'),
        },
      },
      update: { cost: 0.3, delivered: 3, sent: 4, currency: 'USD' },
      create: { companyId: 'company-1', wabaId: 'waba-1', templateId: 'tpl-1' },
    });
  });

  test('loads snapshots aggregated per template and tracks distinct days', async () => {
    const prisma = {
      whatsAppTemplateCostSnapshot: {
        findMany: jest.fn().mockResolvedValue([
          {
            templateId: 'tpl-1',
            templateName: 'order_update',
            language: 'ar',
            category: 'UTILITY',
            status: 'APPROVED',
            currency: 'USD',
            cost: '0.10',
            delivered: 1,
            sent: 2,
            day: new Date('2026-12-02T00:00:00.000Z'),
          },
          {
            templateId: 'tpl-1',
            templateName: 'order_update',
            language: 'ar',
            category: 'UTILITY',
            status: 'APPROVED',
            currency: 'USD',
            cost: '0.20',
            delivered: 2,
            sent: 3,
            day: new Date('2026-12-01T00:00:00.000Z'),
          },
        ]),
      },
    };

    const result = await loadTemplateCostSnapshots(prisma, {
      companyId: 'company-1',
      wabaId: 'waba-1',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
    });

    expect(result.rows).toEqual([{
      id: 'tpl-1',
      templateName: 'order_update',
      language: 'ar',
      category: 'UTILITY',
      status: 'APPROVED',
      cost: 0.3,
      delivered: 3,
      sent: 5,
    }]);
    expect(Array.from(result.daysPresent)).toEqual(['2026-12-02', '2026-12-01']);
    expect(result.currency).toBe('USD');
  });
});
