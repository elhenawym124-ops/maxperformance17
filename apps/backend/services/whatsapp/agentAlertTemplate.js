/**
 * @module agentAlertTemplate
 * @description Delivers agent alerts to people whose 24h WhatsApp window is
 * closed. Meta refuses free text there, so they get one approved template with a
 * button; tapping it opens the window, shows what is still open, and lets later
 * alerts arrive as ordinary messages.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const { dispatchWhatsAppAlert, resolveActiveWhatsAppSession } = require('../orderStatusAlertService');
const { formatPhoneNumber } = require('../../utils/phoneFormat');
const { computeWindowStatus } = require('./WhatsAppWindowService');

const ALERT_SOURCE = 'ai_handover_alert';
const EVENT_TYPE = 'AI_ALERT';
const BUTTON_TEXT = 'عرض التنبيهات';
const LANGUAGE = 'ar';
// A template is billed and a busy company raises hundreds of alerts a day.
const TEMPLATE_COOLDOWN_MS = 60 * 60 * 1000;
const LOOKBACK_MS = 48 * 60 * 60 * 1000;
const MAX_CONVERSATIONS = 8;
const MAX_QUESTIONS = 5;
const ALERT_ACTIONS = ['AI_KNOWLEDGE_QUESTION_NOTIFIED', 'AI_HANDOVER_ESCALATED'];
const HELD = 'waiting_for_recipient';
const NO_TEMPLATE = 'no_template_configured';

// Meta files a vague text under marketing, which costs more and may be held back, so this one ties
// the notice to the recipient's own account and the examples show what it really carries.
const TEMPLATE_CONTENT = [
  'إشعار تشغيلي بخصوص حساب شركتك.',
  'سبب الإشعار: {alertSummary}',
  'إشعارات الحساب التي تنتظر المتابعة: {openCount}',
  `وصلك هذا الإشعار لأن رقمك مسجّل لاستقبال تنبيهات حساب الشركة. اضغط «${BUTTON_TEXT}» لعرض التفاصيل.`,
].join('\n\n');
const TEMPLATE_EXAMPLES = ['المتبقي للصرف في الحساب الإعلاني 75 جنيه، وحد التنبيه 100 جنيه', '1'];

function parse(raw) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw) || {};
  } catch (_) {
    return {};
  }
}

const oneLine = (value, max) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};
const digits = (value) => String(value || '').split('@')[0].replace(/\D/g, '');
const samePhone = (a, b) => digits(formatPhoneNumber(a) || a) === digits(formatPhoneNumber(b) || b);

function findTemplate(companyId, prisma) {
  return prisma.whatsAppNotificationTemplate.findFirst({
    where: { companyId, eventType: EVENT_TYPE, isActive: true, metaTemplateName: { not: null } },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, content: true, metaTemplateName: true, metaTemplateStatus: true },
  });
}

async function findMetaSession(companyId, prisma) {
  const active = await resolveActiveWhatsAppSession(companyId, prisma);
  if (!active?.id) return null;
  return prisma.whatsAppSession.findFirst({
    where: { id: active.id, companyId, provider: 'META_CLOUD' },
    select: { id: true },
  });
}

/** Alerts this person was sent but could not read, limited to what is still open. */
async function loadOpenAlerts({ companyId, phone, prisma, now = Date.now() }) {
  const rows = await prisma.activityLog.findMany({
    where: { companyId, action: { in: ALERT_ACTIONS }, createdAt: { gte: new Date(now - LOOKBACK_MS) } },
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: { metadata: true },
  });

  const titles = new Map();
  const codes = new Set();
  for (const row of rows) {
    const meta = parse(row.metadata);
    const mine = (meta.whatsapp?.results || []).find((r) => samePhone(r.recipient, phone));
    if (!mine || (mine.ok && mine.via !== 'template')) continue;
    if (meta.questionCode) codes.add(String(meta.questionCode).replace(/^KQ-/i, '').toUpperCase());
    else if (meta.conversationId) {
      // Newest first; the repeated "nobody answered" alert says less than the first one.
      const title = String(meta.title || '');
      if (!titles.get(meta.conversationId) || /تجاوزت المهلة/.test(titles.get(meta.conversationId))) {
        titles.set(meta.conversationId, title);
      }
    }
  }

  const conversations = titles.size === 0 ? [] : (await prisma.conversation.findMany({
    where: { companyId, id: { in: [...titles.keys()] } },
    select: { id: true, metadata: true, customer: { select: { firstName: true, lastName: true } } },
  }))
    .map((c) => ({ ...c, meta: parse(c.metadata) }))
    .filter((c) => c.meta.needsHumanReview === true)
    .sort((a, b) => String(b.meta.needsHumanAt || '').localeCompare(String(a.meta.needsHumanAt || '')))
    .map((c) => ({
      name: [c.customer?.firstName, c.customer?.lastName].filter(Boolean).join(' ').trim() || 'عميل',
      reason: (titles.get(c.id) || c.meta.needsHumanReason || '').replace(/^تصعيد:\s*/, ''),
      link: c.meta.reviewUrl || '',
    }));

  const questions = codes.size === 0 ? [] : await prisma.$queryRaw`
    SELECT id, customer_question FROM ai.knowledge_questions
    WHERE company_id = ${companyId} AND status = 'pending'
      AND UPPER(RIGHT(id::text, 4)) = ANY(${[...codes]})
    ORDER BY created_at DESC`;

  return { conversations, questions };
}

