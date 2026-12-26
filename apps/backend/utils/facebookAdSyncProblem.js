/**
 * Why an ad account could not be read from Meta, kept in its settings until it can be read again.
 * The ads page and the media buyer agent (facebook_ads.py) tell it to the merchant.
 */
const { readSettings } = require('./facebookAdAccountVisibility');

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

/** `error` is what our Meta calls return: Meta's own body, or a message of ours. */
function describeSyncProblem(error, now = new Date()) {
  const meta = error?.error && typeof error.error === 'object' ? error.error : error;
  const code = Number(meta?.code) || null;
  const message = String((typeof meta === 'string' ? meta : meta?.error_user_msg || meta?.message) || '')
    .replace(/EAA[A-Za-z0-9]+/g, '…')
    .slice(0, 200);

  let reason = 'OTHER';
  if (message === 'Facebook Access Token not found') reason = 'NOT_CONNECTED';
  else if (message === 'Ad Account not found') reason = 'ACCOUNT_NOT_REACHED';
  else if (code === 190) reason = 'LOGIN_EXPIRED';
  // 100 with 33 is how Meta says "not there, or not yours to see".
  else if (code === 3 || code === 10 || (code >= 200 && code <= 299) || (code === 100 && Number(meta.error_subcode) === 33)) reason = 'NO_PERMISSION';
  else if (RATE_LIMIT_CODES.has(code) || (code >= 80000 && code <= 80014)) reason = 'BUSY';
  else if (code === 1 || code === 2 || /timeout|ECONN|ENOTFOUND|socket/i.test(message)) reason = 'BUSY';
  return { reason, code, message, at: now.toISOString() };
}

const syncProblemOf = (account) => readSettings(account?.settings).syncProblem || null;

module.exports = { describeSyncProblem, syncProblemOf };
