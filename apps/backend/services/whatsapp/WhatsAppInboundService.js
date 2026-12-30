/**
 * WhatsApp Inbound Service
 * Shared persistence + notification logic for inbound messages (all providers).
 */

const { getSharedPrismaClient, executeWithRetry } = require('../sharedDatabase');
const { resolveAiGate } = require('./aiGate');
const WhatsAppSyncService = require('./WhatsAppSyncService');
const { normalizeWhatsAppContactIdentity, getVerifiedSenderPhone } = require('./contactIdentity');
const socketService = require('../socketService');
const {
  emitToAudience,
  getConversationAudience
} = require('../whatsappRealtimeAudienceService');
const WhatsAppMessageHandler = require('./WhatsAppMessageHandler');
const WhatsAppReactionService = require('./WhatsAppReactionService');
const aiSdkClient = require('../aiSdkClient');
const { getEffectiveAiAutoReplySetting } = require('../aiSettingsResolver');
const assistantLink = require('../assistantWhatsAppLinkService');
const {
  claimInboundMessage,
  releaseInboundClaim,
  claimInboundAutoReply,
  filterUnclaimedAutoReplyEntries,
  logDuplicateSkipped
} = require('../inboundDeduplicationGuard');
const { isSessionInboundEnabled } = require('./sessionChannelPolicy');
const AiFollowUpService = require('./aiFollowUpService');

const getIO = () => socketService.getIO();

const MESSAGE_STATUS_RANK = {
  PENDING: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
  FAILED: 4
};

function shouldApplyMessageStatus(currentStatus, nextStatus) {
  if (nextStatus === 'FAILED') {
    return currentStatus !== 'DELIVERED' && currentStatus !== 'READ';
  }

  const currentRank = MESSAGE_STATUS_RANK[currentStatus] ?? 0;
  const nextRank = MESSAGE_STATUS_RANK[nextStatus] ?? 0;

  return nextRank >= currentRank;
}

async function upsertContact(sessionId, remoteJid, options = {}) {
  const { normalizedJid, phoneNumber } = normalizeWhatsAppContactIdentity(remoteJid);
  const isOutgoing = options.isOutgoing === true;
  const pushName = options.pushName || null;
  const customerId = options.customerId || null;

  const updatePayload = {
    pushName: pushName || undefined,
    lastMessageAt: new Date(),
    lastMessageIsFromMe: isOutgoing,
    lastCustomerMessageAt: isOutgoing ? undefined : new Date(),
    totalMessages: { increment: 1 },
    unreadCount: isOutgoing ? undefined : { increment: 1 },
    updatedAt: new Date()
  };
  if (customerId) {
    updatePayload.customer = { connect: { id: customerId } };
  }

  const createPayload = {
    jid: normalizedJid,
    phoneNumber,
    pushName,
    lastMessageAt: new Date(),
    lastMessageIsFromMe: isOutgoing,
    lastCustomerMessageAt: isOutgoing ? undefined : new Date(),
    totalMessages: 1,
    unreadCount: isOutgoing ? 0 : 1,
    isGroup: normalizedJid?.endsWith('@g.us') || false,
    whatsAppSession: {
      connect: { id: sessionId }
    },
    updatedAt: new Date()
  };
  if (customerId) {
    createPayload.customer = { connect: { id: customerId } };
  }

  return await getSharedPrismaClient().whatsAppContact.upsert({
    where: {
      sessionId_jid: {
        sessionId,
        jid: normalizedJid
      }
    },
    update: updatePayload,
    create: createPayload
  });
}

