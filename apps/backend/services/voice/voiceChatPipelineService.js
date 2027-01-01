/**
 * Voice Chat Pipeline Service (MaxP Platform)
 * 
 * Implements the complete Egyptian Arabic voice loop:
 * Inbound Voice Note → STT (Egyptian Dialect) → Agent LLM → TTS (Egyptian Dialect) → Outbound Voice Note (PTT)
 *
 * Supports: WhatsApp (Meta Cloud & Baileys), Facebook Messenger, and Telegram.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');
const { transcribeAudio } = require('./voiceSttService');
const { synthesizeEgyptianSpeech } = require('./voiceTtsService');
const aiSdkClient = require('../aiSdkClient');
const socketService = require('../socketService');
const { sanitizeAiReply } = require('../../utils/aiReplySanitizer');

const STT_FAILURE_REPLY = 'معلش، مقدرتش أسمع الفويس نوت. ممكن تبعت رسالتك كتابة؟';

function trackFacebookSystemMessage(fbMessageId, { source = 'ai_reply', conversationId = null } = {}) {
  if (!fbMessageId) return;
  try {
    const { recordSystemSentFacebookMessage } = require('../../utils/facebookMessageTracker');
    recordSystemSentFacebookMessage(fbMessageId, {
      isAi: true,
      source,
      conversationId,
    });
  } catch (_) {}
}

/**
 * The customer wrote again (text or another voice note) after this voice note
 * started: the newer message gets the answer, from the saved conversation.
 */
async function customerWroteSince(prisma, conversationId, since, messageId) {
  if (!conversationId || !since || !prisma?.message?.findFirst) return false;
  const newer = await prisma.message.findFirst({
    where: {
      conversationId,
      isFromCustomer: true,
      createdAt: { gt: since },
      ...(messageId ? { OR: [{ externalMessageId: null }, { externalMessageId: { not: messageId } }] } : {}),
    },
    select: { id: true },
  }).catch(() => null);
  return Boolean(newer);
}

/** The "could not hear it" answer already went out in this conversation a moment ago. */
async function sttFallbackJustSent(prisma, conversationId) {
  if (!conversationId || !prisma?.message?.findFirst) return false;
  const recent = await prisma.message.findFirst({
    where: {
      conversationId,
      isFromCustomer: false,
      content: STT_FAILURE_REPLY,
      createdAt: { gt: new Date(Date.now() - 2 * 60 * 1000) },
    },
    select: { id: true },
  }).catch(() => null);
  return Boolean(recent);
}

function safeParseJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

async function persistInboundTranscript({ prisma, conversationId, messageId, channel, transcribedText, sttProvider }) {
  if (!prisma) return;

  const isWhatsAppChannel = channel === 'WHATSAPP' || channel === 'WHATSAPP_ADMIN';

  if (messageId && isWhatsAppChannel && prisma.whatsAppMessage?.updateMany) {
    await prisma.whatsAppMessage.updateMany({
      where: { messageId },
      data: {
        content: transcribedText,
        updatedAt: new Date(),
      },
    });
  }

  if (conversationId && prisma.message?.findFirst && prisma.message?.update) {
    let inboundMsg = messageId
      ? await prisma.message.findFirst({
          where: { conversationId, externalMessageId: messageId },
          select: { id: true, metadata: true },
        })
      : null;
    if (!inboundMsg?.id) {
      inboundMsg = await prisma.message.findFirst({
        where: {
          conversationId,
          isFromCustomer: true,
          type: { in: ['AUDIO', 'VOICE'] },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, metadata: true },
      });
    }
    if (inboundMsg?.id) {
      const existingMeta = safeParseJson(inboundMsg.metadata);
      await prisma.message.update({
        where: { id: inboundMsg.id },
        data: {
          metadata: JSON.stringify({
            ...existingMeta,
            transcript: transcribedText,
            sttProvider,
          }),
          updatedAt: new Date(),
        },
      });
    }
  }

  if (conversationId && prisma.conversation?.update) {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        lastMessageAt: new Date(),
        lastMessagePreview: `🎤 ${transcribedText.substring(0, 80)}`,
        updatedAt: new Date(),
      },
    });
  }
}

