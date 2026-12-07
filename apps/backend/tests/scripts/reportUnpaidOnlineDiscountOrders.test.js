const {
  maskPhone,
  buildCsv,
  generateUnpaidOnlineDiscountReport,
} = require('../../scripts/reportUnpaidOnlineDiscountOrders');

describe('reportUnpaidOnlineDiscountOrders — PII phone masking (ba1f9f6f)', () => {
  describe('maskPhone', () => {
    test('masks standard 11-digit Egyptian mobile numbers', () => {
      expect(maskPhone('01099881234')).toBe('010****1234');
      expect(maskPhone('01234567890')).toBe('012****7890');
    });

    test('masks international E.164 numbers', () => {
      expect(maskPhone('+201155667788')).toBe('+20****7788');
    });

    test('masks medium-length (5 to 8 chars) and short (<= 4 chars) values', () => {
      expect(maskPhone('12345')).toBe('12****45');
      expect(maskPhone('1234567')).toBe('12****67');
      expect(maskPhone('12345678')).toBe('12****78');
      expect(maskPhone('1234')).toBe('****');
      expect(maskPhone('12')).toBe('****');
    });

    test('handles empty, null, and whitespace-only inputs', () => {
      expect(maskPhone('')).toBe('');
      expect(maskPhone('   ')).toBe('');
      expect(maskPhone(null)).toBe('');
      expect(maskPhone(undefined)).toBe('');
    });

    test('is idempotent on already masked phones while still masking malformed single-asterisk strings', () => {
      const masked = maskPhone('01099881234');
      expect(maskPhone(masked)).toBe('010****1234');
      expect(maskPhone('010*12345678')).toBe('010****5678');
    });
  });

  describe('generateUnpaidOnlineDiscountReport & buildCsv', () => {
    test('masks customerPhone in report rows and CSV output without leaking full phone numbers', async () => {
      const mockPrisma = {
        order: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ord-1',
              orderNumber: 'ORD-MASK-1',
              companyId: 'comp-1',
              status: 'PENDING',
              paymentMethod: 'CREDIT_CARD',
              paymentStatus: 'PENDING',
              subtotal: 500,
              shipping: 50,
              tax: 0,
              discount: 50,
              total: 500,
              customerName: 'Test Customer',
              customerPhone: '01099881234',
              turboTrackingNumber: null,
              createdAt: new Date('2026-12-01T10:00:00Z'),
              metadata: JSON.stringify({ walletDiscount: { percent: 10, discountAmount: 50 } }),
            },
            {
              id: 'ord-2',
              orderNumber: 'ORD-MASK-2',
              companyId: 'comp-1',
              status: 'CANCELLED',
              paymentMethod: 'WALLET',
              paymentStatus: 'FAILED',
              subtotal: 300,
              shipping: 40,
              tax: 0,
              discount: 30,
              total: 310,
              customerName: 'Test Customer 2',
              customerPhone: '+201155667788',
              turboTrackingNumber: null,
              createdAt: new Date('2026-12-02T10:00:00Z'),
              metadata: '{}',
            },
          ]),
        },
      };

      const { rows, summary } = await generateUnpaidOnlineDiscountReport({
        companyId: 'comp-1',
        days: 30,
        prismaClient: mockPrisma,
      });

      expect(summary.totalOrders).toBe(2);
      expect(rows[0].customerPhone).toBe('010****1234');
      expect(rows[1].customerPhone).toBe('+20****7788');

      const csv = buildCsv(rows);
      expect(csv).toContain('010****1234');
      expect(csv).toContain('+20****7788');
      expect(csv).not.toContain('01099881234');
      expect(csv).not.toContain('01155667788');
    });

    test('defensively masks unmasked customerPhone even when buildCsv is called directly', () => {
      const csv = buildCsv([
        {
          bucket: 'B_OPEN_NOT_SHIPPED',
          orderNumber: 'ORD-DIRECT-1',
          customerPhone: '01234567890',
        },
      ]);

      expect(csv).toContain('012****7890');
      expect(csv).not.toContain('01234567890');
    });
  });
});