function buildOpenAlertsMessage({ conversations, questions }) {
  if (conversations.length + questions.length === 0) {
    return 'مفيش تنبيهات مفتوحة دلوقتي. أي تنبيه جديد خلال 24 ساعة هيوصلك هنا.';
  }
  const { buildQuestionCode } = require('../handoverSettingsService');
  const parts = [];
  if (conversations.length > 0) {
    const shown = conversations.slice(0, MAX_CONVERSATIONS);
    const more = conversations.length > shown.length ? ` (دي أحدث ${shown.length})` : '';
    parts.push(`محادثات محتاجة رد: ${conversations.length}${more}`);
    shown.forEach((c, i) => parts.push(`${i + 1}. ${oneLine(c.name, 40)}: ${oneLine(c.reason, 120)}\n${c.link}`.trim()));
  }
  if (questions.length > 0) {
    const shown = questions.slice(0, MAX_QUESTIONS);
    const more = questions.length > shown.length ? ` (دي أحدث ${shown.length})` : '';
    parts.push(`أسئلة الإيجنت: ${questions.length}${more}`);
    shown.forEach((q) => parts.push(`${buildQuestionCode(q.id)}: ${oneLine(q.customer_question, 160)}`));
    parts.push('اكتب كل جواب في سطر يبدأ بكود السؤال.');
  }
  return parts.join('\n\n');
}

async function sendToClosedWindow({ companyId, sessionId, recipient, jid, template, summary, details, prisma, now }) {
  const base = { recipient: recipient.phone, name: recipient.name, sessionId };
  const recent = details ? null : await prisma.whatsAppMessage.findFirst({
    where: {
      sessionId,
      remoteJid: jid,
      fromMe: true,
      messageType: 'TEMPLATE',
      timestamp: { gte: new Date(now - TEMPLATE_COOLDOWN_MS) },
      metadata: { contains: ALERT_SOURCE },
    },
    select: { id: true },
  });
  if (recent) return { ...base, ok: false, reason: HELD };

  const open = await loadOpenAlerts({ companyId, phone: recipient.phone, prisma, now });
  const listed = open.conversations.length + open.questions.length;
  const values = [
    oneLine(String(summary || '').replace(/^تصعيد:\s*/, ''), 200) || 'محادثة محتاجة متابعة',
    // The alert being sent is not in the log yet, and one with its own details never will be.
    String(details ? listed + 1 : Math.max(1, listed)),
  ];
  const { sendTemplateMessage } = require('./WhatsAppMessageHandler');
  const sent = await sendTemplateMessage(
    sessionId,
    jid,
    template.metaTemplateName,
    {
      name: template.metaTemplateName,
      language: LANGUAGE,
      components: [{ type: 'BODY', parameters: values.map((text) => ({ type: 'text', text })) }],
    },
    {
      metadata: { source: ALERT_SOURCE, ...(details ? { details } : {}) },
      // The approved wording, which can be older than the one above.
      templateBody: (template.content || TEMPLATE_CONTENT).replace('{alertSummary}', () => values[0]).replace('{openCount}', values[1]),
    }
  );
  return { ...base, ok: true, reason: null, via: 'template', messageId: sent?.messageId || null };
}

