const { getSharedPrismaClient } = require('../services/sharedDatabase');
// const prisma = getSharedPrismaClient(); // ❌ Removed to prevent early loading issues

const { deliverReply } = require('../services/comments/reply');
const { answerPost } = require('../services/comments/autoReply');
const graph = require('../services/comments/graph');
const { parseVariations } = require('../utils/commentReplyVariations');

// Get all Facebook comments with filtering and pagination
const getFacebookComments = async (req, res) => {
  try {
    // الحصول على companyId من المستخدم المصادق عليه
    const user = req.user;

    if (!user || !user.companyId) {
      return res.status(401).json({
        success: false,
        error: 'مستخدم غير صالح'
      });
    }

    const companyId = user.companyId;

    // Get query parameters for filtering and pagination
    const {
      page = 1,
      limit = 20,
      search = '',
      startDate,
      endDate,
      status = 'all'
    } = req.query;

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    // Build where clause
    let whereClause = {
      companyId: companyId
    };

    // Add search filter
    if (search) {
      whereClause.OR = [
        { message: { contains: search } },
        { senderName: { contains: search } },
        { postId: { contains: search } }
      ];
    }

    // Add date filters
    if (startDate || endDate) {
      whereClause.createdTime = {};
      if (startDate) {
        whereClause.createdTime.gte = new Date(startDate);
      }
      if (endDate) {
        whereClause.createdTime.lte = new Date(endDate);
      }
    }

    // Add status filter
    if (status === 'responded') {
      whereClause.NOT = { respondedAt: null };
    } else if (status === 'pending') {
      whereClause.respondedAt = null;
      whereClause.isFiltered = false;
    }

    // Get comments
    const comments = await getSharedPrismaClient().facebookComment.findMany({
      where: whereClause,
      skip: skip,
      take: take,
      orderBy: {
        createdTime: 'desc'
      },
      include: {
        company: {
          select: {
            name: true
          }
        }
      }
    });

    // Get total count for pagination
    const totalCount = await getSharedPrismaClient().facebookComment.count({
      where: whereClause
    });

    res.json({
      success: true,
      data: comments,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(totalCount / take),
        totalCount: totalCount,
        hasNext: skip + take < totalCount,
        hasPrevious: page > 1
      }
    });
  } catch (error) {
    console.error(' Error fetching Facebook comments:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// Get a specific Facebook comment by ID
const getFacebookCommentById = async (req, res) => {
  try {
    // الحصول على companyId من المستخدم المصادق عليه
    const user = req.user;

    if (!user || !user.companyId) {
      return res.status(401).json({
        success: false,
        error: 'مستخدم غير صالح'
      });
    }

    const companyId = user.companyId;
    const { id } = req.params;

    // Find comment with company isolation
    const comment = await getSharedPrismaClient().facebookComment.findFirst({
      where: {
        id: id,
        companyId: companyId
      },
      include: {
        company: {
          select: {
            name: true
          }
        }
      }
    });

    if (!comment) {
      return res.status(404).json({
        success: false,
        error: 'Comment not found'
      });
    }

    res.json({
      success: true,
      data: comment
    });
  } catch (error) {
    console.error(' Error fetching Facebook comment:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// Update a Facebook comment (mainly for response)
const updateFacebookComment = async (req, res) => {
  const { id } = req.params;
  const text = String(req.body.response || '').trim();
  if (text) return sendManualResponseToFacebook(req, res);
  const cleared = await getSharedPrismaClient().facebookComment.updateMany({
    where: { id, companyId: req.user?.companyId || '' },
    data: { response: null, respondedAt: null, repliedBy: null, replyError: null }
  });
  return cleared.count
    ? res.json({ success: true })
    : res.status(404).json({ success: false, error: 'الكومنت مش موجود' });
};

/** The comment and its page, or an answer already sent to the client. */
async function commentWithPage(req, res) {
  const comment = await getSharedPrismaClient().facebookComment.findFirst({
    where: { id: req.params.id, companyId: req.user?.companyId || '' }
  });
  if (!comment) {
    res.status(404).json({ success: false, error: 'الكومنت مش موجود' });
    return null;
  }
  const page = comment.pageId ? await require('../utils/allFunctions').getPageToken(comment.pageId) : null;
  if (!page?.pageAccessToken) {
    res.status(409).json({ success: false, error: 'ربط الصفحة بفيسبوك انتهى، اربطها من جديد' });
    return null;
  }
  return { comment, page };
}

/** `mode`: public (under the comment), private (in Messenger) or both. */
const sendManualResponseToFacebook = async (req, res) => {
  try {
    const text = String(req.body.response || '').trim();
    const mode = ['public', 'private', 'both'].includes(req.body.mode) ? req.body.mode : 'both';
    if (!text) return res.status(400).json({ success: false, error: 'اكتب الرد الأول' });
    const found = await commentWithPage(req, res);
    if (!found) return undefined;

    const sent = await deliverReply(found.comment, {
      publicText: mode === 'private' ? undefined : text,
      privateText: mode === 'public' ? undefined : text,
      page: found.page,
      by: 'staff'
    });
    if (!sent.ok) return res.status(502).json({ success: false, error: sent.error });
    return res.json({ success: true, data: sent.comment, privateOk: sent.privateOk, warning: sent.error });
  } catch (error) {
    console.error('❌ [COMMENT] manual reply failed:', error);
    return res.status(500).json({ success: false, error: 'الرد ماتبعتش، جرّب تاني' });
  }
};

const setCommentVisibility = async (req, res) => {
  try {
    const hidden = req.body.hidden === true;
    const found = await commentWithPage(req, res);
    if (!found) return undefined;
    const result = await graph.setHidden(found.comment.commentId, hidden, found.page.pageAccessToken);
    if (!result.ok) return res.status(502).json({ success: false, error: result.error });
    const data = await getSharedPrismaClient().facebookComment.update({
      where: { id: found.comment.id },
      data: { isFiltered: hidden, filterReason: hidden ? 'hide' : null }
    });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('❌ [COMMENT] hide failed:', error);
    return res.status(500).json({ success: false, error: 'الكومنت ما اتغيرش، جرّب تاني' });
  }
};

/** Leaves our list only once it is gone from Facebook. */
async function removeComment(comment) {
  const page = comment.pageId ? await require('../utils/allFunctions').getPageToken(comment.pageId) : null;
  if (!page?.pageAccessToken) return { ok: false, error: 'ربط الصفحة بفيسبوك انتهى، اربطها من جديد' };
  const result = comment.filterReason === 'removed' || comment.filterReason?.startsWith('delete:')
    ? { ok: true }
    : await graph.remove(comment.commentId, page.pageAccessToken);
  if (!result.ok && !result.gone) return result;
  await getSharedPrismaClient().facebookComment.deleteMany({ where: { id: comment.id, companyId: comment.companyId } });
  return { ok: true };
}

const deleteFacebookComment = async (req, res) => {
  try {
    const comment = await getSharedPrismaClient().facebookComment.findFirst({
      where: { id: req.params.id, companyId: req.user?.companyId || '' }
    });
    if (!comment) return res.status(404).json({ success: false, error: 'الكومنت مش موجود' });
    const result = await removeComment(comment);
    return result.ok ? res.json({ success: true }) : res.status(502).json({ success: false, error: result.error });
  } catch (error) {
    console.error('❌ [COMMENT] delete failed:', error);
    return res.status(500).json({ success: false, error: 'الكومنت ما اتمسحش، جرّب تاني' });
  }
};

const bulkDeleteFacebookComments = async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ success: false, error: 'اختار كومنتات الأول' });
    const comments = await getSharedPrismaClient().facebookComment.findMany({
      where: { id: { in: ids.map(String) }, companyId: req.user?.companyId || '' }
    });
    const deletedIds = [];
    let error = null;
    for (const comment of comments) {
      const result = await removeComment(comment);
      if (result.ok) deletedIds.push(comment.id);
      else error = result.error;
    }
    return res.status(deletedIds.length || !error ? 200 : 502).json({
      success: deletedIds.length > 0 || !error, deletedIds, deletedCount: deletedIds.length, failedCount: comments.length - deletedIds.length, error
    });
  } catch (error) {
    console.error('❌ [COMMENT] bulk delete failed:', error);
    return res.status(500).json({ success: false, error: 'الكومنتات ما اتمسحتش، جرّب تاني' });
  }
};

// Get comment statistics
const getCommentStats = async (req, res) => {
  try {
    // الحصول على companyId من المستخدم المصادق عليه
    const user = req.user;

    if (!user || !user.companyId) {
      return res.status(401).json({
        success: false,
        error: 'مستخدم غير صالح'
      });
    }

    const companyId = user.companyId;

    // Get total comments
    const totalComments = await getSharedPrismaClient().facebookComment.count({
      where: { companyId: companyId }
    });

    // Get responded comments
    const respondedComments = await getSharedPrismaClient().facebookComment.count({
      where: {
        companyId: companyId,
        NOT: { respondedAt: null }
      }
    });

    // Get pending comments
    const pendingComments = await getSharedPrismaClient().facebookComment.count({
      where: {
        companyId: companyId,
        respondedAt: null,
        isFiltered: false
      }
    });

    // Get recent comments (last 7 days)
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

    const recentComments = await getSharedPrismaClient().facebookComment.count({
      where: {
        companyId: companyId,
        createdTime: {
          gte: oneWeekAgo
        }
      }
    });

    res.json({
      success: true,
      data: {
        total: totalComments,
        responded: respondedComments,
        pending: pendingComments,
        recent: recentComments,
        responseRate: totalComments > 0 ? Math.round((respondedComments / totalComments) * 100) : 0
      }
    });
  } catch (error) {
    console.error(' Error fetching comment statistics:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// NEW: Get all Facebook posts (comments grouped by postId)
const getFacebookPosts = async (req, res) => {
  try {
    // الحصول على companyId من المستخدم المصادق عليه
    const user = req.user;

    if (!user || !user.companyId) {
      return res.status(401).json({
        success: false,
        error: 'مستخدم غير صالح'
      });
    }

    const companyId = user.companyId;

    // Get query parameters for filtering and pagination
    const {
      page = 1,
      limit = 20,
      search = '',
      startDate,
      endDate,
      status = 'all'
    } = req.query;

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    // First get distinct post IDs with comments
    const posts = await getSharedPrismaClient().facebookComment.groupBy({
      by: ['postId', 'pageId'],
      where: {
        companyId: companyId,
        postId: search ? { contains: search } : undefined,
        createdTime: {
          gte: startDate ? new Date(startDate) : undefined,
          lte: endDate ? new Date(endDate) : undefined
        }
      },
      orderBy: {
        _max: {
          createdTime: 'desc'
        }
      },
      take: take,
      skip: skip
    });

    // Get total count for pagination
    const totalPosts = await getSharedPrismaClient().facebookComment.groupBy({
      by: ['postId'],
      where: {
        companyId: companyId,
        postId: search ? { contains: search } : undefined,
        createdTime: {
          gte: startDate ? new Date(startDate) : undefined,
          lte: endDate ? new Date(endDate) : undefined
        }
      }
    });

    // Get detailed information for each post
    const postDetails = [];
    for (const post of posts) {
      const comments = await getSharedPrismaClient().facebookComment.findMany({
        where: {
          postId: post.postId,
          companyId: companyId
        },
        include: {
          company: {
            select: {
              name: true
            }
          }
        },
        orderBy: {
          createdTime: 'desc'
        }
      });

      // Calculate post statistics
      const totalComments = comments.length;
      const respondedComments = comments.filter(comment => comment.respondedAt !== null).length;
      const responseRate = totalComments > 0 ? Math.round((respondedComments / totalComments) * 100) : 0;

      // Get latest comment for preview
      const latestComment = comments.length > 0 ? comments[0] : null;

      postDetails.push({
        postId: post.postId,
        pageId: post.pageId,
        totalComments,
        respondedComments,
        pendingComments: comments.filter(c => !c.respondedAt && !c.isFiltered).length,
        responseRate,
        latestComment: latestComment ? {
          id: latestComment.id,
          message: latestComment.message,
          senderName: latestComment.senderName,
          createdTime: latestComment.createdTime
        } : null,
        firstCommentTime: comments.length > 0 ? comments[comments.length - 1].createdTime : null,
        lastCommentTime: comments.length > 0 ? comments[0].createdTime : null
      });
    }

    res.json({
      success: true,
      data: postDetails,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(totalPosts.length / take),
        totalCount: totalPosts.length,
        hasNext: skip + take < totalPosts.length,
        hasPrevious: page > 1
      }
    });
  } catch (error) {
    console.error(' Error fetching Facebook posts:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// NEW: Get comments for a specific post
const getCommentsByPostId = async (req, res) => {
  try {
    // الحصول على companyId من المستخدم المصادق عليه
    const user = req.user;

    if (!user || !user.companyId) {
      return res.status(401).json({
        success: false,
        error: 'مستخدم غير صالح'
      });
    }

    const companyId = user.companyId;
    const { postId } = req.params;

    // Get query parameters for filtering
    const { status = 'all' } = req.query;

    // Build where clause
    let whereClause = {
      postId: postId,
      companyId: companyId
    };

    // Add status filter
    if (status === 'responded') {
      whereClause.NOT = { respondedAt: null };
    } else if (status === 'pending') {
      whereClause.respondedAt = null;
      whereClause.isFiltered = false;
    }

    // Get comments for this post
    const comments = await getSharedPrismaClient().facebookComment.findMany({
      where: whereClause,
      orderBy: {
        createdTime: 'desc'
      },
      include: {
        company: {
          select: {
            name: true
          }
        }
      }
    });

    res.json({
      success: true,
      data: comments
    });
  } catch (error) {
    console.error(' Error fetching comments by post ID:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

// NEW: Set response method for a post
/** What the merchant chose, or { error }. Texts of the other methods stay saved, so switching back brings them back. */
function replyChoice({ responseMethod, commentMessages, fixedMessengerMessage, aiPrompt }) {
  if (!['fixed', 'manual', 'ai'].includes(responseMethod)) return { error: 'اختار طريقة الرد' };
  if (responseMethod === 'fixed') {
    const messages = parseVariations(commentMessages);
    if (!messages.length) return { error: 'اكتب رد واحد على الأقل' };
    return { data: { responseMethod, commentMessages: JSON.stringify(messages), fixedMessengerMessage: String(fixedMessengerMessage || '').trim() || null } };
  }
  return { data: { responseMethod, ...(responseMethod === 'ai' ? { aiPrompt: String(aiPrompt || '').trim() || null } : {}) } };
}

const setPostResponseMethod = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    const { postId } = req.params;
    if (req.body.responseMethod === 'page') {
      await getSharedPrismaClient().postResponseSettings.deleteMany({ where: { postId, companyId } });
      return res.json({ success: true, data: null });
    }
    const { data, error } = replyChoice(req.body);
    if (error) return res.status(400).json({ success: false, error });
    const saved = await getSharedPrismaClient().postResponseSettings.upsert({
      where: { postId_companyId: { postId, companyId } },
      update: data,
      create: { postId, companyId, ...data }
    });
    return res.json({ success: true, data: saved });
  } catch (error) {
    console.error('❌ Error setting post response method:', error);
    return res.status(500).json({ success: false, error: 'الإعدادات ماتحفظتش، جرّب تاني' });
  }
};

/** `data` is null while the post follows its page; `page` is what the page does. */
const getPostResponseMethod = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    const { postId } = req.params;
    const db = getSharedPrismaClient();
    const [data, post, comment] = await Promise.all([
      db.postResponseSettings.findUnique({ where: { postId_companyId: { postId, companyId } } }),
      db.facebookPost.findFirst({ where: { postId, companyId }, select: { pageId: true, message: true, mediaUrl: true, postedAt: true } }),
      db.facebookComment.findFirst({ where: { postId, companyId }, select: { pageId: true } })
    ]);
    const pageId = post?.pageId || comment?.pageId;
    const page = pageId ? await db.pageResponseSettings.findUnique({ where: { pageId_companyId: { pageId, companyId } } }) : null;
    return res.json({ success: true, data, page: { pageId, responseMethod: page?.responseMethod || 'manual' }, post });
  } catch (error) {
    console.error('❌ Error getting post response method:', error);
    return res.status(500).json({ success: false, error: 'الإعدادات ماظهرتش، جرّب تاني' });
  }
};

// NEW: Apply response method to all pending comments of a post
const applyPostResponseMethod = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    const { queued, automatic } = await answerPost({ postId: req.params.postId, companyId });
    if (!automatic) return res.status(400).json({ success: false, error: 'البوست وصفحته على الرد اليدوي. اختار نص ثابت أو الوكيل الأول' });
    return res.json({ success: true, data: { queued } });
  } catch (error) {
    console.error('❌ [COMMENT] answering the waiting comments failed:', error);
    return res.status(500).json({ success: false, error: 'الرد على الكومنتات ما بدأش، جرّب تاني' });
  }
};

// NEW: Set response method for a page
const setPageResponseMethod = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    const { pageId } = req.params;
    const db = getSharedPrismaClient();
    const owned = await db.facebookPage.findFirst({ where: { pageId, companyId }, select: { id: true } });
    if (!owned) return res.status(404).json({ success: false, error: 'الصفحة مش موجودة' });
    const { data, error } = replyChoice({ responseMethod: 'manual', ...req.body });
    if (error) return res.status(400).json({ success: false, error });
    if (typeof req.body.delayReply === 'boolean') data.delayReply = req.body.delayReply;
    const saved = await db.pageResponseSettings.upsert({
      where: { pageId_companyId: { pageId, companyId } },
      update: data,
      create: { pageId, companyId, ...data }
    });
    return res.json({ success: true, data: saved });
  } catch (error) {
    console.error('❌ Error setting page response method:', error);
    return res.status(500).json({ success: false, error: 'الإعدادات ماتحفظتش، جرّب تاني' });
  }
};

const getPageResponseMethod = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    const data = await getSharedPrismaClient().pageResponseSettings.findUnique({
      where: { pageId_companyId: { pageId: req.params.pageId, companyId } }
    });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('❌ Error getting page response method:', error);
    return res.status(500).json({ success: false, error: 'الإعدادات ماظهرتش، جرّب تاني' });
  }
};

