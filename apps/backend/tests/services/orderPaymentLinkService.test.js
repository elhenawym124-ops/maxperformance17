const {
  generateOrderPaymentLink,
  extractWalletTransferInfo,
  computePayableAmount,
} = require('../../services/orderPaymentLinkService');

describe('orderPaymentLinkService', () => {
  const buildPrisma = ({ order = null, guestOrder = null, storefrontSettings = null } = {}) => ({
    order: {
      findFirst: jest.fn().mockResolvedValue(order),
      update: jest.fn().mockResolvedValue({}),
    },
    guestOrder: {
      findFirst: jest.fn().mockResolvedValue(guestOrder),
      update: jest.fn().mockResolvedValue({}),
    },
    storefrontSettings: {
      findUnique: jest.fn().mockResolvedValue(storefrontSettings),
    },
    company: {
      findUnique: jest.fn().mockResolvedValue({ id: 'comp_1', slug: 'swan', customDomain: null }),
    },
  });

  test('reuses valid existing kashier session link without creating duplicate session', async () => {
    const prisma = buildPrisma({
      order: {
        id: 'ord_1',
        orderNumber: 'ORD-1001',
        companyId: 'comp_1',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        total: 450,
        currency: 'EGP',
        metadata: JSON.stringify({
          kashierSessionId: 'sess_existing',
          kashierSessionUrl: 'https://payments.kashier.io/sess_existing',
          kashierLinkExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        }),
        company: { id: 'comp_1', slug: 'swan', customDomain: null },
      },
      storefrontSettings: {
        enabledPaymentMethods: '["cod","card","wallet"]',
        walletPaymentSettings: {
          enabled: true,
          walletNumber: '01001234567',
          recipientName: 'Swan Store',
          instructions: 'ابعت سكرين التحويل',
        },
      },
    });
    const kashierService = {
      resolveCompanyGateway: jest.fn(),
      createPaymentSession: jest.fn(),
    };

    const res = await generateOrderPaymentLink({
      prisma,
      kashierService,
      companyId: 'comp_1',
      orderIdentifier: 'ORD-1001',
    });

    expect(res.ok).toBe(true);
    expect(res.data.reused).toBe(true);
    expect(res.data.paymentUrl).toBe('https://payments.kashier.io/sess_existing');
    expect(res.data.walletTransfer).toEqual({
      available: true,
      walletNumber: '01001234567',
      recipientName: 'Swan Store',
      instructions: 'ابعت سكرين التحويل',
    });
    expect(res.data.fawrySupported).toBe(false);
    expect(kashierService.createPaymentSession).not.toHaveBeenCalled();
  });

  test('creates and persists a new strict Kashier session for an unpaid order', async () => {
    const prisma = buildPrisma({
      order: {
        id: 'ord_2',
        orderNumber: 'ORD-1002',
        companyId: 'comp_1',
        status: 'CONFIRMED',
        paymentStatus: 'PENDING',
        total: 600,
        codDepositPaid: true,
        codDepositAmount: 100,
        currency: 'EGP',
        customerEmail: 'buyer@example.com',
        customerPhone: '01099887766',
        metadata: JSON.stringify({ note: 'keep-me' }),
        company: { id: 'comp_1', slug: 'swan', customDomain: 'swan.eg' },
      },
      storefrontSettings: { enabledPaymentMethods: '["cod","card"]', walletPaymentSettings: null },
    });
    const kashierService = {
      resolveCompanyGateway: jest.fn().mockResolvedValue({ mode: 'own', reason: 'company_credentials' }),
      createPaymentSession: jest.fn().mockResolvedValue({
        success: true,
        sessionId: 'sess_new',
        sessionUrl: 'https://payments.kashier.io/sess_new',
        mode: 'live',
        expiresAt: '2026-12-30T00:00:00.000Z',
      }),
    };

    const res = await generateOrderPaymentLink({
      prisma,
      kashierService,
      companyId: 'comp_1',
      orderIdentifier: 'ORD-1002',
    });

    expect(res.ok).toBe(true);
    expect(res.data.reused).toBe(false);
    expect(res.data.amount).toBe(500);
    expect(res.data.paymentUrl).toBe('https://payments.kashier.io/sess_new');
    expect(kashierService.createPaymentSession).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 500,
        orderId: 'ORD-1002',
        redirectUrl: 'https://swan.eg/thank-you?orderId=ORD-1002&orderNumber=ORD-1002',
        webhookUrl: 'https://maxp.online/api/v1/payment/kashier/webhook',
      }),
      'comp_1',
      null,
      { strictGateway: true },
    );
    const updateCall = prisma.order.update.mock.calls[0][0];
    const savedMeta = JSON.parse(updateCall.data.metadata);
    expect(savedMeta.note).toBe('keep-me');
    expect(savedMeta.kashierSessionUrl).toBe('https://payments.kashier.io/sess_new');
  });

  test('returns walletTransfer details even when Kashier gateway is not configured', async () => {
    const prisma = buildPrisma({
      order: {
        id: 'ord_3',
        orderNumber: 'ORD-1003',
        companyId: 'comp_1',
        status: 'PENDING',
        paymentStatus: 'PENDING',
        total: 320,
        currency: 'EGP',
        metadata: null,
        company: { id: 'comp_1', slug: 'swan', customDomain: null },
      },
      storefrontSettings: {
        enabledPaymentMethods: '["cod","wallet"]',
        walletPaymentSettings: { enabled: true, walletNumber: 'swan@instapay' },
      },
    });
    const kashierService = {
      resolveCompanyGateway: jest.fn().mockResolvedValue({ mode: 'none', reason: 'no_credentials' }),
      createPaymentSession: jest.fn(),
    };

    const res = await generateOrderPaymentLink({
      prisma,
      kashierService,
      companyId: 'comp_1',
      orderIdentifier: 'ORD-1003',
    });

    expect(res.ok).toBe(true);
    expect(res.data.kashierAvailable).toBe(false);
    expect(res.data.paymentUrl).toBeNull();
    expect(res.data.walletTransfer).toEqual({
      available: true,
      walletNumber: 'swan@instapay',
      recipientName: null,
      instructions: null,
    });
  });

  test('rejects already paid and cancelled orders', async () => {
    const paidPrisma = buildPrisma({
      order: { id: 'o1', orderNumber: 'ORD-1', companyId: 'c1', status: 'CONFIRMED', paymentStatus: 'COMPLETED', total: 200 },
    });
    const paidRes = await generateOrderPaymentLink({ prisma: paidPrisma, kashierService: {}, companyId: 'c1', orderIdentifier: 'ORD-1' });
    expect(paidRes.ok).toBe(false);
    expect(paidRes.code).toBe('ORDER_ALREADY_PAID');

    const cancelledPrisma = buildPrisma({
      order: { id: 'o2', orderNumber: 'ORD-2', companyId: 'c1', status: 'CANCELLED', paymentStatus: 'PENDING', total: 200 },
    });
    const cancelRes = await generateOrderPaymentLink({ prisma: cancelledPrisma, kashierService: {}, companyId: 'c1', orderIdentifier: 'ORD-2' });
    expect(cancelRes.ok).toBe(false);
    expect(cancelRes.code).toBe('ORDER_NOT_PAYABLE');
  });

  test('helper functions compute payable amount and wallet settings safely', () => {
    expect(extractWalletTransferInfo(null)).toEqual({ available: false });
    expect(computePayableAmount({ total: 400, codDepositPaid: true, codDepositAmount: 100 }, {}, false)).toBe(300);
  });

  test('orderController.getOrderPaymentLink forwards companyId and order id cleanly', async () => {
    const svc = require('../../services/orderPaymentLinkService');
    const spy = jest.spyOn(svc, 'generateOrderPaymentLink').mockResolvedValue({
      ok: true,
      data: { orderNumber: 'ORD-77', paymentUrl: 'https://payments.kashier.io/77' },
    });
    const { getOrderPaymentLink } = require('../../controller/orderController');

    const req = {
      params: { id: 'ORD-77' },
      body: { forceRefresh: true },
      user: { effectiveCompanyId: 'comp_ctrl', companyId: 'comp_ctrl' },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await getOrderPaymentLink(req, res);

    expect(spy).toHaveBeenCalledWith({
      companyId: 'comp_ctrl',
      orderIdentifier: 'ORD-77',
      forceRefresh: true,
    });
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { orderNumber: 'ORD-77', paymentUrl: 'https://payments.kashier.io/77' },
    });
    spy.mockRestore();
  });
});
