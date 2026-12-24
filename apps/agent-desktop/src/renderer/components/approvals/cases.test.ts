import { expect, it } from 'vitest';
import type { AgentRecord, ApprovalRecord } from '@shared/contract';
import { groupCases, toCases } from './cases';

const agents = [{ id: 'a1', name: 'ندى', role: 'SUPPORT' }] as AgentRecord[];
const row = (id: string, args: object, more = {}): ApprovalRecord => ({
  id,
  tool: '',
  action_type: 'order_cancel',
  action_args: args,
  created_at: `2026-12-2${id.length}T10:00:00Z`,
  ...more,
});

it('merges repeated requests for the same thing, newest first', () => {
  const [first, ...rest] = toCases(
    [
      row('1', { order_number: '10482', reason: 'طلبت الإلغاء' }, { created_at: '2026-12-20T10:00:00Z' }),
      row('2', { order_number: '10482', reason: 'كررت الطلب', customer_phone: '555-0100' }, { created_at: '2026-12-22T10:00:00Z', agentId: 'a1' }),
    ],
    agents,
  );
  expect(rest).toEqual([]);
  expect(first).toMatchObject({ subject: 'الأوردر 10482', note: 'كررت الطلب', agent: agents[0] });
  expect(first.drafts.map((draft) => draft.id)).toEqual(['2', '1']);
});

it('never merges requests that would do different things', () => {
  const change = (id: string, price: number) => row(id, { order_number: '10482', new_price: price }, { action_type: 'order_update_details' });
  expect(toCases([change('1', 100), change('2', 90), row('3', { order_number: '10482' })], agents)).toHaveLength(3);
  expect(toCases([row('1', {}), row('2', {})], agents)).toHaveLength(2);
});

it('keeps the same request of two companies apart: closing a copy would turn down the other company\'s', () => {
  const ask = (id: string, company_id: string) => row(id, { order_number: '10482' }, { company_id });
  expect(toCases([ask('1', 'c1'), ask('2', 'c2'), ask('3', 'c2')], agents).map((item) => [item.companyId, item.drafts.length]).sort()).toEqual([
    ['c1', 1],
    ['c2', 2],
  ]);
});

it('lists the largest kind first', () => {
  const cases = toCases([row('1', { order_number: '1' }, { action_type: 'product_update_price' }), row('2', { order_number: '1' }), row('3', { order_number: '2' })], agents);
  expect(groupCases(cases).map((group) => group.cases.length)).toEqual([2, 1]);
});
