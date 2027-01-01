'use strict';
/** The filter once deleted every comment holding an everyday word, for every company, with the setting off. */
const { decideCommentFilter } = require('../../services/comments/moderation');

const on = (negativeKeywords, negativeCommentAction = 'hide') => ({ autoFilterEnabled: true, negativeKeywords, negativeCommentAction });

test.each([
  'انتو شغالين النهارده؟', 'مقاس 42 واسع ولا ضيق؟', 'ابني ضعيف في الانجليزي ينفع يشترك؟', 'هو غالي شوية بس حلو',
  'في منصب شاغر؟', 'الوزن تقيل ولا خفيف؟', 'مفيش رد على الخاص', 'تأخير التوصيل كام يوم', 'بكام؟', '', null,
])('leaves an ordinary comment alone: %s', (text) => {
  expect(decideCommentFilter(text, { page: null, company: null })).toBeNull();
  expect(decideCommentFilter(text, { page: { autoFilterEnabled: false, negativeKeywords: 'بكام,غالي,ضعيف' } })).toBeNull();
});

test.each(['دول نصابين', 'نصاااابين اوعى تشتري', 'ناس نصّابين', 'والنصابين كتير', 'يا حرامية', 'شركة نصب واحتيال'])('hides an insult, never deletes it: %s', (text) => {
  expect(decideCommentFilter(text)).toMatchObject({ action: 'hide' });
});

test('uses the words and the action of the page, then of the company', () => {
  expect(decideCommentFilter('السعر غالي', { page: on('غالي', 'delete'), company: on('غالي') })).toEqual({ keyword: 'غالي', action: 'delete' });
  expect(decideCommentFilter('منافس احسن', { page: on('غالي'), company: on('منافس،رخيص') })).toEqual({ keyword: 'منافس', action: 'hide' });
});

test('matches whole words and phrases only', () => {
  const page = on('غالي\nخدمة سيئة');
  expect(decideCommentFilter('شغالين؟', { page })).toBeNull();
  expect(decideCommentFilter('الخدمة السيئة', { page })).toBeNull();
  expect(decideCommentFilter('بصراحة خدمه سيئه جدا', { page })?.keyword).toBe('خدمة سيئة');
  expect(decideCommentFilter('والغالي تمنه فيه', { page })?.keyword).toBe('غالي');
});