// NEW: Get all Facebook pages with their posts grouped
const getFacebookPages = async (req, res) => {
  try {
    const user = req.user;
    if (!user || !user.companyId) {
      return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    }

    const companyId = user.companyId;

    // Get all connected/active pages for this company
    const connectedPages = await getSharedPrismaClient().facebookPage.findMany({
      where: {
        companyId: companyId,
        status: { in: ['connected', 'active'] }
      }
    });

    const db = getSharedPrismaClient();
    const mine = { companyId, pageId: { in: connectedPages.map((page) => page.pageId) } };
    const count = (where) => db.facebookComment.groupBy({ by: ['pageId'], where: { ...mine, ...where }, _count: { _all: true } });
    const [all, responded, pending, posts] = await Promise.all([
      count({}),
      count({ respondedAt: { not: null } }),
      count({ respondedAt: null, isFiltered: false }),
      db.facebookComment.groupBy({ by: ['pageId', 'postId'], where: mine })
    ]);
    const of = (rows, pageId) => rows.find((row) => row.pageId === pageId)?._count._all || 0;
    const pageDetails = connectedPages.map(({ pageId, pageName }) => ({
      pageId,
      pageName: pageName || 'Unknown Page',
      totalPosts: posts.filter((row) => row.pageId === pageId).length,
      totalComments: of(all, pageId),
      respondedComments: of(responded, pageId),
      pendingComments: of(pending, pageId),
      responseRate: of(all, pageId) ? Math.round((of(responded, pageId) / of(all, pageId)) * 100) : 0
    }));

    res.json({ success: true, data: pageDetails });
  } catch (error) {
    console.error('❌ Error fetching Facebook pages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// NEW: Get posts for a specific page
const getPostsByPageId = async (req, res) => {
  try {
    const user = req.user;
    if (!user || !user.companyId) {
      return res.status(401).json({ success: false, error: 'مستخدم غير صالح' });
    }

    const companyId = user.companyId;
    const { pageId } = req.params;

    const { page = 1, limit = 500, search = '' } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    // Get actual posts from facebook_posts table (only real posts, no pseudo-posts from comments)
    let postWhereClause = { companyId, pageId };
    if (search) {
      postWhereClause.message = { contains: search };
    }

    let localPosts = await getSharedPrismaClient().facebookPost.findMany({
      where: postWhereClause,
      select: { postId: true, message: true, mediaUrl: true, postedAt: true },
      orderBy: { postedAt: 'desc' },
      take,
      skip
    });

    if (localPosts.length === 0) {
      const commentGroups = await getSharedPrismaClient().facebookComment.groupBy({
        by: ['postId'],
        where: { companyId, pageId },
        _min: { createdTime: true },
        _count: { id: true },
      });

      if (commentGroups.length > 0) {
        localPosts = commentGroups.map(g => ({
          postId: g.postId,
          message: null,
          mediaUrl: null,
          postedAt: g._min.createdTime,
        }));
      } else {
        return res.json({ success: true, data: [] });
      }
    }

    const postIds = localPosts.map(p => p.postId);

    // Get ALL comments for all posts in ONE bulk query (no N+1 loop)
    const allComments = await getSharedPrismaClient().facebookComment.findMany({
      where: { postId: { in: postIds }, companyId },
      select: {
        id: true,
        postId: true,
        respondedAt: true,
        createdTime: true,
        message: true,
        senderName: true,
        senderId: true,
        response: true,
        isFiltered: true
      },
      orderBy: { createdTime: 'desc' }
    });

    const [ownChoices, pageChoice] = await Promise.all([
      getSharedPrismaClient().postResponseSettings.findMany({ where: { companyId, postId: { in: postIds } }, select: { postId: true, responseMethod: true } }),
      getSharedPrismaClient().pageResponseSettings.findUnique({ where: { pageId_companyId: { pageId, companyId } }, select: { responseMethod: true } })
    ]);
    const ownMethod = new Map(ownChoices.map((choice) => [choice.postId, choice.responseMethod]));
    const commentsByPost = new Map();
    for (const comment of allComments) {
      if (!commentsByPost.has(comment.postId)) {
        commentsByPost.set(comment.postId, []);
      }
      commentsByPost.get(comment.postId).push(comment);
    }

    // Build final response — no extra queries, no HTTP calls per post
    const postDetails = localPosts.map(post => {
      const comments = commentsByPost.get(post.postId) || [];
      const totalComments = comments.length;
      const respondedComments = comments.filter(c => c.respondedAt !== null).length;

      return {
        postId: post.postId,
        pageId,
        message: post.message,
        pictureUrl: post.mediaUrl,
        responseMethod: ownMethod.get(post.postId) || pageChoice?.responseMethod || 'manual',
        totalComments,
        respondedComments,
        pendingComments: comments.filter(c => !c.respondedAt && !c.isFiltered).length,
        responseRate: totalComments > 0 ? Math.round((respondedComments / totalComments) * 100) : 0,
        latestComment: comments[0] || null,
        firstCommentTime: comments.length > 0 ? comments[comments.length - 1].createdTime : null,
        lastCommentTime: comments.length > 0 ? comments[0].createdTime : null
      };
    });

    res.json({ success: true, data: postDetails });
  } catch (error) {
    console.error('\u274c Error fetching posts by page ID:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};


// NEW: Automated Filter Settings
async function getGlobalFilterSettings(req, res) {
  try {
    const user = req.user;
    if (!user || (!user.companyId && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    const companyId = user.companyId || req.query.companyId;

    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    let settings = await prisma.aiSetting.findUnique({
      where: { companyId }
    });

    if (!settings) {
      settings = await prisma.aiSetting.create({
        data: { companyId }
      });
    }

    res.json({
      success: true,
      data: {
        autoFilterEnabled: settings.autoFilterEnabled,
        negativeKeywords: settings.negativeKeywords,
        negativeCommentAction: settings.negativeCommentAction
      }
    });
  } catch (error) {
    console.error('❌ [FILTER-SETTINGS] Error fetching global settings:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

async function updateGlobalFilterSettings(req, res) {
  try {
    const user = req.user;
    if (!user || (!user.companyId && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    const companyId = user.companyId;

    const { autoFilterEnabled, negativeKeywords, negativeCommentAction } = req.body;

    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const updatedSettings = await prisma.aiSetting.upsert({
      where: { companyId },
      update: {
        autoFilterEnabled: autoFilterEnabled !== undefined ? autoFilterEnabled : undefined,
        negativeKeywords: negativeKeywords !== undefined ? negativeKeywords : undefined,
        negativeCommentAction: negativeCommentAction !== undefined ? negativeCommentAction : undefined
      },
      create: {
        companyId,
        autoFilterEnabled: autoFilterEnabled || false,
        negativeKeywords: negativeKeywords || '',
        negativeCommentAction: negativeCommentAction || 'hide'
      }
    });

    res.json({
      success: true,
      data: {
        autoFilterEnabled: updatedSettings.autoFilterEnabled,
        negativeKeywords: updatedSettings.negativeKeywords,
        negativeCommentAction: updatedSettings.negativeCommentAction
      }
    });
  } catch (error) {
    console.error('❌ [FILTER-SETTINGS] Error updating global settings:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

async function getPageFilterSettings(req, res) {
  try {
    const user = req.user;
    if (!user || (!user.companyId && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { pageId } = req.params;
    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const page = await prisma.facebookPage.findFirst({
      where: { pageId, companyId: user.companyId }
    });

    if (!page) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    res.json({
      success: true,
      data: {
        autoFilterEnabled: page.autoFilterEnabled,
        negativeKeywords: page.negativeKeywords,
        negativeCommentAction: page.negativeCommentAction
      }
    });
  } catch (error) {
    console.error('❌ [FILTER-SETTINGS] Error fetching page settings:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

async function updatePageFilterSettings(req, res) {
  try {
    const user = req.user;
    if (!user || (!user.companyId && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { pageId } = req.params;
    const { autoFilterEnabled, negativeKeywords, negativeCommentAction } = req.body;

    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const owned = await prisma.facebookPage.findFirst({
      where: { pageId, companyId: user.companyId },
      select: { id: true }
    });
    if (!owned) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }

    const page = await prisma.facebookPage.update({
      where: { id: owned.id },
      data: {
        autoFilterEnabled: autoFilterEnabled !== undefined ? autoFilterEnabled : undefined,
        negativeKeywords: negativeKeywords !== undefined ? negativeKeywords : undefined,
        negativeCommentAction: negativeCommentAction !== undefined ? negativeCommentAction : undefined
      }
    });

    res.json({
      success: true,
      data: {
        autoFilterEnabled: page.autoFilterEnabled,
        negativeKeywords: page.negativeKeywords,
        negativeCommentAction: page.negativeCommentAction
      }
    });
  } catch (error) {
    console.error('❌ [FILTER-SETTINGS] Error updating page settings:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

async function transferPageSettings(req, res) {
  try {
    const user = req.user;
    if (!user || (!user.companyId && user.role !== 'SUPER_ADMIN')) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { sourcePageId, targetPageIds } = req.body;

    if (!sourcePageId || !targetPageIds || !Array.isArray(targetPageIds)) {
      return res.status(400).json({ success: false, error: 'Invalid parameters' });
    }

    const { getSharedPrismaClient } = require('../services/sharedDatabase');
    const prisma = getSharedPrismaClient();

    const sourcePage = await prisma.facebookPage.findFirst({
      where: { pageId: sourcePageId, companyId: user.companyId }
    });

    if (!sourcePage) {
      return res.status(404).json({ success: false, error: 'Source page not found' });
    }

    const updateResult = await prisma.facebookPage.updateMany({
      where: {
        pageId: { in: targetPageIds },
        companyId: user.companyId // Ensure they belong to the same company
      },
      data: {
        autoFilterEnabled: sourcePage.autoFilterEnabled,
        negativeKeywords: sourcePage.negativeKeywords,
        negativeCommentAction: sourcePage.negativeCommentAction
      }
    });

    res.json({
      success: true,
      message: `Settings transferred to ${updateResult.count} pages`
    });
  } catch (error) {
    console.error('❌ [FILTER-SETTINGS] Error transferring settings:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

module.exports = {
  getFacebookComments,
  getFacebookCommentById,
  updateFacebookComment,
  sendManualResponseToFacebook,
  setCommentVisibility,
  deleteFacebookComment,
  bulkDeleteFacebookComments,
  getCommentStats,
  // NEW exports
  getFacebookPosts,
  getCommentsByPostId,
  setPostResponseMethod,
  getPostResponseMethod,
  applyPostResponseMethod,
  // Page-level exports
  setPageResponseMethod,
  getPageResponseMethod,
  getFacebookPages,
  getPostsByPageId,
  // Filter settings exports
  getGlobalFilterSettings,
  updateGlobalFilterSettings,
  getPageFilterSettings,
  updatePageFilterSettings,
  transferPageSettings
};