/**
 * Same result shape as `dispatchWhatsAppAlert`.
 *
 * `summary` is the template's one line when it should say more than the title.
 * `standalone` is for a rare alert that is on no list of open items: it does not wait behind the
 * hourly template, the button shows its own text, and without an approved template it is reported as
 * not sent instead of being tried as free text that Meta accepts first and refuses later.
 */
async function deliverAgentAlert({ companyId, title, content, summary = title, standalone = false, recipients, prisma: prismaOverride = null, now = Date.now() }) {
  const prisma = prismaOverride || getSharedPrismaClient();
  const asText = (list) => dispatchWhatsAppAlert({
    companyId, title, content, recipients: list, messageMetadata: { source: ALERT_SOURCE }, prisma,
  });

  let session = null;
  let template = null;
  try {
    [session, template] = await Promise.all([findMetaSession(companyId, prisma), findTemplate(companyId, prisma)]);
  } catch (error) {
    console.warn('[AGENT-ALERT] template lookup failed:', error.message);
  }
  const approved = String(template?.metaTemplateStatus || '').toUpperCase() === 'APPROVED';
  if (!session || (!approved && !standalone)) return asText(recipients);
  const details = standalone ? `${title}\n${content}` : null;

  const open = [];
  const results = [];
  for (const recipient of recipients) {
    try {
      const jid = `${digits(formatPhoneNumber(recipient.phone) || recipient.phone)}@s.whatsapp.net`;
      const contact = await prisma.whatsAppContact.findFirst({
        where: { sessionId: session.id, jid },
        select: { lastCustomerMessageAt: true },
      });
      if (computeWindowStatus(contact).isOpen) open.push(recipient);
      else if (!approved) results.push({ recipient: recipient.phone, name: recipient.name, sessionId: session.id, ok: false, reason: NO_TEMPLATE });
      else results.push(await sendToClosedWindow({ companyId, sessionId: session.id, recipient, jid, template, summary, details, prisma, now }));
    } catch (error) {
      console.warn('[AGENT-ALERT] template send failed:', error.message);
      results.push({ recipient: recipient.phone, name: recipient.name, sessionId: session.id, ok: false, reason: String(error.message || 'send_failed').slice(0, 200) });
    }
  }
  if (open.length > 0) results.push(...((await asText(open)).results || []));

  const sent = results.filter((r) => r.ok).length;
  return {
    success: sent > 0,
    reason: sent > 0 ? null : results[0]?.reason || 'send_failed',
    attempted: recipients.length,
    sent,
    sessionId: session.id,
    results,
  };
}