async function saveIncomingMessage(payload) {
  const {
    sessionId,
    companyId,
    remoteJid,
    messageId,
    messageType,
    content,
    mediaUrl,
    mediaType,
    mediaMimeType,
    mediaFileName,
    quotedMessageId,
    quotedContent,
    interactiveData,
    timestamp,
    metadata,
    pushName
  } = payload;

  const { normalizedJid } = normalizeWhatsAppContactIdentity(remoteJid);

  // 🤖 The customer replied → any pending AI follow-up for this phone is stale.
  // Fire-and-forget: never await, never let a failure touch the inbound path.
  if (companyId) {
    AiFollowUpService.cancelPendingForPhone(companyId, normalizedJid.split('@')[0], 'CUSTOMER_REPLIED')
      .catch((err) => console.warn('[AI-FOLLOWUP] cancel-on-reply failed:', err.message));
  }

  if (sessionId) {
    try {
      const sessionPolicyRecord = await getSharedPrismaClient().whatsAppSession.findUnique({
        where: { id: sessionId },
        select: { id: true, metadata: true }
      });
      if (sessionPolicyRecord && !isSessionInboundEnabled(sessionPolicyRecord)) {
        console.log(`🔇 [WA-INBOUND] Inbound disabled for session ${sessionId} — skipping incoming message ${messageId || 'unknown'}`);
        return { skipped: true, reason: 'session_inbound_disabled' };
      }
    } catch (policyErr) {
      console.warn('⚠️ [WA-INBOUND] Could not verify session inbound policy:', policyErr?.message);
    }
  }

  let inboundClaim = null;
  if (companyId && messageId) {
    const claimResult = await claimInboundMessage({
      companyId,
      channel: 'whatsapp',
      externalMessageId: messageId
    });
    if (claimResult.duplicate) {
      logDuplicateSkipped({
        channel: 'whatsapp',
        externalMessageId: messageId,
        companyId
      });
      return { duplicate: true };
    }
    inboundClaim = claimResult.claim;
  }

  let savedMessage;
  try {
    savedMessage = await getSharedPrismaClient().whatsAppMessage.upsert({
      where: { messageId },
      update: {
        messageType,
        content,
        mediaUrl,
        mediaType,
        mediaMimeType,
        mediaFileName,
        quotedMessageId,
        quotedContent,
        interactiveData: interactiveData ? JSON.stringify(interactiveData) : undefined,
        metadata: metadata ? JSON.stringify(metadata) : undefined,
        updatedAt: new Date()
      },
      create: {
        sessionId,
        remoteJid: normalizedJid,
        messageId,
        fromMe: false,
        messageType,
        content,
        mediaUrl,
        mediaType,
        mediaMimeType,
        mediaFileName,
        quotedMessageId,
        quotedContent,
        interactiveData: interactiveData ? JSON.stringify(interactiveData) : undefined,
        timestamp: timestamp ? new Date(timestamp) : new Date(),
        status: 'DELIVERED',
        metadata: metadata ? JSON.stringify(metadata) : undefined,
        updatedAt: new Date()
      }
    });
  } catch (upsertErr) {
    if (inboundClaim?.id) {
      await releaseInboundClaim(inboundClaim.id);
    }
    throw upsertErr;
  }

  // Handle incoming REACTION: apply to target message and notify clients
  if (messageType === 'REACTION' && quotedMessageId) {
    try {
      await WhatsAppReactionService.applyReactionToMessage({
        sessionId,
        companyId,
        remoteJid: normalizedJid,
        targetMessageId: quotedMessageId,
        reactorKey: pushName || normalizedJid || 'customer',
        emoji: content,
        fromMe: false
      });
    } catch (rxErr) {
      console.warn('⚠️ [WhatsAppInbound] Failed to attach reaction to target message:', rxErr.message);
    }
  }

  let syncedCustomer = null;
  let syncedConversation = null;
  let syncResult = null;
  const syncPayload = {
    messageId,
    type: messageType,
    content,
    mediaUrl,
    mediaType,
    mediaMimeType,
    mediaFileName,
    timestamp: timestamp ? new Date(timestamp) : new Date(),
    pushName,
    _inboundClaim: inboundClaim
  };
  try {
    syncResult = await WhatsAppSyncService.syncMessage(
      companyId,
      sessionId,
      normalizedJid,
      syncPayload,
      true
    );
    syncedCustomer = syncResult?.customer;
    syncedConversation = syncResult?.conversation;
  } catch (error) {
    console.error('❌ Failed to sync inbound message to CRM:', error.message);
  }

  if (syncResult?.wasCreated === false && !syncResult?.error) {
    if (!syncResult.duplicateLogged) {
      logDuplicateSkipped({
        channel: 'whatsapp',
        externalMessageId: messageId,
        companyId,
        conversationId: syncedConversation?.id || null
      });
    }
    return { duplicate: true };
  }
  if (syncResult?.error) {
    console.warn(`⚠️ [WhatsAppInbound] CRM sync returned error for ${messageId}: ${syncResult.reason || 'unknown'}`);
  }

  const contact = await upsertContact(sessionId, normalizedJid, {
    isOutgoing: false,
    pushName,
    customerId: syncedCustomer?.id
  });

  const io = getIO();
  const audience = await getConversationAudience({
    companyId,
    sessionId,
    conversationId: syncedConversation?.id || null,
    remoteJid: normalizedJid
  });

  emitToAudience(io, {
    companyId,
    userIds: audience.userIds,
    eventName: 'whatsapp:message:new',
    payload: {
      sessionId,
      message: {
        ...savedMessage,
        remoteJid: normalizedJid
      },
      raw: metadata || null
    }
  });

  // Track broadcast campaign replies
  const phone = normalizedJid.split('@')[0];
  if (phone) {
    const prisma = getSharedPrismaClient();
    prisma.broadcastRecipient.updateMany({
      where: {
        OR: [
          { customerPhone: phone },
          { customerPhone: `+${phone}` }
        ],
        repliedAt: null,
        sentAt: { not: null }
      },
      data: { repliedAt: new Date() }
    }).catch(() => {});
  }

  try {
    const settings = await executeWithRetry(async () => {
      return await getSharedPrismaClient().whatsAppSettings.findUnique({
        where: { companyId }
      });
    });

    const notificationsEnabled = settings?.browserNotifications !== false;
    const soundEnabled = settings?.notificationSound !== false;

    const contactName = contact?.name || contact?.pushName || normalizedJid.split('@')[0];
    const notificationContent = content
      ? (content.length > 50 ? content.substring(0, 50) + '...' : content)
      : `[${messageType}]`;

    if (notificationsEnabled) {
      try {
        const notifData = JSON.stringify({
          sessionId,
          messageId: savedMessage.id,
          remoteJid: normalizedJid,
          contactId: contact?.id,
          messageType
        });

        const notificationService = require('../notificationService');
        const targetUserId = audience.userIds && audience.userIds.length > 0 ? audience.userIds[0] : null;
        await notificationService.createNotification({
          companyId,
          userId: targetUserId,
          type: 'new_message',
          title: `رسالة جديدة من ${contactName}`,
          message: notificationContent,
          metadata: notifData,
          windowMinutes: 1,
        });
      } catch (e) {
        console.error('❌ Error creating notification:', e.message);
      }
    }

    emitToAudience(io, {
      companyId,
      userIds: audience.userIds,
      eventName: 'whatsapp:notification:new',
      payload: {
        sessionId,
        contactName,
        message: notificationContent,
        messageType,
        timestamp: savedMessage.timestamp,
        soundEnabled,
        notificationsEnabled
      }
    });
  } catch (error) {
    console.error('❌ Error sending WhatsApp notification:', error.message);
  }

  // ── Bot automation (no-AI rules: welcome / keyword / default) ──────────────
  let botHandled = false;
  if (content && messageType === 'TEXT' && syncedCustomer?.companyId) {
    try {
      const { isUnsubscribeText, isUnsubscribed, recordUnsubscribe, UNSUBSCRIBE_CONFIRMATION } = require('../botUnsubscribeService');
      const prisma = getSharedPrismaClient();

      const alreadyUnsubscribed = await isUnsubscribed(syncedCustomer.companyId, syncedCustomer.id, 'WHATSAPP');
      const isStop = isUnsubscribeText(content);
      if (isStop || alreadyUnsubscribed) {
        if (isStop) {
          await recordUnsubscribe(syncedCustomer.companyId, syncedCustomer.id, 'WHATSAPP', content.slice(0, 200));
          await WhatsAppMessageHandler.sendText(sessionId, normalizedJid, UNSUBSCRIBE_CONFIRMATION, {
            isAIResponse: false,
          });
          if (syncedConversation?.id) {
            prisma.message.create({
              data: {
                conversationId: syncedConversation.id,
                content: UNSUBSCRIBE_CONFIRMATION,
                type: 'TEXT',
                isFromCustomer: false,
                metadata: JSON.stringify({ platform: 'whatsapp', source: 'unsubscribe_reply' }),
              },
            }).catch(() => {});
          }
        }
        botHandled = true;
      }

      const { evaluateInboundBotReply } = require('../botRuleEngine');
      const firstContact = (await prisma.whatsAppMessage.count({
        where: { sessionId, remoteJid: normalizedJid }
      })) <= 1;

      const evaluation = await evaluateInboundBotReply({
        companyId: syncedCustomer.companyId,
        text: content,
        channel: 'WHATSAPP',
        customer: {
          firstName: syncedCustomer.firstName,
          lastName: syncedCustomer.lastName,
        },
        isFirstMessage: firstContact,
      });

      if (evaluation?.kind && (evaluation.replyText || evaluation.mediaUrl)) {
        const autoReplyClaim = await claimInboundAutoReply({
          companyId: syncedCustomer.companyId,
          channel: 'whatsapp',
          externalMessageId: messageId,
          conversationId: syncedConversation?.id,
          prisma,
        });
        if (autoReplyClaim.duplicate) {
          console.log(`⏭️ [INBOUND-DEDUPE] bot_reply_skipped channel=whatsapp externalMessageId=${messageId} companyId=${syncedCustomer.companyId} conversationId=${syncedConversation?.id || ''}`);
          botHandled = true;
        } else {
          try {
            const { buildWhatsAppButtons } = require('../botMessageSender');
            const waButtons = buildWhatsAppButtons(evaluation.buttons);
            if (evaluation.replyType === 'IMAGE' && evaluation.mediaUrl) {
              await WhatsAppMessageHandler.sendImage(sessionId, normalizedJid, evaluation.mediaUrl, evaluation.replyText || '', {
                isAIResponse: false,
              });
            } else if (waButtons.length > 0) {
              await WhatsAppMessageHandler.sendButtons(
                sessionId,
                normalizedJid,
                evaluation.replyText || '',
                waButtons,
                { isAIResponse: false }
              );
            } else {
              await WhatsAppMessageHandler.sendText(sessionId, normalizedJid, evaluation.replyText, {
                isAIResponse: false,
              });
            }
          } catch (botSendErr) {
            if (autoReplyClaim?.claim?.id) {
              await releaseInboundClaim(autoReplyClaim.claim.id, prisma);
            }
            throw botSendErr;
          }
          if (syncedConversation?.id) {
            prisma.message.create({
              data: {
                conversationId: syncedConversation.id,
                content: evaluation.replyText,
                type: 'TEXT',
                isFromCustomer: false,
                metadata: JSON.stringify({
                  platform: 'whatsapp',
                  source: evaluation.kind === 'smart_reply' ? 'smart_reply' : (evaluation.kind === 'rule' ? 'rule_reply' : (evaluation.kind === 'welcome' ? 'welcome_reply' : 'default_reply')),
                  ruleId: evaluation.ruleId || null,
                  templateName: evaluation.templateName || null,
                  matchedKeyword: evaluation.matchedKeyword || null,
                }),
              },
            }).catch((e) => console.error('[BOT-RULES] Failed to save bot reply:', e.message));
          }
          botHandled = true;
        }
      }

      if (!botHandled && syncedCustomer?.id) {
        const { onCustomerReply } = require('../botFlowRuntime');
        let flowAutoReplyChecked = false;
        let flowAutoReplyAllowed = true;
        const flowResult = await onCustomerReply({
          companyId: syncedCustomer.companyId,
          customerId: syncedCustomer.id,
          channel: 'WHATSAPP',
          text: content,
          sendStep: async (step) => {
            if (!flowAutoReplyChecked) {
              flowAutoReplyChecked = true;
              const flowClaim = await claimInboundAutoReply({
                companyId: syncedCustomer.companyId,
                channel: 'whatsapp',
                externalMessageId: messageId,
                conversationId: syncedConversation?.id,
                prisma,
              });
              if (flowClaim.duplicate) {
                flowAutoReplyAllowed = false;
                console.log(`⏭️ [INBOUND-DEDUPE] flow_reply_skipped channel=whatsapp externalMessageId=${messageId} companyId=${syncedCustomer.companyId} conversationId=${syncedConversation?.id || ''}`);
                return;
              }
            } else if (!flowAutoReplyAllowed) {
              return;
            }
            const { buildWhatsAppButtons } = require('../botMessageSender');
            const waButtons = buildWhatsAppButtons(step.buttons);
            if (waButtons.length > 0) {
              await WhatsAppMessageHandler.sendButtons(sessionId, normalizedJid, step.content, waButtons, {
                isAIResponse: false,
              });
            } else if (step.mediaUrl) {
              await WhatsAppMessageHandler.sendImage(sessionId, normalizedJid, step.mediaUrl, step.content, {
                isAIResponse: false,
              });
            } else {
              await WhatsAppMessageHandler.sendText(sessionId, normalizedJid, step.content, {
                isAIResponse: false,
              });
            }
            if (syncedConversation?.id) {
              prisma.message.create({
                data: {
                  conversationId: syncedConversation.id,
                  content: step.content,
                  type: 'TEXT',
                  isFromCustomer: false,
                  metadata: JSON.stringify({ platform: 'whatsapp', source: 'flow_step' }),
                },
              }).catch(() => {});
            }
          },
        });
        if (flowResult?.handled) {
          botHandled = true;
        }
      }
    } catch (e) {
      console.error('❌ [BOT-RULES] Error in WhatsApp bot automation:', e.message);
    }
  }

  // ── An owner proving this phone is theirs, for the assistant over all their companies ──
  if (messageType === 'TEXT' && syncedCustomer?.companyId && assistantLink.isLinkMessage(content)) {
    botHandled = true;
    try {
      const phone = await getVerifiedSenderPhone({ prisma: getSharedPrismaClient(), sessionId, remoteJid: normalizedJid });
      const linked = await assistantLink.confirm({ companyId: syncedCustomer.companyId, sessionId, phone, text: content });
      await WhatsAppMessageHandler.sendText(sessionId, normalizedJid, linked
        ? 'اتربطنا. اسألني هنا عن أي شركة من شركاتك، مثلًا: «مبيعات كل شركاتي النهاردة».'
        : 'الكود ده انتهى أو اتستخدم. اضغط زر الربط تاني من حسابك.', { isAIResponse: false });
    } catch (e) {
      console.error('❌ [ASSISTANT-LINK] Linking failed:', e.message);
    }
  }

  // ── AI auto-reply with debounce ────────────────────────────────────────────
  if (content && messageType === 'TEXT' && syncedCustomer?.companyId && !botHandled) {
    setImmediate(async () => {
      try {
        const { getSharedPrismaClient } = require('../sharedDatabase');
        const prisma = getSharedPrismaClient();
        const aiSetting = await getEffectiveAiAutoReplySetting(syncedCustomer.companyId, prisma);
        if (!aiSetting?.autoReplyEnabled) {
          console.log('🟡 [WA-DEBOUNCE] AI auto-reply disabled for company');
          return;
        }
        const { resolveChannelPolicy, isWithinWorkingHours } = require('../aiReplyPolicy');
        const channelPolicy = resolveChannelPolicy(aiSetting, 'WHATSAPP');
        try {
          if (!isWithinWorkingHours(channelPolicy)) { console.log('🟡 [WA-DEBOUNCE] Outside working hours'); return; }
        } catch(e) { /* continue if parsing fails */ }

        const { accumulateWA } = require('../facebookDebounceService');

        accumulateWA(syncedCustomer.companyId, sessionId, normalizedJid, {
          message: content,
          messageId,
          customerId: syncedCustomer.id,
          customerPhone: syncedCustomer?.phone || normalizedJid.split('@')[0],
          conversationId: syncedConversation?.id,
          companyId: syncedCustomer.companyId,
          sessionId,
          normalizedJid,
          quotedMessageId: quotedMessageId || metadata?.context?.id || null,
        }, async (entries, run) => {
          if (entries.length === 0) return;

          const first = entries[0];

          console.log(`🟢 [WA-DEBOUNCE] Processing ${entries.length} debounced message(s) as one request`);

          // ponytail: admin routing — match sender phone against company admin users
          const senderPhone = await getVerifiedSenderPhone({ prisma, sessionId: first.sessionId, remoteJid: first.normalizedJid });
          const askingUserId = await assistantLink
            .linkedOwner({ companyId: first.companyId, sessionId: first.sessionId, phone: senderPhone })
            .catch((e) => { console.warn('⚠️ [ASSISTANT-LINK] lookup failed:', e.message); return null; });
          const channel = askingUserId ? 'WHATSAPP_ADMIN' : await resolveWhatsAppAdminChannel({
            prisma,
            companyId: first.companyId,
            sessionId: first.sessionId,
            remoteJid: first.normalizedJid,
            logPrefix: '[WA-DEBOUNCE]',
          });

          // ── AI handover: a team member answering a pending knowledge question ──
          try {
            const { tryCaptureInboundAnswer } = require('../knowledgeAnswerCapture');
            const captureResult = await tryCaptureInboundAnswer({
              companyId: first.companyId,
              text: entries.map((e) => e.message).join('\n'),
              phone: senderPhone,
              channel: 'WHATSAPP',
              sessionId: first.sessionId,
              quotedMessageId: entries.find((e) => e.quotedMessageId)?.quotedMessageId || null,
            });
            // The sender already got a reply — a second one from the AI is noise.
            if (captureResult?.handled) {
              console.log(`✅ [WA-HANDOVER] handled (${captureResult.reason || captureResult.questionCode})`);
              return;
            }
          } catch (captureErr) {
            console.warn('⚠️ [WA-HANDOVER] answer capture failed:', captureErr.message);
          }

          if (first.conversationId) {
            const conversation = await prisma.conversation.findUnique({
              where: { id: first.conversationId },
              select: { aiEnabled: true, metadata: true }
            });
            const gate = await resolveAiGate({ prisma, conversation, conversationId: first.conversationId, policy: channelPolicy });
            if (!gate.allowed) {
              if (gate.reason === 'paused') {
                console.log(`🟡 [WA-DEBOUNCE] AI agent is paused until ${gate.until} due to human handover on conversation ${first.conversationId}`);
              } else {
                console.log(`🟡 [WA-DEBOUNCE] AI auto-reply disabled for conversation ${first.conversationId}`);
              }
              return;
            }
            if (gate.resumed) {
              console.log(`🟢 [WA-DEBOUNCE] AI resumed after handover pause expired on conversation ${first.conversationId}`);
            }
          }

          // 🛡️ Unified WhatsApp AI Reply Policy (Ignore list, working hours, stop keywords, categories, group policy, Shadow mode)
          const {
            evaluateInboundAiReply,
            recordConversationAiDecision,
          } = require('./WhatsAppAiReplyPolicyService');
          const combinedMessagePreview = entries.map(e => e.message).join('\n---\n');
          const policyResult = await evaluateInboundAiReply({
            companyId: first.companyId,
            sessionId: first.sessionId,
            conversationId: first.conversationId,
            senderPhone: first.customerPhone || first.normalizedJid,
            remoteJid: first.normalizedJid,
            messageText: combinedMessagePreview,
            isGroup: String(first.normalizedJid || '').endsWith('@g.us'),
            channel,
            prisma,
          });
          if (!policyResult.allow) {
            console.log(`🛡️ [WA-DEBOUNCE] Blocked by AI Reply Policy (${policyResult.reasonCode}): ${policyResult.reasonLabelAr}`);
            if (policyResult.action === 'ESCALATE_HUMAN' && first.conversationId) {
              try {
                const { flagThreadForHumanTakeover } = require('../silentEscalationService');
                await flagThreadForHumanTakeover({
                  companyId: first.companyId,
                  conversationId: first.conversationId,
                  customerPhone: first.normalizedJid,
                  customerId: first.customerId,
                  reason: `stop_keyword:${policyResult.matchedKeyword || 'rule'}`,
                  customerMessage: combinedMessagePreview,
                  channel: 'WHATSAPP',
                });
              } catch (escErr) {
                console.warn('[WA-DEBOUNCE] Stop-keyword escalation failed:', escErr.message);
              }
            }
            return;
          }

          // Session-level routing: check if this WhatsApp session has a dedicated agent or disabled auto-reply
          const sessionRouting = await resolveWhatsAppSessionRouting({
            prisma,
            sessionId: first.sessionId,
            logPrefix: '[WA-DEBOUNCE]',
          });
          if (sessionRouting.blocked) {
            return;
          }
          const sessionAgentId = sessionRouting.agentId;

          const { entriesToProcess } = await filterUnclaimedAutoReplyEntries({
            companyId: first.companyId,
            channel: 'whatsapp',
            entries,
            conversationId: first.conversationId,
            prisma,
          });
          if (entriesToProcess.length === 0) {
            return;
          }
          const combinedMessage = entriesToProcess.map(e => e.message).join('\n---\n');

          const result = await aiSdkClient.sendChatMessage({
            companyId: first.companyId,
            customerId: first.customerId,
            message: combinedMessage,
            // A linked owner's thread is their own: a reply drafted by staff in the inbox must not remember it.
            threadId: askingUserId ? `private_${first.conversationId}` : first.conversationId,
            channel,
            agentId: sessionAgentId,
            channelAccountId: first.sessionId || null,
            memoryContext: null,
            askingUserId,
          });

          // Silent Escalation
          if (result && (result.status === 'escalated' || (result.escalation && !result.reply))) {
            const { flagThreadForHumanTakeover } = require('../silentEscalationService');
            await flagThreadForHumanTakeover({
              companyId: first.companyId,
              conversationId: first.conversationId,
              customerPhone: first.normalizedJid,
              customerId: first.customerId,
              reason: result.escalation?.reason || 'ai_failure',
              customerMessage: combinedMessage,
              channel: 'WHATSAPP',
            });
            return;
          }

          const rawReplyText = result.reply;
          const { sanitizeAiReply } = require('../../utils/aiReplySanitizer');
          const { cleanedText: replyText, attachments } = sanitizeAiReply(
            rawReplyText,
            result.response_attachments || result.responseAttachments
          );

          // 👁️ Shadow Mode: record AI suggested reply without sending to customer
          if (!policyResult.shouldSend && policyResult.mode === 'SHADOW') {
            if (replyText && first.conversationId) {
              await recordConversationAiDecision(prisma, first.conversationId, policyResult, {
                shadowSuggestion: {
                  replyText,
                  attachments: (attachments || []).map(a => ({ type: a.type, url: a.url })),
                  customerMessage: combinedMessage,
                  sessionId: first.sessionId,
                  remoteJid: first.normalizedJid,
                  createdAt: new Date().toISOString(),
                },
              });
              const io = getIO();
              if (io) {
                io.to(`company_${first.companyId}`).emit('conversation:ai_shadow_suggestion', {
                  conversationId: first.conversationId,
                  replyText,
                  reasonLabelAr: policyResult.reasonLabelAr,
                });
              }
              console.log(`👁️ [WA-SHADOW] Recorded suggested reply for conversation ${first.conversationId} (not sent)`);
            }
            return;
          }

          // The customer wrote again while this reply was written: the next reply answers both.
          if (replyText && run?.isSuperseded && require('../facebookDebounceService').onlyReadTools(result?.tool_calls) && await run.isSuperseded()) {
            console.log(`🟡 [WA-DEBOUNCE] Newer customer message arrived; dropped this reply for conversation ${first.conversationId}`);
            return;
          }
          const attributedAgentId = result?.agent_id || result?.agentId || sessionAgentId || null;
          const inboxText = askingUserId ? assistantLink.PRIVATE_REPLY_TEXT : replyText;
          if (replyText) {
            const sentMessage = await WhatsAppMessageHandler.sendText(first.sessionId, first.normalizedJid, replyText, {
              isAIResponse: true,
              storedText: inboxText,
              metadata: {
                isAIResponse: true,
                source: 'ai_reply',
                ...(attributedAgentId ? { agentId: attributedAgentId } : {}),
              },
            });
            // sendText already persists the outgoing bubble (with its wamid) and
            // syncs it to the CRM. Writing a second `source: ai_reply` row here
            // duplicated every AI reply in the inbox (Swan 2026-12-05).
            if (first.conversationId && !sentMessage?.id && !sentMessage?.duplicate) {
              getSharedPrismaClient().message.create({
                data: {
                  conversationId: first.conversationId,
                  content: inboxText,
                  type: 'TEXT',
                  isFromCustomer: false,
                  metadata: JSON.stringify({
                    platform: 'whatsapp',
                    source: 'ai_reply',
                    isAIResponse: true,
                    ...(attributedAgentId ? { agentId: attributedAgentId } : {}),
                    attachments: attachments.map(a => ({ type: a.type, url: a.url })),
                  }),
                },
              }).catch(e => console.error('[WA-AI] Failed to save AI reply to DB:', e.message));
            }
          }
          console.log(`[WA-AI-ATTACHMENTS] received ${attachments?.length || 0} attachment(s)`);
          // Pictures are stored in the inbox as they are, so a linked owner gets text only.
          if (Array.isArray(attachments) && !askingUserId) {
            for (const att of attachments) {
              if (att.type === 'image' && att.url && !att.url.startsWith('data:')) {
                console.log(`[WA-AI-ATTACHMENT] sending image: ${att.url.substring(0, 80)}...`);
                try {
                  await WhatsAppMessageHandler.sendImage(first.sessionId, first.normalizedJid, { url: att.url }, '', { isAIResponse: true });
                  console.log('[WA-AI-ATTACHMENT] image sent successfully');
                } catch (e) {
                  console.error('[WA-AI-ATTACHMENT] Failed to send image:', e.message);
                }
              } else {
                console.log(`[WA-AI-ATTACHMENT] skipping attachment type=${att.type} url=${(att.url || '').substring(0, 40)}...`);
              }
            }
          }
        }, channelPolicy.replyDelaySeconds);
      } catch (e) {
        console.error('❌ [WA-DEBOUNCE] Error generating or sending AI reply:', e.message);
      }
    });
  }

  // ── 🎙️ Egyptian Voice AI Pipeline (STT -> Agent LLM -> TTS -> Voice Note PTT) ──────────
  const isIncomingVoice = (messageType === 'AUDIO' || mediaType === 'audio' || (mediaMimeType && mediaMimeType.startsWith('audio/'))) && (mediaUrl || payload.buffer);
  if (isIncomingVoice && syncedCustomer?.companyId && !botHandled) {
    dispatchInboundVoiceAutoReply({
      companyId: syncedCustomer.companyId,
      customerId: syncedCustomer.id,
      customerPhone: syncedCustomer?.phone || normalizedJid.split('@')[0],
      conversationId: syncedConversation?.id,
      sessionId,
      remoteJid: normalizedJid,
      audioSource: mediaUrl || payload.buffer,
      mimeType: mediaMimeType,
      messageId,
      pushName,
      quotedMessageId: quotedMessageId || metadata?.context?.id || null,
      captureAnswers: true,
      logPrefix: '[WA-VOICE]',
    });
  }

  // ── Lead Follow-up: enroll on first message if customer is LEAD ──────────
  if (syncedCustomer && syncedCustomer.status === 'LEAD') {
    setImmediate(async () => {
      try {
        const prisma = getSharedPrismaClient();
        const existingEnrollment = await prisma.leadFollowUpEnrollment.findFirst({
          where: { whatsappContactId: contact.id, status: 'ACTIVE' }
        });
        if (!existingEnrollment) {
          const LeadFollowUpService = require('./LeadFollowUpService');
          await LeadFollowUpService.enrollLead(syncedCustomer.companyId, syncedCustomer.id, contact.id);
        } else if (existingEnrollment.lastSentAt) {
          // Lead replied after receiving a follow-up → mark as replied
          const LeadFollowUpService = require('./LeadFollowUpService');
          await LeadFollowUpService.markReplied(contact.id);
          // Auto-promote category on reply
          if (contact.leadCategoryId) {
            try {
              const cat = await prisma.leadCategory.findUnique({
                where: { id: contact.leadCategoryId },
                select: { autoPromoteCategoryId: true }
              });
              if (cat?.autoPromoteCategoryId) {
                await prisma.whatsAppContact.update({
                  where: { id: contact.id },
                  data: { leadCategoryId: cat.autoPromoteCategoryId }
                });
                console.log(`[LEAD-FOLLOWUP] Auto-promoted contact ${contact.id} to category ${cat.autoPromoteCategoryId}`);
              }
            } catch (e) {
              console.error('[LEAD-FOLLOWUP] Auto-promotion failed:', e.message);
            }
          }
        }
      } catch (e) {
        console.error('[LEAD-FOLLOWUP] Error enrolling lead:', e.message);
      }
    });
  }

  return savedMessage;
}

