/**
 * Automatic replies to Facebook comments: a fixed text or the company's agent.
 * The webhook answers at once; the minute job picks up what was delayed, refused for a while, or cut by a restart.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { parseVariations, pickVariation } = require('../../utils/commentReplyVariations');
const graph = require('./graph');
const { postOf } = require('./post');
const { deliverReply, pageOf, customerOf, conversationOf, announce } = require('./reply');

const MAX_ATTEMPTS = 3;
const DELAY_MS = 3 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
// Longer than the agent and Facebook together may take; an attempt younger than this is still running.
const RUNNING_MS = 3 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const db = () => getSharedPrismaClient();
const isAutomatic = (settings) => settings?.responseMethod === 'ai' || settings?.responseMethod === 'fixed';

/** The post's own choice wins, "manual" included; a post without one follows its page. */
async function replySettings({ postId, pageId, companyId }) {
  const [post, page] = await Promise.all([
    db().postResponseSettings.findUnique({
      where: { postId_companyId: { postId, companyId } },
      include: { product: { select: { id: true, name: true, price: true, description: true } } },
    }),
    pageId ? db().pageResponseSettings.findUnique({ where: { pageId_companyId: { pageId, companyId } } }) : null,
  ]);
  const chosen = post || page;
  return chosen && { ...chosen, delayReply: Boolean(page?.delayReply) };
}

/** People talking to each other under a post are left alone; so are comments with nothing to answer. */
async function isForUs(comment, settings) {
  if (settings.responseMethod === 'ai' && (!comment.senderId || !/[\p{L}\p{N}?؟]/u.test(comment.message))) return false;
  if (!comment.parentId) return true;
  const parent = await db().facebookComment.findUnique({ where: { commentId: comment.parentId }, select: { senderId: true } });
  // An unknown parent is the page's own reply, which is not kept as a row.
  return !parent || (Boolean(comment.senderId) && parent.senderId === comment.senderId);
}

/** Last guard before a text goes public: the customer's own phone or email never does, whatever the agent wrote. */
function holdsContact(text, { phone, phone2, email }) {
  const digits = text.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s()+-]/g, '');
  return [phone, phone2].some((number) => {
    const tail = String(number || '').replace(/\D/g, '').slice(-8);
    return tail.length === 8 && digits.includes(tail);
  }) || Boolean(email && text.toLowerCase().includes(String(email).toLowerCase()));
}

const SILENT = { agent_paused: 'الوكيل موقوف دلوقتي', no_agent_assigned: 'مفيش وكيل متعيّن على فيسبوك' };

async function writeWithAgent(comment, settings, page) {
  const { sendChatMessage } = require('../aiSdkClient');
  const { sanitizeAiReply } = require('../../utils/aiReplySanitizer');
  const { detectGenderFromName } = require('../../utils/genderDetector');
  const customer = await customerOf(comment);
  const [conversation, post] = await Promise.all([
    conversationOf(customer.id),
    postOf(comment, page.pageAccessToken),
  ]);
  const gender = detectGenderFromName(comment.senderName);
  let result;
  try {
    result = await sendChatMessage({
      companyId: comment.companyId,
      customerId: customer.id,
      threadId: conversation?.id || null,
      channel: 'FACEBOOK',
      channelAccountId: comment.pageId,
      message: comment.message,
      memoryContext: {
        customerName: comment.senderName,
        customerGender: gender.gender,
        genderInstruction: gender.instruction,
        ...(settings.product ? { referredProduct: settings.product } : {}),
        publicComment: { post: post?.message || null, instructions: settings.aiPrompt || null },
      },
    });
  } catch (error) {
    console.error('❌ [COMMENT] the agent did not answer:', error.message);
    return { error: 'الوكيل ماردش، هنحاول تاني', retry: true };
  }
  if (result?.status === 'escalated' || (result?.escalation && !result.reply)) {
    return { error: SILENT[result.escalation?.reason] || 'الوكيل سابه لموظف يرد', retry: false };
  }
  const text = sanitizeAiReply(result?.reply).cleanedText.trim();
  if (/^\W*NO_REPLY\W*$/i.test(text)) return { error: 'الوكيل شاف إنه مش محتاج رد', retry: false };
  if (!text) return { error: 'الوكيل ماكتبش رد', retry: true };
  // What is for the customer alone comes after this word; without it both get the same text.
  const [open, ...alone] = text.split(/PRIVATE\s*[:：]/i).map((part) => part.trim());
  const privateText = alone.join(' ').trim() || open;
  return { text: !open || holdsContact(open, customer) ? 'بعتنالك التفاصيل في رسالة خاصة' : open, privateText };
}

function pickFixed(settings) {
  const variations = parseVariations(settings.commentMessages);
  const text = pickVariation(variations, Math.floor(Math.random() * variations.length));
  return text ? { text, privateText: settings.fixedMessengerMessage || text } : { error: 'مفيش نص رد محفوظ', retry: false };
}

const giveUp = (comment, replyError = null) =>
  db().facebookComment.update({ where: { id: comment.id }, data: { replyAttempts: MAX_ATTEMPTS, replyError } });

