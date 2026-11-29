/**
 * socialPublishCron.js
 * Fires scheduled unified posts and reconciles stuck / transiently failed targets.
 * Runs every minute; the service does the atomic claiming so multiple instances are safe.
 */

const cron = require('node-cron');
const socialPublishService = require('../services/social/socialPublishService');

let isRunning = false;
let task = null;

async function tick() {
  if (isRunning) return;
  isRunning = true;
  try {
    const due = await socialPublishService.dispatchDue({ limit: 5 });
    const retried = await socialPublishService.reconcile({ limit: 20 });
    if (due || retried) {
      console.log(`[SOCIAL-PUBLISH-CRON] due=${due} retried=${retried}`);
    }
  } catch (error) {
    console.error('[SOCIAL-PUBLISH-CRON] tick failed:', error?.message || error);
  } finally {
    isRunning = false;
  }
}

function startSocialPublishCron() {
  if (task) return task;
  task = cron.schedule('* * * * *', tick);
  console.log('✅ [SOCIAL-PUBLISH-CRON] started (every minute)');
  return task;
}

module.exports = { startSocialPublishCron, tick };
