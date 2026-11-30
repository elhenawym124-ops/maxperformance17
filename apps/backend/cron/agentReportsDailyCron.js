/**
 * ⏰ ARC-1 P3 — Agent Reports daily cycle
 * Runs the five report generators once a day at 06:30 Africa/Cairo.
 * Single registration guard; never starts under NODE_ENV=test.
 */

const cron = require('node-cron');
const { runAll } = require('../services/agentReports/runCoordinator');

let cronTask = null;
let tickRunning = false;

function startAgentReportsDailyCron() {
  if (cronTask) {
    return cronTask;
  }

  if (process.env.NODE_ENV === 'test') {
    return null;
  }

  if (process.env.AGENT_REPORTS_DAILY_CRON === 'false') {
    console.log('ℹ️ [AGENT-REPORTS-CRON] Disabled by environment');
    return null;
  }

  cronTask = cron.schedule(
    '30 6 * * *',
    async () => {
      if (tickRunning) {
        console.log('⚠️ [AGENT-REPORTS-CRON] Previous tick still running, skipping');
        return;
      }
      tickRunning = true;
      try {
        const summary = await runAll({ trigger: 'cron' });
        const counts = summary.results.reduce((acc, item) => {
          acc[item.status] = (acc[item.status] || 0) + 1;
          return acc;
        }, {});
        console.log(
          `✅ [AGENT-REPORTS-CRON] tick done — companies=${summary.companies} runs=${summary.results.length} ${JSON.stringify(counts)}`,
        );
      } catch (error) {
        console.error('❌ [AGENT-REPORTS-CRON] tick failed:', error.message);
      } finally {
        tickRunning = false;
      }
    },
    { timezone: 'Africa/Cairo' },
  );

  console.log('✅ [AGENT-REPORTS-CRON] Agent reports daily cron started (06:30 Africa/Cairo)');
  return cronTask;
}

function stopAgentReportsDailyCron() {
  if (cronTask) {
    cronTask.stop();
    cronTask = null;
    console.log('🛑 [AGENT-REPORTS-CRON] Agent reports daily cron stopped');
  }
}

module.exports = {
  startAgentReportsDailyCron,
  stopAgentReportsDailyCron,
};
