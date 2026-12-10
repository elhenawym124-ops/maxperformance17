'use strict';

const { evaluateHumanPause } = require('../aiReplyPolicy');

/**
 * AI gate for a conversation.
 *
 * A human reply pauses the AI for the channel's configured window
 * (ai_settings.channelReplyPolicy → humanPauseMinutes). While paused:
 *  - pause still running                 -> blocked ("paused"), retryAt exposed
 *  - pause expired                       -> auto-resume, allowed
 *  - follow-up due (customer came back
 *    and the team stayed silent N mins)  -> auto-resume, allowed ("follow_up_due")
 *  - aiEnabled=false without a pause     -> blocked (deliberate manual disable)
 */
async function resolveAiGate({ prisma, conversation, conversationId, policy = null }) {
  if (!conversation) return { allowed: true };

  let meta = {};
  try {
    meta = typeof conversation.metadata === 'string'
      ? JSON.parse(conversation.metadata || '{}')
      : (conversation.metadata || {});
  } catch {
    meta = {};
  }

  const pause = evaluateHumanPause({ meta, policy });

  if (pause.blocked) {
    return {
      allowed: false,
      reason: 'paused',
      until: pause.pausedUntil,
      retryAt: pause.retryAt,
    };
  }

  if (pause.clearPause) {
    delete meta.aiPausedUntil;
    delete meta.aiPauseSource;
    try {
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { aiEnabled: true, metadata: JSON.stringify(meta) },
      });
      return { allowed: true, resumed: true, reason: pause.reason };
    } catch (err) {
      return { allowed: false, reason: 'disabled', error: err.message };
    }
  }

  if (conversation.aiEnabled === false) {
    return { allowed: false, reason: 'disabled' };
  }

  return { allowed: true };
}

module.exports = { resolveAiGate };
