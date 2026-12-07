/**
 * @module silentEscalationService
 * @description Silent handoff when the AI cannot answer: the customer sees no
 * failure message — the conversation is flagged for the team instead.
 *
 * Every escalation now goes through escalationService.escalate(source='silent')
 * so the flag, dedupe, AI pause, notification and audit trail live in one place.
 * When there is no conversation to flag, the old best-effort log + realtime
 * alert is kept.
 */

const socketService = require('./socketService');
const { getSharedPrismaClient } = require('./sharedDatabase');

async function flagThreadForHumanTakeover({
  companyId,
  conversationId,
  customerPhone,
  customerId,
  reason,
  customerMessage,
  channel,
}) {
  if (conversationId) {
    try {
      const { escalate } = require('./escalationService');
      const result = await escalate({
        companyId,
        conversationId,
        reason: reason || 'ai_failed',
        source: 'silent',
        channel,
        customerMessage,
      });
      if (result && result.ok) return result;
    } catch (error) {
      console.error('[SILENT-ESCALATION] unified escalate failed:', error.message);
    }
  }

  try {
    const prisma = getSharedPrismaClient();
    const io = socketService.getIO();
    const timestamp = new Date();

    try {
      await prisma.activityLog.create({
        data: {
          companyId,
          category: 'AI',
          action: 'AI_SILENT_ESCALATION',
          description: `AI failed on ${channel}: ${reason}`,
          metadata: JSON.stringify({
            conversationId: conversationId || null,
            customerPhone: customerPhone || null,
            customerId: customerId || null,
            reason,
            customerMessage: customerMessage ? customerMessage.substring(0, 500) : null,
            channel,
            timestamp: timestamp.toISOString(),
          }),
        },
      });
    } catch (logErr) {
      console.error('[SILENT-ESCALATION] Failed to log activity:', logErr.message);
    }

    if (io) {
      io.to(`company_${companyId}`).emit('ai:escalation', {
        type: 'SILENT_ESCALATION',
        conversationId: conversationId || null,
        customerPhone: customerPhone || null,
        customerId: customerId || null,
        reason,
        channel,
        customerMessage: customerMessage ? customerMessage.substring(0, 200) : null,
        timestamp: timestamp.toISOString(),
        message: '⚠️ الذكاء الاصطناعي لم يتمكن من الرد — المحادثة تحتاج تدخل بشري',
      });
    }

    console.log(
      `🔴 [SILENT-ESCALATION] Thread flagged for human takeover | company=${companyId} | channel=${channel} | reason=${reason}`
    );
  } catch (error) {
    console.error('[SILENT-ESCALATION] Critical error in flagThreadForHumanTakeover:', error.message);
  }
}

module.exports = { flagThreadForHumanTakeover };
