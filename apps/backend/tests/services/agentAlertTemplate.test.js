const test = require('node:test');
const assert = require('node:assert/strict');

const texts = [];
const templates = [];
let nextCreate = null;

function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
stub('../../services/orderStatusAlertService', {
  resolveActiveWhatsAppSession: async () => ({ id: 's1' }),
  dispatchWhatsAppAlert: async ({ recipients }) => {
    texts.push(...recipients.map((r) => r.phone));
    return { success: true, sent: recipients.length, results: recipients.map((r) => ({ recipient: r.phone, ok: true, messageId: 't1' })) };
  },
});
stub('../../services/whatsapp/WhatsAppMessageHandler', {
  sendText: async (_s, to, text) => { texts.push({ to, text }); return { messageId: 'x' }; },
  sendTemplateMessage: async (_s, to, name, params, options) => { templates.push({ to, name, params, options }); return { messageId: 'wt1' }; },
});
stub('../../services/whatsapp/providers/MetaCloudProvider', {
  listTemplates: async () => [{ name: 'ai_alert_1', status: 'APPROVED' }],
});
stub('../../controller/whatsappNotificationController', {
  createMetaTemplateFromLocal: async (_s, draft, category) => { nextCreate.seen = { draft, category }; return nextCreate; },
});

const alertTemplate = require('../../services/whatsapp/agentAlertTemplate');
const { buildMetaTemplatePayload } = require('../../utils/metaTemplatePayload');

const OWNER = { phone: '01000000001', name: 'owner' };
const JID = '201000000001@s.whatsapp.net';
const HOUR = 3600 * 1000;
const ago = (ms) => new Date(Date.now() - ms);

function db({ status = 'APPROVED', content = null, provider = 'META_CLOUD', lastWrote = null, recentTemplate = false, logs = [], conversations = [], questions = [], tapped = null } = {}) {
  const writes = [];
  return {
    writes,
    whatsAppSession: { findFirst: async ({ where }) => (provider === where.provider ? { id: 's1' } : null) },
    whatsAppNotificationTemplate: {
      findFirst: async () => (status ? { id: 'tp1', content, metaTemplateName: 'ai_alert_1', metaTemplateStatus: status } : null),
      create: async (a) => writes.push(['create', a.data]),
      update: async (a) => writes.push(['update', a.data]),
    },
    whatsAppContact: { findFirst: async ({ where }) => (where.jid === JID ? { lastCustomerMessageAt: lastWrote } : null) },
    whatsAppMessage: { findFirst: async () => (recentTemplate ? { id: 'm' } : null), findUnique: async () => tapped },
    activityLog: { findMany: async () => logs.map((metadata) => ({ metadata: JSON.stringify(metadata) })) },
    conversation: { findMany: async ({ where }) => conversations.filter((c) => where.id.in.includes(c.id)) },
    $queryRaw: async () => questions,
  };
}
const send = (prisma, title = 'تصعيد: العميل طالب مكالمة\nضروري') => {
  texts.length = 0;
  templates.length = 0;
  return alertTemplate.deliverAgentAlert({ companyId: 'c1', title, content: 'body', recipients: [OWNER], prisma });
};

test('window open: an ordinary message, no billed template', async () => {
  const result = await send(db({ lastWrote: ago(2 * HOUR) }));
  assert.deepEqual([texts, templates.length, result.success], [[OWNER.phone], 0, true]);
});

test('window closed: one template with the reason on a single line', async () => {
  const result = await send(db({ lastWrote: ago(30 * HOUR) }));
  assert.equal(texts.length, 0);
  assert.equal(templates.length, 1);
  assert.equal(templates[0].to, JID);
  assert.deepEqual(templates[0].params.components[0].parameters.map((p) => p.text), ['العميل طالب مكالمة ضروري', '1']);
  assert.equal(templates[0].options.metadata.source, alertTemplate.ALERT_SOURCE);
  assert.deepEqual([result.results[0].via, result.results[0].messageId, result.success], ['template', 'wt1', true]);
});

test('the chat keeps the wording Meta approved, even when ours is newer', async () => {
  await send(db({ content: 'نص أقدم: {alertSummary} ({openCount})' }));
  assert.equal(templates[0].options.templateBody, 'نص أقدم: العميل طالب مكالمة ضروري (1)');
});

