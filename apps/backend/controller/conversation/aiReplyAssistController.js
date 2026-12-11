'use strict';

/**
 * AI reply assist endpoints for the unified inbox.
 *
 * These are merchant-initiated: the AI composes a suggestion, the merchant
 * edits it, and the customer only sees what the merchant sends through the
 * normal send path. Nothing here sends a message.
 */

const aiReplyAssistService = require('../../services/aiReplyAssistService');

const STATUS_BY_REASON = {
  NOT_FOUND: 404,
  NO_COMPANY: 403,
};

/**
 * POST /api/v1/unified-inbox/conversations/:id/ai/draft
 * Body: { hint?: string }
 */
const generateDraft = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID required' });
    }

    const hint = typeof req.body?.hint === 'string' && req.body.hint.trim()
      ? req.body.hint.trim()
      : null;

    const result = await aiReplyAssistService.composeReply({
      companyId,
      conversationId: req.params.id,
      hint,
    });

    if (!result.ok) {
      const status = STATUS_BY_REASON[result.reason] || 422;
      return res.status(status).json({
        success: false,
        code: result.reason,
        message: result.message,
      });
    }

    return res.json({
      success: true,
      data: {
        text: result.text,
        attachments: result.attachments || [],
        merged: result.merged || 0,
        channel: result.channel,
      },
    });
  } catch (error) {
    console.error('❌ [AI-DRAFT] failed:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { generateDraft };
