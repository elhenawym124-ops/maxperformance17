'use strict';

/**
 * AI gate for a conversation.
 *
 * A human reply auto-pauses the AI for two hours (messagingController sets
 * aiEnabled=false + metadata.aiPausedUntil). Nothing ever re-enabled it, so once
 * a teammate answered, that customer stayed silent forever (live Swan case
 * 2026-12-05, conversation cmx55csq00aw9jurdfiab71gu: paused 2026-12-03, still
 * muted two days later).
 *
 * Rules:
 *  - pause still in the future  -> blocked ("paused")
 *  - pause expired              -> auto-resume, allowed
 *  - aiEnabled=false w/o pause  -> blocked (deliberate manual disable)
 */
async function resolveAiGate({ prisma, conversation, conversationId }) {
  if (!conversation) return { allowed: true };

  let meta = {};
  try {
    meta = typeof conversation.metadata === 'string'
      ? JSON.parse(conversation.metadata || '{}')
      : (conversation.metadata || {});
  } catch {
    meta = {};
  }

  const pausedUntil = meta?.aiPausedUntil ? new Date(meta.aiPausedUntil) : null;
  if (pausedUntil && !Number.isNaN(pausedUntil.getTime()) && pausedUntil > new Date()) {
    return { allowed: false, reason: 'paused', until: meta.aiPausedUntil };
  }

  if (conversation.aiEnabled === false) {
    if (!pausedUntil) return { allowed: false, reason: 'disabled' };
    try {
      delete meta.aiPausedUntil;
      delete meta.aiPauseSource;
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { aiEnabled: true, metadata: JSON.stringify(meta) },
      });
      return { allowed: true, resumed: true };
    } catch (err) {
      return { allowed: false, reason: 'disabled', error: err.message };
    }
  }

  return { allowed: true };
}

module.exports = { resolveAiGate };
