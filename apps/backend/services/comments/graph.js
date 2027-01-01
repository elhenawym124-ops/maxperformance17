/** Facebook calls for one comment. Every call answers { ok, id?, recipientId?, error?, retry? } and never throws. */
const axios = require('axios');
const { getMetaGraphApiVersion } = require('../../config/metaApi');

const TEMPORARY = new Set([1, 2, 4, 17, 32, 341, 368, 613]);

/** What staff read under the comment. */
function explain(error) {
  const fb = error?.response?.data?.error;
  if (!fb) return { error: 'فيسبوك ماردش، هنحاول تاني', retry: true };
  if (fb.code === 190) return { error: 'ربط الصفحة بفيسبوك انتهى، اربطها من جديد', retry: false };
  if (fb.code === 100 && fb.error_subcode === 33) return { error: 'الكومنت اتمسح من فيسبوك', retry: false, gone: true };
  if (fb.code === 10 || fb.code === 200) return { error: `فيسبوك رفض: الصفحة ينقصها صلاحية (${fb.message})`, retry: false };
  return { error: `فيسبوك رفض: ${fb.message || fb.code}`, retry: TEMPORARY.has(fb.code) };
}

async function call(method, path, token, body) {
  try {
    const { data } = await axios({
      method,
      url: `https://graph.facebook.com/${getMetaGraphApiVersion()}/${path}`,
      params: { access_token: token },
      data: body,
      timeout: 15000,
    });
    return { ok: true, id: data?.message_id || data?.id || null, recipientId: data?.recipient_id || null, body: data };
  } catch (error) {
    const reason = explain(error);
    console.error(`❌ [COMMENT] ${method} ${path} refused:`, error?.response?.data?.error?.message || error.message);
    return { ok: false, ...reason };
  }
}

const replyPublicly = (commentId, message, token) => call('post', `${commentId}/comments`, token, { message });

/** Opens the chat from the comment itself, so it also reaches people who never wrote to the page. Facebook allows one, within 7 days. */
const replyPrivately = (commentId, text, pageId, token) =>
  call('post', `${pageId}/messages`, token, { recipient: { comment_id: commentId }, message: { text }, messaging_type: 'RESPONSE' });

/** The page's own reply under a comment, or null: an attempt may have arrived although we never heard so, or staff answered inside Facebook. */
async function findPageReply(commentId, pageId, token) {
  const { body } = await call('get', `${commentId}/comments?fields=from,message&limit=50`, token);
  const reply = body?.data?.find(({ from }) => String(from?.id) === String(pageId));
  return reply ? reply.message || '(صورة)' : null;
}

const readPost = async (postId, token) => (await call('get', `${postId}?fields=message,full_picture,permalink_url,created_time`, token)).body || null;

const setHidden = (commentId, hidden, token) => call('post', commentId, token, { is_hidden: hidden });
const remove = (commentId, token) => call('delete', commentId, token);

module.exports = { readPost, findPageReply, replyPublicly, replyPrivately, setHidden, remove };
