const express = require('express');
const router = express.Router();
const verifyToken = require("../utils/verifyToken");
const { agentManagersOnly } = require('../middleware/agentManagersOnly');
const {
  listAgents,
  getAgentProfile,
  getAgentActivity,
  runAgentConversationAudit,
  listAgentAuditFindings,
  updateAgentAuditFinding,
  listAgentChatSessions,
  listRecentAgentChats,
  searchAgentChats,
  sendAgentChatMessage,
  streamAgentChatMessage,
  stopAgentChatMessage,
  renameAgentChatSession,
  deleteAgentChatSession,
  submitAgentChatFeedback,
  transcribeDictation,
  reconcileAgentInstance,
  listModels,
  listSessions,
  getSession,
  createSession,
  updateSessionTitle,
  deleteSession,
  sendChatMessage,
  streamChatMessage,
  evaluateResponse,
  exportSession,
  listSandboxTools,
  saveAgentFiles,
  listRuns,
  getRun,
  resumeRun,
} = require('../controller/aiSandboxController');

router.use(verifyToken.authenticateToken);

router.get('/agents', listAgents);
router.get('/agents/:agentId/profile', getAgentProfile);
router.get('/agents/:agentId/activity', getAgentActivity);
router.post('/agents/:agentId/audit/run', runAgentConversationAudit);
router.get('/agents/:agentId/audit/findings', listAgentAuditFindings);
router.patch('/agents/:agentId/audit/findings/:findingId', updateAgentAuditFinding);
router.get('/agents/:agentId/chat/sessions', listAgentChatSessions);
router.get('/chat/recent', listRecentAgentChats);
router.get('/chat/search', searchAgentChats);
router.patch('/agents/:agentId/chat/sessions/:sessionId', renameAgentChatSession);
router.delete('/agents/:agentId/chat/sessions/:sessionId', deleteAgentChatSession);
router.post('/agents/:agentId/chat', sendAgentChatMessage);
router.post('/agents/:agentId/chat/stream', streamAgentChatMessage);
router.post('/agents/:agentId/chat/stop', stopAgentChatMessage);
router.post('/agents/:agentId/chat/feedback', submitAgentChatFeedback);
router.post('/transcribe', transcribeDictation);
router.post('/agents/:agentId/reconcile', agentManagersOnly, reconcileAgentInstance);
router.get('/models', listModels);
router.get('/tools', listSandboxTools);
router.put('/agents/:agentId/files', agentManagersOnly, saveAgentFiles);
router.get('/sessions', listSessions);
router.get('/sessions/:sessionId', getSession);
router.post('/sessions', createSession);
router.patch('/sessions/:sessionId', updateSessionTitle);
router.delete('/sessions/:sessionId', deleteSession);
router.post('/chat', sendChatMessage);
router.post('/chat/stream', streamChatMessage);
router.post('/evaluate', evaluateResponse);
router.get('/sessions/:sessionId/export', exportSession);

// Run state / HITL pause-resume routes
router.get('/runs', listRuns);
router.get('/runs/:runId', getRun);
router.post('/runs/:runId/resume', resumeRun);

module.exports = router;
