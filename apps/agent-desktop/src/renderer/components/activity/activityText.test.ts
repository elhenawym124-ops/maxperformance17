import { expect, it } from 'vitest';
import { activityDayHeading, activitySentence, activityTime } from './activityText';

it('formats all activity sentences in Arabic', () => {
  expect(activitySentence({ action: 'open', target: '', where: 'https://a.example/' })).toBe('فتح صفحة');
  expect(activitySentence({ action: 'snapshot', target: '', where: '' })).toBe('قرأ الصفحة');
  expect(activitySentence({ action: 'click', target: 'حفظ', where: '' })).toBe('ضغط على «حفظ»');
  expect(activitySentence({ action: 'click', target: '', where: '' })).toBe('ضغط على عنصر');
  expect(activitySentence({ action: 'type', target: 'input[name=q]', where: '', count: 5 })).toBe('كتب نصًا بطول 5 في حقل');
  expect(activitySentence({ action: 'type', target: 'input[name=q]', where: '' })).toBe('كتب في حقل');
  expect(activitySentence({ action: 'screenshot', target: '', where: '' })).toBe('صوّر الصفحة');
  expect(activitySentence({ action: 'close_profile', target: '', where: '' })).toBe('أغلق المتصفح');
  expect(activitySentence({ action: 'call_tool', target: 'query_db', where: '' })).toBe('شغّل الأداة «query_db»');
  expect(activitySentence({ action: 'call_tool', target: 'query_db', where: 'قاعدة المخزن' })).toBe('شغّل الأداة «query_db» من «قاعدة المخزن»');
});

it('formats HH:MM local time and day headings', () => {
  const now = new Date(2026, 11, 29, 14, 5, 0);
  const today = new Date(2026, 11, 29, 9, 7, 0);
  const yesterday = new Date(2026, 11, 28, 22, 30, 0);
  const older = new Date(2026, 11, 20, 8, 0, 0);

  expect(activityTime(today.toISOString())).toBe('09:07');
  expect(activityTime('invalid')).toBe('');
  expect(activityDayHeading(today.toISOString(), now)).toBe('اليوم');
  expect(activityDayHeading(yesterday.toISOString(), now)).toBe('أمس');
  expect(activityDayHeading(older.toISOString(), now)).toBe('الأحد، 20 ديسمبر');
});
