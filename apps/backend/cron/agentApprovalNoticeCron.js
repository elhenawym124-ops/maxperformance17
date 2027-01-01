/**
 * Tells a company's owners and admins on WhatsApp about agent requests nobody has decided.
 *
 * Most requests are decided within minutes by the person looking at the card, and a WhatsApp for each
 * would be noise Meta bills. So only what has waited a while is sent, in one message, at most once an
 * hour for a company. Reading the table covers every request, also those from customer chats.
 */
let cron;
try {
  cron = require('node-cron');
} catch {
  cron = { schedule: () => ({ start: () => {}, stop: () => {} }) };
}

const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { deliverAgentAlert } = require('../services/whatsapp/agentAlertTemplate');
const { APPROVAL_ACTION_LABELS, summarizeApprovalArgs } = require('../utils/agentApprovalText');
const { inCompany } = require('../utils/companyLink');
const { formatPhoneNumber } = require('../utils/phoneFormat');

// Not at night: a request made at 3 am is in the first message of the morning.
const CRON_EXPRESSION = '*/5 9-22 * * *';
const MAX_LISTED = 5;

/**
 * Marks the requests to tell about and returns them. One statement, so a request is told about once
 * even if two processes run it. The join leaves out requests of companies that do not exist, and the
 * week leaves out old ones that never got an expiry date.
 */
const CLAIM_SQL = `
  UPDATE ai.approvals a
  SET approval_metadata = COALESCE(a.approval_metadata, '{}'::jsonb) || jsonb_build_object('ownerNotifiedAt', now())
  FROM public.companies c
  WHERE c.id = a.company_id
    AND a.status = 'pending'
    AND a.created_at BETWEEN now() - interval '7 days' AND now() - interval '10 minutes'
    AND (a.expires_at IS NULL OR a.expires_at > now())
    AND a.approval_metadata->>'ownerNotifiedAt' IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM ai.approvals told
      WHERE told.company_id = a.company_id
        AND (told.approval_metadata->>'ownerNotifiedAt')::timestamptz > now() - interval '1 hour'
    )
  RETURNING a.company_id AS "companyId", c.name AS "companyName", a.action_type AS "actionType",
    a.action_args AS "actionArgs", a.created_at AS "createdAt"`;

function describe({ actionType, actionArgs }) {
  const tool = String(actionType || '').toLowerCase().replace(/\./g, '_');
  const detail = summarizeApprovalArgs(tool, actionArgs || {});
  return `${APPROVAL_ACTION_LABELS[tool] || 'إجراء من الوكيل'}${detail ? `: ${detail}` : ''}`.slice(0, 200);
}

async function notifyCompany(prisma, companyId, requests) {
  const staff = await prisma.userCompany.findMany({
    where: { companyId, isActive: true, role: { in: ['OWNER', 'COMPANY_ADMIN'] } },
    select: { user: { select: { phone: true, firstName: true } } },
  });
  const recipients = new Map();
  for (const { user } of staff) {
    if (user?.phone) recipients.set(formatPhoneNumber(user.phone) || user.phone, { phone: user.phone, name: user.firstName || 'المسؤول' });
  }

  const lines = requests.map(describe);
  const hidden = lines.length - MAX_LISTED;
  const delivery = recipients.size === 0
    ? { success: false, reason: 'no_phone_on_file', sent: 0 }
    : await deliverAgentAlert({
      companyId,
      title: `🔔 طلبات من المساعد الذكي مستنية موافقتك: ${lines.length}`,
      content: [
        `الشركة: ${requests[0].companyName}`,
        ...lines.slice(0, MAX_LISTED).map((line, i) => `${i + 1}. ${line}`),
        ...(hidden > 0 ? [`و${hidden} كمان`] : []),
        `راجعها من هنا: https://maxp.online${inCompany('/admin/agent-approvals', companyId)}`,
      ].join('\n'),
      summary: `${lines.length} من طلبات المساعد الذكي في انتظار موافقتك، أولها ${lines[0]}`,
      standalone: true,
      recipients: [...recipients.values()],
      prisma,
    });

  await prisma.activityLog.create({
    data: {
      companyId,
      category: 'AI',
      action: 'AGENT_APPROVALS_OWNER_NOTIFIED',
      description: delivery.success
        ? `اتبعت تنبيه واتساب بـ${lines.length} من الطلبات المستنية موافقة`
        : `تنبيه الطلبات المستنية موافقة ما اتبعتش على واتساب (${lines.length})`,
      targetType: 'AI',
      isSuccess: Boolean(delivery.success),
      ...(delivery.success ? {} : { errorMessage: String(delivery.reason || 'send_failed').slice(0, 200) }),
      metadata: JSON.stringify({ requests: lines, whatsapp: delivery }),
    },
  });
  return Boolean(delivery.success);
}

/** Callable directly, without waiting for the schedule. */
async function runApprovalNotices() {
  const prisma = getSharedPrismaClient();
  const claimed = await prisma.$queryRawUnsafe(CLAIM_SQL);
  const byCompany = new Map();
  for (const row of [...claimed].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))) {
    byCompany.set(row.companyId, [...(byCompany.get(row.companyId) || []), row]);
  }
  let notified = 0;
  for (const [companyId, requests] of byCompany) {
    try {
      if (await notifyCompany(prisma, companyId, requests)) notified += 1;
    } catch (error) {
      console.error(`❌ [APPROVAL-NOTICE-CRON] ${companyId}:`, error.message);
    }
  }
  if (byCompany.size > 0) console.log(`🔔 [APPROVAL-NOTICE-CRON] companies=${byCompany.size} notified=${notified}`);
  return { companies: byCompany.size, notified };
}

function startApprovalNoticeScheduler() {
  return cron.schedule(
    CRON_EXPRESSION,
    () => runApprovalNotices().catch((error) => console.error('❌ [APPROVAL-NOTICE-CRON] failed:', error.message)),
    { timezone: 'Africa/Cairo' },
  );
}

module.exports = { CLAIM_SQL, CRON_EXPRESSION, runApprovalNotices, startApprovalNoticeScheduler };
