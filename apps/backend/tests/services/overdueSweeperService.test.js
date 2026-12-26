const {
  classifyOverdueConversation,
  evaluateProactiveSendGuard,
} = require('../../services/whatsapp/overdueSweeperService');

describe('overdueSweeperService', () => {
  test('classifies HUMAN_OVERDUE vs UNASSIGNED_OR_AI_MISSED accurately', () => {
    const future = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const humanPaused = classifyOverdueConversation({
      aiEnabled: false,
      metadata: JSON.stringify({ aiPausedUntil: future }),
    });
    expect(humanPaused.overdueType).toBe('HUMAN_OVERDUE');

    const aiMissed = classifyOverdueConversation({
      aiEnabled: true,
      metadata: JSON.stringify({}),
    });
    expect(aiMissed.overdueType).toBe('UNASSIGNED_OR_AI_MISSED');
  });

  test('enforces hourly rate cap to protect WhatsApp accounts', () => {
    const res = evaluateProactiveSendGuard({
      policy: { mode: 'LIVE', proactiveRateCapPerHour: 10, proactiveCooldownHours: 24 },
      sentThisHourCount: 10,
      windowOpen: true,
    });
    expect(res.allowed).toBe(false);
    expect(res.reasonCode).toBe('HOURLY_RATE_CAP_REACHED');
  });

  test('enforces per-customer 24h cooldown anti-spam protection', () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const res = evaluateProactiveSendGuard({
      policy: { mode: 'LIVE', proactiveRateCapPerHour: 20, proactiveCooldownHours: 24 },
      lastProactiveAt: twoHoursAgo,
      windowOpen: true,
    });
    expect(res.allowed).toBe(false);
    expect(res.reasonCode).toBe('CUSTOMER_COOLDOWN_ACTIVE');
  });

  test('enforces Meta 24h window policy (blocks free-text when expired without template)', () => {
    const blocked = evaluateProactiveSendGuard({
      policy: { mode: 'LIVE', proactiveRateCapPerHour: 20, proactiveCooldownHours: 24 },
      windowOpen: false,
      hasApprovedTemplate: false,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reasonCode).toBe('META_24H_WINDOW_EXPIRED');

    const withTemplate = evaluateProactiveSendGuard({
      policy: { mode: 'LIVE', proactiveRateCapPerHour: 20, proactiveCooldownHours: 24 },
      windowOpen: false,
      hasApprovedTemplate: true,
    });
    expect(withTemplate.allowed).toBe(true);
    expect(withTemplate.deliveryMode).toBe('TEMPLATE_ONLY');
  });

  test('respects SHADOW mode by preventing actual dispatch', () => {
    const res = evaluateProactiveSendGuard({
      policy: { mode: 'SHADOW', proactiveRateCapPerHour: 20, proactiveCooldownHours: 24 },
      windowOpen: true,
    });
    expect(res.allowed).toBe(true);
    expect(res.deliveryMode).toBe('SHADOW_ONLY');
  });
});
