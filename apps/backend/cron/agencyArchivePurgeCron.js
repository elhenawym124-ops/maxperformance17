'use strict';

/**
 * 🗑️ Agency Archive Purge — الحذف النهائي التلقائي لأرشيف الوكالة.
 *
 * أي سجل بقاله 30 يوم في companies.settings.agencyData.archive بيتشال نهائيًا.
 * الحذف الأساسي بيحصل lazy وقت القراءة (getClients / getArchive)، والـ cron ده
 * بيضمن إن التنظيف بيحصل حتى لو محدش فتح شاشة الوكالة.
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const archiveFinanceGuard = require('../services/agencyArchiveFinanceGuard');

const AGENCY_APP_SLUG = 'marketing-agency-pro';
let running = false;

function parseSettings(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw) || null;
  } catch (_) {
    return null;
  }
}

/** بيمر على كل الشركات اللي مفعّلة عندها أداة الوكالة وبيقلّم أرشيفها. */
async function purgeAgencyArchives() {
  if (running) return { companies: 0, purged: 0, skipped: true };
  running = true;

  const prisma = getSharedPrismaClient();
  let purgedCompanies = 0;
  let purgedItems = 0;

  try {
    const companies = await prisma.company.findMany({
      where: {
        installedApps: {
          some: {
            status: { in: ['ACTIVE', 'TRIAL'] },
            app: { slug: AGENCY_APP_SLUG },
          },
        },
      },
      select: { id: true, settings: true },
    });

    for (const company of companies) {
      try {
        const settings = parseSettings(company.settings);
        const archive = settings?.agencyData?.archive;
        if (!Array.isArray(archive) || archive.length === 0) continue;

        // حارس مالي: أي سجل فيه دفعة لسه فلوسها في الخزينة ما بيتحذفش نهائي
        const { removed, protectedCount } = await archiveFinanceGuard.purgeExpiredSafely(
          prisma,
          company.id,
          settings.agencyData,
        );
        if (!removed) {
          if (protectedCount > 0) {
            console.log(
              `🔒 [AGENCY-ARCHIVE-CRON] company ${company.id}: kept ${protectedCount} payment(s) with money still in treasury`,
            );
          }
          continue;
        }

        await prisma.company.update({
          where: { id: company.id },
          data: { settings: JSON.stringify(settings) },
        });

        purgedCompanies += 1;
        purgedItems += removed;
        if (protectedCount > 0) {
          console.log(
            `🔒 [AGENCY-ARCHIVE-CRON] company ${company.id}: kept ${protectedCount} payment(s) with money still in treasury`,
          );
        }
      } catch (error) {
        console.error(`❌ [AGENCY-ARCHIVE-CRON] company ${company.id} failed:`, error.message);
      }
    }
  } finally {
    running = false;
  }

  if (purgedItems > 0) {
    console.log(`🗑️ [AGENCY-ARCHIVE-CRON] purged ${purgedItems} item(s) from ${purgedCompanies} company(ies)`);
  }

  return { companies: purgedCompanies, purged: purgedItems };
}

function startAgencyArchivePurgeCron() {
  // كل يوم 04:40 (بعد تقليم سجل النشاط 04:20)
  cron.schedule('40 4 * * *', async () => {
    try {
      await purgeAgencyArchives();
    } catch (error) {
      console.error('❌ [AGENCY-ARCHIVE-CRON] Failed:', error.message);
    }
  });
  console.log('✅ [AGENCY-ARCHIVE-CRON] Agency archive purge cron started');
}

module.exports = { startAgencyArchivePurgeCron, purgeAgencyArchives };
