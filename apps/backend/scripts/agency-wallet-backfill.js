#!/usr/bin/env node
'use strict';

/**
 * إعادة بناء محافظ عملاء الوكالة من بياناتهم الحالية (idempotent).
 *
 * السبب: دفتر المحفظة بقى بيخصم فاتورة كل شهر (قيد FEE). العملاء القدام
 * محتاجين مرة واحدة ندخل لهم القيود الناقصة عشان الرصيد يبقى صح وما تظهرش
 * انحرافات. الآلة نفسها مبنية من نفس حاسبة كشف الحساب، فأي تشغيل تاني
 * بيعمل نفس الصفوف بدون تكرار (idempotencyKey).
 *
 * الاستخدام على السيرفر (backend2):
 *   NODE_ENV=production node scripts/agency-wallet-backfill.js
 *   NODE_ENV=production node scripts/agency-wallet-backfill.js --dry-run
 *
 * وبيتلقّى تلقائيًا من scripts/deploy-remote.sh بعد كل نشر.
 */

const { getSharedPrismaClient } = require('../services/sharedDatabase');
const agencyClientAccount = require('../services/agencyClientAccountService');

const DRY_RUN = process.argv.includes('--dry-run');

function parseAgencyData(settingsRaw) {
  if (!settingsRaw) return { clients: [], settings: {} };
  let parsed = {};
  try {
    parsed = typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : settingsRaw;
  } catch (e) {
    return { clients: [], settings: {} };
  }
  const agencyData = parsed && parsed.agencyData && typeof parsed.agencyData === 'object' ? parsed.agencyData : {};
  return {
    ...agencyData,
    clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
    settings: agencyData.settings && typeof agencyData.settings === 'object' ? agencyData.settings : {},
  };
}

async function main() {
  const startedAt = Date.now();
  const prisma = getSharedPrismaClient();
  const summary = { companies: 0, clients: 0, synced: 0, failed: 0 };
  const errors = [];

  const companies = await prisma.company.findMany({
    where: { settings: { contains: 'agencyData' } },
    select: { id: true, settings: true },
  });

  for (const company of companies) {
    const agencyData = parseAgencyData(company.settings);
    if (!agencyData.clients.length) continue;
    summary.companies += 1;
    const currency = agencyData.settings.billing?.currency || 'EGP';
    let companySynced = 0;

    for (const client of agencyData.clients) {
      if (!client || !client.id) continue;
      summary.clients += 1;
      if (DRY_RUN) {
        summary.synced += 1;
        continue;
      }
      try {
        await agencyClientAccount.syncClientAccounts(prisma, company.id, client, currency);
        summary.synced += 1;
        companySynced += 1;
      } catch (err) {
        summary.failed += 1;
        errors.push({ companyId: company.id, clientId: client.id, error: err.message });
      }
    }

    console.log(`[agency-wallet-backfill] company=${company.id} clients=${agencyData.clients.length} synced=${companySynced}`);
  }

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `[agency-wallet-backfill] done companies=${summary.companies} clients=${summary.clients} synced=${summary.synced} failed=${summary.failed} seconds=${seconds} dryRun=${DRY_RUN}`,
  );
  if (errors.length) console.error('[agency-wallet-backfill] errors sample:', JSON.stringify(errors.slice(0, 5)));

  await prisma.$disconnect();
  return summary;
}

main()
  .then((summary) => {
    // فشل عميل واحد مايوقفش النشر — الفشل الكامل بس هو اللي بيطلع non-zero.
    if (summary.failed > 0 && summary.synced === 0) process.exit(1);
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[agency-wallet-backfill] FATAL:', err?.message || err);
    try {
      const prisma = getSharedPrismaClient();
      await prisma.$disconnect();
    } catch (_) {}
    process.exit(1);
  });
