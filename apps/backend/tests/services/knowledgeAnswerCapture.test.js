const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractQuestionCode,
  stripCode,
  isFresh,
  pickQuestion,
} = require('../../services/knowledgeAnswerCapture');

const question = (id, minutesAgo = 5) => ({
  id,
  customer_question: 'سؤال',
  created_at: new Date(Date.now() - minutesAgo * 60 * 1000).toISOString(),
});

test('extractQuestionCode finds the KQ code case-insensitively', () => {
  assert.equal(extractQuestionCode('kq-ab12 الشحن كام؟'), 'KQ-AB12');
  assert.equal(extractQuestionCode('KQ-9999'), 'KQ-9999');
  assert.equal(extractQuestionCode('مفيش كود هنا'), '');
  assert.equal(extractQuestionCode(''), '');
});

test('stripCode removes the code from the captured answer', () => {
  assert.equal(stripCode('KQ-AB12 الشحن 60 جنيه'), 'الشحن 60 جنيه');
  assert.equal(stripCode('الشحن 60 جنيه'), 'الشحن 60 جنيه');
});

test('isFresh keeps questions younger than 48h and drops older ones', () => {
  assert.equal(isFresh(question('q1', 5).created_at), true);
  assert.equal(isFresh(question('q2', 60 * 49).created_at), false);
  assert.equal(isFresh(null), true);
});

test('pickQuestion returns the only fresh open question', () => {
  const pending = [question('one')];
  assert.equal(pickQuestion(pending, 'الشحن 60 جنيه')?.id, 'one');
});

test('pickQuestion requires a code when several questions are open', () => {
  const pending = [question('aaaaaaaa-0000-0000-0000-00001111'), question('b')];
  assert.equal(pickQuestion(pending, 'الشحن 60 جنيه'), null);
});

test('pickQuestion matches by code among many open questions', () => {
  const pending = [question('aaaaaaaa-0000-0000-0000-00001111'), question('b')];
  const picked = pickQuestion(pending, 'KQ-1111 الشحن 60 جنيه');
  assert.equal(picked?.id, 'aaaaaaaa-0000-0000-0000-00001111');
});

test('pickQuestion ignores stale questions when deciding uniqueness', () => {
  const pending = [question('fresh'), question('stale', 60 * 72)];
  assert.equal(pickQuestion(pending, 'الشحن 60 جنيه')?.id, 'fresh');
});
