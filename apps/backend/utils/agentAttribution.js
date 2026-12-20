/**
 * Verified AI Agent Attribution Helper.
 *
 * Ensures AI agent names (e.g. "ياسمين") are ONLY attached to actions and
 * carrier/return records when the request actually authenticated as the
 * platform AI service or AI Bridge user — never for human staff actions.
 */

function isAiBridgeOrServiceRequest(req) {
  const user = req && req.user;
  if (!user) return false;
  if (user.service === true || user.role === 'AI_SERVICE') return true;
  const email = String(user.email || '').trim().toLowerCase();
  return email.endsWith('@ai-bridge.internal.maxp');
}

function decodeBase64Utf8(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    return Buffer.from(value.trim(), 'base64').toString('utf8').trim();
  } catch {
    return '';
  }
}

function extractVerifiedAgentIdentity(req) {
  if (!isAiBridgeOrServiceRequest(req)) {
    return { isAiAgent: false, agentId: null, agentName: null };
  }

  const headers = (req && req.headers) || {};
  const body = (req && req.body) || {};
  const agentId =
    String(headers['x-agent-id'] || body.agentId || '')
      .trim()
      .slice(0, 80) || null;
  const decodedName = decodeBase64Utf8(headers['x-agent-name-b64']);
  const rawName = String(decodedName || headers['x-agent-name'] || body.agentName || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 80);

  return {
    isAiAgent: true,
    agentId,
    agentName: rawName || null,
  };
}

function appendAgentSignature(message, agentName) {
  const text = String(message || '').trim();
  const name = String(agentName || '').trim();
  if (!text || !name) return text;
  const tail = text.slice(-120);
  if (
    tail.includes(`— ${name}`) ||
    tail.includes(`- ${name}`) ||
    tail.includes(`[${name}]`) ||
    tail.endsWith(name)
  ) {
    return text;
  }
  return `${text}\n— ${name}`;
}

module.exports = {
  isAiBridgeOrServiceRequest,
  extractVerifiedAgentIdentity,
  appendAgentSignature,
};
