import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Payment } from '../../shared/contract';
import { fromInputs, lastDay, PRESETS, toInput } from '../lib/period';
import { cashMoves } from '../lib/useSelling';
import { PaymentDialog } from './SaleDialogs';

afterEach(cleanup);

function pay(total: number, credit: number, act: () => void = () => {}) {
  let paid: [Payment[], number | null] | undefined;
  render(<PaymentDialog total={total} credit={credit} busy={false} error="" onClose={() => {}} onPay={(...args) => {
    paid = args;
  }} />);
  act();
  const change = screen.queryByTestId('change')?.textContent;
  fireEvent.submit(document.querySelector('form') as HTMLElement);
  cleanup();
  return { payments: paid?.[0], cash: paid?.[1], change };
}

test('goods brought back pay first, the rest any way', () => {
  expect(pay(150, 100, () => fireEvent.change(screen.getByLabelText('المستلم'), { target: { value: '100' } })))
    .toEqual({ payments: [{ method: 'CASH', amount: 150 }], cash: 100, change: '50.00' });
  expect(pay(150, 100, () => fireEvent.click(screen.getByText('فيزا'))).payments).toEqual([{ method: 'CASH', amount: 100 }, { method: 'CARD', amount: 50 }]);
});

test('when they were worth more, the difference goes back', () => {
  expect(pay(60, 100)).toEqual({ payments: [{ method: 'CASH', amount: 60 }], cash: 0, change: '40.00' });
  expect(pay(100, 100)).toEqual({ payments: [{ method: 'CASH', amount: 100 }], cash: 0, change: '0.00' });
});

test('an ordinary sale is untouched', () => {
  expect(pay(60, 0)).toEqual({ payments: [{ method: 'CASH', amount: 60 }], cash: 60, change: '0.00' });
  expect(pay(0, 0)).toEqual({ payments: [], cash: 0, change: '0.00' });
});

test('the drawer opens only when cash moves', () => {
  const cash = (amount: number) => ({ method: 'CASH' as const, amount });
  const card = (amount: number) => ({ method: 'CARD' as const, amount });
  expect(cashMoves({ payments: [cash(60)], total: 60, change: 0 })).toBe(true);
  expect(cashMoves({ payments: [card(60)], total: 60, change: 0 })).toBe(false);
  // Swaps: the same price, cheaper, the rest by card, the rest split.
  expect(cashMoves({ payments: [cash(100)], credit: 100, total: 100, change: 0 })).toBe(false);
  expect(cashMoves({ payments: [cash(60)], credit: 100, total: 60, change: 40 })).toBe(true);
  expect(cashMoves({ payments: [cash(100), card(50)], credit: 100, total: 150, change: 0 })).toBe(false);
  expect(cashMoves({ payments: [cash(120), card(30)], credit: 100, total: 150, change: 0 })).toBe(true);
});

test('periods', () => {
  const now = new Date(2026, 2, 1, 13, 5);
  const days = PRESETS.map(({ period }) => [toInput(period(now).from), toInput(lastDay(period(now)))]);
  expect(days).toEqual([['2026-03-01', '2026-03-01'], ['2026-02-28', '2026-02-28'], ['2026-02-23', '2026-03-01'], ['2026-03-01', '2026-03-01']]);
  const typed = fromInputs('2026-02-27', '2026-02-28');
  expect(typed?.to).toEqual(new Date(2026, 2, 1));
  expect(fromInputs('2026-02-28', '2026-02-27')).toBeNull();
  expect(fromInputs('', '2026-02-27')).toBeNull();
});
