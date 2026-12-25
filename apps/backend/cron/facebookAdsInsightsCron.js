const cron = require("node-cron");
const { syncDueAccounts } = require("../services/facebookAdInsightsSyncService");

let task = null;
let isRunning = false;

/** Looks every 20 minutes for ad accounts whose numbers were not synced today. A restart loses nothing. */
const start = () => {
  if (task || process.env.FACEBOOK_ADS_INSIGHTS_CRON === "false") return task;
  task = cron.schedule("*/20 * * * *", async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      const { due, synced, failed } = await syncDueAccounts();
      if (due) console.log(`✅ [ADS-INSIGHTS-CRON] ${synced} synced, ${failed} failed`);
    } catch (error) {
      console.error("❌ [ADS-INSIGHTS-CRON] Failed:", error.message);
    } finally {
      isRunning = false;
    }
  });
  return task;
};

module.exports = { start };
