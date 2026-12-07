/**
 * 🆕 حفظ pricing (billable/pricing_model/category) من status webhook في metadata
 * من غير ما نمسح بيانات الرسالة الموجودة.
 */
jest.mock('../../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({}))
}));

const { __testing } = require('../../../services/whatsapp/WhatsAppInboundService');
const { buildStatusMetadata } = __testing;

describe('buildStatusMetadata', () => {
  test('keeps existing metadata and adds pricing', () => {
    const result = JSON.parse(
      buildStatusMetadata('{"whatsappMessageId":"wamid.1"}', {
        pricing: { billable: true, pricing_model: 'CBP', category: 'utility' }
      })
    );

    expect(result.whatsappMessageId).toBe('wamid.1');
    expect(result.pricing).toEqual({ billable: true, pricing_model: 'CBP', category: 'utility' });
  });

  test('stores errors alongside existing data', () => {
    const errors = [{ code: 131026, title: 'Message undeliverable' }];
    const result = JSON.parse(buildStatusMetadata('{"pricing":{"billable":true}}', { errors }));

    expect(result.pricing.billable).toBe(true);
    expect(result.errors).toEqual(errors);
  });

  test('ignores an empty pricing object and returns existing metadata unchanged', () => {
    const result = JSON.parse(buildStatusMetadata('{"a":1}', { pricing: null, errors: [] }));
    expect(result).toEqual({ a: 1 });
  });

  test('handles null/invalid metadata without throwing', () => {
    expect(buildStatusMetadata(null, { pricing: { billable: false } })).toBe('{"pricing":{"billable":false}}');
    expect(buildStatusMetadata('not-json', {})).toBeNull();
  });
});
