/** A comment event from Facebook: new, edited, hidden or removed, by a customer or by the page itself. */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { decideCommentFilter } = require('./moderation');
const graph = require('./graph');
const { postOf } = require('./post');
const { announce } = require('./reply');
const { answerNewComment, MAX_ATTEMPTS } = require('./autoReply');

const db = () => getSharedPrismaClient();

async function applyFilter(comment, match, page) {
  const result = match.action === 'delete'
    ? await graph.remove(comment.commentId, page.pageAccessToken)
    : await graph.setHidden(comment.commentId, true, page.pageAccessToken);
  if (result.ok) return;
  await db().facebookComment.update({
    where: { id: comment.id },
    data: { isFiltered: false, replyAttempts: MAX_ATTEMPTS, replyError: `الكومنت لسه ظاهر. ${result.error}` },
  });
}

async function handleComment(event, pageId) {
  const { comment_id: commentId, post_id: postId, verb = 'add' } = event;
  if (!commentId || !postId || !pageId) return null;
  const page = await db().facebookPage.findUnique({ where: { pageId } });
  if (!page?.companyId) return null;
  const { companyId } = page;
  const message = event.message || '';
  const mine = { commentId, companyId };

  if (verb === 'remove' || verb === 'hide' || verb === 'unhide') {
    const data = verb === 'unhide' ? { isFiltered: false, filterReason: null } : { isFiltered: true, filterReason: verb === 'remove' ? 'removed' : 'hide' };
    // Keeps the reason of our own filter when Facebook reports back what we did.
    await db().facebookComment.updateMany({ where: { ...mine, isFiltered: verb === 'unhide' }, data });
    announce({ companyId, postId, pageId });
    return null;
  }

  const parentId = event.parent_id && event.parent_id !== postId ? event.parent_id : null;
  if (String(event.from?.id || '') === String(pageId)) {
    // Staff answered inside Facebook: the comment is no longer waiting.
    if (parentId && verb === 'add') {
      await db().facebookComment.updateMany({
        where: { commentId: parentId, companyId, respondedAt: null },
        data: { response: message || '(صورة)', respondedAt: new Date(), repliedBy: 'facebook', replyError: null },
      });
      announce({ companyId, postId, pageId });
    }
    return null;
  }

  const company = await db().aiSetting.findUnique({
    where: { companyId },
    select: { autoFilterEnabled: true, negativeKeywords: true, negativeCommentAction: true },
  });
  const match = decideCommentFilter(message, { page, company });
  const filter = match ? { isFiltered: true, filterReason: `${match.action}: ${match.keyword}` } : {};

  if (verb === 'edited') {
    const known = await db().facebookComment.findUnique({ where: { commentId } });
    if (known) {
      if (known.companyId !== companyId) return null;
      const comment = await db().facebookComment.update({ where: { id: known.id }, data: { message, ...filter } });
      if (match && !known.isFiltered) await applyFilter(comment, match, page);
      announce(comment);
      return comment;
    }
  }

  let comment;
  try {
    comment = await db().facebookComment.create({
      data: {
        ...mine,
        postId,
        pageId,
        parentId,
        senderId: String(event.from?.id || ''),
        senderName: event.from?.name || 'مستخدم فيسبوك',
        message,
        attachmentUrl: event.photo || event.video || null,
        createdTime: event.created_time ? new Date(event.created_time * 1000) : new Date(),
        ...filter,
      },
    });
  } catch (error) {
    if (error.code === 'P2002') return null; // Facebook sent it twice, or the other process has it
    throw error;
  }
  require('../../utils/allFunctions').trackPostVisit(postId, companyId).catch(() => {});
  announce(comment);
  if (match) {
    await applyFilter(comment, match, page);
    return comment;
  }
  // Also on a page staff answer by hand: the screen shows the post from here.
  await postOf(comment, page.pageAccessToken).catch((error) => console.error('❌ [COMMENT] post not kept:', error.message));
  await answerNewComment(comment);
  return comment;
}

module.exports = { handleComment };