/** @returns {Promise<{ ok: boolean }|null>} null when the comment is not ours to answer, or somebody already did */
async function answerComment(comment, settings, now = new Date()) {
  if (!(await isForUs(comment, settings))) {
    await giveUp(comment);
    return null;
  }
  // The attempt number is the claim: of two workers holding the same comment only one goes on. A worker that read it
  // after the other claimed it is told apart by the time; 0 and MAX_ATTEMPTS are never a running attempt.
  const resting = [0, MAX_ATTEMPTS].includes(comment.replyAttempts) ? {} : { updatedAt: { lte: new Date(now.getTime() - RUNNING_MS) } };
  const claim = await db().facebookComment.updateMany({
    where: { id: comment.id, respondedAt: null, isFiltered: false, replyAttempts: comment.replyAttempts, ...resting },
    data: { replyAttempts: { increment: 1 } },
  });
  if (!claim.count) return null;

  try {
    return await writeAndSend(comment, settings);
  } catch (error) {
    await db().facebookComment.update({ where: { id: comment.id }, data: { replyError: 'حصل عطل عندنا، هنحاول تاني' } });
    throw error;
  }
}

async function writeAndSend(comment, settings) {
  const page = await pageOf(comment);
  // Not for a comment that has just come in: nobody can have answered it yet.
  if (page && (comment.replyAttempts > 0 || Date.now() - new Date(comment.createdAt) > DELAY_MS)) {
    const sentBefore = await graph.findPageReply(comment.commentId, comment.pageId, page.pageAccessToken);
    if (sentBefore) {
      await db().facebookComment.update({
        where: { id: comment.id },
        data: { response: sentBefore, respondedAt: new Date(), repliedBy: 'facebook', replyError: null },
      });
      return { ok: true };
    }
  }
  const reply = !page
    ? { error: 'ربط الصفحة بفيسبوك انتهى، اربطها من جديد', retry: false }
    : settings.responseMethod === 'ai' ? await writeWithAgent(comment, settings, page) : pickFixed(settings);

  if (!reply.text) {
    await db().facebookComment.update({
      where: { id: comment.id },
      data: { replyError: reply.error, ...(reply.retry ? {} : { replyAttempts: MAX_ATTEMPTS }) },
    });
    announce(comment);
    return { ok: false };
  }

  // Staff may have answered, or hidden it, while the agent was writing.
  const now = await db().facebookComment.findUnique({ where: { id: comment.id }, select: { respondedAt: true, isFiltered: true } });
  if (!now || now.respondedAt || now.isFiltered) return null;

  const sent = await deliverReply(comment, { publicText: reply.text, privateText: reply.privateText, page, by: settings.responseMethod });
  if (!sent.ok && !sent.retry) await giveUp(comment, sent.error);
  return { ok: sent.ok };
}

async function answerNewComment(comment) {
  const settings = await replySettings(comment);
  if (!isAutomatic(settings) || settings.delayReply) return null;
  return answerComment(comment, settings);
}

/** A page or post that starts answering does so from now on; what already waits is left to staff or to "answer the waiting ones". */
const leaveWaitingToStaff = (where) =>
  db().facebookComment.updateMany({ where: { ...where, respondedAt: null }, data: { replyAttempts: MAX_ATTEMPTS } });

/** Minute job, for comments of the last day. */
async function answerWaitingComments({ limit = 10, now = new Date() } = {}) {
  const where = { responseMethod: { in: ['ai', 'fixed'] } };
  const [pages, posts] = await Promise.all([
    db().pageResponseSettings.findMany({ where, select: { pageId: true, companyId: true } }),
    db().postResponseSettings.findMany({ where, select: { postId: true, companyId: true } }),
  ]);
  const targets = [...pages, ...posts];
  if (!targets.length) return 0;

  const waiting = await db().facebookComment.findMany({
    where: {
      respondedAt: null,
      isFiltered: false,
      createdTime: { gte: new Date(now.getTime() - DAY_MS) },
      createdAt: { lte: new Date(now.getTime() - DELAY_MS) },
      replyAttempts: { lt: MAX_ATTEMPTS },
      AND: [{ OR: targets }, { OR: [{ replyAttempts: 0 }, { updatedAt: { lte: new Date(now.getTime() - RETRY_MS) } }] }],
    },
    orderBy: { createdTime: 'asc' },
    take: limit,
  });
  let answered = 0;
  for (const comment of waiting) {
    try {
      const settings = await replySettings(comment);
      if (!isAutomatic(settings)) await giveUp(comment);
      else if ((await answerComment(comment, settings, now))?.ok) answered += 1;
    } catch (error) {
      console.error(`❌ [COMMENT] ${comment.commentId} still waits:`, error.message);
    }
  }
  return answered;
}

/** "Answer the waiting ones" on a post: starts now, one after the other, and returns how many it will try. */
async function answerPost({ postId, companyId }) {
  const waiting = await db().facebookComment.findMany({
    where: { postId, companyId, respondedAt: null, isFiltered: false },
    orderBy: { createdTime: 'asc' },
  });
  const settings = await replySettings({ postId, companyId, pageId: waiting[0]?.pageId });
  if (waiting.length && !isAutomatic(settings)) return { queued: 0, automatic: false };
  const done = (async () => {
    for (const comment of waiting) {
      await answerComment(comment, settings).catch((error) => console.error(`❌ [COMMENT] ${comment.commentId}:`, error.message));
    }
  })();
  return { queued: waiting.length, automatic: true, done };
}

module.exports = { leaveWaitingToStaff, isAutomatic, answerNewComment, answerWaitingComments, answerPost, answerComment, replySettings, MAX_ATTEMPTS };
