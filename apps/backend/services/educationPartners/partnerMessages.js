/**
 * WhatsApp messages to partners, from the center's own number only. Off until
 * the center turns them on. News (new students, money that became due) is one
 * message a day at most; a payout and a refused request are told at once.
 */
const { round2 } = require('./commissionRules');
const { loadPartnerSettings, partnerBalances } = require('./partnerLedger');
const { cairoDate } = require('./contractAlerts');
const { isDevCopy } = require('../../utils/processOwnership');

const EVENT = { DIGEST: 'education_partner_digest', PAYOUT: 'education_partner_payout', REQUEST_REJECTED: 'education_partner_request_rejected' };
const METHOD_LABEL = { CASH: 'كاش', TRANSFER: 'تحويل بنكي', INSTAPAY: 'إنستاباي', WALLET: 'محفظة' };
const MAX_NAMES = 5;

const money = (value) => `${round2(value).toLocaleString('en-EG', { maximumFractionDigits: 2 })} ج.م`;
const firstWord = (name) => String(name || '').trim().split(/\s+/)[0];
const hasPhone = (partner) => String(partner?.phone || '').replace(/\D/g, '').length >= 8;

/** The partner's own page: by sign-in when they have one, else by a link they already hold. */
async function partnerPageUrl(prisma, { companyId, partnerId }) {
  const base = `https://${process.env.PUBLIC_PORTAL_DOMAIN || 'maxp.online'}/education/partner`;
  const login = await prisma.educationPartnerLogin.findFirst({ where: { companyId, partnerId, isActive: true }, select: { id: true } });
  if (login) return `${base}/login`;
  const link = await prisma.educationPartnerAccess.findFirst({
    where: { companyId, partnerId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { token: true },
  });
  return link ? `${base}/${link.token}` : null;
}

/** Send once per (partner, kind, key): the row is written first, and a second writer stops at the unique key. */
async function sendNotice(prisma, { companyId, partner, kind, key, lines, coveredUntil = null }) {
  if (isDevCopy()) return { sent: false, reason: 'dev_copy' };
  if (!hasPhone(partner)) return { sent: false, reason: 'no_phone' };
  let notice;
  try {
    notice = await prisma.educationPartnerNotice.create({
      data: { companyId, partnerId: partner.id, kind, dedupeKey: key, coveredUntil },
    });
  } catch (error) {
    if (error?.code === 'P2002') return { sent: false, reason: 'already_sent' };
    throw error;
  }
  let result;
  try {
    const url = await partnerPageUrl(prisma, { companyId, partnerId: partner.id });
    const { sendEducationNotification } = require('../educationNotificationService');
    result = await sendEducationNotification({
      companyId,
      eventType: EVENT[kind],
      templates: [...lines, ...(url ? ['', `صفحتك: ${url}`] : [])].join('\n'),
      recipientPhone: partner.phone,
      recipientName: partner.name,
      deliveryStrategy: 'company', // never from another company's number
    });
  } catch (error) {
    result = { success: false, error: error.message };
  }
  const sent = result?.success === true || result?.reason === 'retry_scheduled'; // the sender tries again by itself
  await prisma.educationPartnerNotice.update({
    where: { id: notice.id },
    data: { status: sent ? 'SENT' : 'FAILED', error: sent ? null : String(result?.reason || result?.error || 'unknown').slice(0, 300) },
  });
  return { sent, reason: sent ? null : result?.reason || 'failed' };
}

/** Run a message in the background of a staff action: it must never fail the action. */
async function quietly(prisma, companyId, partnerId, send) {
  try {
    const settings = await loadPartnerSettings(prisma, companyId);
    if (!settings.notifyPartners) return { sent: false, reason: 'off' };
    const [partner, company] = await Promise.all([
      prisma.educationPartner.findFirst({ where: { id: partnerId, companyId } }),
      prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    ]);
    if (!partner) return { sent: false, reason: 'no_partner' };
    return await send(partner, company?.name || 'المركز');
  } catch (error) {
    console.error('[EDU-PARTNER-MESSAGES] failed:', companyId, error.message);
    return { sent: false, reason: 'failed' };
  }
}

const notifyPayout = (prisma, { companyId, payout }) =>
  quietly(prisma, companyId, payout.partnerId, (partner, companyName) =>
    sendNotice(prisma, {
      companyId, partner, kind: 'PAYOUT', key: payout.id,
      lines: [
        `أهلاً ${firstWord(partner.name)}،`,
        `${companyName} صرف لك ${money(payout.amount)}${METHOD_LABEL[payout.method] ? ` (${METHOD_LABEL[payout.method]})` : ''}.`,
      ],
    })
  );

const notifyRejected = (prisma, { companyId, request }) =>
  quietly(prisma, companyId, request.partnerId, (partner, companyName) =>
    sendNotice(prisma, {
      companyId, partner, kind: 'REQUEST_REJECTED', key: request.id,
      lines: [
        `أهلاً ${firstWord(partner.name)}،`,
        `${companyName} ما وافقش على طلب صرف ${money(request.amount)}.`,
        `السبب: ${request.reason}`,
      ],
    })
  );

/** What happened to a partner after `since`: students linked, and money that became due. */
async function partnerNews(prisma, { companyId, partnerId, since, now }) {
  const [logs, links, commissions] = await Promise.all([
    prisma.educationPartnerAttributionLog.findMany({
      where: { companyId, toPartnerId: partnerId, createdAt: { gt: since, lte: now } },
      select: { studentId: true },
    }),
    prisma.educationPartnerStudent.findMany({ where: { companyId, partnerId }, select: { studentId: true } }),
    prisma.educationPartnerCommission.findMany({
      where: { companyId, partnerId, status: 'OPEN', availableAt: { lte: now }, OR: [{ availableAt: { gt: since } }, { createdAt: { gt: since } }] },
      select: { amount: true },
    }),
  ]);
  const linked = new Set(links.map((l) => l.studentId));
  const studentIds = [...new Set(logs.map((l) => l.studentId))].filter((id) => linked.has(id));
  const students = studentIds.length
    ? await prisma.educationStudent.findMany({ where: { companyId, id: { in: studentIds } }, select: { firstName: true } })
    : [];
  return {
    names: students.map((s) => firstWord(s.firstName)).filter(Boolean),
    becameDue: round2(commissions.reduce((sum, c) => sum + (Number(c.amount) || 0), 0)),
  };
}

function digestLines({ partner, companyName, news, due }) {
  const more = news.names.length - MAX_NAMES;
  const names = `${news.names.slice(0, MAX_NAMES).join('، ')}${more > 0 ? ` و${more} غيرهم` : ''}`;
  return [
    `أهلاً ${firstWord(partner.name)}، جديدك مع ${companyName}:`,
    ...(news.names.length ? [`• طلاب جدد: ${news.names.length} (${names})`] : []),
    ...(news.becameDue > 0 ? [`• بقى مستحق لك: ${money(news.becameDue)}`] : []),
    ...(due > 0 ? [`إجمالي المستحق لك: ${money(due)}`] : []),
  ];
}

/** The daily pass. A digest that failed is not lost: the next one starts from the last one that was sent. */
async function sendPartnerDigests(prisma, { now = new Date() } = {}) {
  if (isDevCopy()) return { companies: 0, sent: 0 };
  const partners = await prisma.educationPartner.findMany({ where: { phone: { not: null } } });
  const byCompany = new Map();
  partners.filter(hasPhone).forEach((p) => byCompany.set(p.companyId, [...(byCompany.get(p.companyId) || []), p]));

  let companies = 0;
  let sent = 0;
  for (const [companyId, list] of byCompany) {
    try {
      const settings = await loadPartnerSettings(prisma, companyId);
      if (!settings.notifyPartners || !settings.notifySince) continue;
      companies += 1;
      const [company, balances] = await Promise.all([
        prisma.company.findUnique({ where: { id: companyId }, select: { name: true, isActive: true } }),
        partnerBalances(prisma, companyId, { now }),
      ]);
      if (company?.isActive === false) continue;
      for (const partner of list) {
        const last = await prisma.educationPartnerNotice.findFirst({
          where: { partnerId: partner.id, kind: 'DIGEST', status: 'SENT' },
          orderBy: { coveredUntil: 'desc' },
          select: { coveredUntil: true },
        });
        // Turning the messages on again never sends what happened while they were off.
        const since = new Date(Math.max(new Date(settings.notifySince).getTime(), last?.coveredUntil ? new Date(last.coveredUntil).getTime() : 0));
        const news = await partnerNews(prisma, { companyId, partnerId: partner.id, since, now });
        if (!news.names.length && news.becameDue <= 0) continue;
        const result = await sendNotice(prisma, {
          companyId, partner, kind: 'DIGEST', key: cairoDate(now), coveredUntil: now,
          lines: digestLines({ partner, companyName: company?.name || 'المركز', news, due: balances[partner.id]?.due || 0 }),
        });
        if (result.sent) sent += 1;
      }
    } catch (error) {
      console.error('[EDU-PARTNER-MESSAGES] company pass failed:', companyId, error.message);
    }
  }
  return { companies, sent };
}

const PROBLEM = {
  no_session: 'مفيش رقم واتساب متصل للإشعارات',
  session_not_connected: 'رقم الواتساب مش متصل',
  session_notifications_disabled: 'الإشعارات مقفولة على رقم الواتساب',
  notifications_disabled: 'إشعارات الواتساب مقفولة من الإعدادات',
  meta_template_not_approved: 'رقم الواتساب الرسمي محتاج قالب معتمد من ميتا للرسايل دي',
  no_template: 'رقم الواتساب الرسمي محتاج قالب معتمد من ميتا للرسايل دي',
};

/** Why the latest message did not go out, in words a manager can act on; null when it did. */
async function latestProblem(prisma, companyId) {
  const last = await prisma.educationPartnerNotice.findFirst({
    where: { companyId, status: { not: 'SENDING' } },
    orderBy: { createdAt: 'desc' },
    select: { status: true, error: true },
  });
  return last?.status === 'FAILED' ? PROBLEM[last.error] || 'آخر رسالة لشريك ما اتبعتتش' : null;
}

module.exports = { latestProblem, notifyPayout, notifyRejected, sendPartnerDigests, digestLines, partnerPageUrl };
