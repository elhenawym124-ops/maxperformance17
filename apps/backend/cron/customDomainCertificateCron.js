const cron = require("node-cron");
const { getSharedPrismaClient } = require("../services/sharedDatabase");
const { syncCustomDomains } = require("../services/customDomainCertificateService");

let schedulerTask = null;
let isTickRunning = false;

const start = () => {
  // A developer's PC has no nginx or certbot.
  if (schedulerTask || process.env.NODE_ENV !== "production") return schedulerTask;

  // Off the round minutes: the nightly reload of the backend is at 04:00.
  schedulerTask = cron.schedule("2-59/5 * * * *", async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      const results = await syncCustomDomains({ prisma: getSharedPrismaClient() });
      const issued = Object.keys(results).filter((domain) => results[domain] === "issued");
      if (issued.length) console.log(`🔒 [CUSTOM-DOMAIN] Certificate issued: ${issued.join(", ")}`);
    } catch (error) {
      console.error("❌ [CUSTOM-DOMAIN] Check failed:", error.message);
    } finally {
      isTickRunning = false;
    }
  });
  return schedulerTask;
};

module.exports = { start };
