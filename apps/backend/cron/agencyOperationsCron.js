/**
 * ⏰ Agency Operations Cron
 * تنفيذ مجدول لوكالة التسويق (marketing-agency-pro):
 *   1) مستحقات متأخرة: أي فاتورة شهر اتجاوزت مدة السداد → إشعار داخل المنصة.
 *   2) اعتمادات معلّقة عند العميل أكتر من 3 أيام → إشعار للوكالة.
 *
 * قواعد إلزامية:
 * - كل شركة في try/catch منفصل: فشل شركة مايوقفش الباقي ولا يوقف السيرفر.
 * - الإشعارات deduped بمفتاح (client/month) ونافذة يوم — نفس نمط باقي الكرونات.
 * - الأرقام من نفس حاسبة الفواتير (buildClientStatement) — مفيش حساب موازي.
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const notificationService = require('../services/notificationService');
// نفس حاسبة الفواتير اللي الشاشة والتصدير بيستخدموها — مفيش معادلة موازية هنا.
const { buildClientStatement } = require('../services/agencyStatementService');
// محفظة العميل: لازم قيد فاتورة كل شهر يدخل الدفتر وإلا الرصيد يفضل قديم.
const agencyClientAccount = require('../services/agencyClientAccountService');

const APP_SLUG = 'marketing-agency-pro';
const APPROVAL_STALE_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

let isRunning = false;

function parseAgencyData(settingsRaw) {
  if (!settingsRaw) return { clients: [], approvals: [], settings: {} };
  let parsed = {};
  try {
    parsed = typeof settingsRaw === 'string' ? JSON.parse(settingsRaw) : settingsRaw;
  } catch (e) {
    return { clients: [], approvals: [], settings: {} };
  }
  const agencyData = parsed && parsed.agencyData && typeof parsed.agencyData === 'object' ? parsed.agencyData : {};
  return {
    ...agencyData,
    clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
    approvals: Array.isArray(agencyData.approvals) ? agencyData.approvals : [],
    settings: agencyData.settings && typeof agencyData.settings === 'object' ? agencyData.settings : {},
  };
}

/** تاريخ استحقاق الشهر = آخر يوم في الشهر + مدة السداد. */
function dueDateForMonth(month, termsDays) {
  const [y, m] = String(month || '').split('-').map(Number);
  if (!y || !m) return null;
  const end = new Date(Date.UTC(y, m, 0, 23, 59, 59));
  const terms = Math.max(0, Number(termsDays) || 0);
  return new Date(end.getTime() + terms * DAY_MS);
}

