const mockUpsert = jest.fn();
const mockFindUnique = jest.fn();
const mockCreate = jest.fn();

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({
    orderInvoiceSettings: {
      findUnique: mockFindUnique,
      create: mockCreate,
      upsert: mockUpsert,
    },
  }),
  executeWithRetry: (fn) => fn(),
}));

const controller = require('../../controller/orderInvoiceSettingsController');
const { DEFAULT_INVOICE_SETTINGS } = require('../../services/orderInvoiceDocumentUtils');

describe('orderInvoiceSettingsController waybill date & quantity split settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('includes safe defaults in DEFAULT_INVOICE_SETTINGS', () => {
    expect(DEFAULT_INVOICE_SETTINGS.showOrderDate).toBe(false);
    expect(DEFAULT_INVOICE_SETTINGS.showPrintDate).toBe(false);
    expect(DEFAULT_INVOICE_SETTINGS.showDateTime).toBe(false);
    expect(DEFAULT_INVOICE_SETTINGS.splitItemQuantityRows).toBe(false);
  });

  it('persists showOrderDate, showPrintDate, showDateTime, and splitItemQuantityRows in updateSettings', async () => {
    const req = {
      user: { effectiveCompanyId: 'comp-1', companyId: 'comp-1' },
      body: {
        showOrderDate: true,
        showPrintDate: true,
        showDateTime: true,
        splitItemQuantityRows: true,
        unexpectedField: 'should-be-ignored',
      },
    };
    const res = {
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };

    mockUpsert.mockResolvedValueOnce({
      companyId: 'comp-1',
      showOrderDate: true,
      showPrintDate: true,
      showDateTime: true,
      splitItemQuantityRows: true,
    });

    await controller.updateSettings(req, res);

    expect(mockUpsert).toHaveBeenCalledWith({
      where: { companyId: 'comp-1' },
      update: {
        showOrderDate: true,
        showPrintDate: true,
        showDateTime: true,
        splitItemQuantityRows: true,
      },
      create: {
        companyId: 'comp-1',
        showOrderDate: true,
        showPrintDate: true,
        showDateTime: true,
        splitItemQuantityRows: true,
      },
    });
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      })
    );
  });
});