async function saveAndEmitOutboundMessage({
  prisma,
  companyId,
  conversationId,
  content,
  type = 'TEXT',
  attachments,
  metadata = {},
  channel = 'FACEBOOK',
  facebookMessageId = null,
}) {
  if (!conversationId || !prisma?.message?.create) return null;

  const fullMetadata = {
    senderType: 'AI',
    employeeName: 'الذكاء الاصطناعي',
    isAIResponse: true,
    ...(channel === 'FACEBOOK' ? { isFacebookReply: true } : {}),
    ...(facebookMessageId ? { facebookMessageId, sentToFacebook: true } : {}),
    ...metadata,
  };

  const data = {
    conversationId,
    content,
    type,
    isFromCustomer: false,
    ...(attachments ? { attachments: JSON.stringify(attachments) } : {}),
    metadata: JSON.stringify(fullMetadata),
    ...(facebookMessageId ? { deliveryStatus: 'SENT', externalMessageId: facebookMessageId } : {}),
  };

  const savedMsg = await prisma.message.create({ data }).catch((err) => {
    console.warn('⚠️ [VOICE-PIPELINE] Failed to save message to DB:', err.message);
    return null;
  });

  if (prisma.conversation?.update) {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        lastMessageAt: new Date(),
        lastMessagePreview: String(content || '').substring(0, 100),
        lastMessageIsFromCustomer: false,
        unreadCount: 0,
        updatedAt: new Date(),
      },
    }).catch(() => {});
  }

  try {
    const io = socketService.getIO?.();
    if (io && companyId && savedMsg) {
      io.to(`company_${companyId}`).emit('new_message', {
        id: savedMsg.id,
        conversationId,
        content: savedMsg.content,
        type: String(type).toLowerCase(),
        isFromCustomer: false,
        timestamp: savedMsg.createdAt || new Date(),
        attachments: attachments || [],
        metadata: fullMetadata,
        senderId: 'ai',
        senderType: 'AI',
        senderName: 'الذكاء الاصطناعي',
        isAIResponse: true,
        lastMessageIsFromCustomer: false,
        companyId,
        platform: String(channel).toLowerCase(),
        channel,
      });
    }
  } catch (_) {}

  return savedMsg;
}

/**
 * Handles an incoming voice note from a customer across any channel.
 *
 * @param {Object} params
 * @param {string} params.companyId - Tenant company ID
 * @param {string} params.customerId - Customer ID
 * @param {string} [params.conversationId] - Internal conversation thread ID
 * @param {string} params.channel - 'WHATSAPP' | 'FACEBOOK' | 'TELEGRAM'
 * @param {string|Buffer} params.audioSource - Audio URL, local path, meta-media:ID, or Buffer
 * @param {string} [params.mimeType] - Mime type of the audio
 * @param {string} [params.messageId] - External or DB message ID
 * @param {string} [params.sessionId] - WhatsApp session ID
 * @param {string} [params.remoteJid] - WhatsApp remote JID (e.g. 201xxxx@s.whatsapp.net)
 * @param {string} [params.senderId] - Facebook sender ID / Telegram ID
 * @param {string} [params.pageId] - Facebook page ID
 * @param {string} [params.channelAccountId] - Channel account ID (defaults to pageId / sessionId)
 * @param {string} [params.accessToken] - Facebook access token
 * @param {string} [params.pushName] - Customer push name
 * @param {Object} [params.memoryContext] - Context metadata (gender, branch, etc.)
 * @returns {Promise<{ success: boolean, transcribedText: string, replyText: string, audioUrl: string }>}
 */
