/**
 * 🎫 Support ticket WhatsApp alerts
 *
 * يبعت إشعار واتساب لفريق الدعم عند فتح تذكرة جديدة أو رد العميل على تذكرة.
 * المستلمون:
 *   1. SUPPORT_TICKET_WHATSAPP_PHONES (CSV) لو موجود.
 *   2. إعداد system_settings.support_ticket_whatsapp_phones لو موجود.
 *   3. رقم الدعم المركزي (system_settings.support_whatsapp) + أرقام تنبيهات النظام الإضافية.
 *
 * الإرسال بيستخدم نفس مسار تقرير تحديثات النظام (Baileys أو Meta Cloud).
 */

const { deliverText } = require('./devUpdatesDigestService');
const sharedDatabase = require('./sharedDatabase');
const tenantContext = require('./tenantContext');

const SUPPORT_PHONES_ENV = 'SUPPORT_TICKET_WHATSAPP_PHONES';
const SUPPORT_PHONES_SETTING = 'support_ticket_whatsapp_phones';
const CENTRAL_SUPPORT_SETTING = 'support_whatsapp';

const CATEGORY_LABELS = {
  TECHNICAL: 'دعم فني',
  BILLING: 'فواتير',
  INQUIRY: 'استفسار',
  SUGGESTION: 'اقتراح',
  COMPLAINT: 'شكوى',
};

const PRIORITY_LABELS = {
  LOW: 'منخفضة',
  MEDIUM: 'متوسطة',
  HIGH: 'عالية',
  CRITICAL: 'حرجة',
};

function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  const bare = digits.startsWith('00') ? digits.slice(2) : digits;
  return /^01\d{9}$/.test(bare) ? `20${bare.slice(1)}` : bare;
}

function parsePhones(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(normalizePhone).filter(Boolean);
  return String(value)
    .split(/[\n,;،؛]+/)
    .map(normalizePhone)
    .filter(Boolean);
}

function uniquePhones(list) {
  return [...new Set(list.filter(Boolean))];
}

async function loadSettingPhones(prisma, systemName) {
  try {
    const row = await prisma?.systemSettings?.findUnique?.({
      where: { systemName },
      select: { config: true, isEnabled: true },
    });
    if (!row || row.isEnabled === false) return [];
    let config = row.config;
    if (typeof config === 'string') {
      try {
        config = JSON.parse(config);
      } catch (_) {
        return parsePhones(config);
      }
    }
    if (Array.isArray(config)) return parsePhones(config);
    if (config && typeof config === 'object') {
      return uniquePhones([...parsePhones(config.phones), normalizePhone(config.phone)]);
    }
    return [];
  } catch (_) {
    return [];
  }
}

async function resolveSupportAlertPhones(env = process.env) {
  const fromEnv = parsePhones(env[SUPPORT_PHONES_ENV]);
  if (fromEnv.length) return fromEnv;

  const prisma = sharedDatabase.getSharedPrismaClient();
  const configured = await loadSettingPhones(prisma, SUPPORT_PHONES_SETTING);
  if (configured.length) return configured;

  const centralSupport = await loadSettingPhones(prisma, CENTRAL_SUPPORT_SETTING);
  let extraAdminPhones = [];
  try {
    const { resolveExtraAdminWhatsAppPhones } = require('./systemIncidentAlertService');
    extraAdminPhones = await resolveExtraAdminWhatsAppPhones();
  } catch (_) {}

  return uniquePhones([...centralSupport, ...extraAdminPhones]);
}

function buildTicketAlertText({ ticket = {}, user = null, companyName = '', kind = 'new', messagePreview = '' }) {
  const isReply = kind === 'reply';
  const customerName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim();
  const ticketRef = ticket.ticketId || ticket.id || '';

  const lines = [
    isReply ? '💬 *رد جديد على تذكرة دعم*' : '🎫 *تذكرة دعم جديدة*',
    `🏢 *الشركة:* ${companyName || 'غير محددة'}`,
    `🔢 *التذكرة:* ${ticketRef}`,
    `📌 *الموضوع:* ${ticket.subject || 'بدون عنوان'}`,
    `🗂 *التصنيف:* ${CATEGORY_LABELS[ticket.category] || ticket.category || 'غير محدد'}`,
    `⚡ *الأولوية:* ${PRIORITY_LABELS[ticket.priority] || ticket.priority || 'متوسطة'}`,
  ];

  if (customerName) {
    lines.push(`👤 *العميل:* ${customerName}${user?.email ? ` (${user.email})` : ''}`);
  }
  if (isReply && messagePreview) {
    const snippet = String(messagePreview).trim().slice(0, 200);
    if (snippet) lines.push(`📝 *آخر رسالة:* ${snippet}`);
  }

  lines.push(`⏱ *الوقت:* ${new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}`);
  if (ticketRef) lines.push(`🔗 https://maxp.online/support/tickets/${ticketRef}`);

  return lines.join('\n');
}

async function resolveCompanyName(companyId) {
  if (!companyId) return '';
  try {
    const prisma = sharedDatabase.getSharedPrismaClient();
    const company = await prisma?.company?.findUnique?.({
      where: { id: companyId },
      select: { name: true },
    });
    return company?.name || '';
  } catch (_) {
    return '';
  }
}

async function sendSupportTicketWhatsAppAlert(options = {}) {
  return tenantContext.bypass(() => sendSupportTicketWhatsAppAlertUnscoped(options));
}

async function sendSupportTicketWhatsAppAlertUnscoped({
  ticket = {},
  user = null,
  companyName = '',
  kind = 'new',
  messagePreview = '',
  deps = {},
} = {}) {
  const recipients = deps.recipients || (await resolveSupportAlertPhones(deps.env || process.env));
  if (!recipients.length) {
    return { sent: false, reason: 'no_recipients', results: [] };
  }

  const resolvedCompanyName = companyName || (await resolveCompanyName(ticket.companyId));
  const text = buildTicketAlertText({ ticket, user, companyName: resolvedCompanyName, kind, messagePreview });
  const send = deps.deliverText || deliverText;

  const results = [];
  for (const phone of recipients) {
    try {
      const result = await send({ phone, text, deps });
      results.push(result);
      if (result?.sent) {
        console.log(`✅ [SUPPORT-TICKET] WhatsApp alert sent to ${phone} via ${result.via || 'unknown'}`);
      } else {
        console.warn(
          `⚠️ [SUPPORT-TICKET] WhatsApp alert to ${phone} failed: ${result?.reason || result?.error || 'unknown'}`,
        );
      }
    } catch (error) {
      console.warn(`⚠️ [SUPPORT-TICKET] WhatsApp alert to ${phone} threw: ${error?.message || error}`);
      results.push({ phone, sent: false, error: String(error?.message || error) });
    }
  }

  return { sent: results.some((result) => result.sent), results, text };
}

module.exports = {
  SUPPORT_PHONES_ENV,
  SUPPORT_PHONES_SETTING,
  CENTRAL_SUPPORT_SETTING,
  normalizePhone,
  parsePhones,
  resolveSupportAlertPhones,
  buildTicketAlertText,
  sendSupportTicketWhatsAppAlert,
};
