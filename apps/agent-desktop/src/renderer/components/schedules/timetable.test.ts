import { expect, it } from 'vitest';
import type { ScheduleItem } from '@shared/contract';
import { taskLabel, timetableAr } from './timetable';

const says = (item: Partial<ScheduleItem>) => timetableAr(item as ScheduleItem);
const cron = (cronExpression: string) => says({ scheduleType: 'CRON', cronExpression });

it.each([
  ['0 9 * * *', 'كل يوم الساعة 09:00'],
  ['30 20 * * 5', 'كل الجمعة الساعة 20:30'],
  ['0 10 * * 0,3', 'كل الأحد والأربعاء الساعة 10:00'],
  ['0 8 1 * *', 'يوم 1 من كل شهر الساعة 08:00'],
  ['*/15 * * * *', 'كل 15 دقيقة'],
  ['0 */2 * * *', 'كل ساعتين'],
  ['0 * * * *', 'كل ساعة'],
])('reads %s', (expression, text) => expect(cron(expression)).toBe(text));

it.each(['0 9 * 3 *', '0 9 1-5 * *', '*/5 9 * * *', 'later', ''])('never guesses at %j', (expression) => expect(cron(expression)).toBe('موعد خاص'));

it('counts days and minutes in Arabic', () => {
  expect(says({ scheduleType: 'DAILY', targetTime: '20:00' })).toBe('كل يوم الساعة 20:00');
  expect(says({ scheduleType: 'DAILY', every: 3, targetTime: '20:00' })).toBe('كل 3 أيام الساعة 20:00');
  expect(says({ scheduleType: 'INTERVAL', intervalMinutes: 180 })).toBe('كل 3 ساعات');
  expect(says({ scheduleType: 'INTERVAL', intervalMinutes: 45 })).toBe('كل 45 دقيقة');
  expect(says({ scheduleType: 'ONCE' })).toBe('مرة واحدة');
});

it('names the day of a weekly task only when it runs every week', () => {
  expect(says({ scheduleType: 'WEEKLY', dayOfWeek: 'SUNDAY', targetTime: '09:00' })).toBe('كل الأحد الساعة 09:00');
  expect(says({ scheduleType: 'WEEKLY', dayOfWeek: 'SUNDAY', every: 1, targetTime: '09:00' })).toBe('كل الأحد الساعة 09:00');
  expect(says({ scheduleType: 'WEEKLY', dayOfWeek: 'SUNDAY', every: 3, targetTime: '09:00' })).toBe('كل 3 أسابيع الساعة 09:00');
  expect(says({ scheduleType: 'WEEKLY', targetTime: '09:00' })).toBe('كل أسبوع الساعة 09:00');
});

it('names a kind of work, and never shows a raw one', () => {
  expect(taskLabel('COMPETITOR')).toBe('متابعة المنافسين');
  expect(taskLabel('SOME_NEW_TASK')).toBe('مهمة مجدولة');
});
