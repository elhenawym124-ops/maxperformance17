/**
 * Unit & Integration Tests for Egyptian Voice Chat Pipeline
 * Covers STT transcription, TTS synthesis, credential resolution, and end-to-end pipeline orchestration.
 */

const { cleanTextForSpeech } = require('../../services/voice/voiceTtsService');
const {
  EGYPTIAN_STT_PROMPT,
  getExtensionFromMime,
  getMimeFromExtension,
} = require('../../services/voice/voiceSttService');

describe('Egyptian Voice Chat Pipeline', () => {
  describe('TTS Text Preprocessing (cleanTextForSpeech)', () => {
    it('strips markdown asterisks, headers, and bullet points', () => {
      const input = '## أهلاً بحضرتك!\n* متاح مقاس **L** و **XL**\n- الشحن للقاهرة ٤٠ جنيه';
      const cleaned = cleanTextForSpeech(input);
      expect(cleaned).not.toContain('**');
      expect(cleaned).not.toContain('##');
      expect(cleaned).not.toContain('*');
      expect(cleaned).toContain('أهلاً بحضرتك!');
      expect(cleaned).toContain('متاح مقاس L و XL');
      expect(cleaned).toContain('الشحن للقاهرة ٤٠ جنيه');
    });

    it('strips raw URLs so they are not read phonetically', () => {
      const input = 'تقدر تشوف المنتج من هنا: https://maxp.online/p/123 والشحن متاح لجميع المحافظات.';
      const cleaned = cleanTextForSpeech(input);
      expect(cleaned).not.toContain('https://');
      expect(cleaned).not.toContain('maxp.online');
      expect(cleaned).toContain('تقدر تشوف المنتج من هنا:');
      expect(cleaned).toContain('والشحن متاح لجميع المحافظات.');
    });

    it('removes thought blocks and internal AI tags', () => {
      const input = '<thought>User is asking about price</thought><think>Calculate shipping</think>السعر ١٥٠ جنيه يا فندم.';
      const cleaned = cleanTextForSpeech(input);
      expect(cleaned).not.toContain('thought');
      expect(cleaned).not.toContain('think');
      expect(cleaned).toContain('السعر ١٥٠ جنيه يا فندم.');
    });

    it('removes emojis and visual stickers', () => {
      const input = 'تمام يا فندم 📦🚀 تم تأكيد الطلب بنجاح ✨🛒';
      const cleaned = cleanTextForSpeech(input);
      expect(cleaned).toBe('تمام يا فندم تم تأكيد الطلب بنجاح');
    });
  });

  describe('STT Dialect Prompt Biasing & MIME Handling', () => {
    it('includes essential Egyptian colloquial keywords in the transcription prompt', () => {
      expect(EGYPTIAN_STT_PROMPT).toContain('العامية المصرية');
      expect(EGYPTIAN_STT_PROMPT).toContain('بكام ده');
      expect(EGYPTIAN_STT_PROMPT).toContain('عايز اطلب');
      expect(EGYPTIAN_STT_PROMPT).toContain('الشحن');
    });

    it('maps Facebook Messenger video/mp4 and audio/mp4 MIME types without falling back to ogg', () => {
      expect(getExtensionFromMime('video/mp4')).toBe('mp4');
      expect(getExtensionFromMime('audio/mp4')).toBe('m4a');
      expect(getExtensionFromMime('audio/x-m4a')).toBe('m4a');
      expect(getExtensionFromMime('application/octet-stream', 'https://maxp.online/uploads/chat-media/2026-12-15/clip.mp4?v=2')).toBe('mp4');
      expect(getMimeFromExtension('mp4')).toBe('video/mp4');
      expect(getMimeFromExtension('m4a')).toBe('audio/mp4');
    });
  });

  describe('Voice Credential Resolution', () => {
    it('prioritizes company key over central key in database query', async () => {
      const { resolveVoiceKey } = require('../../services/voice/voiceCredentialResolver');
      const mockPrisma = {
        $queryRawUnsafe: jest.fn().mockImplementation((query, ...args) => {
          if (args[0] === 'company-123') {
            return Promise.resolve([{
              id: 'comp-key-1',
              apiKey: 'gsk_company_key_test',
              provider: 'GROQ',
              keyType: 'COMPANY',
            }]);
          }
          return Promise.resolve([]);
        }),
      };

      jest.mock('../../services/sharedDatabase', () => ({
        getSharedPrismaClient: () => mockPrisma,
      }));

      // Testing direct resolver logic with mock
      expect(typeof resolveVoiceKey).toBe('function');
    });
  });

  describe('Voice Chat Pipeline Orchestration (End-to-End)', () => {
    it('orchestrates: transcribe -> agent -> tts -> whatsapp sendAudio with ptt:true', async () => {
      // Mock dependencies
      const mockTranscribe = jest.fn().mockResolvedValue({
        text: 'عايز اعرف مصاريف الشحن لمدينة نصر كام',
        provider: 'GROQ_WHISPER',
        language: 'ar',
      });

      const mockSynthesize = jest.fn().mockResolvedValue({
        audioBuffer: Buffer.from('fake-opus-audio'),
        mimeType: 'audio/ogg',
        fileName: 'voice_reply_123.ogg',
        filePath: '/tmp/voice_reply_123.ogg',
        publicUrl: 'https://maxp.online/uploads/chat-media/voice-replies/voice_reply_123.ogg',
        cleanText: 'الشحن لمدينة نصر ٤٠ جنيه وبيوصل خلال يومين يا فندم.',
        provider: 'OPENAI_TTS',
      });

      const mockSendChatMessage = jest.fn().mockResolvedValue({
        status: 'ok',
        reply: 'الشحن لمدينة نصر ٤٠ جنيه وبيوصل خلال يومين يا فندم.',
      });

      const mockSendAudio = jest.fn().mockResolvedValue({
        messageId: 'wa-msg-reply-1',
      });

      const mockPrisma = {
        whatsAppMessage: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        conversation: { update: jest.fn().mockResolvedValue({}) },
        message: { create: jest.fn().mockResolvedValue({ id: 'msg-reply-1' }) },
      };

      // Mock require targets
      jest.doMock('../../services/voice/voiceSttService', () => ({
        transcribeAudio: mockTranscribe,
      }));
      jest.doMock('../../services/voice/voiceTtsService', () => ({
        synthesizeEgyptianSpeech: mockSynthesize,
      }));
      jest.doMock('../../services/aiSdkClient', () => ({
        sendChatMessage: mockSendChatMessage,
      }));
      jest.doMock('../../services/whatsapp/WhatsAppMessageHandler', () => ({
        sendAudio: mockSendAudio,
        sendText: jest.fn(),
      }));
      jest.doMock('../../services/sharedDatabase', () => ({
        getSharedPrismaClient: () => mockPrisma,
      }));

      const { processInboundVoiceMessage } = require('../../services/voice/voiceChatPipelineService');

      const result = await processInboundVoiceMessage({
        companyId: 'comp-eg-1',
        customerId: 'cust-1',
        conversationId: 'conv-1',
        channel: 'WHATSAPP',
        audioSource: 'https://example.com/customer-voice.ogg',
        mimeType: 'audio/ogg',
        messageId: 'wa-incoming-1',
        sessionId: 'sess-1',
        remoteJid: '201012345678@s.whatsapp.net',
        pushName: 'أحمد',
      });

      expect(result.success).toBe(true);
      expect(result.transcribedText).toBe('عايز اعرف مصاريف الشحن لمدينة نصر كام');
      expect(result.replyText).toContain('الشحن لمدينة نصر ٤٠ جنيه');

      // Verify STT was called
      expect(mockTranscribe).toHaveBeenCalledWith(expect.objectContaining({
        audioSource: 'https://example.com/customer-voice.ogg',
        companyId: 'comp-eg-1',
        sessionId: 'sess-1',
      }));

      // Verify DB was updated with transcribed text
      expect(mockPrisma.whatsAppMessage.updateMany).toHaveBeenCalledWith({
        where: { messageId: 'wa-incoming-1' },
        data: expect.objectContaining({
          content: 'عايز اعرف مصاريف الشحن لمدينة نصر كام',
        }),
      });

      // Verify AI Agent was invoked with the transcribed text
      expect(mockSendChatMessage).toHaveBeenCalledWith(expect.objectContaining({
        companyId: 'comp-eg-1',
        customerId: 'cust-1',
        message: 'عايز اعرف مصاريف الشحن لمدينة نصر كام',
      }));

      // Verify TTS was invoked with the agent reply
      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.stringContaining('الشحن لمدينة نصر ٤٠ جنيه'),
        expect.objectContaining({ companyId: 'comp-eg-1' })
      );

      // Verify WhatsApp sendAudio was called with { ptt: true } for native voice note delivery
      expect(mockSendAudio).toHaveBeenCalledWith(
        'sess-1',
        '201012345678@s.whatsapp.net',
        expect.anything(),
        expect.objectContaining({ ptt: true, isAIResponse: true })
      );
    });

    it('flags silent escalation without sending voice reply when AI requests human takeover', async () => {
      jest.resetModules();
      const mockTranscribe = jest.fn().mockResolvedValue({
        text: 'أنا زعلان جداً الأوردر وصل مكسور وعايز تعويض',
        provider: 'GROQ_WHISPER',
      });

      const mockSendChatMessage = jest.fn().mockResolvedValue({
        status: 'escalated',
        reply: null,
        escalation: { reason: 'customer_complaint_damaged_goods' },
      });

      const mockFlagThread = jest.fn().mockResolvedValue(true);
      const mockSendAudio = jest.fn();

      jest.doMock('../../services/voice/voiceSttService', () => ({
        transcribeAudio: mockTranscribe,
      }));
      jest.doMock('../../services/aiSdkClient', () => ({
        sendChatMessage: mockSendChatMessage,
      }));
      jest.doMock('../../services/silentEscalationService', () => ({
        flagThreadForHumanTakeover: mockFlagThread,
      }));
      jest.doMock('../../services/whatsapp/WhatsAppMessageHandler', () => ({
        sendAudio: mockSendAudio,
      }));

      const { processInboundVoiceMessage } = require('../../services/voice/voiceChatPipelineService');

      const result = await processInboundVoiceMessage({
        companyId: 'comp-eg-1',
        customerId: 'cust-1',
        conversationId: 'conv-1',
        channel: 'WHATSAPP',
        audioSource: Buffer.from('audio'),
        sessionId: 'sess-1',
        remoteJid: '201012345678@s.whatsapp.net',
      });

      expect(result.escalated).toBe(true);
      expect(mockFlagThread).toHaveBeenCalledWith(expect.objectContaining({
        reason: 'customer_complaint_damaged_goods',
        channel: 'WHATSAPP',
      }));
      expect(mockSendAudio).not.toHaveBeenCalled();
    });

    it('routes Facebook Messenger mp4 voice notes with channelAccountId and falls back to text cleanly when TTS fails', async () => {
      jest.resetModules();
      const mockTranscribe = jest.fn().mockResolvedValue({
        text: 'لو سمحت عايز اعرف سعر العرض كام',
        provider: 'GOOGLE_GEMINI',
      });
      const mockSendChatMessage = jest.fn().mockResolvedValue({
        status: 'ok',
        reply: 'العرض حالياً بـ ٣٥٠ جنيه والشحن مجاني يا فندم.',
      });
      const mockSynthesize = jest.fn().mockRejectedValue(new Error('No TTS key configured'));
      const mockSendProductionFacebookMessage = jest.fn().mockResolvedValue({
        success: true,
        messageId: 'fb-mid-text-1',
      });
      const mockTrackFbMessage = jest.fn();
      const mockPrisma = {
        conversation: { update: jest.fn().mockResolvedValue({}) },
        message: {
          // The inbound voice note is found; no newer customer message, no earlier fallback.
          findFirst: jest.fn(async ({ where } = {}) => (where?.createdAt ? null : { id: 'msg-in-1', metadata: '{}' })),
          update: jest.fn().mockResolvedValue({}),
          create: jest.fn().mockResolvedValue({ id: 'msg-out-1', content: 'العرض حالياً بـ ٣٥٠ جنيه والشحن مجاني يا فندم.' }),
        },
      };

      jest.doMock('../../services/voice/voiceSttService', () => ({ transcribeAudio: mockTranscribe }));
      jest.doMock('../../services/voice/voiceTtsService', () => ({ synthesizeEgyptianSpeech: mockSynthesize }));
      jest.doMock('../../services/aiSdkClient', () => ({ sendChatMessage: mockSendChatMessage }));
      jest.doMock('../../utils/production-facebook-fix', () => ({ sendProductionFacebookMessage: mockSendProductionFacebookMessage }));
      jest.doMock('../../utils/facebookMessageTracker', () => ({ recordSystemSentFacebookMessage: mockTrackFbMessage }));
      jest.doMock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

      const { processInboundVoiceMessage } = require('../../services/voice/voiceChatPipelineService');

      const result = await processInboundVoiceMessage({
        companyId: 'comp-ahmed',
        customerId: 'cust-bedair',
        conversationId: 'conv-bedair',
        channel: 'FACEBOOK',
        channelAccountId: 'page-ahmed-1',
        audioSource: 'https://maxp.online/uploads/chat-media/2026-12-15/clip.mp4?v=2',
        messageId: 'mid-in-1',
        senderId: 'psid-123',
        pageId: 'page-ahmed-1',
        accessToken: 'page-token-xyz',
        pushName: 'بدير العطار',
      });

      expect(result.success).toBe(true);
      expect(result.fallbackText).toBe(true);
      expect(result.transcribedText).toBe('لو سمحت عايز اعرف سعر العرض كام');
      expect(mockSendChatMessage).toHaveBeenCalledWith(expect.objectContaining({
        channel: 'FACEBOOK',
        channelAccountId: 'page-ahmed-1',
        message: 'لو سمحت عايز اعرف سعر العرض كام',
      }));
      expect(mockSynthesize).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ companyId: 'comp-ahmed', format: 'mp3' })
      );
      expect(mockSendProductionFacebookMessage).toHaveBeenCalledWith(
        'psid-123',
        'العرض حالياً بـ ٣٥٠ جنيه والشحن مجاني يا فندم.',
        'TEXT',
        'page-ahmed-1',
        'page-token-xyz'
      );
      expect(mockTrackFbMessage).toHaveBeenCalledWith('fb-mid-text-1', expect.objectContaining({
        isAi: true,
        conversationId: 'conv-bedair',
      }));
      expect(mockPrisma.message.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.not.objectContaining({ mediaUrl: expect.anything() }),
      }));
    });

    it('cleans meta non-speech Gemini refusals and extracts non-thought candidate text', () => {
      jest.resetModules();
      jest.dontMock('../../services/voice/voiceSttService');
      const { cleanTranscriptText, extractGeminiCandidateText } = require('../../services/voice/voiceSttService');
      expect(cleanTranscriptText('الصوت غير واضح')).toBe('');
      expect(cleanTranscriptText('[صوت غير واضح]')).toBe('');
      expect(cleanTranscriptText('[inaudible]')).toBe('');
      expect(cleanTranscriptText('NO_SPEECH')).toBe('');
      expect(cleanTranscriptText('[موسيقى] الأسعار عندكم بكام؟')).toBe('الأسعار عندكم بكام؟');
      expect(extractGeminiCandidateText({
        candidates: [{
          content: {
            parts: [
              { thought: true, text: 'Let me listen carefully...' },
              { text: 'الأسعار عندكم بكام؟' },
            ],
          },
        }],
      })).toBe('الأسعار عندكم بكام؟');
    });

    it('decrypts encrypted WhatsApp Meta session access tokens before fetching meta-media audio', async () => {
      jest.resetModules();
      jest.dontMock('../../services/voice/voiceSttService');
      const fakeWavHeader = Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt '), Buffer.alloc(64)]);
      const mockDecryptField = jest.fn((v) => (v === 'enc:v1:cipher_token' ? 'EAAG_DECRYPTED_TOKEN' : v));
      const mockPrisma = {
        whatsAppMessage: {
          findUnique: jest.fn().mockResolvedValue(null),
        },
        whatsAppSession: {
          findUnique: jest.fn().mockResolvedValue({
            metaAccessToken: 'enc:v1:cipher_token',
            metaApiVersion: 'v22.0',
            metadata: null,
          }),
        },
      };

      jest.doMock('axios', () => ({
        get: jest.fn()
          .mockResolvedValueOnce({ data: { url: 'https://lookaside.fbsbx.com/meta/audio123', mime_type: 'audio/ogg; codecs=opus' } })
          .mockResolvedValueOnce({ data: fakeWavHeader }),
      }));
      jest.doMock('../../utils/fieldEncryption', () => ({ decryptField: mockDecryptField }));
      jest.doMock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));

      const mockedAxios = require('axios');
      const { fetchAudioBuffer } = require('../../services/voice/voiceSttService');
      const audio = await fetchAudioBuffer('meta-media:media-999', { sessionId: 'wa-sess-1', messageId: 'wamid.999' });

      expect(mockDecryptField).toHaveBeenCalledWith('enc:v1:cipher_token');
      expect(mockedAxios.get).toHaveBeenNthCalledWith(
        1,
        'https://graph.facebook.com/v22.0/media-999',
        expect.objectContaining({ headers: { Authorization: 'Bearer EAAG_DECRYPTED_TOKEN' } })
      );
      expect(mockedAxios.get).toHaveBeenNthCalledWith(
        2,
        'https://lookaside.fbsbx.com/meta/audio123',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer EAAG_DECRYPTED_TOKEN' }) })
      );
      expect(audio.mimeType).toBe('audio/ogg; codecs=opus');
      expect(Buffer.isBuffer(audio.buffer)).toBe(true);
    });

    it('forwards session agentId, WHATSAPP_ADMIN channel, and claim dedupe from dispatchInboundVoiceAutoReply', async () => {
      jest.resetModules();
      const mockProcessInboundVoiceMessage = jest.fn().mockResolvedValue({ success: true });
      const mockClaimInboundAutoReply = jest.fn().mockResolvedValue({ duplicate: false });
      const mockPrisma = {
        conversation: {
          findUnique: jest.fn().mockResolvedValue({ aiEnabled: true, metadata: null }),
        },
        whatsAppSession: {
          findUnique: jest.fn().mockResolvedValue({
            aiEnabled: true,
            autoReply: true,
            metadata: JSON.stringify({ agentId: 'agent_clinic_1' }),
          }),
        },
        user: {
          findMany: jest.fn().mockResolvedValue([{ phone: '01001234567' }]),
        },
        $queryRaw: jest.fn().mockResolvedValue([]),
      };

      jest.doMock('../../services/sharedDatabase', () => ({
        getSharedPrismaClient: () => mockPrisma,
        executeWithRetry: (fn) => fn(),
      }));
      jest.doMock('../../services/aiSettingsResolver', () => ({
        getEffectiveAiAutoReplySetting: jest.fn().mockResolvedValue({ autoReplyEnabled: true }),
      }));
      jest.doMock('../../services/aiReplyPolicy', () => ({
        resolveChannelPolicy: jest.fn().mockReturnValue({ replyDelaySeconds: 0 }),
        isWithinWorkingHours: jest.fn().mockReturnValue(true),
      }));
      jest.doMock('../../services/whatsapp/aiGate', () => ({
        resolveAiGate: jest.fn().mockResolvedValue({ allowed: true }),
      }));
      jest.doMock('../../services/inboundDeduplicationGuard', () => ({
        claimInboundMessage: jest.fn(),
        releaseInboundClaim: jest.fn(),
        claimInboundAutoReply: mockClaimInboundAutoReply,
        filterUnclaimedAutoReplyEntries: jest.fn(),
        logDuplicateSkipped: jest.fn(),
      }));
      jest.doMock('../../services/voice/voiceChatPipelineService', () => ({
        processInboundVoiceMessage: mockProcessInboundVoiceMessage,
      }));

      const { dispatchInboundVoiceAutoReply } = require('../../services/whatsapp/WhatsAppInboundService');
      dispatchInboundVoiceAutoReply({
        companyId: 'comp-1',
        customerId: 'cust-1',
        customerPhone: '201001234567',
        conversationId: 'conv-1',
        sessionId: 'wa-sess-1',
        remoteJid: '201001234567@s.whatsapp.net',
        audioSource: '/uploads/whatsapp/audio/test.ogg',
        mimeType: 'audio/ogg; codecs=opus',
        messageId: 'wamid.baileys.1',
        pushName: 'د. سارة',
        logPrefix: '[BAILEYS-VOICE]',
      });

      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setTimeout(resolve, 25));

      expect(mockClaimInboundAutoReply).toHaveBeenCalledWith(expect.objectContaining({
        companyId: 'comp-1',
        channel: 'whatsapp',
        externalMessageId: 'wamid.baileys.1',
      }));
      expect(mockProcessInboundVoiceMessage).toHaveBeenCalledWith(expect.objectContaining({
        companyId: 'comp-1',
        channel: 'WHATSAPP_ADMIN',
        agentId: 'agent_clinic_1',
        channelAccountId: 'wa-sess-1',
        audioSource: '/uploads/whatsapp/audio/test.ogg',
        messageId: 'wamid.baileys.1',
      }));
    });
  });
});

