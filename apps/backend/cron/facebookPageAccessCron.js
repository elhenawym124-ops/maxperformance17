const cron = require("node-cron");
const { runPageAccessCheck } = require("../services/facebookPageAccessService");

let schedulerTask = null;
let isTickRunning = false;

const start = () => {
  if (schedulerTask) return schedulerTask;

  schedulerTask = cron.schedule("*/10 * * * *", async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      const result = await runPageAccessCheck();
      if (result.silent || result.lost > 0 || result.recovered > 0 || result.unanswered > 0) {
        console.log("🔎 [FB-PAGE-ACCESS]", JSON.stringify(result));
      }
    } catch (error) {
      console.error("❌ [FB-PAGE-ACCESS] Check failed:", error.message);
    } finally {
      isTickRunning = false;
    }
  });
  return schedulerTask;
};

module.exports = { start };
