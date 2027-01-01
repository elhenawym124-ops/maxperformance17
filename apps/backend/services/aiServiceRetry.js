'use strict';

/**
 * Transport-level resilience for calls into the Python AI service.
 *
 * Every production deploy restarts the AI service process, so a merchant who
 * happens to hit «سليم» during the restart window used to get a raw
 * `[INTERNAL_ERROR] fetch failed` bubble in the copilot. These helpers keep that
 * transient window invisible: retry only connection-level failures (the request
 * never reached the service, so a retry cannot double-charge a model call) and
 * let the controller answer with a friendly Arabic 503 instead of leaking a
 * Node error message.
 */

const TRANSIENT_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

const TRANSIENT_MESSAGE_RE =
  /fetch failed|socket hang up|network error|other side closed|connection (?:refused|reset)|terminated/i;

function isTransientAiTransportError(error) {
  if (!error) return false;
  const code = String(error.code || error.cause?.code || '').toUpperCase();
  if (code && TRANSIENT_CODES.has(code)) return true;
  const message = String(error.message || error.cause?.message || '');
  return TRANSIENT_MESSAGE_RE.test(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `fn` and retries it when it fails with a transient transport error.
 * Non-transient errors (4xx from the service, model errors, …) are rethrown
 * immediately so real failures are never masked or double-logged.
 */
async function retryAiTransport(fn, { attempts = 3, baseDelayMs = 400 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientAiTransportError(error) || attempt === attempts) {
        throw error;
      }
      await sleep(baseDelayMs * attempt);
    }
  }
  throw lastError;
}

/**
 * Waits for the AI service to come back instead of losing the message.
 *
 * Only a refused connection is tried again: nothing was listening, so nothing ran.
 * After any other failure the reply may have been written, or an order booked, and
 * sending it again would give the customer two. 60 seconds cover a restart (up to 20 to
 * finish open replies, then about 20 to load) and leave 60 for the reply itself before
 * facebookDebounceService unlocks the conversation (120), which would allow a second one.
 */
async function waitOutAiRestart(fn, { waitMs = 60000, pauseMs = 1000 } = {}) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (error?.cause?.code !== 'ECONNREFUSED' || Date.now() >= deadline) throw error;
      await sleep(pauseMs);
    }
  }
}

const AI_SERVICE_UNREACHABLE_MESSAGE =
  'المساعد بيستعيد نفسه دلوقتي — جرّب تبعت الرسالة تاني بعد لحظات.';

module.exports = {
  isTransientAiTransportError,
  retryAiTransport,
  waitOutAiRestart,
  AI_SERVICE_UNREACHABLE_MESSAGE,
  TRANSIENT_CODES,
};