function parseMessageMetadata(value) {
  if (!value) return {};
  if (typeof value === 'object') return { ...value };
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

/**
 * 🆕 دمج بيانات حالة الرسالة في metadata بدون ما نمسح اللي موجود.
 * ميتا بتبعت pricing في status webhook: { billable, pricing_model, category } —
 * بنحفظه عشان تحليلات التكلفة تقدر تستخدمه بعدين (مفيش مبلغ في الـ webhook نفسه).
 */
function buildStatusMetadata(existingMetadata, { errors = [], pricing = null } = {}) {
  const merged = parseMessageMetadata(existingMetadata);
  if (Array.isArray(errors) && errors.length > 0) merged.errors = errors;
  if (pricing && typeof pricing === 'object') merged.pricing = pricing;
  return Object.keys(merged).length > 0 ? JSON.stringify(merged) : null;
}

async function updateMessageStatus(companyId, messageId, status, options = {}) {
  const prisma = getSharedPrismaClient();
  const { errors = [], recipientId = null, timestamp, pricing = null } = options;

  const existingMessages = await prisma.whatsAppMessage.findMany({
    where: { messageId },
    select: {
      id: true,
      sessionId: true,
      remoteJid: true,
      status: true,
      metadata: true
    }
  });

  const messagesToUpdate = existingMessages.filter((message) =>
    shouldApplyMessageStatus(message.status, status)
  );

  if (messagesToUpdate.length > 0) {
    const updateData = {
      status,
      updatedAt: new Date()
    };
    const metadata = buildStatusMetadata(messagesToUpdate[0]?.metadata, { errors, pricing });
    if (metadata) {
      updateData.metadata = metadata;
    }
    await prisma.whatsAppMessage.updateMany({
      where: {
        id: { in: messagesToUpdate.map((message) => message.id) }
      },
      data: updateData
    });
  }

  if (status === 'FAILED') {
    void require('./metaBillingAlert').reportMetaBillingBlock({
      companyId,
      sessionId: existingMessages[0]?.sessionId,
      errors,
    });
    const { ALERT_SOURCE, recordAlertDeliveryFailure } = require('../handoverNotifier');
    if (messagesToUpdate.some((m) => parseMessageMetadata(m.metadata).source === ALERT_SOURCE)) {
      const error = errors[0] || {};
      void recordAlertDeliveryFailure({
        companyId,
        messageId,
        reason: [error.code, error.message || error.title].filter(Boolean).join(' '),
        prisma,
      });
    }
  }

  // Update BroadcastRecipient tracking fields when status callbacks arrive
  const updateBroadcastCampaignCount = async (recipientMessageId, field) => {
    const recipient = await prisma.broadcastRecipient.findFirst({
      where: { messageId: recipientMessageId },
      select: { campaignId: true }
    });
    if (recipient) {
      await prisma.broadcastCampaign.update({
        where: { id: recipient.campaignId },
        data: { [field]: { increment: 1 } }
      }).catch(() => {});
    }
  };

  if (status === 'DELIVERED') {
    const { count } = await prisma.broadcastRecipient.updateMany({
      where: {
        messageId,
        deliveredAt: null,
        status: { notIn: ['read', 'failed'] }
      },
      data: { deliveredAt: new Date(), status: 'delivered' }
    });
    if (count > 0) updateBroadcastCampaignCount(messageId, 'deliveredCount');
  } else if (status === 'READ') {
    const { count } = await prisma.broadcastRecipient.updateMany({
      where: { messageId, openedAt: null },
      data: { openedAt: new Date(), status: 'read' }
    });
    if (count > 0) updateBroadcastCampaignCount(messageId, 'openedCount');
  } else if (status === 'FAILED') {
    const { count } = await prisma.broadcastRecipient.updateMany({
      where: { messageId, status: { not: 'failed' } },
      data: { status: 'failed', failureReason: 'Delivery failed' }
    });
    if (count > 0) updateBroadcastCampaignCount(messageId, 'failedCount');
  }

  // 🆕 SYNC-NOTIFICATION-LOG: تحديث whatsapp_notification_logs بالحالة الحقيقية
  // من Meta (delivered/read/failed). الـ messageId من الـ webhook (wamid) يطابق
  // whatsappMessageId المحفوظ وقت الإرسال — فنربط الاثنين للحصول على الحالة الفعلية.
  try {
    const logMatch = await prisma.whatsAppNotificationLog.findFirst({
      where: { whatsappMessageId: messageId },
      select: { id: true, status: true }
    });

    if (logMatch) {
      const logUpdate = { updatedAt: new Date() };
      let hasStatusChange = false;
      // 🛡️ ممنوع تراجع DELIVERED/READ → FAILED (نفس قاعدة shouldApplyMessageStatus
      // للرسائل). Meta بتبعت status callbacks متأخرة/مكررة، وكان سجل وصّل فعلاً
      // بيتقلب FAILED بكود 131026 ويضلّل التقارير.
      if (status === 'FAILED' && shouldApplyMessageStatus(logMatch.status, 'FAILED')) {
        const firstError = errors[0] || {};
        logUpdate.status = 'FAILED';
        logUpdate.failedAt = timestamp ? new Date(timestamp) : new Date();
        logUpdate.errorCode = firstError.code != null ? String(firstError.code) : null;
        logUpdate.failureReason =
          firstError.error_data?.details ||
          firstError.message ||
          firstError.title ||
          `Meta delivery failed (code: ${firstError.code ?? 'unknown'})`;
        hasStatusChange = true;
      } else if (status === 'DELIVERED') {
        // نُرقّي من SENT إلى DELIVERED فقط (ممنوع التراجع من READ/FAILED)
        if (logMatch.status === 'SENT' || logMatch.status === 'PENDING') {
          logUpdate.status = 'DELIVERED';
          logUpdate.deliveredAt = timestamp ? new Date(timestamp) : new Date();
          hasStatusChange = true;
        }
      } else if (status === 'READ') {
        // READ يتضمن DELIVERED — نُرقّي أي حالة سابقة
        if (logMatch.status !== 'FAILED') {
          logUpdate.status = 'READ';
          logUpdate.readAt = timestamp ? new Date(timestamp) : new Date();
          if (!logUpdate.deliveredAt) logUpdate.deliveredAt = logUpdate.readAt;
          hasStatusChange = true;
        }
      }
      // SENT: لا نغيّر شيئاً — الإرسال مسجّل بالفعل وقت الإنشاء

      // نتخطّى الـ update لو مفيش تغيير فعلي في الحالة (مثل FAILED ثم DELIVERED لاحقاً)
      if (hasStatusChange) {
        await prisma.whatsAppNotificationLog.updateMany({
          where: { id: logMatch.id },
          data: logUpdate
        });
      }
    }
  } catch (logSyncErr) {
    console.error('❌ [UPDATE-MSG-STATUS] Failed to sync notification log:', logSyncErr.message);
  }

  const io = getIO();
  for (const message of messagesToUpdate) {
    const audience = await getConversationAudience({
      companyId,
      sessionId: message.sessionId,
      remoteJid: message.remoteJid
    });

    emitToAudience(io, {
      companyId,
      userIds: audience.userIds,
      eventName: 'whatsapp:message:status',
      payload: {
        sessionId: message.sessionId,
        messageId,
        remoteJid: message.remoteJid,
        status
      }
    });
  }
}

async function resolveWhatsAppAdminChannel({ prisma, companyId, sessionId, remoteJid, logPrefix = '[WA-DEBOUNCE]' }) {
  try {
    const senderPhone = await getVerifiedSenderPhone({ prisma, sessionId, remoteJid });
    if (!senderPhone || !companyId || !prisma?.user?.findMany) return 'WHATSAPP';

    // The role that counts is the one held in THIS company: an owner can carry
    // role AGENT on `users` and OWNER on `user_companies` (found live 2026-12-25),
    // and was answered as a customer.
    const roles = ['OWNER', 'COMPANY_ADMIN', 'MANAGER'];
    const [directUsers, memberships] = await Promise.all([
      prisma.user.findMany({
        where: { companyId, isActive: true, role: { in: roles }, phone: { not: null } },
        select: { phone: true },
        take: 20,
      }),
      prisma.userCompany?.findMany
        ? prisma.userCompany.findMany({
            where: {
              companyId,
              isActive: true,
              role: { in: roles },
              user: { isActive: true, phone: { not: null } },
            },
            select: { user: { select: { phone: true } } },
            take: 50,
          })
        : [],
    ]);
    const adminUsers = [...directUsers, ...memberships.map((m) => m.user)];
    const adminPhones = adminUsers.map((u) => {
      const p = u.phone.replace(/\D/g, '');
      return p.startsWith('0') ? '20' + p.slice(1) : p;
    }).filter(Boolean);
    if (adminPhones.includes(senderPhone)) {
      console.log(`🔵 ${logPrefix} Sender ${senderPhone} is admin → routing to WHATSAPP_ADMIN`);
      return 'WHATSAPP_ADMIN';
    }
    console.log(`⚪ ${logPrefix} Sender ${senderPhone} not in admin users → WHATSAPP`);
  } catch (e) {
    console.warn(`⚠️ ${logPrefix} Admin channel resolution failed, defaulting to WHATSAPP:`, e.message);
  }
  return 'WHATSAPP';
}

async function resolveWhatsAppSessionRouting({ prisma, sessionId, logPrefix = '[WA-DEBOUNCE]' }) {
  if (!sessionId || !prisma?.whatsAppSession?.findUnique) {
    return { blocked: false, agentId: null };
  }
  try {
    const waSession = await prisma.whatsAppSession.findUnique({
      where: { id: sessionId },
      select: { autoReply: true, aiEnabled: true, metadata: true },
    });
    if (waSession) {
      if (waSession.aiEnabled === false || waSession.autoReply === false) {
        console.log(`🟡 ${logPrefix} AI or autoReply disabled for session ${sessionId}`);
        return { blocked: true, agentId: null };
      }
      const meta = typeof waSession.metadata === 'string' ? JSON.parse(waSession.metadata) : waSession.metadata;
      if (meta?.agentId) {
        console.log(`🤖 ${logPrefix} Session ${sessionId} routed to dedicated agent: ${meta.agentId}`);
        return { blocked: false, agentId: meta.agentId };
      }
    }
  } catch (err) {
    console.warn(`${logPrefix} Error checking session agent:`, err.message);
  }
  return { blocked: false, agentId: null };
}

function dispatchInboundVoiceAutoReply({
  companyId,
  customerId,
  customerPhone,
  conversationId,
  sessionId,
  remoteJid,
  audioSource,
  mimeType,
  messageId,
  pushName,
  quotedMessageId = null,
  captureAnswers = false,
  logPrefix = '[WA-VOICE]',
}) {
  if (!companyId || !audioSource) return;

  setImmediate(async () => {
    try {
      const { getSharedPrismaClient } = require('../sharedDatabase');
      const prisma = getSharedPrismaClient();
      const aiSetting = await getEffectiveAiAutoReplySetting(companyId, prisma);
      if (!aiSetting?.autoReplyEnabled) {
        console.log(`🟡 ${logPrefix} AI auto-reply disabled for company`);
        return;
      }

      const { resolveChannelPolicy, isWithinWorkingHours } = require('../aiReplyPolicy');
      const voiceChannelPolicy = resolveChannelPolicy(aiSetting, 'WHATSAPP');
      try {
        if (!isWithinWorkingHours(voiceChannelPolicy)) {
          console.log(`🟡 ${logPrefix} Outside working hours`);
          return;
        }
      } catch (e) {}

      if (conversationId) {
        const conversation = await prisma.conversation.findUnique({
          where: { id: conversationId },
          select: { aiEnabled: true, metadata: true }
        });
        const gate = await resolveAiGate({ prisma, conversation, conversationId, policy: voiceChannelPolicy });
        if (!gate.allowed) {
          if (gate.reason === 'paused') {
            console.log(`🟡 ${logPrefix} AI agent is paused until ${gate.until}`);
          } else {
            console.log(`🟡 ${logPrefix} AI auto-reply disabled for conversation ${conversationId}`);
          }
          return;
        }
        if (gate.resumed) {
          console.log(`🟢 ${logPrefix} AI resumed after handover pause expired on conversation ${conversationId}`);
        }
      }

      // Check ignore list
      try {
        const _ignorePhone = String(customerPhone || String(remoteJid || '').split('@')[0] || '').replace(/\D/g, '');
        if (_ignorePhone) {
          const _ignoredRows = await prisma.$queryRaw`SELECT 1 FROM ai.whatsapp_ai_ignore_list WHERE company_id = ${companyId} AND phone_number = ${_ignorePhone} LIMIT 1`;
          if (Array.isArray(_ignoredRows) && _ignoredRows.length > 0) {
            console.log(`🚫 ${logPrefix} Sender ${_ignorePhone} is on AI ignore list → skipping voice reply`);
            return;
          }
        }
      } catch (_) {}

      const sessionRouting = await resolveWhatsAppSessionRouting({
        prisma,
        sessionId,
        logPrefix,
      });
      if (sessionRouting.blocked) return;

      const channel = await resolveWhatsAppAdminChannel({
        prisma,
        companyId,
        sessionId,
        remoteJid,
        logPrefix,
      });

      if (messageId) {
        const claim = await claimInboundAutoReply({
          companyId,
          channel: 'whatsapp',
          externalMessageId: messageId,
          conversationId,
          prisma,
        }).catch(() => null);
        if (claim?.duplicate) {
          console.log(`⏭️ ${logPrefix} Skipping duplicate voice auto-reply for ${messageId}`);
          return;
        }
      }

      const { processInboundVoiceMessage } = require('../voice/voiceChatPipelineService');
      await processInboundVoiceMessage({
        companyId,
        customerId,
        conversationId,
        channel,
        agentId: sessionRouting.agentId,
        channelAccountId: sessionId || null,
        audioSource,
        mimeType,
        messageId,
        sessionId,
        remoteJid,
        pushName,
        ...(captureAnswers
          ? {
              onTranscript: async (transcript) => {
                const { tryCaptureInboundAnswer } = require('../knowledgeAnswerCapture');
                const result = await tryCaptureInboundAnswer({
                  companyId,
                  text: transcript,
                  phone: await getVerifiedSenderPhone({ prisma, sessionId, remoteJid }),
                  channel: 'WHATSAPP',
                  sessionId,
                  quotedMessageId,
                  heardFromVoice: true,
                });
                return Boolean(result?.handled);
              },
            }
          : {}),
      });
    } catch (voiceErr) {
      console.error(`❌ ${logPrefix} Error processing incoming voice note:`, voiceErr.message);
    }
  });
}

module.exports = {
  saveIncomingMessage,
  updateMessageStatus,
  dispatchInboundVoiceAutoReply,
  resolveWhatsAppAdminChannel,
  __testing: {
    shouldApplyMessageStatus,
    buildStatusMetadata,
    resolveWhatsAppAdminChannel,
    resolveWhatsAppSessionRouting
  }
};
