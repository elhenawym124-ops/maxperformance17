/**
 * @module knowledgeAnswerCapture
 * @description Captures a merchant's answer to a pending AI knowledge question
 * directly from WhatsApp / Telegram, then records it through the AI service so
 * the answer is embedded into the company knowledge base.
 *
 * Only configured answerers (company owners/managers or explicit recipients)
 * are captured, and only while a question is open — every other inbound message
 * keeps its existing flow untouched.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const { resolveAlertTargets } = require('./orderStatusAlertService');
const { getHandoverSettings, normalizePhone, buildQuestionCode } = require('./handoverSettingsService');
const aiServiceAdminClient = require('./aiServiceAdminClient');

const CODE_PATTERN = /KQ-[A-Z0-9]{4}/i;
const MAX_QUESTION_AGE_HOURS = 48;
const ANSWERER_CACHE_TTL_MS = 60 * 1000;
const answererCache = new Map();

function extractQuestionCode(text) {
  const match = String(text || '').match(CODE_PATTERN);
  return match ? match[0].toUpperCase() : '';
}

function normalizeChatId(value) {
  return String(value ?? '').trim();
}

async function listPendingQuestions(companyId, prisma, limit = 5) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT id, customer_question, conversation_id, channel, created_at
      FROM ai.knowledge_questions
      WHERE company_id = ${companyId} AND status = 'pending'
      ORDER BY created_at DESC
      LIMIT ${limit}`;
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] pending question lookup failed:', error.message);
    return [];
  }
}

function isFresh(createdAt) {
  if (!createdAt) return true;
  const ts = new Date(createdAt).getTime();
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts <= MAX_QUESTION_AGE_HOURS * 60 * 60 * 1000;
}

function pickQuestion(questions, text) {
  const code = extractQuestionCode(text);
  if (code) {
    return questions.find((q) => buildQuestionCode(q.id) === code) || null;
  }
  const fresh = questions.filter((q) => isFresh(q.created_at));
  return fresh.length === 1 ? fresh[0] : null;
}

async function isConfiguredAnswerer({ companyId, phone, telegramChatId, prisma }) {
  // Hot path: every inbound message asks this question, so the resolved target
  // lists are cached briefly instead of hitting the DB per message.
  const cached = answererCache.get(companyId);
  let targets;
  if (cached && cached.expiresAt > Date.now()) {
    targets = cached.targets;
  } else {
    const settings = await getHandoverSettings(companyId, prisma);
    targets = await resolveAlertTargets({
      companyId,
      settings: { recipients: settings.knowledge?.recipients },
      prisma,
    });
    answererCache.set(companyId, { targets, expiresAt: Date.now() + ANSWERER_CACHE_TTL_MS });
  }

  const normalizedPhone = normalizePhone(phone);
  if (normalizedPhone) {
    const phones = (targets.whatsAppRecipients || []).map((r) => normalizePhone(r.phone));
    if (phones.includes(normalizedPhone)) return true;
    const suffixMatch = phones.some(
      (p) => p && normalizedPhone && (p.endsWith(normalizedPhone) || normalizedPhone.endsWith(p))
    );
    if (suffixMatch) return true;
  }

  const chatId = normalizeChatId(telegramChatId);
  if (chatId && (targets.telegramChatIds || []).map(normalizeChatId).includes(chatId)) {
    return true;
  }

  return false;
}

function stripCode(text) {
  return String(text || '').replace(CODE_PATTERN, '').trim();
}

async function recordAnswer({ companyId, questionId, answer }) {
  try {
    return await aiServiceAdminClient.request(
      'POST',
      `/knowledge-questions/${encodeURIComponent(questionId)}/answer`,
      { answer },
      { 'X-Company-Id': companyId }
    );
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] answer recording failed:', error.message);
    return { ok: false, error: error.message };
  }
}

async function sendConfirmation({ companyId, channel, phone, telegramChatId, text, prisma }) {
  try {
    if (channel === 'TELEGRAM') {
      const TelegramBotService = require('./TelegramBotService');
      await TelegramBotService.sendDirectMessage({
        companyId,
        chatId: normalizeChatId(telegramChatId),
        content: text,
      });
      return true;
    }
    const { resolveActiveWhatsAppSession } = require('./orderStatusAlertService');
    const session = await resolveActiveWhatsAppSession(companyId, prisma);
    if (!session?.id) return false;
    const WhatsAppMessageHandler = require('./whatsapp/WhatsAppMessageHandler');
    await WhatsAppMessageHandler.sendText(session.id, normalizePhone(phone) || String(phone || ''), text);
    return true;
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] confirmation failed:', error.message);
    return false;
  }
}

async function logCapture({ companyId, questionId, questionCode, channel, prisma }) {
  try {
    await prisma.activityLog.create({
      data: {
        companyId,
        category: 'AI',
        action: 'AI_KNOWLEDGE_ANSWER_CAPTURED',
        description: `تم تسجيل جواب سؤال معرفة من ${channel === 'TELEGRAM' ? 'تيليجرام' : 'واتساب'} (${questionCode})`,
        targetType: 'AI',
        targetId: questionId,
        metadata: JSON.stringify({ questionId, questionCode, channel }),
      },
    });
  } catch (_) {}
}

/**
 * @returns {Promise<{captured:boolean, questionId?:string, questionCode?:string, reason?:string}>}
 */
