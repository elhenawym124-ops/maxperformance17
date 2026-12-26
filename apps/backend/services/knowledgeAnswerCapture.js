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
const { buildLink } = require('./handoverNotifier');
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

async function countPendingQuestions(companyId, prisma, fallback) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS count
      FROM ai.knowledge_questions
      WHERE company_id = ${companyId} AND status = 'pending'`;
    return Number(rows?.[0]?.count) || fallback;
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] pending question count failed:', error.message);
    return fallback;
  }
}

/** Looks through every open question, not only the few shown in the list. */
async function findPendingByCode(companyId, code, prisma) {
  const suffix = String(code || '').replace(/^KQ-/i, '').toUpperCase();
  if (suffix.length !== 4) return null;
  const rows = await prisma.$queryRaw`
    SELECT id, customer_question, conversation_id, channel, created_at
    FROM ai.knowledge_questions
    WHERE company_id = ${companyId} AND status = 'pending'
      AND UPPER(RIGHT(id::text, 4)) = ${suffix}
    ORDER BY created_at DESC
    LIMIT 1`;
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

function normalizeArabic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const GREETING_PATTERN = /^(صباح (الخير|النور)|مساء (الخير|النور)|(السلام|سلام) عليكم( ورحمه الله)?( وبركاته)?|سلام|اهلا( وسهلا| بيك)?|هاي|الو|hi|hello)$/;

function isGreeting(text) {
  return GREETING_PATTERN.test(normalizeArabic(text));
}

/** "ايه الاسئلة؟" — but not "عندي أسئلة", where the sender is the one asking. */
function asksForQuestions(text) {
  const value = normalizeArabic(text);
  if (value.split(' ').length > 6 || /(^| )(عندي|عندنا|معايا|معانا)( |$)/.test(value)) return false;
  return /(^| )((ال|لل|بال)?اسئله|السؤال)( |$)/.test(value);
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
  return String(text || '').replace(CODE_PATTERN, '').replace(/^[\s:\-–—•*]+/, '').trim();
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

async function sendConfirmation({ companyId, channel, phone, telegramChatId, sessionId = null, text, prisma }) {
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
    // Reply from the number they wrote to, not the company's default one.
    const session = sessionId ? { id: sessionId } : await resolveActiveWhatsAppSession(companyId, prisma);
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

/** One line per question, so the answerer sees what is being asked. */
function buildQuestionsList(questions, total) {
  const shown = questions.map((q) => {
    const text = String(q.customer_question || '').replace(/\s+/g, ' ').trim();
    return `${buildQuestionCode(q.id)}: ${text.length > 160 ? `${text.slice(0, 160)}…` : text}`;
  });
  const hidden = total > questions.length;
  return [
    `أسئلة الإيجنت المفتوحة: ${total}${hidden ? ` (دي آخر ${questions.length})` : ''}`,
    ...shown,
    'اكتب كل جواب في سطر يبدأ بكود السؤال.',
    ...(hidden ? [`باقي الأسئلة: ${buildLink('/admin/ai-knowledge-questions')}`] : []),
  ].join('\n\n');
}

/**
 * Splits a message into coded answers. One code may sit anywhere in the text;
 * several codes must each start a line, otherwise an answer could be stored
 * under the wrong question.
 * @returns {Array<{code:string, answer:string}>|null} null = several codes, unclear layout
 */
function splitCodedAnswers(text) {
  const body = String(text || '');
  const matches = [...body.matchAll(new RegExp(CODE_PATTERN.source, 'gi'))];
  if (matches.length === 0) return [];
  if (matches.length === 1) {
    return [{ code: matches[0][0].toUpperCase(), answer: stripCode(body) }];
  }
  const eachStartsALine = matches.every((m) => {
    const lineStart = body.lastIndexOf('\n', m.index - 1) + 1;
    return /^[\s\-•*]*$/.test(body.slice(m.index === 0 ? 0 : lineStart, m.index));
  });
  if (!eachStartsALine) return null;
  return matches.map((m, i) => ({
    code: m[0].toUpperCase(),
    answer: stripCode(body.slice(m.index, matches[i + 1]?.index)),
  }));
}

/** The question a WhatsApp swipe-reply points at, when the quoted text names exactly one. */
async function resolveQuotedCode(quotedMessageId, prisma) {
  if (!quotedMessageId || !prisma.whatsAppMessage?.findUnique) return '';
  const quoted = await prisma.whatsAppMessage.findUnique({
    where: { messageId: quotedMessageId },
    select: { content: true, fromMe: true },
  });
  if (!quoted?.fromMe) return '';
  const codes = new Set((String(quoted.content || '').match(new RegExp(CODE_PATTERN.source, 'gi')) || [])
    .map((c) => c.toUpperCase()));
  return codes.size === 1 ? [...codes][0] : '';
}

/**
 * `handled` means the sender already got a reply (or the answer was stored), so
 * the caller must not let the AI reply to the same message.
 *
 * @returns {Promise<{captured:boolean, handled:boolean, questionId?:string, questionCode?:string, reason?:string}>}
 */
async function tryCaptureInboundAnswer({
  companyId,
  text,
  phone = null,
  telegramChatId = null,
  channel = 'WHATSAPP',
  sessionId = null,
  quotedMessageId = null,
  heardFromVoice = false,
  prisma: prismaOverride = null,
}) {
  const body = String(text || '').trim();
  if (!companyId || body.length < 2) return { captured: false, handled: false, reason: 'empty' };

  const prisma = prismaOverride || getSharedPrismaClient();
  const reply = (message) => sendConfirmation({
    companyId, channel, phone, telegramChatId, sessionId, text: message, prisma,
  });
  let first = null;

  try {
    const answerer = await isConfiguredAnswerer({ companyId, phone, telegramChatId, prisma });
    if (!answerer) return { captured: false, handled: false, reason: 'not_answerer' };

    let answers = splitCodedAnswers(body);
    if (answers === null) {
      const handled = await reply('اكتب كل جواب في سطر يبدأ بكود السؤال، عشان كل جواب يتسجل على سؤاله.');
      return { captured: false, handled, reason: 'unclear_codes' };
    }
    if (answers.length === 0) {
      const quotedCode = await resolveQuotedCode(quotedMessageId, prisma);
      if (quotedCode) answers = [{ code: quotedCode, answer: body }];
    }

    if (answers.length === 0) {
      const pending = await listPendingQuestions(companyId, prisma);
      if (pending.length === 0) return { captured: false, handled: false, reason: 'no_pending_question' };

      if (isGreeting(body) || asksForQuestions(body)) {
        const total = await countPendingQuestions(companyId, prisma, pending.length);
        const handled = await reply(buildQuestionsList(pending, total));
        return { captured: false, handled, reason: 'listed' };
      }

      const only = /[?؟]\s*$/.test(body) ? null : pickQuestion(pending, body);
      if (!only) return { captured: false, handled: false, reason: 'not_an_answer' };
      answers = [{ code: buildQuestionCode(only.id), answer: body, question: only }];
    }

    const lines = [];
    for (const { code, answer, question: known } of answers) {
      const question = known || (await findPendingByCode(companyId, code, prisma));
      if (!question) {
        lines.push(`${code}: الكود مش مطابق لسؤال مفتوح، راجع الكود المرسل في الرسالة الأصلية.`);
        continue;
      }
      if (answer.length < 2) {
        lines.push(`${code}: الرد فاضي — اكتب الجواب نفسه بعد الكود.`);
        continue;
      }
      const result = await recordAnswer({ companyId, questionId: question.id, answer });
      if (!result || result.ok === false) {
        lines.push(`${code}: تعذر حفظ الجواب (${result?.error || 'خطأ مؤقت'}). جرّب تاني أو من لوحة التحكم.`);
        continue;
      }
      first = first || { questionId: question.id, questionCode: code };
      await logCapture({ companyId, questionId: question.id, questionCode: code, channel, prisma });
      lines.push(`تم الحفظ ✓ (${code}) ${String(question.customer_question || '').replace(/\s+/g, ' ').trim().slice(0, 120)}`);
      // A transcript can mishear a price, so show exactly what was stored.
      if (heardFromVoice) lines.push(`اتسجل من الفويس: «${answer}»`);
    }

    const replied = await reply(lines.join('\n\n'));
    return first
      ? { captured: true, handled: true, ...first }
      : { captured: false, handled: replied, reason: 'not_recorded' };
  } catch (error) {
    console.warn('[HANDOVER-CAPTURE] capture failed:', error.message);
    return { captured: Boolean(first), handled: Boolean(first), ...(first || {}), reason: 'error', error: error.message };
  }
}

module.exports = {
  CODE_PATTERN,
  extractQuestionCode,
  stripCode,
  isFresh,
  pickQuestion,
  isGreeting,
  asksForQuestions,
  splitCodedAnswers,
  buildQuestionsList,
  isConfiguredAnswerer,
  tryCaptureInboundAnswer,
  clearAnswererCache: () => answererCache.clear(),
};