test('someone who never wrote to the number also gets the template', async () => {
  await send(db());
  assert.equal(templates.length, 1);
});

test('a second alert within the hour waits and is not reported as sent', async () => {
  const result = await send(db({ recentTemplate: true }));
  assert.equal(templates.length + texts.length, 0);
  assert.deepEqual([result.success, result.reason], [false, alertTemplate.HELD]);
});

for (const [name, options] of [['not approved yet', { status: 'PENDING' }], ['no template', { status: null }], ['a QR-linked number', { provider: 'BAILEYS' }]]) {
  test(`${name}: behaves as before`, async () => {
    await send(db(options));
    assert.deepEqual([texts, templates.length], [[OWNER.phone], 0]);
  });
}

const log = (conversationId, title, extra = {}) => ({ conversationId, title, whatsapp: { results: [{ recipient: OWNER.phone, ok: false, ...extra }] } });
const conv = (id, open, name = 'منى') => ({ id, metadata: JSON.stringify({ needsHumanReview: open, needsHumanAt: '2026-12-26', reviewUrl: `https://x/${id}` }), customer: { firstName: name, lastName: '' } });
const TAPPED = { fromMe: true, sessionId: 's1', remoteJid: JID, metadata: JSON.stringify({ source: alertTemplate.ALERT_SOURCE }) };
const tap = (prisma, over = {}) => {
  texts.length = 0;
  return alertTemplate.handleAlertsButton({ companyId: 'c1', sessionId: 's1', remoteJid: JID, payload: alertTemplate.BUTTON_TEXT, contextMessageId: 'wt1', prisma, ...over });
};

test('tapping the button lists only what is still open, once per conversation', async () => {
  const result = await tap(db({
    tapped: TAPPED,
    logs: [log('a', 'تصعيد: تجاوزت المهلة (30 دقيقة) ومحدش رد'), log('a', 'تصعيد: طلب مكالمة'), log('b', 'تصعيد: اترد عليها'), log('c', 'تصعيد: وصلت نص', { ok: true })],
    conversations: [conv('a', true), conv('b', false), conv('c', true)],
  }));
  assert.equal(result.handled, true);
  assert.equal(texts.length, 1);
  assert.match(texts[0].text, /محادثات محتاجة رد: 1/);
  assert.match(texts[0].text, /منى: طلب مكالمة\nhttps:\/\/x\/a/);
  assert.doesNotMatch(texts[0].text, /اترد عليها|وصلت نص/);
});

test('open agent questions come with their codes', async () => {
  await tap(db({
    tapped: TAPPED,
    logs: [{ ...log(null, 'q'), questionCode: 'KQ-3FA9' }],
    questions: [{ id: '00000000-0000-4000-8000-000000003fa9', customer_question: 'الشحن كام؟' }],
  }));
  assert.match(texts[0].text, /KQ-3FA9: الشحن كام؟/);
});

test('nothing open is said plainly', async () => {
  await tap(db({ tapped: TAPPED }));
  assert.match(texts[0].text, /مفيش تنبيهات مفتوحة/);
});

test('the longest list still fits in one WhatsApp message', () => {
  const long = 'س'.repeat(500);
  const message = alertTemplate.buildOpenAlertsMessage({
    conversations: Array.from({ length: 30 }, () => ({ name: long, reason: long, link: `https://maxp.online/whatsapp/chat?session=${'c'.repeat(25)}&jid=201000000001%40s.whatsapp.net` })),
    questions: Array.from({ length: 30 }, () => ({ id: '00000000-0000-4000-8000-000000003fa9', customer_question: long })),
  });
  assert.ok(message.length < 4096, String(message.length));
});

for (const [name, tapped, over] of [
  ['another person', TAPPED, { remoteJid: '201222222222@s.whatsapp.net' }],
  ['a button on some other message', { ...TAPPED, metadata: null }, {}],
  ['another button', TAPPED, { payload: 'تأكيد الأوردر' }],
]) {
  test(`${name} gets no list`, async () => {
    assert.equal((await tap(db({ tapped, logs: [log('a', 'x')], conversations: [conv('a', true)] }), over)).handled, false);
    assert.equal(texts.length, 0);
  });
}

