/**
 * One way out for every reply to a Facebook comment: automatic, by staff, or in bulk.
 * A comment counts as answered only after Facebook accepted the reply; a refusal stays on the comment.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const graph = require('./graph');

const db = () => getSharedPrismaClient();

function announce(comment) {
  try {
    require('../socketService').getIO()?.to(`company_${comment.companyId}`).emit('facebook_comment', { postId: comment.postId, pageId: comment.pageId });
  } catch { /* nobody is watching */ }
}

/** Token and name of the comment's page; null when it is not connected, or belongs to another company by now. */
async function pageOf(comment) {
  const page = comment.pageId ? await require('../../utils/allFunctions').getPageToken(comment.pageId) : null;
  return page?.pageAccessToken && page.companyId === comment.companyId ? page : null;
}

async function customerOf(comment, facebookId = comment.senderId) {
  const where = { facebookId, companyId: comment.companyId };
  const known = await db().customer.findFirst({ where });
  if (known) return known;
  try {
    return await db().customer.create({
      data: {
        ...where,
        firstName: comment.senderName || 'عميل فيسبوك',
        lastName: '',
        leadSource: 'FACEBOOK',
        metadata: JSON.stringify({ source: 'facebook_comment', commentId: comment.commentId, postId: comment.postId }),
      },
    });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    return db().customer.findFirst({ where });
  }
}

const conversationOf = (customerId) => db().conversation.findFirst({
  where: { customerId, channel: 'FACEBOOK', status: { in: ['ACTIVE', 'RESOLVED'] } },
  orderBy: { updatedAt: 'desc' },
});

/** The private message was accepted: show it in the customer's chat. */
async function recordPrivateMessage(comment, text, sent, page, by) {
  const isAi = by === 'ai';
  require('../../utils/facebookMessageTracker').recordSystemSentFacebookMessage(sent.id, { isAi, source: 'comment_reply' });
  const customer = await customerOf(comment, sent.recipientId || comment.senderId);
  const now = new Date();
  let conversation = await conversationOf(customer.id);
  conversation = conversation
    ? await db().conversation.update({
      where: { id: conversation.id },
      data: { status: 'ACTIVE', lastMessageAt: now, lastMessageIsFromCustomer: false },
    })
    : await db().conversation.create({
      data: {
        customerId: customer.id,
        companyId: comment.companyId,
        channel: 'FACEBOOK',
        status: 'ACTIVE',
        lastMessageAt: now,
        lastMessageIsFromCustomer: false,
        metadata: JSON.stringify({ platform: 'facebook', source: 'comment_reply', pageId: comment.pageId, pageName: page.pageName, postId: comment.postId }),
      },
    });
  await db().message.create({
    data: {
      conversationId: conversation.id,
      content: text,
      type: 'TEXT',
      isFromCustomer: false,
      metadata: JSON.stringify({
        platform: 'facebook',
        source: 'comment_reply',
        isAIGenerated: isAi,
        commentId: comment.commentId,
        postId: comment.postId,
        facebookMessageId: sent.id,
        facebookSentAt: now.toISOString(),
      }),
    },
  });
}

/**
 * Somebody who wrote in Messenger after the comment is being served there: no second greeting. Facebook itself opens a chat
 * in the customer's name for every comment, with the comment as its first message; that arrives within two minutes.
 */
const FACEBOOK_OPENS_CHAT_MS = 2 * 60 * 1000;
const isTalkingToUs = ({ senderId, companyId, createdTime }) => db().customer.findFirst({
  where: { facebookId: senderId, companyId, conversations: { some: { messages: { some: { isFromCustomer: true, createdAt: { gt: new Date(new Date(createdTime).getTime() + FACEBOOK_OPENS_CHAT_MS) } } } } } },
  select: { id: true },
});

/**
 * @param {object} comment the saved row
 * @param {{ publicText?: string, privateText?: string, page: object, by: 'ai'|'fixed'|'staff' }} reply
 * @returns {Promise<{ ok: boolean, privateOk: boolean|null, error: string|null, retry: boolean, comment: object }>}
 */
async function deliverReply(comment, { publicText, privateText, page, by }) {
  const sentPublic = publicText ? await graph.replyPublicly(comment.commentId, publicText, page.pageAccessToken) : null;
  const wanted = privateText && sentPublic?.ok !== false && !(by !== 'staff' && publicText && await isTalkingToUs(comment));
  const sentPrivate = wanted
    ? await graph.replyPrivately(comment.commentId, privateText, comment.pageId, page.pageAccessToken)
    : null;
  const main = sentPublic || sentPrivate;
  const privateError = sentPublic?.ok && sentPrivate?.ok === false ? `الرسالة الخاصة ماوصلتش. ${sentPrivate.error}` : null;

  // Saved before the chat is touched: a fault there must not lead to a second public reply.
  const saved = await db().facebookComment.update({
    where: { id: comment.id },
    data: main.ok
      ? { response: publicText || privateText, respondedAt: new Date(), repliedBy: by, replyError: privateError }
      : { replyError: main.error },
  });
  if (sentPrivate?.ok) {
    await recordPrivateMessage(comment, privateText, sentPrivate, page, by)
      .catch((error) => console.error('❌ [COMMENT] private message sent but not saved in the chat:', error.message));
  }
  announce(comment);
  return {
    ok: main.ok,
    replyId: sentPublic?.id || null,
    messageId: sentPrivate?.id || null,
    privateOk: sentPrivate ? sentPrivate.ok : null,
    error: main.ok ? privateError : main.error,
    retry: Boolean(main.retry),
    comment: saved,
  };
}

module.exports = { deliverReply, pageOf, customerOf, conversationOf, announce };
