const {
  DEFAULT_AI_REPLY_POLICY,
  normalizeMatchText,
  sanitizePolicyPatch,
  findMatchedStopKeyword,
  evaluatePolicyRules,
  updateAiReplyPolicySettings,
} = require('../../services/whatsapp/WhatsAppAiReplyPolicyService');

describe('WhatsAppAiReplyPolicyService', () => {
  test('normalizes Arabic variants reliably for keyword matching', () => {
    expect(normalizeMatchText('أريد إسترجاع المنتج')).toBe('اريد استرجاع المنتج');
    expect(findMatchedStopKeyword('عايز أعمل إسترجاع للأوردر', ['استرجاع'])).toBe('استرجاع');
    expect(findMatchedStopKeyword('عندي شكوى من المندوب', ['شكوى'])).toBe('شكوى');
    expect(findMatchedStopKeyword('بكام الشوز ده؟', ['شكوى', 'مرتجع'])).toBeNull();
  });

  test('allows ADMIN channel unconditionally', () => {
    const res = evaluatePolicyRules({
      channel: 'WHATSAPP_ADMIN',
      aiSetting: { autoReplyEnabled: false },
      isIgnoredNumber: true,
      policy: { ...DEFAULT_AI_REPLY_POLICY, mode: 'SHADOW' },
    });
    expect(res.allow).toBe(true);
    expect(res.shouldSend).toBe(true);
    expect(res.reasonCode).toBe('ADMIN_CHANNEL_ALLOWED');
  });

  test('blocks when company AI is disabled', () => {
    const res = evaluatePolicyRules({
      aiSetting: { autoReplyEnabled: false },
    });
    expect(res.allow).toBe(false);
    expect(res.reasonCode).toBe('COMPANY_AI_DISABLED');
  });

  test('blocks when session AI or autoReply is disabled', () => {
    const res = evaluatePolicyRules({
      session: { aiEnabled: true, autoReply: false },
    });
    expect(res.allow).toBe(false);
    expect(res.reasonCode).toBe('SESSION_AI_DISABLED');
  });

  test('enforces group policy (IGNORE_ALL vs MENTION_ONLY vs REPLY_ALL)', () => {
    const ignored = evaluatePolicyRules({
      isGroup: true,
      isMentioned: true,
      policy: { ...DEFAULT_AI_REPLY_POLICY, groupPolicy: 'IGNORE_ALL' },
    });
    expect(ignored.allow).toBe(false);
    expect(ignored.reasonCode).toBe('GROUP_POLICY_SKIP');

    const needsMention = evaluatePolicyRules({
      isGroup: true,
      isMentioned: false,
      policy: { ...DEFAULT_AI_REPLY_POLICY, groupPolicy: 'MENTION_ONLY' },
    });
    expect(needsMention.allow).toBe(false);
    expect(needsMention.reasonCode).toBe('GROUP_MENTION_REQUIRED');

    const mentioned = evaluatePolicyRules({
      isGroup: true,
      isMentioned: true,
      policy: { ...DEFAULT_AI_REPLY_POLICY, groupPolicy: 'MENTION_ONLY' },
    });
    expect(mentioned.allow).toBe(true);
  });

  test('blocks when conversation is paused due to human handover', () => {
    const future = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const res = evaluatePolicyRules({
      conversation: { aiEnabled: false, metadata: JSON.stringify({ aiPausedUntil: future }) },
    });
    expect(res.allow).toBe(false);
    expect(res.reasonCode).toBe('HUMAN_TAKEOVER_PAUSED');
  });

  test('blocks ignored phone numbers', () => {
    const res = evaluatePolicyRules({ isIgnoredNumber: true });
    expect(res.allow).toBe(false);
    expect(res.reasonCode).toBe('IGNORE_LIST_MATCH');
  });

  test('blocks outside working hours', () => {
    // 2026-12-25T21:00:00Z = 23:00 Africa/Cairo (Friday)
    const fridayLate = new Date('2026-12-25T21:00:00Z');
    const res = evaluatePolicyRules({
      now: fridayLate,
      aiSetting: {
        autoReplyEnabled: true,
        workingHoursEnabled: true,
        workingHours: JSON.stringify({
          friday: { enabled: true, start: '09:00', end: '18:00' },
        }),
      },
      policy: { ...DEFAULT_AI_REPLY_POLICY, outsideHoursAutoMessage: 'هنرد عليك بكرة الصبح' },
    });
    expect(res.allow).toBe(false);
    expect(res.reasonCode).toBe('WORKING_HOURS_OUTSIDE');
    expect(res.outsideHoursAutoMessage).toBe('هنرد عليك بكرة الصبح');
  });

  test('triggers escalation on stop keywords', () => {
    const res = evaluatePolicyRules({
      messageText: 'لو سمحت عندي شكوى وعايز أكلم المدير',
      policy: { ...DEFAULT_AI_REPLY_POLICY, stopKeywordAction: 'ESCALATE_HUMAN' },
    });
    expect(res.allow).toBe(false);
    expect(res.action).toBe('ESCALATE_HUMAN');
    expect(res.reasonCode).toBe('STOP_KEYWORD_MATCH');
    expect(res.matchedKeyword).toBe('شكوى');
  });

  test('enforces LeadCategory ALLOW_LIST and BLOCK_LIST filters', () => {
    const blocked = evaluatePolicyRules({
      leadCategoryId: 'cat_vip',
      policy: {
        ...DEFAULT_AI_REPLY_POLICY,
        categoryFilterMode: 'BLOCK_LIST',
        blockedCategoryIds: ['cat_vip'],
      },
    });
    expect(blocked.allow).toBe(false);
    expect(blocked.reasonCode).toBe('CATEGORY_BLOCKED');

    const notAllowed = evaluatePolicyRules({
      leadCategoryId: 'cat_other',
      policy: {
        ...DEFAULT_AI_REPLY_POLICY,
        categoryFilterMode: 'ALLOW_LIST',
        allowedCategoryIds: ['cat_new_lead'],
      },
    });
    expect(notAllowed.allow).toBe(false);
    expect(notAllowed.reasonCode).toBe('CATEGORY_NOT_ALLOWED');

    const allowed = evaluatePolicyRules({
      leadCategoryId: 'cat_new_lead',
      policy: {
        ...DEFAULT_AI_REPLY_POLICY,
        categoryFilterMode: 'ALLOW_LIST',
        allowedCategoryIds: ['cat_new_lead'],
      },
    });
    expect(allowed.allow).toBe(true);
  });

  test('returns SHADOW_SUGGEST without sending when mode is SHADOW', () => {
    const res = evaluatePolicyRules({
      messageText: 'عايز أطلب الشوز الأسود مقاس 39',
      policy: { ...DEFAULT_AI_REPLY_POLICY, mode: 'SHADOW' },
    });
    expect(res.allow).toBe(true);
    expect(res.shouldSend).toBe(false);
    expect(res.mode).toBe('SHADOW');
    expect(res.action).toBe('SHADOW_SUGGEST');
  });

  test('sanitizes invalid policy inputs safely', () => {
    const sanitized = sanitizePolicyPatch({
      mode: 'INVALID',
      autoPauseOnHumanMinutes: 999999,
      stopKeywords: ['شكوى', '  شكوى ', ''],
      proactiveRateCapPerHour: 0,
    });
    expect(sanitized.mode).toBe('LIVE');
    expect(sanitized.autoPauseOnHumanMinutes).toBe(10080);
    expect(sanitized.stopKeywords).toEqual(['شكوى']);
    expect(sanitized.proactiveRateCapPerHour).toBe(1);
  });

  test('syncs autoPauseOnHumanMinutes into canonical ai_settings.channelReplyPolicy.WHATSAPP', async () => {
    const updateAiSetting = jest.fn().mockResolvedValue({});
    const fakePrisma = {
      whatsAppSettings: {
        findUnique: jest.fn().mockResolvedValue({ metadata: '{}' }),
        update: jest.fn().mockResolvedValue({}),
      },
      aiSetting: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ai_1',
          channelReplyPolicy: JSON.stringify({ MESSENGER: { humanPauseMinutes: 60 } }),
        }),
        update: updateAiSetting,
      },
    };

    await updateAiReplyPolicySettings('comp_1', { autoPauseOnHumanMinutes: 30 }, fakePrisma);
    expect(updateAiSetting).toHaveBeenCalledTimes(1);
    const written = JSON.parse(updateAiSetting.mock.calls[0][0].data.channelReplyPolicy);
    expect(written.WHATSAPP.humanPauseMinutes).toBe(30);
    expect(written.MESSENGER.humanPauseMinutes).toBe(60);
  });
});
