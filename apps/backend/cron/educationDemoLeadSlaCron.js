// Demo Day lead SLA alerts/reassignment + callback reminders (every 5 minutes).
const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { isDevCopy } = require('../utils/processOwnership');
const { loadSlaCompanies, processCompanySla } = require('../services/educationDemoLeads/slaProcessing');
const { processCallbackReminders } = require('../services/educationDemoLeads/slaCallbackReminders');

let passRunning = false;

async function runEducationDemoLeadSlaPass(input = {}, maybeNow = null) {
  if (isDevCopy()) {
    return { skipped: true, reason: 'dev_copy', alerts: 0, reassigned: 0, reminders: 0 };
  }
  if (passRunning) {
    return { skipped: true, reason: 'running', alerts: 0, reassigned: 0, reminders: 0 };
  }
  passRunning = true;
  let options;
  if (input && typeof input.$queryRawUnsafe === 'function') {
    options = { prismaClient: input, now: maybeNow };
  } else if (input instanceof Date) {
    options = { now: input };
  } else {
    options = input || {};
  }
  const prisma = options.prismaClient || options.prisma || getSharedPrismaClient();
  const now = options.now instanceof Date ? options.now : new Date();
  try {
    const slaCompanies = await loadSlaCompanies(prisma);
    let alerts = 0;
    let reassigned = 0;
    for (const company of slaCompanies) {
      try {
        const result = await processCompanySla(prisma, company, now);
        alerts += result.alerts;
        reassigned += result.reassigned;
      } catch (err) {
        console.error('[DEMO-LEAD-SLA-CRON] company pass failed:', company.companyId, err.message);
      }
    }
    let reminders = 0;
    try {
      reminders = await processCallbackReminders(prisma, now, new Map());
    } catch (err) {
      console.error('[DEMO-LEAD-SLA-CRON] callback reminder pass failed:', err.message);
    }
    return {
      companies: slaCompanies.length,
      alerts,
      reassigned,
      reminders,
    };
  } finally {
    passRunning = false;
  }
}

function startEducationDemoLeadSlaScheduler() {
  if (isDevCopy()) {
    console.log('[DEMO-LEAD-SLA-CRON] Skipped on development copy');
    return;
  }
  cron.schedule('*/5 * * * *', async () => {
    try {
      const result = await runEducationDemoLeadSlaPass();
      if (result && (result.alerts > 0 || result.reassigned > 0 || result.reminders > 0)) {
        console.log(
          `[DEMO-LEAD-SLA-CRON] alerts=${result.alerts} reassigned=${result.reassigned} reminders=${result.reminders}`
        );
      }
    } catch (error) {
      console.error('[DEMO-LEAD-SLA-CRON] Pass failed:', error.message);
    }
  });
  console.log('[DEMO-LEAD-SLA-CRON] Scheduler started (runs every 5 minutes)');
}


module.exports = {
  runEducationDemoLeadSlaPass,
  startEducationDemoLeadSlaScheduler,
};
