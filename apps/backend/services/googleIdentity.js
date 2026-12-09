/**
 * Google Identity — التحقق من الـ ID token اللي بيبعته Google Identity Services.
 *
 * ليه هنا وليس في الإكشن: أي مسار بيحتاج «مين ده؟» من جوجل يمر من نفس الفحص،
 * وبنفحص دايماً `email_verified` قبل مطابقة البريد بأي حساب على المنصة.
 */

const { OAuth2Client } = require('google-auth-library');

class GoogleIdentityError extends Error {
  constructor(code, message, statusCode = 401) {
    super(message);
    this.name = 'GoogleIdentityError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

let cachedClient = null;
let cachedClientId = '';

const getClientId = () => String(process.env.GOOGLE_CLIENT_ID || '').trim();

const isGoogleConfigured = () => getClientId().length > 0;

const getClient = (audience) => {
  const clientId = String(audience || getClientId()).trim();
  if (!clientId) {
    throw new GoogleIdentityError(
      'GOOGLE_NOT_CONFIGURED',
      'تسجيل الدخول بجوجل غير مفعّل على السيرفر',
      503,
    );
  }
  if (!cachedClient || cachedClientId !== clientId) {
    cachedClient = new OAuth2Client(clientId);
    cachedClientId = clientId;
  }
  return cachedClient;
};

const splitName = (rawName, fallback) => {
  const parts = String(rawName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: fallback, lastName: fallback };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
};

/**
 * @param {string} idToken الـ credential الراجع من google.accounts.id أو الـ id_token من تدفّق الـ redirect
 * @param {string} [audienceOverride] عميل جوجل المستهدف (افتراضي: GOOGLE_CLIENT_ID)
 * @returns {Promise<{subject:string,email:string,firstName:string,lastName:string,picture:string|null}>}
 */
const verifyGoogleIdToken = async (idToken, audienceOverride) => {
  const clientId = String(audienceOverride || getClientId()).trim();
  if (!clientId) {
    throw new GoogleIdentityError(
      'GOOGLE_NOT_CONFIGURED',
      'تسجيل الدخول بجوجل غير مفعّل على السيرفر',
      503,
    );
  }
  if (!idToken || typeof idToken !== 'string') {
    throw new GoogleIdentityError('GOOGLE_TOKEN_MISSING', 'رمز جوجل مطلوب', 400);
  }

  let payload;
  try {
    const ticket = await getClient(clientId).verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch (error) {
    throw new GoogleIdentityError(
      'GOOGLE_TOKEN_INVALID',
      'تعذر التحقق من حساب جوجل، جرّب تاني',
      401,
    );
  }

  const email = String(payload?.email || '').trim().toLowerCase();
  if (!email) {
    throw new GoogleIdentityError(
      'GOOGLE_EMAIL_MISSING',
      'حساب جوجل ده مفيش عليه بريد إلكتروني',
      401,
    );
  }
  // الحساب اللي بريده مش موثّق عند جوجل مينفعش يفتح حساب على المنصة
  if (payload.email_verified !== true) {
    throw new GoogleIdentityError(
      'GOOGLE_EMAIL_UNVERIFIED',
      'بريد حساب جوجل غير موثّق',
      403,
    );
  }

  const fallbackName = email.split('@')[0];
  const fromParts = splitName(payload.name, fallbackName);
  const firstName = String(payload.given_name || fromParts.firstName || fallbackName).trim();
  const lastName = String(
    payload.family_name || fromParts.lastName || firstName || fallbackName,
  ).trim();

  return {
    subject: String(payload.sub || ''),
    email,
    firstName: firstName || fallbackName,
    lastName: lastName || fallbackName,
    picture: payload.picture || null,
  };
};

module.exports = {
  GoogleIdentityError,
  getClientId,
  isGoogleConfigured,
  verifyGoogleIdToken,
};