const sendStandalone = (prisma) => {
  texts.length = 0;
  templates.length = 0;
  return alertTemplate.deliverAgentAlert({ companyId: 'c1', title: 'تنبيه رصيد', content: 'الحساب: Swan', summary: 'المتبقي 75', standalone: true, recipients: [OWNER], prisma });
};

test('a standalone alert does not wait behind the hourly template', async () => {
  const result = await sendStandalone(db({ recentTemplate: true, logs: [log('a', 'تصعيد: طلب مكالمة')], conversations: [conv('a', true)] }));
  assert.equal(result.success, true);
  assert.deepEqual(templates[0].params.components[0].parameters.map((p) => p.text), ['المتبقي 75', '2']);
  assert.equal(templates[0].options.metadata.details, 'تنبيه رصيد\nالحساب: Swan');
});

test('a standalone alert without an approved template is not reported as sent', async () => {
  for (const status of ['PENDING', null]) {
    const result = await sendStandalone(db({ status }));
    assert.deepEqual([texts.length, templates.length, result.success, result.reason], [0, 0, false, 'no_template_configured']);
  }
});

test('a standalone alert goes as text in an open window or from a QR-linked number', async () => {
  for (const options of [{ status: null, lastWrote: ago(2 * HOUR) }, { provider: 'BAILEYS', status: null }]) {
    const result = await sendStandalone(db(options));
    assert.deepEqual([texts, templates.length, result.success], [[OWNER.phone], 0, true]);
  }
});

test('the button on a standalone alert shows its own details, then whatever else is open', async () => {
  const tapped = { ...TAPPED, metadata: JSON.stringify({ source: alertTemplate.ALERT_SOURCE, details: 'تنبيه رصيد\nالحساب: Swan' }) };
  await tap(db({ tapped }));
  assert.equal(texts[0].text, 'تنبيه رصيد\nالحساب: Swan');
  await tap(db({ tapped, logs: [log('a', 'تصعيد: طلب مكالمة')], conversations: [conv('a', true)] }));
  assert.match(texts[0].text, /الحساب: Swan\n\nمحادثات محتاجة رد: 1/);
});

test('submitting saves the template Meta accepted; a dropped button is refused', async () => {
  nextCreate = { metaName: 'ai_alert_9', result: { id: 55, status: 'PENDING' }, variableOrder: '[]', buttonsDropped: false };
  const prisma = db({ status: null });
  assert.deepEqual(await alertTemplate.submitAlertTemplate('c1', prisma), { ok: true, status: 'PENDING' });
  assert.equal(nextCreate.seen.category, 'UTILITY');
  assert.match(nextCreate.seen.draft.exampleValues[0], /المتبقي للصرف/);
  assert.equal('exampleValues' in prisma.writes[0][1], false);
  assert.equal(prisma.writes[0][1].metaTemplateName, 'ai_alert_9');

  nextCreate = { ...nextCreate, buttonsDropped: true };
  const refused = db({ status: null });
  assert.equal((await alertTemplate.submitAlertTemplate('c1', refused)).ok, false);
  assert.equal(refused.writes.length, 0);
});

test('asking again while pending refreshes the status and creates nothing', async () => {
  const prisma = db({ status: 'PENDING' });
  assert.deepEqual(await alertTemplate.submitAlertTemplate('c1', prisma), { ok: true, status: 'APPROVED' });
  assert.deepEqual(prisma.writes, [['update', { metaTemplateStatus: 'APPROVED' }]]);
});

test('the text Meta receives keeps both variables in order, away from the edges', () => {
  const built = buildMetaTemplatePayload({ content: alertTemplate.TEMPLATE_CONTENT, category: 'SYSTEM', eventType: 'AI_ALERT', hasButtons: true, buttons: JSON.stringify([{ type: 'QUICK_REPLY', text: alertTemplate.BUTTON_TEXT }]) });
  assert.equal(built.metaPadding, null);
  assert.equal(built.metaCategory, 'UTILITY');
  assert.match(built.bodyText, /\{\{1\}\}[\s\S]*\{\{2\}\}/);
  assert.deepEqual(built.buttonsComponent.buttons, [{ type: 'QUICK_REPLY', text: alertTemplate.BUTTON_TEXT }]);
});
