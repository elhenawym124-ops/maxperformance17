/**
 * Unified realtime event bus for MaxP agents.
 * Fans out company-scoped events both to Socket.IO rooms (Web) and to live SSE subscribers (Desktop & Web).
 */
const { EventEmitter } = require('events');

const bus = new EventEmitter();
bus.setMaxListeners(500);

function emitToSocket(companyId, eventName, payload) {
  try {
    const socketService = require('./socketService');
    if (typeof socketService.emitToCompany === 'function') {
      socketService.emitToCompany(companyId, eventName, payload);
    }
  } catch (err) {
    console.warn(`[AgentRealtime] Socket emit skipped (${eventName}):`, err.message);
  }
}

/** Publishes an agent lifecycle event to every listener for `companyId`. */
function publish(companyId, type, data = {}) {
  if (!companyId || !type) return;
  const payload = {
    type,
    companyId: String(companyId),
    timestamp: new Date().toISOString(),
    ...data,
  };
  emitToSocket(String(companyId), type, payload);
  bus.emit(`company:${companyId}`, payload);
}

/** Subscribes an SSE response to one or more verified company IDs. Returns an unsubscribe fn. */
function subscribeCompanies(companyIds, onEvent) {
  const unique = [...new Set((companyIds || []).map(String).filter(Boolean))];
  for (const id of unique) {
    bus.on(`company:${id}`, onEvent);
  }
  return () => {
    for (const id of unique) {
      bus.off(`company:${id}`, onEvent);
    }
  };
}

module.exports = {
  publish,
  subscribeCompanies,
  emitApprovalCreated: (companyId, data) => publish(companyId, 'agent:approval_created', data),
  emitApprovalDecided: (companyId, data) => publish(companyId, 'agent:approval_decided', data),
  emitKnowledgeQuestionCreated: (companyId, data) => publish(companyId, 'agent:knowledge_question_created', data),
  emitScheduleRunFinished: (companyId, data) => publish(companyId, 'agent:schedule_run_finished', data),
  emitCompetitorDiffDetected: (companyId, data) => publish(companyId, 'agent:competitor_diff_detected', data),
  emitReportCreated: (companyId, data) => publish(companyId, 'agent:report_created', data),
  emitDesktopCommand: (companyId, data) => publish(companyId, 'agent:desktop_command', data),
};