/** The recipient tapped the template button. */
async function handleAlertsButton({ companyId, sessionId, remoteJid, payload, contextMessageId, prisma: prismaOverride = null }) {
  if (payload !== BUTTON_TEXT || !contextMessageId) return { handled: false };
  const prisma = prismaOverride || getSharedPrismaClient();
  const tapped = await prisma.whatsAppMessage.findUnique({
    where: { messageId: contextMessageId },
    select: { fromMe: true, sessionId: true, remoteJid: true, metadata: true },
  });
  // Only someone we actually alerted may read the list.
  const isTheirAlert = tapped?.fromMe
    && tapped.sessionId === sessionId
    && digits(tapped.remoteJid) === digits(remoteJid)
    && parse(tapped.metadata).source === ALERT_SOURCE;
  if (!isTheirAlert) return { handled: false };

  const open = await loadOpenAlerts({ companyId, phone: digits(remoteJid), prisma });
  const { details } = parse(tapped.metadata);
  const hasOthers = open.conversations.length + open.questions.length > 0;
  const { sendText } = require('./WhatsAppMessageHandler');
  await sendText(
    sessionId,
    remoteJid,
    [details, !details || hasOthers ? buildOpenAlertsMessage(open) : null].filter(Boolean).join('\n\n')
  );
  return { handled: true, action: 'agent_alerts_listed' };
}

/** null when the company has no Meta number, where the 24h limit does not apply. */
async function getAlertTemplateStatus(companyId, prismaOverride = null) {
  const prisma = prismaOverride || getSharedPrismaClient();
  if (!(await findMetaSession(companyId, prisma))) return null;
  const template = await findTemplate(companyId, prisma);
  return { status: template?.metaTemplateStatus || 'NOT_SUBMITTED' };
}

/** Submits the template to the company's own Meta account, or refreshes its review status. */
async function submitAlertTemplate(companyId, prismaOverride = null) {
  const prisma = prismaOverride || getSharedPrismaClient();
  const session = await findMetaSession(companyId, prisma);
  if (!session) return { ok: false, message: 'مفيش رقم واتساب رسمي متصل' };

  const existing = await findTemplate(companyId, prisma);
  if (existing && existing.metaTemplateStatus !== 'REJECTED') {
    const { listTemplates } = require('./providers/MetaCloudProvider');
    const onMeta = (await listTemplates(session.id, { forceRefresh: true })).find((t) => t.name === existing.metaTemplateName);
    const status = onMeta?.status || existing.metaTemplateStatus;
    if (status !== existing.metaTemplateStatus) {
      await prisma.whatsAppNotificationTemplate.update({ where: { id: existing.id }, data: { metaTemplateStatus: status } });
    }
    return { ok: true, status };
  }

  const draft = {
    companyId,
    eventType: EVENT_TYPE,
    name: 'تنبيهات الإيجنت للإدارة',
    category: 'SYSTEM',
    channel: 'META_CLOUD',
    content: TEMPLATE_CONTENT,
    hasButtons: true,
    buttons: JSON.stringify([{ type: 'QUICK_REPLY', text: BUTTON_TEXT }]),
    metaTemplateName: 'ai_alert_',
    metaTemplateLanguage: LANGUAGE,
  };
  const { createMetaTemplateFromLocal } = require('../../controller/whatsappNotificationController');
  const created = await createMetaTemplateFromLocal(
    session.id,
    { ...draft, exampleValues: TEMPLATE_EXAMPLES },
    'UTILITY'
  );
  // Without its button the template cannot open the window.
  if (created.buttonsDropped) return { ok: false, message: 'ميتا رفضت زر القالب، جرّب تاني' };

  const data = {
    ...draft,
    metaTemplateName: created.metaName,
    metaTemplateId: created.result?.id ? String(created.result.id) : null,
    metaTemplateStatus: created.result?.status || 'PENDING',
    variables: created.variableOrder,
  };
  if (existing) await prisma.whatsAppNotificationTemplate.update({ where: { id: existing.id }, data });
  else await prisma.whatsAppNotificationTemplate.create({ data });
  return { ok: true, status: data.metaTemplateStatus };
}

module.exports = {
  ALERT_SOURCE,
  BUTTON_TEXT,
  HELD,
  TEMPLATE_CONTENT,
  deliverAgentAlert,
  handleAlertsButton,
  loadOpenAlerts,
  buildOpenAlertsMessage,
  getAlertTemplateStatus,
  submitAlertTemplate,
};
