/**
 * 🆕 أكواد أخطاء Embedded Signup (تحديث ميتا 2026-11-16 / 2026-11-17).
 *
 * ميتا استبدلت 2494064 بأكواد أدق:
 *  - 3441069 / 3441070: الرقم مسجّل بالفعل على واتساب.
 * وأضافت أكواد لمراحل لاحقة (حدود الأرقام، كود التحقق، ربط حساب WhatsApp Business،
 * حفظ الإعداد) — بنترجم اللي نعرفه ونقع على رسالة فيسبوك الأصلية لو الكود جديد.
 */

const EMBEDDED_SIGNUP_ERROR_MESSAGES = {
  '2494064': 'الرقم ده مسجّل بالفعل على واتساب. اختار رقم تاني أو افصله من الحساب القديم الأول.',
  '3441069': 'الرقم ده مسجّل بالفعل على واتساب. اختار رقم تاني أو افصله من الحساب القديم الأول.',
  '3441070': 'الرقم ده مسجّل بالفعل على واتساب Business. اختار رقم تاني أو افصله الأول.',
  '131030': 'الرقم مش موجود في قائمة المستقبلين المسموحين (sandbox). أضفه الأول وجرب تاني.',
  '1005': 'الرقم مش متاح للربط السحابي. لازم يكون رقم جديد مش مربوط بتطبيق واتساب عادي.',
  '133010': 'تعذر التحقق من الرقم. جرّب تستقبل كود التحقق تاني.'
};

const DEFAULT_EMBEDDED_SIGNUP_ERROR =
  'فشل ربط واتساب السحابي. الرجاء التحقق من الإعدادات والمحاولة مرة أخرى.';

function extractFacebookError(error) {
  const data = error && error.response && error.response.data;
  const fb = data && data.error ? data.error : null;
  if (!fb) return null;
  return {
    code: fb.code != null ? String(fb.code) : null,
    subcode: fb.error_subcode != null ? String(fb.error_subcode) : null,
    message: fb.message || null,
    userMessage: fb.error_user_msg || null,
    userTitle: fb.error_user_title || null
  };
}

/**
 * يرجّع رسالة عربية واضحة لو الكود معروف، وإلا رسالة فيسبوك نفسها.
 */
function resolveEmbeddedSignupErrorMessage(error) {
  const fb = extractFacebookError(error);

  if (fb) {
    const candidates = [fb.subcode, fb.code].filter(Boolean);
    for (const code of candidates) {
      if (EMBEDDED_SIGNUP_ERROR_MESSAGES[code]) {
        return EMBEDDED_SIGNUP_ERROR_MESSAGES[code];
      }
    }
    if (fb.userMessage) return fb.userMessage;
    if (fb.message) return fb.message;
  }

  if (error && error.message && !/^Request failed/i.test(error.message)) {
    return error.message;
  }

  return DEFAULT_EMBEDDED_SIGNUP_ERROR;
}

module.exports = {
  EMBEDDED_SIGNUP_ERROR_MESSAGES,
  DEFAULT_EMBEDDED_SIGNUP_ERROR,
  extractFacebookError,
  resolveEmbeddedSignupErrorMessage
};
