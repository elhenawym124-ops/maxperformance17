const {
  DEFAULT_REPLY_DELAY_SECONDS,
  DEFAULT_HUMAN_PAUSE_MINUTES,
  normalizePolicy,
  normalizeWorkingHours,
  isWithinWorkingHours,
  getReplyPolicy,
  getHumanPauseMinutes,
  buildHumanReplyMetadata,
  isAutomaticPageReply,
  isMassPageMessage,
  sanitizePolicyInput,
  normalizeChannelKey,
  resolveChannelPolicy,
  resolveAllChannelPolicies,
  evaluateHumanPause,
} = require('../../services/aiReplyPolicy');

describe('aiReplyPolicy', () => {
  let warnSpy;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.clearAllMocks();
  });

  describe('normalizePolicy', () => {
    test('falls back to the historical behaviour (5s merge, 2h pause, 24/7)', () => {
      expect(normalizePolicy(null)).toEqual({
        replyDelaySeconds: DEFAULT_REPLY_DELAY_SECONDS,
        humanPauseMinutes: DEFAULT_HUMAN_PAUSE_MINUTES,
        followUpMinutes: 0,
        workingHoursEnabled: false,
        workingHours: null,
        timezone: 'Africa/Cairo',
      });
    });

    test('clamps out-of-range values instead of trusting the row', () => {
      const policy = normalizePolicy({ replyDelaySeconds: 9999, humanPauseMinutes: -5, workingHoursEnabled: false });
      expect(policy.replyDelaySeconds).toBe(120);
      expect(policy.humanPauseMinutes).toBe(0);
    });

    test('keeps working hours disabled when the stored JSON is unusable', () => {
      const policy = normalizePolicy({ workingHoursEnabled: true, workingHours: 'not-json' });
      expect(policy.workingHoursEnabled).toBe(false);
      expect(policy.workingHours).toBeNull();
    });

    test('parses the per-day window the channel-routing screen writes', () => {
      const raw = JSON.stringify({
        timezone: 'Africa/Cairo',
        monday: { enabled: true, start: '09:00', end: '17:00' },
        friday: { enabled: false, start: '09:00', end: '17:00' },
      });
      const policy = normalizePolicy({ workingHoursEnabled: true, workingHours: raw });
      expect(policy.workingHoursEnabled).toBe(true);
      expect(policy.workingHours.monday).toEqual({ enabled: true, start: '09:00', end: '17:00' });
      expect(policy.workingHours.friday.enabled).toBe(false);
      expect(policy.timezone).toBe('Africa/Cairo');
    });
  });

  describe('normalizeWorkingHours', () => {
    test('drops malformed times but keeps the day', () => {
      const hours = normalizeWorkingHours({ sunday: { enabled: true, start: '25:00', end: 'oops' } });
      expect(hours.sunday).toEqual({ enabled: true, start: null, end: null });
    });

    test('returns null when no day is configured', () => {
      expect(normalizeWorkingHours({ timezone: 'Africa/Cairo' })).toBeNull();
    });
  });

  describe('isWithinWorkingHours', () => {
    const workingHours = {
      timezone: 'Africa/Cairo',
      monday: { enabled: true, start: '09:00', end: '17:00' },
      tuesday: { enabled: false, start: '09:00', end: '17:00' },
    };

    // 2026-12-07 is a Monday in Cairo.
    test('open inside the window', () => {
      const at = new Date('2026-12-07T10:00:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours }, at)).toBe(true);
    });

    test('closed outside the window', () => {
      const at = new Date('2026-12-07T20:00:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours }, at)).toBe(false);
    });

    test('closed on a disabled day', () => {
      const at = new Date('2026-12-08T10:00:00+02:00'); // Tuesday
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours }, at)).toBe(false);
    });

    test('always open when the gate is off or unset', () => {
      const at = new Date('2026-12-07T23:30:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: false, workingHours }, at)).toBe(true);
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours: null }, at)).toBe(true);
      expect(isWithinWorkingHours({ workingHoursEnabled: false }, at)).toBe(true);
    });

    test('accepts a raw ai_settings row (JSON string) as well as a normalized policy', () => {
      const at = new Date('2026-12-07T10:00:00+02:00');
      const row = { workingHoursEnabled: true, workingHours: JSON.stringify(workingHours) };
      expect(isWithinWorkingHours(row, at)).toBe(true);
    });

    test('an overnight window (22:00 -> 02:00) is open after midnight', () => {
      const overnight = { timezone: 'Africa/Cairo', monday: { enabled: true, start: '22:00', end: '02:00' } };
      const at = new Date('2026-12-07T23:30:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours: overnight }, at)).toBe(true);
      const earlyMorning = new Date('2026-12-07T01:00:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours: overnight }, earlyMorning)).toBe(true);
      const noon = new Date('2026-12-07T12:00:00+02:00');
      expect(isWithinWorkingHours({ workingHoursEnabled: true, workingHours: overnight }, noon)).toBe(false);
    });
  });

  describe('reading the stored policy', () => {
    test('getReplyPolicy returns stored values', async () => {
      const prisma = {
        aiSetting: { findUnique: jest.fn(async () => ({ replyDelaySeconds: 12, humanPauseMinutes: 45 })) },
      };
      await expect(getReplyPolicy('co-1', prisma)).resolves.toEqual(
        expect.objectContaining({ replyDelaySeconds: 12, humanPauseMinutes: 45 })
      );
    });

    test('getReplyPolicy degrades to defaults when the read throws', async () => {
      const prisma = { aiSetting: { findUnique: jest.fn(async () => { throw new Error('db down'); }) } };
      await expect(getReplyPolicy('co-1', prisma)).resolves.toEqual(
        expect.objectContaining({
          replyDelaySeconds: DEFAULT_REPLY_DELAY_SECONDS,
          humanPauseMinutes: DEFAULT_HUMAN_PAUSE_MINUTES,
        })
      );
    });

    test('getHumanPauseMinutes returns 0 when the merchant disabled the pause', async () => {
      const prisma = { aiSetting: { findUnique: jest.fn(async () => ({ humanPauseMinutes: 0 })) } };
      await expect(getHumanPauseMinutes('co-1', null, prisma)).resolves.toBe(0);
    });

    test('getHumanPauseMinutes reads the channel override', async () => {
      const prisma = {
        aiSetting: {
          findUnique: jest.fn(async () => ({
            humanPauseMinutes: 120,
            channelReplyPolicy: JSON.stringify({ WHATSAPP: { humanPauseMinutes: 15 } }),
          })),
        },
      };
      await expect(getHumanPauseMinutes('co-1', 'WHATSAPP', prisma)).resolves.toBe(15);
      await expect(getHumanPauseMinutes('co-1', 'MESSENGER', prisma)).resolves.toBe(120);
    });
  });

  describe('isAutomaticPageReply', () => {
    const history = (sent, instant) => ({ $queryRaw: jest.fn().mockResolvedValue([{ sent, instant }]) });
    const check = (content, prisma) => isAutomaticPageReply({ companyId: 'c1', content, prisma });
    const WELCOME = 'Welcome to the academy, how can we help you?';

    test('Meta address and phone templates are automatic from the first time', async () => {
      const prisma = history(0, 0);
      expect(await check('عنواننا هو \u2068\u200f\u200e12 Main Street\u2069.', prisma)).toBe(true);
      expect(await check('يمكن التواصل معنا على \u2068010 0000000\u2069.', prisma)).toBe(true);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    test('a text that mostly lands right after the customer writes is automatic', async () => {
      expect(await check(WELCOME, history(13, 11))).toBe(true);
      expect(await check(WELCOME, history(3, 2))).toBe(true);
    });

    test('a saved reply that staff send by hand still counts as a teammate', async () => {
      expect(await check('السعر 550 جنيه + مصاريف الشحن', history(50, 14))).toBe(false);
    });

    test('unknown means a teammate: new text, short text, no company, failed lookup', async () => {
      expect(await check(WELCOME, history(2, 2))).toBe(false);
      const prisma = history(50, 50);
      expect(await check('تمام يا فندم', prisma)).toBe(false);
      expect(await isAutomaticPageReply({ companyId: null, content: WELCOME, prisma })).toBe(false);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(await check(WELCOME, { $queryRaw: jest.fn().mockRejectedValue(new Error('timeout')) })).toBe(false);
    });
  });

  describe('isMassPageMessage', () => {
    const sends = (sent, silent, silentHere = true) => ({ $queryRaw: jest.fn().mockResolvedValue([{ sent, silent, silentHere }]) });
    const check = (prisma, content = 'Winter camp is open for booking now') =>
      isMassPageMessage({ companyId: 'c1', conversationId: 'v1', content, prisma });

    test('one text to many silent chats is a mass message', async () => {
      expect(await check(sends(20, 20))).toBe(true);
      expect(await check(sends(561, 555))).toBe(true);
    });

    test('a saved reply to customers who just wrote is a teammate, however often it is sent', async () => {
      expect(await check(sends(42, 10))).toBe(false);
      expect(await check(sends(200, 60))).toBe(false);
    });

    test('few copies, or a customer who wrote within the hour, still count as a teammate', async () => {
      expect(await check(sends(19, 19))).toBe(false);
      expect(await check(sends(561, 555, false))).toBe(false);
    });

    test('unknown means a teammate: short text, missing ids, failed lookup', async () => {
      const prisma = sends(500, 500);
      expect(await check(prisma, 'تمام يا فندم')).toBe(false);
      expect(await isMassPageMessage({ companyId: 'c1', conversationId: null, content: 'Winter camp is open for booking', prisma })).toBe(false);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(await check({ $queryRaw: jest.fn().mockRejectedValue(new Error('timeout')) })).toBe(false);
    });
  });

  describe('buildHumanReplyMetadata', () => {
    const now = Date.parse('2026-12-10T13:00:00.000Z');

    test('pauses the agent for the configured number of minutes', () => {
      const result = buildHumanReplyMetadata({}, 30, { senderId: 'u1', senderName: 'Sara', now });
      expect(result.paused).toBe(true);
      expect(result.disableAi).toBe(true);
      expect(result.resumeAi).toBe(false);
      expect(Date.parse(result.pausedUntil)).toBe(now + 30 * 60 * 1000);
      expect(result.meta.aiPauseSource).toBe('human_reply');
      expect(result.meta.lastHumanSenderName).toBe('Sara');
      expect(result.meta.lastHumanReplyAt).toBe(new Date(now).toISOString());
    });

    test('0 means the agent keeps replying after a human', () => {
      const result = buildHumanReplyMetadata({}, 0, { senderName: 'Sara', now });
      expect(result.paused).toBe(false);
      expect(result.disableAi).toBe(false);
      expect(result.pausedUntil).toBeNull();
      expect(result.meta.aiPausedUntil).toBeUndefined();
    });

    test('0 clears a pause this rule created earlier and re-enables the AI', () => {
      const previous = { aiPausedUntil: new Date(now + 60 * 60 * 1000).toISOString(), aiPauseSource: 'human_reply' };
      const result = buildHumanReplyMetadata(previous, 0, { now });
      expect(result.paused).toBe(false);
      expect(result.resumeAi).toBe(true);
      expect(result.meta.aiPausedUntil).toBeUndefined();
      expect(result.meta.aiPauseSource).toBeUndefined();
    });

    test('0 leaves an escalation pause alone', () => {
      const until = new Date(now + 24 * 60 * 60 * 1000).toISOString();
      const previous = { aiPausedUntil: until, needsHumanReview: true };
      const result = buildHumanReplyMetadata(previous, 0, { now });
      expect(result.resumeAi).toBe(false);
      expect(result.disableAi).toBe(false);
      expect(result.meta.aiPausedUntil).toBe(until);
    });

    test('never shortens a longer pause already on the conversation', () => {
      const until = new Date(now + 8 * 60 * 60 * 1000).toISOString();
      const result = buildHumanReplyMetadata({ aiPausedUntil: until }, 30, { now });
      expect(result.pausedUntil).toBe(until);
    });
  });

  describe('sanitizePolicyInput', () => {
    test('accepts a valid partial update', () => {
      const result = sanitizePolicyInput({ replyDelaySeconds: 15, humanPauseMinutes: 0 });
      expect(result.ok).toBe(true);
      expect(result.value).toEqual({ replyDelaySeconds: 15, humanPauseMinutes: 0 });
    });

    test('rejects out-of-range numbers', () => {
      expect(sanitizePolicyInput({ replyDelaySeconds: 500 }).ok).toBe(false);
      expect(sanitizePolicyInput({ humanPauseMinutes: -1 }).ok).toBe(false);
      expect(sanitizePolicyInput({ replyDelaySeconds: 'abc' }).ok).toBe(false);
    });

    test('rejects a working-hours payload with no usable day', () => {
      expect(sanitizePolicyInput({ workingHours: { timezone: 'Africa/Cairo' } }).ok).toBe(false);
    });

    test('normalizes a valid working-hours payload', () => {
      const result = sanitizePolicyInput({
        workingHoursEnabled: true,
        workingHours: { sunday: { enabled: true, start: '10:00', end: '18:00' } },
      });
      expect(result.ok).toBe(true);
      expect(result.value.workingHours.timezone).toBe('Africa/Cairo');
      expect(result.value.workingHours.sunday).toEqual({ enabled: true, start: '10:00', end: '18:00' });
    });
  });

  describe('per-channel routing policy', () => {
    const row = {
      replyDelaySeconds: 5,
      humanPauseMinutes: 120,
      channelReplyPolicy: JSON.stringify({
        MESSENGER: { replyDelaySeconds: 2, humanPauseMinutes: 10, followUpMinutes: 3 },
      }),
    };

    test('normalizes routing keys and aliases', () => {
      expect(normalizeChannelKey('facebook')).toBe('MESSENGER');
      expect(normalizeChannelKey('messenger')).toBe('MESSENGER');
      expect(normalizeChannelKey('whatsapp')).toBe('WHATSAPP');
      expect(normalizeChannelKey('ig')).toBe('INSTAGRAM');
      expect(normalizeChannelKey('web-chat')).toBe('WEB_CHAT');
      expect(normalizeChannelKey('')).toBeNull();
    });

    test('a channel with an override wins over the company default', () => {
      const policy = resolveChannelPolicy(row, 'MESSENGER');
      expect(policy.replyDelaySeconds).toBe(2);
      expect(policy.humanPauseMinutes).toBe(10);
      expect(policy.followUpMinutes).toBe(3);
      expect(policy.isCustom).toBe(true);
    });

    test('a channel without an override inherits the defaults', () => {
      const policy = resolveChannelPolicy(row, 'WHATSAPP');
      expect(policy.replyDelaySeconds).toBe(5);
      expect(policy.humanPauseMinutes).toBe(120);
      expect(policy.isCustom).toBe(false);
    });

    test('every routing row resolves', () => {
      const all = resolveAllChannelPolicies(row);
      expect(Object.keys(all)).toContain('MESSENGER');
      expect(Object.keys(all)).toContain('WHATSAPP');
      expect(all.MESSENGER.humanPauseMinutes).toBe(10);
      expect(all.WHATSAPP.humanPauseMinutes).toBe(120);
    });

    test('a broken JSON column falls back to the defaults', () => {
      const all = resolveAllChannelPolicies({ ...row, channelReplyPolicy: 'not-json' });
      expect(all.MESSENGER.replyDelaySeconds).toBe(5);
    });
  });

  describe('evaluateHumanPause (human takeover + follow-up)', () => {
    const now = Date.parse('2026-12-10T13:00:00.000Z');
    const iso = (offsetMinutes) => new Date(now + offsetMinutes * 60000).toISOString();

    test('no pause -> allowed', () => {
      const gate = evaluateHumanPause({ meta: {}, policy: { followUpMinutes: 0 }, now });
      expect(gate.blocked).toBe(false);
      expect(gate.clearPause).toBe(false);
    });

    test('active pause without follow-up -> blocked', () => {
      const gate = evaluateHumanPause({
        meta: { aiPausedUntil: iso(60), lastHumanReplyAt: iso(-5) },
        policy: { followUpMinutes: 0 },
        now,
      });
      expect(gate.blocked).toBe(true);
      expect(gate.pausedUntil).toBe(iso(60));
    });

    test('expired pause -> allowed and cleared', () => {
      const gate = evaluateHumanPause({
        meta: { aiPausedUntil: iso(-1), lastHumanReplyAt: iso(-90) },
        policy: { followUpMinutes: 0 },
        now,
      });
      expect(gate.blocked).toBe(false);
      expect(gate.clearPause).toBe(true);
      expect(gate.reason).toBe('pause_expired');
    });

    test('follow-up due while paused -> allowed and cleared', () => {
      const gate = evaluateHumanPause({
        meta: { aiPausedUntil: iso(60), lastHumanReplyAt: iso(-20) },
        policy: { followUpMinutes: 15 },
        now,
      });
      expect(gate.blocked).toBe(false);
      expect(gate.clearPause).toBe(true);
      expect(gate.reason).toBe('follow_up_due');
    });

    test('follow-up not due yet -> blocked with retryAt', () => {
      const gate = evaluateHumanPause({
        meta: { aiPausedUntil: iso(60), lastHumanReplyAt: iso(-5) },
        policy: { followUpMinutes: 15 },
        now,
      });
      expect(gate.blocked).toBe(true);
      expect(gate.retryAt).toBe(iso(10));
    });

    test('follow-up needs an anchor, otherwise the pause still blocks', () => {
      const gate = evaluateHumanPause({
        meta: { aiPausedUntil: iso(60) },
        policy: { followUpMinutes: 15 },
        now,
      });
      expect(gate.blocked).toBe(true);
    });
  });
});