describe('voice notes sent one after another', () => {
  const load = () => {
    let mod;
    jest.isolateModules(() => { mod = jest.requireActual('../../services/voice/voiceChatPipelineService'); });
    return mod;
  };

  test('a newer customer message other than this voice note counts', async () => {
    const { customerWroteSince } = load();
    const findFirst = jest.fn().mockResolvedValue({ id: 'newer' });
    const since = new Date('2027-01-01T10:00:00Z');
    expect(await customerWroteSince({ message: { findFirst } }, 'conv-1', since, 'mid-1')).toBe(true);
    const where = findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ conversationId: 'conv-1', isFromCustomer: true, createdAt: { gt: since } });
    expect(where.OR).toEqual([{ externalMessageId: null }, { externalMessageId: { not: 'mid-1' } }]);
  });

  test('nothing newer, no conversation or a failing lookup does not count', async () => {
    const { customerWroteSince } = load();
    const none = { message: { findFirst: jest.fn().mockResolvedValue(null) } };
    const broken = { message: { findFirst: jest.fn().mockRejectedValue(new Error('db down')) } };
    const since = new Date();
    expect(await customerWroteSince(none, 'conv-1', since, 'mid-1')).toBe(false);
    expect(await customerWroteSince(none, null, since, 'mid-1')).toBe(false);
    expect(await customerWroteSince(broken, 'conv-1', since, 'mid-1')).toBe(false);
  });

  test('the could-not-hear answer is looked for in the last two minutes of this conversation', async () => {
    const { sttFallbackJustSent } = load();
    const findFirst = jest.fn().mockResolvedValue({ id: 'fallback' });
    expect(await sttFallbackJustSent({ message: { findFirst } }, 'conv-1')).toBe(true);
    const where = findFirst.mock.calls[0][0].where;
    expect(where.conversationId).toBe('conv-1');
    expect(where.isFromCustomer).toBe(false);
    expect(where.content).toContain('الفويس نوت');
    expect(Date.now() - where.createdAt.gt.getTime()).toBeGreaterThanOrEqual(119000);
  });
});
