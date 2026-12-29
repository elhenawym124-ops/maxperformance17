/**
 * Outbound email from the company's own mailbox: Gmail (one-click Google consent) or any SMTP server.
 * Passwords and Google tokens are encrypted before they are stored and are never returned to a client.
 */
const axios = require('axios');
const nodemailer = require('nodemailer');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');
const { encryptField, decryptField } = require('../utils/fieldEncryption');
const { OAUTH_TOKEN_URL, getSigninConfig, getFrontendBaseUrl } = require('./googleSignin');

const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const ALLOWED_PORTS = new Set([465, 587]);

function badRequest(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// Until Google approves gmail.send, only the test company links: anyone else would meet the "unverified app" screen
// and use up the project's 100 lifetime users. Remove this gate once the approval is in.
const GMAIL_COMPANIES = new Set(['cmvgsn2wg01mfjux20yv27uqv']);
const canLinkGmail = (companyId) => GMAIL_COMPANIES.has(String(companyId || ''));

const connectLink = () => `[اربط Gmail](${getFrontendBaseUrl()}/connect/gmail)`;

/** decryptField hands back its input when it cannot read it: that is not a usable secret. */
function readSecret(stored) {
  const value = decryptField(stored);
  return value && !String(value).startsWith('enc:v1:') ? String(value) : null;
}

/** What the merchant can act on; the server's own reply may hold account details, so it is not passed on. */
function smtpError(error) {
  if (error?.statusCode) return error;
  if (error?.code === 'EAUTH') {
    return badRequest('الإيميل أو كلمة المرور غير صحيحة', 400);
  }
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS'].includes(error?.code)) {
    return badRequest('تعذر الاتصال بخادم البريد', 502);
  }
  return badRequest('خادم البريد رفض الرسالة', 502);
}

async function createTransport({ host, port, user, pass }) {
  await assertSafeOutboundUrl(`https://${host}`);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** Checks the sign-in with the mail server, then returns the settings to store. */
async function prepareSmtpConfig(input = {}) {
  const host = String(input.host || '').trim().toLowerCase();
  const port = Number(input.port) || 587;
  const user = String(input.user || '').trim();
  const pass = String(input.pass || '').trim();

  if (!HOST_RE.test(host)) throw badRequest('خادم SMTP غير صالح');
  if (!ALLOWED_PORTS.has(port)) throw badRequest('منفذ SMTP المسموح هو 587 أو 465');
  if (!EMAIL_RE.test(user)) throw badRequest('أدخل إيميل الشركة');
  if (!pass) throw badRequest('أدخل كلمة مرور الإيميل');

  try {
    const transport = await createTransport({ host, port, user, pass });
    await transport.verify();
  } catch (error) {
    throw smtpError(error);
  }
  return { host, port, user, passEncrypted: encryptField(pass) };
}

const gmailConfig = (user, refreshToken) => ({ user, refreshTokenEncrypted: encryptField(refreshToken) });

async function sendWithGmail(user, refreshToken, message) {
  const { clientId, clientSecret } = getSigninConfig();
  try {
    const { data: token } = await axios.post(
      OAUTH_TOKEN_URL,
      new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15_000 },
    );
    const built = await nodemailer
      .createTransport({ streamTransport: true, buffer: true, newline: 'windows' })
      .sendMail({ from: user, ...message });
    const { data } = await axios.post(
      GMAIL_SEND_URL,
      { raw: built.message.toString('base64url') },
      { headers: { Authorization: `Bearer ${token.access_token}` }, timeout: 20_000 },
    );
    return data?.id || null;
  } catch (error) {
    const reason = error?.response?.data?.error;
    if (reason === 'invalid_grant' || error?.response?.status === 401) {
      throw badRequest(`انتهى ربط Gmail. ${connectLink()} مرة تانية وبعدها ابعت الرسالة`, 409);
    }
    console.error('[GMAIL-SEND] failed:', error?.response?.status || error?.code || error?.message);
    throw badRequest('Gmail رفض إرسال الرسالة، جرّب تاني بعد شوية', 502);
  }
}

/** Sends from the company's mailbox only: with none linked it refuses, it never borrows the platform's. */
async function sendCompanyEmail(config, { to, subject, body }) {
  const user = config?.user;
  const message = { to, subject, text: body };

  const refreshToken = readSecret(config?.refreshTokenEncrypted);
  if (user && refreshToken) {
    return { messageId: await sendWithGmail(user, refreshToken, message), from: user };
  }

  const pass = readSecret(config?.passEncrypted);
  if (!config?.host || !user || !pass) {
    throw badRequest(`إيميل الشركة لسه مش مربوط. ${connectLink()} وبعدها ابعت الرسالة`, 409);
  }
  try {
    const transport = await createTransport({ host: config.host, port: Number(config.port) || 587, user, pass });
    const info = await transport.sendMail({ from: user, ...message });
    return { messageId: info?.messageId || null, from: user };
  } catch (error) {
    throw smtpError(error);
  }
}

module.exports = { EMAIL_RE, GMAIL_SEND_SCOPE, canLinkGmail, gmailConfig, prepareSmtpConfig, sendCompanyEmail };
