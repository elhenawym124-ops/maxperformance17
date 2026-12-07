/**
 * 🔎 تقرير وتنظيف صفوف القوالب المكررة — الصفوف المتطابقة فقط بتتعطل، واللي بتختلف
 * بتتقفل وتحتفظ بحالتها (تعطيلها ممكن يغيّر القالب اللي بيتحقق منه).
 */
jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({}))
}));

const {
  buildRowSignature,
  normalizeVariables,
  buildDuplicatesReport,
  collectIdenticalDuplicates,
  cleanupCompanyDuplicateTemplates
} = require('../../../services/whatsapp/templateDuplicatesService');

const baseRow = (overrides = {}) => ({
  id: 'tpl-1',
  name: 'قالب مؤكد',
  eventType: 'CONFIRMED',
  channel: 'AUTO',
  metaTemplateName: 'swan_confirmed',
  metaTemplateStatus: 'APPROVED',
  metaTemplateId: 'meta-1',
  isActive: true,
  isDefault: false,
  content: 'أهلاً بحضرتك 👋\nتم تأكيد طلبك',
  variables: '[{"position":1,"name":"customerName"},{"position":2,"name":"orderNumber"}]',
  updatedAt: new Date('2026-11-01T00:00:00Z'),
  createdAt: new Date('2026-11-01T00:00:00Z'),
  ...overrides
});

describe('templateDuplicatesService — signature/ranking', () => {
  test('normalises whitespace and variable formatting', () => {
    const a = buildRowSignature(baseRow({ id: 'a' }));
    const b = buildRowSignature(baseRow({
      id: 'b',
      content: 'أهلاً بحضرتك 👋   \nتم تأكيد طلبك',
      variables: '[{"position":1,"name":"customerName"},{"position":2,"name":"orderNumber"}]'
    }));
    expect(a).toBe(b);
  });

  test('different variables or meta template name are not identical', () => {
    const base = buildRowSignature(baseRow());
    const differentVars = buildRowSignature(baseRow({
      variables: '[{"position":1,"name":"orderNumber"},{"position":2,"name":"total"}]'
    }));
    const differentMeta = buildRowSignature(baseRow({ metaTemplateName: 'swan_confirmed_v2' }));

    expect(differentVars).not.toBe(base);
    expect(differentMeta).not.toBe(base);
  });

  test('normalizeVariables handles invalid payloads', () => {
    expect(normalizeVariables('not-json')).toBe('invalid');
    expect(normalizeVariables(null)).toBe('none');
  });
});

describe('templateDuplicatesService — report', () => {
  test('keeps the newest row of an identical group and reports the rest as duplicates', () => {
    const rows = [
      baseRow({ id: 'old', updatedAt: new Date('2026-10-01T00:00:00Z') }),
      baseRow({ id: 'new', updatedAt: new Date('2026-12-01T00:00:00Z') }),
      baseRow({ id: 'mid', updatedAt: new Date('2026-11-01T00:00:00Z') })
    ];

    const report = buildDuplicatesReport(rows);
    expect(report.summary.eventsWithDuplicates).toBe(1);
    expect(report.summary.duplicateRows).toBe(2);
    expect(report.events[0].identicalGroups[0].keep).toBe('new');

    const { toDeactivate } = collectIdenticalDuplicates(rows);
    expect(toDeactivate.map((r) => r.id).sort()).toEqual(['mid', 'old']);
  });

  test('isDefault row wins the tie-break', () => {
    const rows = [
      baseRow({ id: 'newer', updatedAt: new Date('2026-12-01T00:00:00Z') }),
      baseRow({ id: 'default', isDefault: true, updatedAt: new Date('2026-10-01T00:00:00Z') })
    ];

    const { toDeactivate } = collectIdenticalDuplicates(rows);
    expect(toDeactivate.map((r) => r.id)).toEqual(['newer']);
  });

  test('divergent rows are never deactivated', () => {
    const rows = [
      baseRow({ id: 'keep-meta' }),
      baseRow({
        id: 'different-content',
        content: 'أهلاً بحضرتك 👋\nتم تأكيد طلبك رقم {{orderNumber}}',
        updatedAt: new Date('2026-12-02T00:00:00Z')
      })
    ];

    const { toDeactivate, report } = collectIdenticalDuplicates(rows);
    expect(toDeactivate).toEqual([]);
    expect(report.events[0].divergentRows.map((r) => r.id)).toEqual(
      expect.arrayContaining(['keep-meta', 'different-content'])
    );
  });

  test('ignores inactive rows and single-template events', () => {
    const rows = [
      baseRow({ id: 'active-1' }),
      baseRow({ id: 'inactive', isActive: false }),
      baseRow({ id: 'other-event', eventType: 'SHIPPED' })
    ];

    const report = buildDuplicatesReport(rows);
    expect(report.summary.eventsWithDuplicates).toBe(0);
    expect(report.events).toEqual([]);
  });
});

describe('templateDuplicatesService — cleanup', () => {
  const rows = [
    baseRow({ id: 'keep', updatedAt: new Date('2026-12-01T00:00:00Z') }),
    baseRow({ id: 'dup-1', updatedAt: new Date('2026-11-01T00:00:00Z') }),
    baseRow({ id: 'dup-2', updatedAt: new Date('2026-10-01T00:00:00Z') })
  ];

  const makePrisma = () => ({
    whatsAppNotificationTemplate: {
      findMany: jest.fn(async () => rows),
      updateMany: jest.fn(async () => ({ count: 2 }))
    }
  });

  test('dry run reports the rows without writing', async () => {
    const prisma = makePrisma();
    const result = await cleanupCompanyDuplicateTemplates('company-1', { apply: false, prisma });

    expect(result.dryRun).toBe(true);
    expect(result.applied).toBe(0);
    expect(result.toDeactivate.map((r) => r.id).sort()).toEqual(['dup-1', 'dup-2']);
    expect(prisma.whatsAppNotificationTemplate.updateMany).not.toHaveBeenCalled();
  });

  test('apply deactivates only the duplicate ids', async () => {
    const prisma = makePrisma();
    const result = await cleanupCompanyDuplicateTemplates('company-1', { apply: true, prisma });

    expect(result.dryRun).toBe(false);
    expect(result.applied).toBe(2);
    expect(prisma.whatsAppNotificationTemplate.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'company-1', id: { in: ['dup-1', 'dup-2'] }, isActive: true },
      data: { isActive: false }
    });
  });
});
