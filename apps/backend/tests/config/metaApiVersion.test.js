/**
 * Meta API version + أكواد الأخطاء الجديدة (تحديثات واتساب 2026).
 */
const { getMetaGraphApiVersion, DEFAULT_META_GRAPH_API_VERSION } = require('../../config/metaApi');
const { WHATSAPP_ERROR_CODES } = require('../../services/whatsapp/whatsappErrorCodes');

describe('Meta Graph API version', () => {
  test('defaults to v27.0 (released 2026-11-04)', () => {
    const previous = process.env.META_GRAPH_API_VERSION;
    delete process.env.META_GRAPH_API_VERSION;
    expect(DEFAULT_META_GRAPH_API_VERSION).toBe('v27.0');
    expect(getMetaGraphApiVersion()).toBe('v27.0');
    if (previous !== undefined) process.env.META_GRAPH_API_VERSION = previous;
  });
});

describe('WhatsApp error codes from the 2026 changelog', () => {
  const codes = WHATSAPP_ERROR_CODES || {};

  test.each([
    [131062, 'bsuid_recipient_unsupported'],
    [131065, 'max_price_country_unsupported'],
    [131066, 'marketing_quality_or_price_blocked'],
    [131070, 'thread_control_not_owner'],
  ])('%i maps to %s', (code, reason) => {
    expect(codes[code]).toEqual(expect.objectContaining({ reason }));
  });
});
