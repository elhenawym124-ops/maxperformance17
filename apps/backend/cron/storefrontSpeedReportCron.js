/**
 * Daily storefront speed report.
 *
 * Compares yesterday's Cairo-timezone p75 storefront speed (FVP, falling back to
 * LCP) against each store's trailing 7-day baseline, logs HIGH severity
 * ActivityLog alerts on regressions, and prunes rows older than 60 days.
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { shouldOwnSingletonWork } = require('../utils/processOwnership');
const { runDailyStoreSpeedReport } = require('../services/storefrontSpeedService');

function startStorefrontSpeedReportCron() {
  if (!shouldOwnSingletonWork()) {
    console.log('[STOREFRONT-SPEED] skipped on this worker (not singleton owner)');
    return null;
  }

  console.log('[STOREFRONT-SPEED] Registering daily store speed report (daily 04:20 UTC)...');
  const task = cron.schedule('20 4 * * *', () => {
    runDailyStoreSpeedReport(getSharedPrismaClient()).catch((error) =>
      console.error('[STOREFRONT-SPEED] job failed:', error.message),
    );
  });

  console.log('[STOREFRONT-SPEED] Daily store speed report registered.');
  return task;
}

module.exports = {
  startStorefrontSpeedReportCron,
};
