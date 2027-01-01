/** The post a comment is written under. Ads are not among the page's synced posts, so theirs is asked from Facebook once and kept. */
const { getSharedPrismaClient } = require('../sharedDatabase');
const graph = require('./graph');

/** @returns {Promise<{ message: string|null, mediaUrl: string|null }|null>} null when Facebook does not show it to us */
async function postOf({ postId, pageId, companyId }, token) {
  const posts = getSharedPrismaClient().facebookPost;
  const known = await posts.findUnique({ where: { postId }, select: { companyId: true, message: true, mediaUrl: true } });
  if (known) return known.companyId === companyId ? known : null;
  const post = await graph.readPost(postId, token);
  if (!post) return null;
  const text = { message: post.message || null, mediaUrl: post.full_picture || null };
  await posts.create({
    data: { postId, pageId, companyId, ...text, permalink: post.permalink_url || null, postedAt: new Date(post.created_time || Date.now()) },
  }).catch((error) => { if (error.code !== 'P2002') console.error('❌ [COMMENT] post not kept:', error.message); });
  return text;
}

module.exports = { postOf };
