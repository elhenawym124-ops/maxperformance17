const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const aiSdkClient = require('../services/aiSdkClient');
const agentRealtimeBus = require('../services/agentRealtimeBus');

router.use(verifyToken.authenticateToken);

const FORBIDDEN_CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);
router.use((req, res, next) => {
  const role = String(req.user?.role || '').toUpperCase();
  if (role && FORBIDDEN_CONSUMER_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      error: 'FORBIDDEN_ROLE',
      message: 'غير مصرح لهذا الدور بالوصول إلى أسئلة معرفة الوكلاء',
    });
  }
  next();
});

/** Resolves the verified tenant company (supports X-Company-Id validated by verifyToken). */
function resolveCompanyId(req) {
  return req.user?.effectiveCompanyId || req.user?.companyId || req.companyId || null;
}

// GET /api/v1/ai/knowledge-questions - List questions (defaults status=pending)
router.get('/', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const status = req.query.status || 'pending';
    const result = await aiSdkClient.listKnowledgeQuestions({ companyId, status });
    const questions = Array.isArray(result.questions)
      ? result.questions.map((row) => ({ ...row, company_id: row.company_id || companyId }))
      : [];
    return res.json({ success: true, questions, count: result.count ?? questions.length });
  } catch (error) {
    console.error('[KnowledgeQuestions] Error listing:', error.message);
    res.status(502).json({ error: 'Failed to list knowledge questions', detail: error.message });
  }
});

// GET /api/v1/ai/knowledge-questions/count - Count pending questions
router.get('/count', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiSdkClient.countPendingKnowledgeQuestions({ companyId });
    return res.json({ success: true, count: result.count });
  } catch (error) {
    console.error('[KnowledgeQuestions] Error counting:', error.message);
    res.status(502).json({ error: 'Failed to count knowledge questions', detail: error.message });
  }
});

// POST /api/v1/ai/knowledge-questions/train - Train agent from free-form text
router.post('/train', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const { text, topic } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }
    const result = await aiSdkClient.trainKnowledge({
      companyId,
      text: text.trim(),
      topic: topic || null,
    });
    return res.json({ success: true, result });
  } catch (error) {
    console.error('[KnowledgeQuestions] Error training:', error.message);
    res.status(502).json({ error: 'Failed to train knowledge', detail: error.message });
  }
});

// POST /api/v1/ai/knowledge-questions/:id/reject - Dismiss a pending question (junk/unclear)
router.post('/:id/reject', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const result = await aiSdkClient.rejectKnowledgeQuestion({
      companyId,
      questionId: req.params.id,
    });
    agentRealtimeBus.publish(companyId, 'agent:knowledge_question_updated', { id: req.params.id, status: 'rejected' });
    return res.json({ success: true, question: result });
  } catch (error) {
    console.error('[KnowledgeQuestions] Error rejecting:', error.message);
    res.status(502).json({ error: 'Failed to reject knowledge question', detail: error.message });
  }
});

// POST /api/v1/ai/knowledge-questions/:id/answer - Answer a pending question
router.post('/:id/answer', async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const { answer } = req.body;
    if (!answer || !answer.trim()) {
      return res.status(400).json({ error: 'Answer is required' });
    }
    const result = await aiSdkClient.answerKnowledgeQuestion({
      companyId,
      questionId: req.params.id,
      answer: answer.trim(),
    });
    agentRealtimeBus.publish(companyId, 'agent:knowledge_question_updated', { id: req.params.id, status: 'answered' });
    return res.json({ success: true, question: result });
  } catch (error) {
    console.error('[KnowledgeQuestions] Error answering:', error.message);
    res.status(502).json({ error: 'Failed to answer knowledge question', detail: error.message });
  }
});

module.exports = router;
