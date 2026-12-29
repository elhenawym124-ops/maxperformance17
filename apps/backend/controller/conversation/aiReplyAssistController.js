'use strict';

/**
 * AI reply assist endpoints for the unified inbox.
 *
 * These are merchant-initiated: the AI composes a suggestion, the merchant
 * edits it, and the customer only sees what the merchant sends through the
 * normal send path. Only `/ai/send` and `/ai-catchup/run` (mode 'send') reach
 * a customer, and both go through the inbox outbound path.
 */

const aiReplyAssistService = require('../../services/aiReplyAssistService');

const STATUS_BY_REASON = {
  NOT_FOUND: 404,
  NO_COMPANY: 403,
};

function companyIdOf(req) {
  return req.user?.companyId || null;
}

/**
 * POST /api/v1/unified-inbox/conversations/:id/ai/draft
 * Body: { hint?: string }
 */
const generateDraft = async (req, res) => {
  try {
    const companyId = companyIdOf(req);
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

/**
 * POST /api/v1/unified-inbox/conversations/:id/ai/send
 * Body: { text?: string, hint?: string }
 *
 * One click: compose (unless the caller supplies the final text) and send.
 */
const generateAndSend = async (req, res) => {
  try {
    const companyId = companyIdOf(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID required' });
    }

    const suppliedText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const hint = typeof req.body?.hint === 'string' && req.body.hint.trim() ? req.body.hint.trim() : null;

    let text = suppliedText;
    let composed = null;

    if (!text) {
      composed = await aiReplyAssistService.composeReply({
        companyId,
        conversationId: req.params.id,
        hint,
      });
      if (!composed.ok) {
        const status = STATUS_BY_REASON[composed.reason] || 422;
        return res.status(status).json({ success: false, code: composed.reason, message: composed.message });
      }
      text = composed.text;
    }

    const sent = await aiReplyAssistService.sendAiReply({
      companyId,
      userId: req.user?.id || null,
      userName: req.user?.firstName || null,
      conversationId: req.params.id,
      text,
    });

    if (!sent.ok) {
      const status = STATUS_BY_REASON[sent.reason] || 422;
      return res.status(status).json({
        success: false,
        code: sent.reason,
        message: sent.message,
        windowExpiresAt: sent.windowExpiresAt || null,
      });
    }

    return res.json({
      success: true,
      data: {
        message: sent.message,
        text,
        warnings: sent.warnings || [],
        merged: composed?.merged || 0,
      },
    });
  } catch (error) {
    console.error('❌ [AI-SEND] failed:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/v1/unified-inbox/ai-catchup/candidates?windowHours=24
 */
const getCatchUpCandidates = async (req, res) => {
  try {
    const companyId = companyIdOf(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID required' });
    }

    const result = await aiReplyAssistService.listMissedThreads({
      companyId,
      windowHours: req.query?.windowHours,
      limit: req.query?.limit,
    });

    if (!result.ok) {
      return res.status(400).json({ success: false, code: result.reason, message: 'Invalid request' });
    }

    return res.json({
      success: true,
      data: {
        windowHours: result.windowHours,
        items: result.items,
        closedCount: result.closedCount,
      },
    });
  } catch (error) {
    console.error('❌ [AI-CATCHUP] candidates failed:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/v1/unified-inbox/ai-catchup/run
 * Body: { windowHours, ids?, mode: 'preview'|'send', max? }
 */
const startCatchUp = async (req, res) => {
  try {
    const companyId = companyIdOf(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID required' });
    }

    const mode = req.body?.mode === 'send' ? 'send' : 'preview';
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((id) => typeof id === 'string') : null;

    const result = await aiReplyAssistService.startCatchUp({
      companyId,
      userId: req.user?.id || null,
      userName: req.user?.firstName || null,
      windowHours: req.body?.windowHours,
      ids,
      mode,
      max: req.body?.max,
    });

    if (!result.ok) {
      const status = result.reason === 'ALREADY_RUNNING' ? 409 : 400;
      return res.status(status).json({ success: false, code: result.reason, runId: result.runId || null });
    }

    return res.json({ success: true, data: { runId: result.runId, total: result.total, mode: result.mode } });
  } catch (error) {
    console.error('❌ [AI-CATCHUP] run failed:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/v1/unified-inbox/ai-catchup/runs/:runId
 */
const getCatchUpRun = async (req, res) => {
  try {
    const companyId = companyIdOf(req);
    if (!companyId) {
      return res.status(403).json({ success: false, message: 'Company ID required' });
    }

    const result = await aiReplyAssistService.getCatchUpRun({ companyId, runId: req.params.runId });
    if (!result.ok) {
      return res.status(404).json({ success: false, code: result.reason });
    }

    return res.json({ success: true, data: result.run });
  } catch (error) {
    console.error('❌ [AI-CATCHUP] run lookup failed:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { generateDraft, generateAndSend, getCatchUpCandidates, startCatchUp, getCatchUpRun };
