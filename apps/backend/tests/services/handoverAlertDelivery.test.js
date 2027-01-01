const test = require('node:test');
const assert = require('node:assert/strict');

const alertPath = require.resolve('../../services/orderStatusAlertService');
require.cache[alertPath] = {
  id: alertPath,
  filename: alertPath,
  loaded: true,
  exports: {
    resolveAlertTargets: async () => ({}),
    dispatchWhatsAppAlert: async () => ({}),
    dispatchTelegramAlert: async () => ({}),
    getCompanyTeamUsers: async () => [],
    resolveActiveWhatsAppSession: async () => null,
    resolveActiveTelegramConfig: async () => null,
    mapWhatsAppFailureReason: (r) => (/131047/.test(r) ? 'outside_24h_window' : r),
  },
};

const { recordAlertDeliveryFailure } = require('../../services/handoverNotifier');

function setup({ results, inApp = 0, failedIds = [], findAfter = 0, action = 'AI_HANDOVER_ESCALATED' }) {
  const updates = [];
  let lookups = 0;
  const metadata = JSON.stringify({ kind: 'escalation', inApp, telegram: null, whatsapp: { success: true, sent: results.length, results } });
  return {
    updates,
    prisma: {
      activityLog: {
        findFirst: async () => (lookups++ < findAfter ? null : { id: 'log-1', action, metadata }),
        update: async (args) => { updates.push(args.data); },
      },
      whatsAppMessage: { findMany: async () => failedIds.map((messageId) => ({ messageId })) },
    },
  };
}
const run = (ctx) => recordAlertDeliveryFailure({
  companyId: 'c1', messageId: 'w1', reason: '131047 Re-engagement message', prisma: ctx.prisma, retryDelayMs: 1,
});

test('the only recipient was refused: the log says it did not arrive, and why', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }] });
  assert.equal(await run(ctx), true);
  const [data] = ctx.updates;
  assert.equal(data.isSuccess, false);
  assert.equal(data.errorMessage, 'outside_24h_window');
  assert.match(data.description, /لم يصل على واتساب — تصعيد بشري: آخر رسالة من المستلم أقدم من 24 ساعة/);
  const { whatsapp } = JSON.parse(data.metadata);
  assert.deepEqual([whatsapp.success, whatsapp.sent, whatsapp.results[0].ok], [false, 0, false]);
});

test('a refused notice about waiting approvals is named as one', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }], action: 'AGENT_APPROVALS_OWNER_NOTIFIED' });
  assert.equal(await run(ctx), true);
  assert.equal(ctx.updates[0].isSuccess, false);
  assert.match(ctx.updates[0].description, /لم يصل على واتساب — طلبات مستنية موافقة/);
});

test('one of two recipients was refused: the alert still counts as delivered', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }, { messageId: 'w2', ok: true }] });
  await run(ctx);
  const [data] = ctx.updates;
  assert.equal(data.isSuccess, undefined);
  assert.equal(data.description, undefined);
  assert.equal(JSON.parse(data.metadata).whatsapp.sent, 1);
});

test('two refusals arriving together leave nobody marked as reached', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }, { messageId: 'w2', ok: true }], failedIds: ['w1', 'w2'] });
  await run(ctx);
  assert.equal(JSON.parse(ctx.updates[0].metadata).whatsapp.sent, 0);
});

test('someone saw it in the app: WhatsApp is marked failed, the event is not', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }], inApp: 1 });
  await run(ctx);
  assert.equal(ctx.updates[0].isSuccess, undefined);
  assert.match(ctx.updates[0].description, /لم يصل على واتساب/);
});

test('the refusal can arrive before the log row', async () => {
  const ctx = setup({ results: [{ messageId: 'w1', ok: true }], findAfter: 1 });
  assert.equal(await run(ctx), true);
  assert.equal(ctx.updates.length, 1);
});

test('no matching log: nothing is written', async () => {
  const ctx = setup({ results: [], findAfter: 5 });
  assert.equal(await run(ctx), false);
  assert.equal(ctx.updates.length, 0);
});