async function processInboundVoiceMessage(params) {
  const {
    companyId,
    customerId,
    conversationId,
    channel = 'WHATSAPP',
    audioSource,
    mimeType,
    messageId,
    sessionId,
    remoteJid,
    senderId,
    pageId,
    channelAccountId,
    agentId = null,
    accessToken,
    pushName,
    memoryContext,
    onTranscript = null,
  } = params;

  const prisma = getSharedPrismaClient();
  const isWhatsAppChannel = channel === 'WHATSAPP' || channel === 'WHATSAPP_ADMIN';
  const startedAt = new Date();
  const skipSttFallback = async () =>
    (await sttFallbackJustSent(prisma, conversationId)) ||
    (await customerWroteSince(prisma, conversationId, startedAt, messageId));

  console.log(`🎙️ [VOICE-PIPELINE] Starting voice processing for ${channel} message ${messageId || ''}...`);

  // ── Step 1: Speech-To-Text (Egyptian Dialect) ───────────────────────────
  let sttResult;
  try {
    sttResult = await transcribeAudio({
      audioSource,
      companyId,
      sessionId,
      mimeType,
      messageId,
    });
  } catch (sttError) {
    console.error('❌ [VOICE-PIPELINE] STT transcription failed:', sttError.message);
    if (await skipSttFallback()) {
      return { success: false, reason: 'STT_FAILED', fallbackSkipped: true, error: sttError.message };
    }
    // Never leave the customer in silence: ask for text instead.
    await fallbackSendTextReply({
      channel,
      sessionId,
      remoteJid,
      senderId,
      pageId,
      accessToken,
      agentId,
      replyText: STT_FAILURE_REPLY,
      conversationId,
      companyId,
      source: 'ai_stt_fallback',
      sttError: sttError.message,
    });
    return { success: false, reason: 'STT_FAILED', fallbackText: true, error: sttError.message };
  }

  const transcribedText = sttResult?.text?.trim();
  if (!transcribedText) {
    console.warn('⚠️ [VOICE-PIPELINE] Transcribed text is empty. Sending text fallback.');
    if (await skipSttFallback()) {
      return { success: false, reason: 'EMPTY_TRANSCRIPT', fallbackSkipped: true };
    }
    await fallbackSendTextReply({
      channel,
      sessionId,
      remoteJid,
      senderId,
      pageId,
      accessToken,
      agentId,
      replyText: STT_FAILURE_REPLY,
      conversationId,
      companyId,
      source: 'ai_stt_fallback',
      sttError: 'EMPTY_TRANSCRIPT',
    });
    return { success: false, reason: 'EMPTY_TRANSCRIPT', fallbackText: true };
  }

  console.log(`📝 [VOICE-PIPELINE] Customer transcribed audio: "${transcribedText}" (${sttResult.provider})`);

  // ── Step 2: Update Inbound Message in DB with Transcript ───────────────────
  try {
    await persistInboundTranscript({
      prisma,
      conversationId,
      messageId,
      channel,
      transcribedText,
      sttProvider: sttResult.provider,
    });

    // Emit live transcript update to frontend dashboard
    const io = socketService.getIO?.();
    if (io && companyId) {
      io.to(`company_${companyId}`).emit('voice_message_transcribed', {
        messageId,
        conversationId,
        transcribedText,
        sttProvider: sttResult.provider,
      });
    }
  } catch (dbErr) {
    console.warn('⚠️ [VOICE-PIPELINE] Failed to persist transcript to DB:', dbErr.message);
  }

  // The caller may answer the note itself (e.g. an owner answering an open
  // knowledge question). When it does, the agent must not reply a second time.
  if (typeof onTranscript === 'function') {
    try {
      if (await onTranscript(transcribedText)) {
        return { success: true, transcribedText, handledByCaller: true };
      }
    } catch (hookErr) {
      console.warn('⚠️ [VOICE-PIPELINE] onTranscript hook failed:', hookErr.message);
    }
  }

  // ── Step 3: Run AI Agent with the Transcribed Egyptian Text ─────────────
  console.log(`🤖 [VOICE-PIPELINE] Sending transcribed text to AI Agent...`);

  const agentResponse = await aiSdkClient.sendChatMessage({
    companyId,
    customerId,
    message: transcribedText,
    threadId: conversationId,
    channel,
    ...(agentId ? { agentId } : {}),
    channelAccountId: channelAccountId || pageId || sessionId || null,
    memoryContext: {
      ...(memoryContext || {}),
      ...(pushName ? { customerName: memoryContext?.customerName || pushName } : {}),
      isVoiceInput: true,
      inputModality: 'voice',
      voiceNoteLanguage: 'ar-EG',
      conversationalPromptBias: channel === 'WHATSAPP_ADMIN'
        ? 'صاحب الشركة أو مديرها أرسل فويس نوت، وده مش عميل. النص ده تفريغ آلي وممكن يكون فيه أخطاء، خصوصًا في الأرقام والأسعار. رد عليه بالعامية المصرية بجمل واضحة وقصيرة.'
        : 'العميل أرسل فويس نوت. رد عليه بالعامية المصرية الطبيعية بجمل واضحة وقصيرة وسلسة تناسب الاستماع الصوتي.',
    },
  });

  // Handle Silent Escalation (AI failed or requested human takeover)
  if (agentResponse && (agentResponse.status === 'escalated' || (agentResponse.escalation && !agentResponse.reply))) {
    console.log('🔴 [VOICE-PIPELINE] AI agent escalated to human team.');
    const { flagThreadForHumanTakeover } = require('../silentEscalationService');
    await flagThreadForHumanTakeover({
      companyId,
      conversationId,
      customerPhone: remoteJid || senderId,
      customerId,
      reason: agentResponse.escalation?.reason || 'voice_ai_failure',
      customerMessage: `[Voice Note]: ${transcribedText}`,
      channel,
    });
    return { success: false, escalated: true, transcribedText };
  }

  const rawReplyText = agentResponse?.reply;
  if (!rawReplyText) {
    console.warn('⚠️ [VOICE-PIPELINE] AI agent returned no reply text.');
    return { success: false, transcribedText, reason: 'NO_AGENT_REPLY' };
  }

  const { cleanedText: replyText, attachments } = sanitizeAiReply(
    rawReplyText,
    agentResponse.response_attachments || agentResponse.responseAttachments
  );
  const attributedAgentId = agentResponse?.agent_id || agentResponse?.agentId || agentId || null;

  const { onlyReadTools } = require('../facebookDebounceService');
  if (onlyReadTools(agentResponse?.tool_calls) && await customerWroteSince(prisma, conversationId, startedAt, messageId)) {
    console.log(`🟡 [VOICE-PIPELINE] Newer customer message arrived; dropped this reply for conversation ${conversationId}`);
    return { success: false, transcribedText, reason: 'SUPERSEDED' };
  }

  console.log(`💬 [VOICE-PIPELINE] Agent reply text: "${replyText.substring(0, 80)}..."`);

  // ── Step 4: Text-To-Speech (Egyptian Dialect) ─────────────────────────────
  console.log(`🔊 [VOICE-PIPELINE] Synthesizing Egyptian voice note for reply...`);

  let ttsResult;
  try {
    ttsResult = await synthesizeEgyptianSpeech(replyText, {
      companyId,
      format: channel === 'FACEBOOK' ? 'mp3' : 'opus',
    });
  } catch (ttsErr) {
    console.error('❌ [VOICE-PIPELINE] TTS failed, falling back to text reply:', ttsErr.message);
    // Graceful fallback: send reply as text if TTS fails
    await fallbackSendTextReply({
      channel,
      sessionId,
      remoteJid,
      senderId,
      pageId,
      accessToken,
      agentId: attributedAgentId,
      replyText,
      conversationId,
      companyId,
      source: 'ai_reply',
      transcript: transcribedText,
      sttProvider: sttResult.provider,
    });
    return { success: true, transcribedText, replyText, fallbackText: true };
  }

  // ── Step 5: Dispatch Outbound Voice Note (Push-To-Talk) ───────────────────
  console.log(`🚀 [VOICE-PIPELINE] Dispatching voice note (PTT) to customer on ${channel}...`);

  if (isWhatsAppChannel && sessionId && remoteJid) {
    const WhatsAppMessageHandler = require('../whatsapp/WhatsAppMessageHandler');
    let waAudioSent = false;
    let waSentMessage = null;
    try {
      // Send as authentic WhatsApp Voice Note (PTT = true)
      // sendAudio expects an object source: { buffer } for Baileys/Meta upload,
      // { filePath } | { url } as fallback — never a bare string.
      waSentMessage = await WhatsAppMessageHandler.sendAudio(
        sessionId,
        remoteJid,
        {
          buffer: ttsResult.audioBuffer,
          filePath: ttsResult.filePath,
          url: ttsResult.publicUrl,
          mimetype: ttsResult.mimeType || 'audio/ogg',
          fileName: ttsResult.fileName,
        },
        {
          ptt: true,
          isAIResponse: true,
        }
      );
      waAudioSent = true;
      console.log('✅ [VOICE-PIPELINE] WhatsApp voice note (PTT) sent successfully!');
    } catch (waSendErr) {
      console.error('❌ [VOICE-PIPELINE] Failed to send WhatsApp voice note:', waSendErr.message);
      // Fallback: send text if voice send failed
      waSentMessage = await WhatsAppMessageHandler.sendText(sessionId, remoteJid, replyText, {
        isAIResponse: true,
        metadata: {
          isAIResponse: true,
          source: 'ai_text_fallback',
          customerTranscript: transcribedText,
          sttProvider: sttResult.provider,
          ...(attributedAgentId ? { agentId: attributedAgentId } : {}),
        },
      }).catch(() => null);
    }

    if (!waSentMessage?.id && !waSentMessage?.duplicate) {
      await saveAndEmitOutboundMessage({
        prisma,
        companyId,
        conversationId,
        content: replyText,
        type: waAudioSent ? 'AUDIO' : 'TEXT',
        attachments: waAudioSent ? [{ type: 'audio', url: ttsResult.publicUrl, mimeType: ttsResult.mimeType }] : undefined,
        metadata: {
          platform: 'whatsapp',
          source: waAudioSent ? 'ai_voice_reply' : 'ai_text_fallback',
          isVoiceNote: waAudioSent,
          transcript: replyText,
          customerTranscript: transcribedText,
          ...(attributedAgentId ? { agentId: attributedAgentId } : {}),
          ...(waAudioSent ? { audioUrl: ttsResult.publicUrl, ttsProvider: ttsResult.provider } : {}),
          sttProvider: sttResult.provider,
        },
        channel: 'WHATSAPP',
      });
    }
  } else if (channel === 'FACEBOOK' && senderId && pageId && accessToken) {
    const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
    let fbAudioSent = false;
    let fbMessageId = null;
    try {
      const fbAudioRes = await sendProductionFacebookMessage(
        senderId,
        ttsResult.publicUrl,
        'AUDIO',
        pageId,
        accessToken
      );
      if (fbAudioRes && fbAudioRes.success === false) {
        throw new Error(fbAudioRes.message || fbAudioRes.error || 'Facebook rejected audio attachment');
      }
      fbAudioSent = true;
      fbMessageId = fbAudioRes?.messageId || null;
      trackFacebookSystemMessage(fbMessageId, { source: 'ai_voice_reply', conversationId });
      console.log('✅ [VOICE-PIPELINE] Facebook Messenger voice audio sent successfully!');
    } catch (fbSendErr) {
      console.error('❌ [VOICE-PIPELINE] Failed to send Facebook voice message, falling back to text:', fbSendErr.message);
      const fbTextRes = await sendProductionFacebookMessage(senderId, replyText, 'TEXT', pageId, accessToken).catch(() => null);
      fbMessageId = fbTextRes?.messageId || null;
      trackFacebookSystemMessage(fbMessageId, { source: 'ai_reply', conversationId });
    }

    await saveAndEmitOutboundMessage({
      prisma,
      companyId,
      conversationId,
      content: replyText,
      type: fbAudioSent ? 'AUDIO' : 'TEXT',
      attachments: fbAudioSent ? [{ type: 'audio', url: ttsResult.publicUrl, mimeType: ttsResult.mimeType }] : undefined,
      metadata: {
        platform: 'facebook',
        source: fbAudioSent ? 'ai_voice_reply' : 'ai_reply',
        isVoiceNote: fbAudioSent,
        transcript: replyText,
        customerTranscript: transcribedText,
        ...(fbAudioSent ? { audioUrl: ttsResult.publicUrl, ttsProvider: ttsResult.provider } : {}),
        sttProvider: sttResult.provider,
      },
      channel: 'FACEBOOK',
      facebookMessageId: fbMessageId,
    });
  } else if (channel === 'TELEGRAM' && conversationId) {
    try {
      const TelegramBotService = require('../TelegramBotService');
      await TelegramBotService.sendReply(conversationId, '', {
        type: 'voice',
        fileUrl: ttsResult.publicUrl || ttsResult.filePath,
      });
      console.log('✅ [VOICE-PIPELINE] Telegram voice reply dispatched successfully');
    } catch (tgErr) {
      console.error('❌ [VOICE-PIPELINE] Telegram voice send failed:', tgErr.message);
    }
  }

  // ── Step 6: Dispatch any supplementary image attachments ─────────────────
  if (Array.isArray(attachments) && attachments.length > 0) {
    for (const att of attachments) {
      if (att.type === 'image' && att.url && !att.url.startsWith('data:')) {
        try {
          if (isWhatsAppChannel && sessionId && remoteJid) {
            const WhatsAppMessageHandler = require('../whatsapp/WhatsAppMessageHandler');
            await WhatsAppMessageHandler.sendImage(sessionId, remoteJid, { url: att.url }, '', { isAIResponse: true });
          } else if (channel === 'FACEBOOK' && senderId && pageId && accessToken) {
            const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
            const imgRes = await sendProductionFacebookMessage(senderId, att.url, 'IMAGE', pageId, accessToken);
            trackFacebookSystemMessage(imgRes?.messageId, { source: 'ai_reply', conversationId });
          }
        } catch (attErr) {
          console.warn('⚠️ [VOICE-PIPELINE] Failed to send accompanying image attachment:', attErr.message);
        }
      }
    }
  }

  return {
    success: true,
    transcribedText,
    replyText,
    audioUrl: ttsResult.publicUrl,
    sttProvider: sttResult.provider,
    ttsProvider: ttsResult.provider,
  };
}

