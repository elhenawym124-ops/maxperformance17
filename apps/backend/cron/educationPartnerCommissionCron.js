// Education partner commissions: bring each company's ledger in line with its payments (every 15 minutes).
const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { isDevCopy } = require('../utils/processOwnership');
const { syncCompanyCommissions } = require('../services/educationPartners/partnerLedger');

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
  console.log('[EDU-PARTNER-CRON] Scheduler started (runs every 15 minutes)');
}

module.exports = { runEducationPartnerCommissionPass, startEducationPartnerCommissionScheduler };
