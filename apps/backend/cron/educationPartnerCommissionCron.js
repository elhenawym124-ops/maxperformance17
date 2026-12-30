// Education partner commissions: bring each company's ledger in line with its payments (every 15 minutes).
const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { isDevCopy } = require('../utils/processOwnership');
const { syncCompanyCommissions } = require('../services/educationPartners/partnerLedger');
const { sendContractAlerts } = require('../services/educationPartners/contractAlerts');
const { sendPartnerDigests } = require('../services/educationPartners/partnerMessages');

let passRunning = false;

async function runEducationPartnerCommissionPass({ prisma = getSharedPrismaClient(), now = new Date() } = {}) {
  if (passRunning) return { skipped: true, reason: 'running' };
  passRunning = true;
  try {
    const companies = await prisma.educationPartner.findMany({ distinct: ['companyId'], select: { companyId: true } });
    let created = 0;
    for (const { companyId } of companies) {
      try {
        const result = await syncCompanyCommissions(prisma, companyId, { now });
        created += result.created;
      } catch (error) {
        console.error('[EDU-PARTNER-CRON] company pass failed:', companyId, error.message);
      }
    }
    return { companies: companies.length, created };
  } finally {
    passRunning = false;
  }
}

function startEducationPartnerCommissionScheduler() {
  if (isDevCopy()) {
    console.log('[EDU-PARTNER-CRON] Skipped on development copy');
    return;
  }
  cron.schedule('*/15 * * * *', async () => {
    try {
      const result = await runEducationPartnerCommissionPass();
      if (result?.created > 0) console.log(`[EDU-PARTNER-CRON] commission entries created=${result.created}`);
    } catch (error) {
      console.error('[EDU-PARTNER-CRON] Pass failed:', error.message);
    }
  });
  cron.schedule(
    '0 9 * * *',
    async () => {
      try {
        const result = await sendContractAlerts(getSharedPrismaClient());
        if (result.sent > 0) console.log(`[EDU-PARTNER-CRON] contract alerts sent=${result.sent}`);
      } catch (error) {
        console.error('[EDU-PARTNER-CRON] Contract alerts failed:', error.message);
      }
    },
    { timezone: 'Africa/Cairo' }
  );
  cron.schedule(
    '0 11 * * *',
    async () => {
      try {
        const result = await sendPartnerDigests(getSharedPrismaClient());
        if (result.sent > 0) console.log(`[EDU-PARTNER-CRON] partner digests sent=${result.sent}`);
      } catch (error) {
        console.error('[EDU-PARTNER-CRON] Partner digests failed:', error.message);
      }
    },
    { timezone: 'Africa/Cairo' }
  );
  console.log('[EDU-PARTNER-CRON] Scheduler started (commissions every 15 minutes, contract alerts 09:00, partner messages 11:00)');
}

module.exports = { runEducationPartnerCommissionPass, startEducationPartnerCommissionScheduler };
