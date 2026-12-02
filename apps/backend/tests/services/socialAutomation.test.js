const {
  normalizeText,
  normalizeList,
  matchesKeyword,
  matchAutomation,
  pickVariant,
  renderTemplate,
  isStopMessage,
  limitReason,
  MAX_RUNS_PER_PERSON_DAY,
  MAX_RUNS_PER_PERSON_MONTH,
} = require('../../services/social/socialAutomationService');

const { describe, it } =
  typeof global.describe === 'function' && typeof global.it === 'function'
    ? { describe: global.describe, it: global.it }
    : require('node:test');
const assert = require('node:assert');

const check = (actual, expected, message) => {
  assert.deepStrictEqual(actual, expected, message);
};

describe('socialAutomationService — matching', () => {
  it('normalizes Arabic/English text and list input', () => {
    check(normalizeText('  سعر   كام؟ '), 'سعر كام؟');
    check(normalizeList('سعر\nالشحن, سعر'), ['سعر', 'الشحن', 'سعر']);
  });

  it('contains matches a keyword anywhere', () => {
    assert.strictEqual(matchesKeyword('عايز أعرف السعر', 'السعر', 'contains'), true);
    assert.strictEqual(matchesKeyword('عايز أعرف السعر', 'الشحن', 'contains'), false);
  });

  it('word matching does not match inside another word', () => {
    assert.strictEqual(matchesKeyword('السعر كام', 'سعر', 'word'), false);
    assert.strictEqual(matchesKeyword('كام سعر الشحن', 'سعر', 'word'), true);
    assert.strictEqual(matchesKeyword('price please', 'price', 'word'), true);
    assert.strictEqual(matchesKeyword('priceless', 'price', 'word'), false);
  });

  it('exact matching compares the whole normalized comment', () => {
    assert.strictEqual(matchesKeyword('  السعر  ', 'السعر', 'exact'), true);
    assert.strictEqual(matchesKeyword('السعر كام', 'السعر', 'exact'), false);
  });

  it('returns null when an excluded keyword is present', () => {
    const rule = {
      matchType: 'contains',
      keywords: 'سعر',
      excludeKeywords: 'غالي',
    };
    check(matchAutomation('السعر غالي', rule), null);
    check(matchAutomation('السعر كام', rule), 'سعر');
  });

  it('any matches every non-empty comment and skips empty ones', () => {
    check(matchAutomation('أي حاجة', { matchType: 'any', keywords: '' }), '*');
    check(matchAutomation('   ', { matchType: 'any', keywords: '' }), null);
  });

  it('no keywords means no match for non-any rules', () => {
    check(matchAutomation('السعر كام', { matchType: 'contains', keywords: '' }), null);
  });
});

describe('socialAutomationService — templates and limits', () => {
  it('renders the supported placeholders', () => {
    check(
      renderTemplate('أهلاً {{name}}، {{keyword}} — {{comment}}', {
        name: 'منة',
        keyword: 'سعر',
        comment: 'السعر كام؟',
      }),
      'أهلاً منة، سعر — السعر كام؟'
    );
  });

  it('picks a variant deterministically', () => {
    check(pickVariant('أولاً ||| ثانياً', () => 0), 'أولاً');
    check(pickVariant('أولاً ||| ثانياً', () => 0.99), 'ثانياً');
    check(pickVariant('', () => 0.5), '');
  });

  it('detects STOP opt-out in Arabic and English', () => {
    assert.strictEqual(isStopMessage('STOP'), true);
    assert.strictEqual(isStopMessage(' stop '), true);
    assert.strictEqual(isStopMessage('إيقاف'), true);
    assert.strictEqual(isStopMessage('عايز أشتري'), false);
  });

  it('blocks the second run for the same person in a day', () => {
    check(limitReason({ runsToday: 0, runsMonth: 0 }), null);
    assert.ok(limitReason({ runsToday: MAX_RUNS_PER_PERSON_DAY, runsMonth: 1 }));
    assert.ok(limitReason({ runsToday: 0, runsMonth: MAX_RUNS_PER_PERSON_MONTH }));
  });
});
