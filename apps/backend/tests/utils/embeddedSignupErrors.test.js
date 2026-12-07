/**
 * 🆕 أكواد Embedded Signup الجديدة (2026-11): 3441069/3441070 بدل 2494064.
 */
const {
  resolveEmbeddedSignupErrorMessage,
  extractFacebookError
} = require('../../utils/embeddedSignupErrors');

describe('embeddedSignupErrors', () => {
  test('maps the new "number already on WhatsApp" codes', () => {
    const error = { response: { data: { error: { code: 3441069, message: 'Phone number already registered' } } } };
    expect(resolveEmbeddedSignupErrorMessage(error)).toContain('مسجّل بالفعل');
  });

  test('maps the legacy 2494064 code', () => {
    const error = { response: { data: { error: { error_subcode: 2494064 } } } };
    expect(resolveEmbeddedSignupErrorMessage(error)).toContain('مسجّل بالفعل');
  });

  test('prefers Meta user-facing message for unknown codes', () => {
    const error = {
      response: {
        data: { error: { code: 999999, message: 'Unknown', error_user_msg: 'رقم غير مدعوم في بلدك' } }
      }
    };
    expect(resolveEmbeddedSignupErrorMessage(error)).toBe('رقم غير مدعوم في بلدك');
  });

  test('falls back to the generic Arabic message', () => {
    expect(resolveEmbeddedSignupErrorMessage(new Error('Request failed with status code 500')))
      .toContain('فشل ربط واتساب السحابي');
  });

  test('extractFacebookError returns null for plain errors', () => {
    expect(extractFacebookError(new Error('boom'))).toBeNull();
  });
});