async function runAgencyOperations(now = new Date()) {
  if (isRunning) return { skipped: true, reason: 'already_running' };
  isRunning = true;

  const stats = { companies: 0, walletsSynced: 0, overdueNotified: 0, staleApprovalsNotified: 0, failed: 0 };
  const prisma = getSharedPrismaClient();

  try {
    const companies = await prisma.company.findMany({
      where: {
        installedApps: {
          some: { status: { in: ['ACTIVE', 'TRIAL'] }, app: { slug: APP_SLUG } },
        },
      },
      select: { id: true, name: true, settings: true },
      take: 500,
    });

    stats.companies = companies.length;
    const month = now.toISOString().slice(0, 7);
    const [cy, cm] = month.split('-').map(Number);
    const prevDate = new Date(Date.UTC(cy, cm - 2, 1));
    const prevMonth = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
    // آخر 6 شهور: فاتورة قديمة ليها سجل أداء مايصحّ تتنسى لمجرد إنها عدّت شهرين.
    const monthsToCheck = [];
    for (let i = 0; i < 6; i += 1) {
      const d = new Date(Date.UTC(cy, cm - 1 - i, 1));
      monthsToCheck.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    }

    for (const company of companies) {
      try {
        const agencyData = parseAgencyData(company.settings);
        const billing = agencyData.settings.billing || {};
        const termsDays = Number(billing.paymentTermsDays) || 0;
        const currency = billing.currency || 'ج.م';

        // 0) محافظ العملاء: قيد فاتورة الشهر لازم يدخل الدفتر. بنعملها أول
        // يومين في الشهر بس — إعادة حساب كاملة كل يوم حمل مش لازم.
        if (now.getUTCDate() <= 2) {
          for (const client of agencyData.clients) {
            try {
              await agencyClientAccount.syncClientAccounts(prisma, company.id, client, currency);
              stats.walletsSynced += 1;
            } catch (walletErr) {
              stats.failed += 1;
              console.warn(`⚠️ [AGENCY-CRON] wallet ${client?.id} failed: ${walletErr.message}`);
            }
          }
        }

        // 1) مستحقات متأخرة
        for (const client of agencyData.clients) {
          for (const targetMonth of monthsToCheck) {
          try {
            const due = dueDateForMonth(targetMonth, termsDays);
            if (!due || now.getTime() <= due.getTime()) continue;

            // الشهور القديمة بنطاردها بس لو فعلاً ليها سجل أداء — مش بنخترع فواتير لعمر العميل.
            const monthLogs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
            const monthHasLog = monthLogs.some((l) => l && l.month === targetMonth);
            const isRecentMonth = targetMonth === month || targetMonth === prevMonth;
            if (!monthHasLog && !isRecentMonth) continue;

            // نفس أرقام الفاتورة بالقرش: الأتعاب حسب نموذج التسعير + الخدمات + البنود − الدفعات.
            const statement = buildClientStatement(client, targetMonth, new Map(), currency);
            if (statement.isPaid) continue;
            const remaining = statement.remainingAmount;
            if (remaining <= 0) continue;

            const daysLate = Math.floor((now.getTime() - due.getTime()) / DAY_MS);
            if (daysLate < 1) continue;

            await notificationService.createNotification({
              companyId: company.id,
              title: `متأخرات: ${client.name || 'عميل'} — ${daysLate} يوم`,
              body: `فاتورة ${targetMonth} بمتبقي ${remaining.toLocaleString()} ${currency} اتجاوزت مدة السداد (${termsDays} يوم).`,
              type: 'SYSTEM',
              dedupeKey: `agency_overdue_${client.id}_${targetMonth}`,
              // تذكير أسبوعي مش كل يوم — المتأخر مش هيتحل بالسبام.
              windowMinutes: 60 * 24 * 7,
              metadata: {
                kind: 'AGENCY_OVERDUE_INVOICE',
                clientId: client.id,
                month: targetMonth,
                remaining,
                daysLate,
              },
            });
            stats.overdueNotified += 1;
          } catch (clientErr) {
            stats.failed += 1;
            console.warn(`⚠️ [AGENCY-CRON] client ${client?.id}/${targetMonth} failed: ${clientErr.message}`);
          }
          }
        }

        // 2) اعتمادات معلّقة عند العميل
        const staleBefore = now.getTime() - APPROVAL_STALE_DAYS * DAY_MS;
        for (const approval of agencyData.approvals) {
          try {
            const status = String(approval.status || '').toUpperCase();
            if (status !== 'CLIENT_REVIEW') continue;
            const sentAt = new Date(
              approval.sentToClientAt || approval.updatedAt || approval.createdAt || 0,
            ).getTime();
            if (!Number.isFinite(sentAt) || sentAt > staleBefore) continue;

            await notificationService.createNotification({
              companyId: company.id,
              title: `موافقة معلّقة: ${approval.title || 'عنصر'}`,
              body: `بانتظار رد العميل أكتر من ${APPROVAL_STALE_DAYS} أيام — ممكن تبعت تذكير.`,
              type: 'SYSTEM',
              dedupeKey: `agency_approval_stale_${approval.id}`,
              windowMinutes: 60 * 24 * 2,
              metadata: {
                kind: 'AGENCY_STALE_APPROVAL',
                approvalId: approval.id,
                clientId: approval.clientId || null,
              },
            });
            stats.staleApprovalsNotified += 1;
          } catch (approvalErr) {
            stats.failed += 1;
            console.warn(`⚠️ [AGENCY-CRON] approval ${approval?.id} failed: ${approvalErr.message}`);
          }
        }
      } catch (companyErr) {
        stats.failed += 1;
        console.warn(`⚠️ [AGENCY-CRON] company ${company.id} failed: ${companyErr.message}`);
      }
    }

    console.log(
      `✅ [AGENCY-CRON] companies=${stats.companies} wallets=${stats.walletsSynced} overdue=${stats.overdueNotified} staleApprovals=${stats.staleApprovalsNotified} failed=${stats.failed}`,
    );
    return stats;
  } finally {
    isRunning = false;
  }
}

function startAgencyOperationsCron() {
  console.log('⏰ [AGENCY-CRON] Registering daily agency operations cron (09:30 AM)...');
  const job = cron.schedule('30 9 * * *', () => {
    runAgencyOperations().catch((err) => {
      console.error('❌ [AGENCY-CRON] Run rejected (server stays up):', err?.message || err);
    });
  });
  console.log('✅ [AGENCY-CRON] Daily agency operations cron registered.');
  return job;
}

module.exports = {
  startAgencyOperationsCron,
  runAgencyOperations,
  dueDateForMonth,
  APPROVAL_STALE_DAYS,
};
