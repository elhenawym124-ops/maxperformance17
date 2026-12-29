import { act, renderHook, waitFor } from '@testing-library/react';
import type { KitchenTicket } from '../../shared/contract';
import { DEFAULT_DEVICE } from '../../shared/contract';
import { useSelling } from './useSelling';

const ticket: KitchenTicket = {
  id: 't', kind: 'NEW', orderNo: '7', tableName: null, serviceType: 'TAKEAWAY', customerName: null, by: 'كريم', at: '2026-12-29T10:00:00Z',
  lines: [{ name: 'لاتيه', qty: 1, modifiers: [], notes: '', categoryId: null }],
};

test('a ticket the kitchen did not get is still there after the program restarts', async () => {
  let left: unknown = { ticket, stations: ['البار'] };
  const ok = (data: unknown) => Promise.resolve({ ok: true, data });
  window.cashier = { device: () => ok(DEFAULT_DEVICE), pendingSale: () => ok(null), printTicket: () => ok(left) } as never;
  const start = (registerId: string) =>
    renderHook(() => useSelling({ registerId, onSold: () => {}, onRefused: () => false, onShiftGone: () => {} }));

  const first = start('r1');
  await act(async () => void (await first.result.current.printTicket(ticket)));
  expect(first.result.current.unprinted).toHaveLength(1);
  first.unmount();

  expect(start('r2').result.current.unprinted).toHaveLength(0);
  const second = start('r1');
  expect(second.result.current.unprinted[0].stations).toEqual(['البار']);

  left = null;
  act(() => second.result.current.retryTickets());
  await waitFor(() => expect(second.result.current.unprinted).toHaveLength(0));
  second.unmount();
  expect(start('r1').result.current.unprinted).toHaveLength(0);
});
