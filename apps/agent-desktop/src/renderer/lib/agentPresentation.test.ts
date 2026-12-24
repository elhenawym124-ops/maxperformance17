import { expect, it } from 'vitest';
import { agentTitle } from './agentPresentation';

it('splits a name from its job, and falls back to the role', () => {
  expect(agentTitle({ name: 'كريم — مدير النمو والولاء', role: 'GROWTH_DIRECTOR' })).toEqual({ name: 'كريم', job: 'مدير النمو والولاء' });
  expect(agentTitle({ name: 'مروة - شؤون الموظفين' })).toEqual({ name: 'مروة', job: 'شؤون الموظفين' });
  expect(agentTitle({ name: 'سليم', role: 'SHIPPING' })).toEqual({ name: 'سليم', job: 'الشحن' });
  expect(agentTitle({ name: 'سليم', role: 'X' }).job).toBe('وكيل');
  expect(agentTitle({ name: 'عباس — خبير إعلانات (Media Buyer)' }).job).toBe('خبير إعلانات');
});
