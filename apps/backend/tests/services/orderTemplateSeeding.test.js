/**
 * Regression: seedDefaultOrderTemplates مايعملش صف قالب جديد كل مرة الصفحة تفتح.
 *
 * البج الأصلي: الشرط كان "الحدث مغطّى لو فيه صف مش مربوط بميتا". أول ما الـ sync
 * يربط الصف العادي بميتا، الفتحة اللي بعدها تعمل صف جديد — كرر لحد 26 صف
 * لحدث CONFIRMED في شركة سوان. الاختيار بعدها بياخد "الأحدث تحديثًا"، فالمتغيرات
 * ونص الرسالة بيتبدلوا من فترة للتانية.
 *
 * ملاحظة: الدالة بتزرع كمان أحداث الطلبات الإضافية الثابتة (سلة متروكة/إلغاء/…)،
 * فالاختبارات بتفلتر إنشاءات CONFIRMED فقط.
 */

const mockPrisma = {
  orderStatusConfig: { findMany: jest.fn() },
  whatsAppNotificationTemplate: { findMany: jest.fn(), create: jest.fn() },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

const { seedDefaultOrderTemplates } = require('../../services/orderTemplateSeeding');

const confirmedCreates = () =>
  mockPrisma.whatsAppNotificationTemplate.create.mock.calls
    .map((c) => c[0].data)
    .filter((d) => d.eventType === 'CONFIRMED');

describe('seedDefaultOrderTemplates — no duplicate rows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.orderStatusConfig.findMany.mockResolvedValue([
      { id: 'st1', code: 'CONFIRMED', name: 'مؤكد' },
    ]);
    mockPrisma.whatsAppNotificationTemplate.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: `new-${data.eventType}`, ...data })
    );
  });

  it('a meta-bound row with real content counts as covered (no new regular row)', async () => {
    mockPrisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      {
        id: 'tpl-meta',
        eventType: 'CONFIRMED',
        channel: 'AUTO',
        metaTemplateName: 'swan_confirmed_x',
        content: 'أهلاً بحضرتك 👋\nتم تغيير حالة طلبك إلى: مؤكد',
      },
    ]);

    await seedDefaultOrderTemplates('company-1', mockPrisma);

    expect(confirmedCreates()).toHaveLength(0);
  });

  it('a meta-bound row with EMPTY content still gets one regular row seeded', async () => {
    mockPrisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      { id: 'tpl-empty', eventType: 'CONFIRMED', channel: 'AUTO', metaTemplateName: 'x', content: '   ' },
    ]);

    await seedDefaultOrderTemplates('company-1', mockPrisma);

    const creates = confirmedCreates();
    expect(creates).toHaveLength(1);
    expect(creates[0].metaTemplateName).toBeUndefined();
    expect(creates[0].channel).toBe('AUTO');
  });

  it('a regular-only row keeps getting its meta blueprint, exactly once', async () => {
    mockPrisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      { id: 'tpl-regular', eventType: 'CONFIRMED', channel: 'AUTO', metaTemplateName: null, content: 'نص عادي' },
    ]);

    await seedDefaultOrderTemplates('company-1', mockPrisma);

    const creates = confirmedCreates();
    expect(creates).toHaveLength(1);
    expect(creates[0].metaTemplateName).toBeTruthy();
    expect(creates[0].channel).toBe('META_CLOUD');
  });

  it('a second run over the seeded rows creates nothing (idempotent)', async () => {
    mockPrisma.whatsAppNotificationTemplate.findMany.mockResolvedValue([
      { id: 'r1', eventType: 'CONFIRMED', channel: 'AUTO', metaTemplateName: null, content: 'أهلاً بحضرتك' },
      { id: 'm1', eventType: 'CONFIRMED', channel: 'META_CLOUD', metaTemplateName: 'order_confirmed', content: 'أهلاً {{customerName}}' },
    ]);

    await seedDefaultOrderTemplates('company-1', mockPrisma);

    expect(confirmedCreates()).toHaveLength(0);
  });
});
