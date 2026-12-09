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
const agencyArchive = require('../services/agencyArchiveService');

const AGENCY_APP_SLUG = 'marketing-agency-pro';
const SOURCE_COLLECTION = 'AGENCY_CLIENT_PAYMENT';
const SOURCE_REVERSAL = 'AGENCY_PAYMENT_REVERSAL';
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

/**
 * الدفعات اللي ليها فلوس فعلاً في الخزينة (تحصيل مطروح منه العكس ≠ 0).
 * ممنوع الحذف النهائي لسجلاتها، وإلا الفلوس تفضل في الخزينة بلا مصدر.
 */
async function collectProtectedPaymentIds(prisma, companyId, entries) {
  const paymentIds = new Set();
  for (const entry of Array.isArray(entries) ? entries : []) {
    for (const id of agencyArchive.entryPaymentIds(entry)) paymentIds.add(id);
  }
  if (paymentIds.size === 0) return new Set();

  let postings = [];
  try {
    postings = await prisma.financialPosting.findMany({
      where: {
        companyId,
        sourceType: { in: [SOURCE_COLLECTION, SOURCE_REVERSAL] },
        status: 'POSTED',
        sourceId: { in: [...paymentIds] },
      },
      select: { sourceType: true, sourceId: true, amount: true },
    });
  } catch (error) {
    // لو الجدول مش موجود أو الاستعلام فشل: نمنع الحذف (الأمان أولى من التنظيف)
    console.warn(`⚠️ [AGENCY-ARCHIVE-CRON] finance check failed for ${companyId} — skip purge:`, error.message);
    return new Set(paymentIds);
  }

  const net = new Map();
  for (const posting of postings) {
    const amount = Number(posting.amount) || 0;
    const signed = posting.sourceType === SOURCE_COLLECTION ? amount : -amount;
    net.set(posting.sourceId, (net.get(posting.sourceId) || 0) + signed);
  }

  const protectedIds = new Set();
  for (const [id, value] of net) {
    if (Math.round(value * 100) !== 0) protectedIds.add(id);
  }
  return protectedIds;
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
        const protectedIds = await collectProtectedPaymentIds(prisma, company.id, archive);
        const removed = agencyArchive.purgeExpired(settings.agencyData, Date.now(), protectedIds);
        if (!removed) {
          if (protectedIds.size > 0) {
            console.log(
              `🔒 [AGENCY-ARCHIVE-CRON] company ${company.id}: kept ${protectedIds.size} payment(s) with money still in treasury`,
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
        if (protectedIds.size > 0) {
          console.log(
            `🔒 [AGENCY-ARCHIVE-CRON] company ${company.id}: kept ${protectedIds.size} payment(s) with money still in treasury`,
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

module.exports = { startAgencyArchivePurgeCron, purgeAgencyArchives, collectProtectedPaymentIds };