/**
 * Fallback to send plain text if audio generation or STT fails.
 */
async function fallbackSendTextReply(opts) {
  const {
    channel,
    sessionId,
    remoteJid,
    senderId,
    pageId,
    accessToken,
    replyText,
    conversationId,
    companyId,
    agentId = null,
    source = 'ai_text_fallback',
    sttError,
    transcript,
    sttProvider,
  } = opts;
  try {
    let facebookMessageId = null;
    let waSentMessage = null;
    const isWhatsAppChannel = channel === 'WHATSAPP' || channel === 'WHATSAPP_ADMIN';
    if (isWhatsAppChannel && sessionId && remoteJid) {
      const WhatsAppMessageHandler = require('../whatsapp/WhatsAppMessageHandler');
      waSentMessage = await WhatsAppMessageHandler.sendText(sessionId, remoteJid, replyText, {
        isAIResponse: true,
        metadata: {
          isAIResponse: true,
          source,
          ...(sttError ? { sttError } : {}),
          ...(transcript ? { customerTranscript: transcript } : {}),
          ...(sttProvider ? { sttProvider } : {}),
          ...(agentId ? { agentId } : {}),
        },
      });
    } else if (channel === 'FACEBOOK' && senderId && pageId && accessToken) {
      const { sendProductionFacebookMessage } = require('../../utils/production-facebook-fix');
      const fbRes = await sendProductionFacebookMessage(senderId, replyText, 'TEXT', pageId, accessToken);
      facebookMessageId = fbRes?.messageId || null;
      trackFacebookSystemMessage(facebookMessageId, { source, conversationId });
    } else if (channel === 'TELEGRAM' && conversationId) {
      const TelegramBotService = require('../TelegramBotService');
      await TelegramBotService.sendReply(conversationId, replyText);
    }

    if (isWhatsAppChannel && (waSentMessage?.id || waSentMessage?.duplicate)) {
      return;
    }

    const prisma = getSharedPrismaClient();
    await saveAndEmitOutboundMessage({
      prisma,
      companyId,
      conversationId,
      content: replyText,
      type: 'TEXT',
      metadata: {
        platform: isWhatsAppChannel ? 'whatsapp' : String(channel || '').toLowerCase(),
        source,
        ...(sttError ? { sttError } : {}),
        ...(transcript ? { customerTranscript: transcript } : {}),
        ...(sttProvider ? { sttProvider } : {}),
        ...(agentId ? { agentId } : {}),
      },
      channel: isWhatsAppChannel ? 'WHATSAPP' : channel,
      facebookMessageId,
    });
  } catch (err) {
    console.error('❌ [VOICE-PIPELINE] Fallback text send failed:', err.message);
  }
}

module.exports = {
  customerWroteSince,
  sttFallbackJustSent,
  processInboundVoiceMessage,
};
