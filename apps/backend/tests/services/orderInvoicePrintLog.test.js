const mockPrisma = {
  orderInvoice: { update: jest.fn(), findUnique: jest.fn() },
  order: { findUnique: jest.fn() },
  company: { findUnique: jest.fn() },
  guestOrder: { findFirst: jest.fn() },
  activityLog: { create: jest.fn(), findFirst: jest.fn() }
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  executeWithRetry: (fn) => fn()
}));

const service = require('../../services/orderInvoiceService');

const printedAt = new Date('2026-12-23T10:48:37.305Z');
const invoice = {
  id: 'inv-1', invoiceNumber: 'INV-1', orderId: 'order-1', companyId: 'company-1', printCount: 2, printedAt
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.orderInvoice.update.mockResolvedValue({ ...invoice });
  mockPrisma.orderInvoice.findUnique.mockResolvedValue({ printedAt: new Date('2026-12-22T08:00:00.000Z') });
  mockPrisma.order.findUnique.mockResolvedValue({ id: 'order-1', orderNumber: 'ORD-1', companyId: 'company-1', status: 'CONFIRMED' });
  mockPrisma.company.findUnique.mockResolvedValue({ settings: null });
  mockPrisma.activityLog.create.mockResolvedValue({});
});

describe('invoice print history', () => {
  it('records who printed the invoice', async () => {
    await service.incrementPrintCount('inv-1', 'user-1');

    expect(mockPrisma.activityLog.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.activityLog.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1', companyId: 'company-1', action: 'order.invoice.printed', targetType: 'order', targetId: 'order-1',
      targetName: 'ORD-1', description: 'طباعة الفاتورة (المرة 2)'
    });
    expect(JSON.parse(mockPrisma.activityLog.create.mock.calls[0][0].data.metadata)).toMatchObject({
      printCount: 2, previousPrintedAt: '2026-12-22T08:00:00.000Z'
    });
  });

  it('still counts the print when the history cannot be written', async () => {
    mockPrisma.activityLog.create.mockRejectedValue(new Error('db'));
    await expect(service.incrementPrintCount('inv-1', 'user-1')).resolves.toMatchObject({ printCount: 2 });
  });

  it('returns the name of the last person who printed', async () => {
    mockPrisma.orderInvoice.findUnique.mockResolvedValue({ ...invoice });
    mockPrisma.activityLog.findFirst.mockResolvedValue({ user: { firstName: 'Nora', lastName: 'Ali' } });

    const result = await service.getInvoiceById('inv-1');

    expect(result.lastPrintedBy).toBe('Nora Ali');
    expect(mockPrisma.activityLog.findFirst.mock.calls[0][0].where).toMatchObject({
      companyId: 'company-1', targetId: 'order-1'
    });
  });

  it('does not look for a printer when the invoice was never printed', async () => {
    mockPrisma.orderInvoice.findUnique.mockResolvedValue({ ...invoice, printCount: 0, printedAt: null });
    const result = await service.getInvoiceById('inv-1');
    expect(result.lastPrintedBy).toBeNull();
    expect(mockPrisma.activityLog.findFirst).not.toHaveBeenCalled();
  });
});

describe('prints in the order log', () => {
  const timeline = require('../../services/orderTimelineService');
  const order = { id: 'order-1', orderNumber: 'ORD-1', companyId: 'company-1', status: 'CONFIRMED', createdAt: printedAt, metadata: null };
  const printLog = (id, count, at, previousPrintedAt) => ({
    id, action: 'order.invoice.printed', targetType: 'order', targetId: 'order-1', userId: 'user-1',
    user: { firstName: 'Nora', lastName: 'Ali' }, createdAt: new Date(at), description: `print ${count}`,
    metadata: JSON.stringify({ orderId: 'order-1', printCount: count, previousPrintedAt })
  });
  const prints = async (logs, savedInvoice) => {
    const prisma = {
      order: { findFirst: async () => order },
      activityLog: { findMany: async () => logs },
      orderInvoice: { findUnique: async () => savedInvoice }
    };
    const result = await timeline.getOrderTimeline('company-1', 'ORD-1', { prisma });
    return result.events.filter((e) => e.type === 'print').map((e) => [e.meta.printCount, e.at, e.actor.name]);
  };

  it('shows the last print of an order printed before prints were logged', async () => {
    expect(await prints([], { printCount: 2, printedAt })).toEqual([[2, '2026-12-23T10:48:37.305Z', 'غير مسجل']]);
  });

  it('keeps that print next to the logged ones, without repeating it', async () => {
    const logs = [
      printLog('b', 4, '2026-12-30T10:00:00.000Z', '2026-12-29T10:00:00.000Z'),
      printLog('a', 3, '2026-12-29T10:00:00.000Z', printedAt.toISOString())
    ];
    expect(await prints(logs, { printCount: 4, printedAt: new Date('2026-12-30T10:00:00.000Z') })).toEqual([
      [4, '2026-12-30T10:00:00.000Z', 'Nora Ali'],
      [3, '2026-12-29T10:00:00.000Z', 'Nora Ali'],
      [2, '2026-12-23T10:48:37.305Z', 'غير مسجل']
    ]);
  });

  it('shows one entry for a first print, and none when never printed', async () => {
    expect(await prints([printLog('a', 1, '2026-12-29T10:00:00.000Z', null)], { printCount: 1, printedAt })).toHaveLength(1);
    expect(await prints([], { printCount: 0, printedAt: null })).toEqual([]);
  });
});