async function tryCaptureInboundAnswer({
  companyId,
  text,
  phone = null,
  telegramChatId = null,
  channel = 'WHATSAPP',
  prisma: prismaOverride = null,
}) {
  const body = String(text || '').trim();
  if (!companyId || body.length < 2) return { captured: false, reason: 'empty' };

  const prisma = prismaOverride || getSharedPrismaClient();

  try {
    const answerer = await isConfiguredAnswerer({ companyId, phone, telegramChatId, prisma });
    if (!answerer) return { captured: false, reason: 'not_answerer' };

    const pending = await listPendingQuestions(companyId, prisma);
    if (pending.length === 0) return { captured: false, reason: 'no_pending_question' };

    const question = pickQuestion(pending, body);
    if (!question) {
      const hasCode = Boolean(extractQuestionCode(body));
      const reply = hasCode
        ? 'الكود مش مطابق لسؤال مفتوح. راجع الكود المرسل في الرسالة الأصلية.'
        : `عندك ${pending.length} أسئلة مفتوحة — ابعت الرد مع كود السؤال (مثال ${buildQuestionCode(pending[0].id)}).`;
      await sendConfirmation({ companyId, channel, phone, telegramChatId, text: reply, prisma });
      return { captured: false, reason: 'ambiguous' };
    }

    const answer = stripCode(body);
    if (answer.length < 2) {
      await sendConfirmation({
        companyId,
        channel,
        phone,
        telegramChatId,
        text: 'الرد فاضي — اكتب الجواب نفسه بعد الكود.',
        prisma,
      });
      return { captured: false, reason: 'empty_answer' };
    }

    const result = await recordAnswer({ companyId, questionId: question.id, answer });
    const questionCode = buildQuestionCode(question.id);

    if (!result || result.ok === false) {
      await sendConfirmation({
        companyId,
        channel,
        phone,
        telegramChatId,
        text: `تعذر حفظ الجواب (${result?.error || 'خطأ مؤقت'}). جرّب تاني أو من لوحة التحكم.`,
        prisma,
      });
      return { captured: false, questionId: question.id, questionCode, reason: 'record_failed' };
    }

    await logCapture({ companyId, questionId: question.id, questionCode, channel, prisma });
    await sendConfirmation({
      companyId,
      channel,
      phone,
      telegramChatId,
      text: `تم الحفظ ✓ (${questionCode}) — الإيجنت هيعرف الإجابة من دلوقتي.`,
      prisma,
    });

    return { captured: true, questionId: question.id, questionCode };
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] capture failed:', error.message);
    return { captured: false, reason: 'error', error: error.message };
  }
}

module.exports = {
  CODE_PATTERN,
  extractQuestionCode,
  stripCode,
  isFresh,
  pickQuestion,
  isConfiguredAnswerer,
  tryCaptureInboundAnswer,
  clearAnswererCache: () => answererCache.clear(),
};
