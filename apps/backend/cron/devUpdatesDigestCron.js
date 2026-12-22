/**
 * ⏰ Dev updates WhatsApp digest — مرة كل يوم.
 * الافتراضي 21:00 بتوقيت القاهرة. تعطيل: DEV_UPDATES_DIGEST_CRON=false
 * تغيير المعادلة: DEV_UPDATES_DIGEST_SCHEDULE، عدد الساعات: DEV_UPDATES_DIGEST_HOURS.
 */

const cron = require('node-cron');
const { sendDevUpdatesDigest } = require('../services/devUpdatesDigestService');

let cronTask = null;
let tickRunning = false;

function startDevUpdatesDigestCron() {
  if (cronTask) return cronTask;
  if (process.env.NODE_ENV === 'test') return null;
  if (process.env.DEV_UPDATES_DIGEST_CRON === 'false') {
    console.log('ℹ️ [DEV-UPDATES-CRON] Disabled by environment');
    return null;
  }

  const schedule = process.env.DEV_UPDATES_DIGEST_SCHEDULE || '0 21 * * *';

  cronTask = cron.schedule(
    schedule,
    async () => {
      if (tickRunning) {
        console.log('⚠️ [DEV-UPDATES-CRON] Previous tick still running, skipping');
        return;
      }
      tickRunning = true;
      try {
        const result = await sendDevUpdatesDigest();
        console.log(
          `✅ [DEV-UPDATES-CRON] commits=${result.commits} authors=${result.authors} parts=${result.partsCount || 1} recipients=${result.recipients.join(',')} ` +
            `sent=${result.results.filter((item) => item.sent).length}/${result.results.length}` +
            (result.skipped ? ` skipped=${result.skipped}` : '') +
            (result.success ? '' : ` failure=${result.reason || 'delivery_failed'}`),
        );
      } catch (error) {
        console.error('❌ [DEV-UPDATES-CRON] tick failed:', error.message || error);
      } finally {
        tickRunning = false;
      }
    },
    { timezone: 'Africa/Cairo' },
  );

  console.log(`✅ [DEV-UPDATES-CRON] Dev updates digest cron started (${schedule} Africa/Cairo)`);
  return cronTask;
}

function stopDevUpdatesDigestCron() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
    console.log('🛑 [DEV-UPDATES-CRON] Dev updates digest cron stopped');
  }
}

module.exports = {
  startDevUpdatesDigestCron,
  stopDevUpdatesDigestCron,
};
