'use strict';

/**
 * @module webhookRetryCron
 * @description Periodic background worker sweeping due RETRY_SCHEDULED webhook
 * deliveries from PostgreSQL (`order_webhook_logs`) so multi-hour exponential
 * backoff retries survive PM2 restarts safely across clustered workers.
 */

const orderWebhookService = require('../services/orderWebhookService');

const DEFAULT_INTERVAL_MS = 60 * 1000;

let cronTimer = null;
let isRunning = false;

async function tick(limit = 25) {
  if (isRunning) return 0;
  isRunning = true;
  try {
    return await orderWebhookService.processDueWebhookRetries(limit);
  } catch (err) {
    console.warn('⚠️ [WEBHOOK-RETRY-CRON] Cycle failed:', err?.message || err);
    return 0;
  } finally {
    isRunning = false;
  }
}

function start() {
  if (cronTimer || process.env.NODE_ENV === 'test') return;
  const rawMs = parseInt(process.env.WEBHOOK_RETRY_CRON_INTERVAL_MS || '', 10);
  const intervalMs = Number.isFinite(rawMs) && rawMs >= 5000 ? rawMs : DEFAULT_INTERVAL_MS;

  cronTimer = setInterval(() => {
    void tick();
  }, intervalMs);
  if (typeof cronTimer.unref === 'function') {
    cronTimer.unref();
  }
  console.log(`✅ [WEBHOOK-RETRY-CRON] Started (every ${Math.round(intervalMs / 1000)}s)`);
}

function stop() {
  if (cronTimer) {
    clearInterval(cronTimer);
    cronTimer = null;
  }
}

module.exports = { start, stop, tick };
