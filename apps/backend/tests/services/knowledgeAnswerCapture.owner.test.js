const test = require('node:test');
const assert = require('node:assert/strict');

// Replays a real owner conversation (2026-12-25) without a database,
// a WhatsApp session or the AI service.
const sent = [];
const recorded = [];
let failRecording = false;

function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

stub('../../services/orderStatusAlertService', {
  resolveAlertTargets: async () => ({
    whatsAppRecipients: [{ phone: '01000000001', name: 'owner' }],
    userIds: [],
    telegramChatIds: ['777'],
  }),
  resolveActiveWhatsAppSession: async () => ({ id: 'default-session' }),
  resolveActiveTelegramConfig: async () => null,
  getCompanyTeamUsers: async () => [],
  dispatchWhatsAppAlert: async () => ({}),
  dispatchTelegramAlert: async () => ({}),
  mapWhatsAppFailureReason: (r) => r,
});
stub('../../services/aiServiceAdminClient', {
  request: async (_method, path, body) => {
    if (failRecording) throw new Error('down');
    recorded.push({ id: path.split('/')[2], answer: body.answer });
    return { status: 'answered' };
  },
});
stub('../../services/whatsapp/WhatsAppMessageHandler', {
  sendText: async (sessionId, to, text) => { sent.push({ sessionId, to, text }); return { messageId: 'x' }; },
});

const { tryCaptureInboundAnswer, clearAnswererCache } = require('../../services/knowledgeAnswerCapture');

const OLD = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString();
const NOW = new Date().toISOString();
const q = (suffix, text, createdAt = OLD) => ({ id: `00000000-0000-4000-8000-00000000${suffix}`, customer_question: text, created_at: createdAt });

function fakePrisma(questions, quoted = {}) {
  return {
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join('?');
      if (sql.includes('COUNT(*)')) return [{ count: questions.length }];
      if (sql.includes('RIGHT(id::text')) return questions.filter((x) => x.id.slice(-4).toUpperCase() === values[1]);
      return questions.slice(0, values[1]);
    },
    whatsAppMessage: { findUnique: async ({ where }) => quoted[where.messageId] || null },
    activityLog: { create: async () => ({}) },
    company: { findUnique: async () => ({ settings: null }) },
  };
}

const SEVEN = ['3fa9', '2ebd', '29ad', '428c', 'f42f', '7dc5', 'aaaa'].map((s, i) => q(s, `سؤال رقم ${i + 1}؟`));

function ask(text, questions, extra = {}) {
  sent.length = 0;
  recorded.length = 0;
  failRecording = false;
  clearAnswererCache();
  return tryCaptureInboundAnswer({
    companyId: 'c1', text, phone: '201000000001', sessionId: 's-owner', prisma: fakePrisma(questions, extra.quoted), ...extra,
  });
}

for (const text of ['صباح الخير', 'ايه الاسئله', 'ايه الخمس اسئله', 'الأسئلة المفتوحة؟']) {
  test(`"${text}" gets one reply with the questions, their codes and the real count`, async () => {
    const result = await ask(text, SEVEN);
    assert.equal(result.handled, true);
    assert.equal(result.captured, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].sessionId, 's-owner');
    assert.match(sent[0].text, /المفتوحة: 7 \(دي آخر 5\)/);
    assert.match(sent[0].text, /KQ-3FA9: سؤال رقم 1/);
    assert.match(sent[0].text, /ai-knowledge-questions/);
    assert.equal(recorded.length, 0);
  });
}

for (const text of ['مش فاهم قصدك', 'عندي أسئلة عن الاشتراك', 'الوينتر كامب هيبدأ 16/1 وسعره 1500 جنيه']) {
  test(`"${text}" is left to the agent, with no nagging reply`, async () => {
    const result = await ask(text, SEVEN);
    assert.equal(result.handled, false);
    assert.equal(sent.length, 0);
    assert.equal(recorded.length, 0);
  });
}

test('a code finds its question even when it is older than the listed five', async () => {
  const result = await ask('KQ-AAAA: أيوه فيه شهادة', SEVEN);
  assert.equal(result.captured, true);
  assert.deepEqual(recorded, [{ id: SEVEN[6].id, answer: 'أيوه فيه شهادة' }]);
  assert.equal(sent.length, 1);
});

test('several coded lines are stored each under its own question, with one reply', async () => {
  const result = await ask('KQ-3FA9 اللينك هيتبعت\nKQ-2EBD مش شرط لاب توب', SEVEN);
  assert.equal(result.captured, true);
  assert.deepEqual(recorded.map((r) => r.answer), ['اللينك هيتبعت', 'مش شرط لاب توب']);
  assert.equal(sent.length, 1);
});

test('several codes in one sentence are refused instead of guessed', async () => {
  const result = await ask('اللينك هيتبعت KQ-3FA9 ومش شرط لاب KQ-2EBD', SEVEN);
  assert.equal(result.handled, true);
  assert.equal(recorded.length, 0);
  assert.equal(sent.length, 1);
});

test('a voice swipe-reply answers the quoted question and echoes the transcript', async () => {
  const result = await ask('أيوه لازم لاب توب', SEVEN, {
    quotedMessageId: 'm1',
    heardFromVoice: true,
    quoted: { m1: { fromMe: true, content: '❓ سؤال من الإيجنت (KQ-29AD)\nلازم لاب؟' } },
  });
  assert.equal(result.captured, true);
  assert.equal(recorded[0].id, SEVEN[2].id);
  assert.match(sent[0].text, /اتسجل من الفويس: «أيوه لازم لاب توب»/);
});

test('quoting the list itself does not pick a question', async () => {
  const result = await ask('مش فاهم قصدك', SEVEN, {
    quotedMessageId: 'm2',
    quoted: { m2: { fromMe: true, content: 'KQ-3FA9: ..\nKQ-2EBD: ..' } },
  });
  assert.equal(result.handled, false);
  assert.equal(recorded.length, 0);
});

test('the only fresh question takes a plain answer, but not a greeting or a question', async () => {
  const one = [q('3fa9', 'الشحن كام؟', NOW)];
  assert.equal((await ask('الشحن 60 جنيه', one)).captured, true);
  assert.equal((await ask('صباح الخير', one)).captured, false);
  assert.equal((await ask('الديمو داي امتى؟', one)).captured, false);
  assert.equal(recorded.length, 0);
});

test('a failed save is reported once and never claimed as saved', async () => {
  const run = ask('KQ-3FA9 اللينك هيتبعت', SEVEN);
  failRecording = true;
  const result = await run;
  assert.equal(result.captured, false);
  assert.equal(result.handled, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /تعذر حفظ/);
});

test('a customer is never captured', async () => {
  const result = await ask('ايه الاسئله', SEVEN, { phone: '201111111111' });
  assert.equal(result.handled, false);
  assert.equal(sent.length, 0);
});
