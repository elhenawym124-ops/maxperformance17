let cron;
try {
  cron = require('node-cron');
} catch {
  cron = { schedule: () => ({ start: () => {}, stop: () => {} }) };
}

const handoverSlaService = require('../services/handoverSlaService');

const HANDOVER_SLA_CRON_EXPRESSION = '*/5 * * * *';

let isScanRunning = false;

/**
 * Callable directly in tests without waiting for the schedule.
 */
async function triggerHandoverSlaScan(options = {}) {
  if (isScanRunning && !options.prisma) {
    console.warn('⚠️ [HANDOVER-SLA-CRON] Previous scan still running, skipping overlapping trigger.');
    return { skippedOverlap: true, scanned: 0, breached: 0, notified: 0, companies: 0, results: [] };
  }
  isScanRunning = true;
  try {
    const summary = await handoverSlaService.runHandoverSlaSweep(options);
    if (summary.breached > 0) {
      console.log(
        `⏰ [HANDOVER-SLA-CRON] scanned=${summary.scanned} breached=${summary.breached} notified=${summary.notified}`
      );
    }
    return summary;
  } catch (error) {
    console.error('❌ [HANDOVER-SLA-CRON] Sweep failed:', error.message);
    throw error;
  } finally {
    isScanRunning = false;
  }
}

function startHandoverSlaScheduler() {
  console.log('⏰ [HANDOVER-SLA-CRON] Initializing AI handover SLA cron (every 5 mins)...');
  return cron.schedule(
    HANDOVER_SLA_CRON_EXPRESSION,
    async () => {
      try {
        await triggerHandoverSlaScan();
      } catch (_) {
        // already logged
      }
    },
    { timezone: 'Africa/Cairo' }
  );
}

module.exports = {
  HANDOVER_SLA_CRON_EXPRESSION,
  triggerHandoverSlaScan,
  startHandoverSlaScheduler,
};
