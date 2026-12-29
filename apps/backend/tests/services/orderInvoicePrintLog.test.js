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
  mockPrisma.order.findUnique.mockResolvedValue({ id: 'order-1', orderNumber: 'ORD-1', companyId: 'company-1', status: 'CONFIRMED' });
  mockPrisma.company.findUnique.mockResolvedValue({ settings: null });
  mockPrisma.activityLog.create.mockResolvedValue({});
});

describe('invoice print history', () => {
  it('records who printed the invoice', async () => {
    await service.incrementPrintCount('inv-1', 'user-1');

    expect(mockPrisma.activityLog.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.activityLog.create.mock.calls[0][0].data).toMatchObject({
      userId: 'user-1', companyId: 'company-1', action: 'order.invoice.printed', targetId: 'inv-1', targetName: 'ORD-1'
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
      companyId: 'company-1', targetId: 'inv-1'
    });
  });

  it('does not look for a printer when the invoice was never printed', async () => {
    mockPrisma.orderInvoice.findUnique.mockResolvedValue({ ...invoice, printCount: 0, printedAt: null });
    const result = await service.getInvoiceById('inv-1');
    expect(result.lastPrintedBy).toBeNull();
    expect(mockPrisma.activityLog.findFirst).not.toHaveBeenCalled();
  });
});
