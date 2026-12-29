import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { Product } from '../../shared/contract';
import { SearchBox } from '../components/SearchBox';
import { PaymentDialog } from '../components/SaleDialogs';
import { guardScans } from './scanGuard';

let stop: () => void;
let clock = 0;
const stray = vi.fn();

beforeEach(() => {
  stray.mockClear();
  clock += 10_000;
  stop = guardScans(stray);
});
afterEach(() => {
  stop();
  cleanup();
});

const press = (init: KeyboardEventInit, gap: number) => {
  const target = document.activeElement as HTMLElement;
  const event = createEvent.keyDown(target, init);
  clock += gap;
  Object.defineProperty(event, 'timeStamp', { value: clock });
  const goesOn = fireEvent(target, event);
  if (goesOn && target instanceof HTMLInputElement && init.key?.length === 1) {
    fireEvent.change(target, { target: { value: target.value + init.key } });
  }
  if (goesOn && init.key === 'Enter' && target instanceof HTMLInputElement) target.form?.requestSubmit();
  if (goesOn && init.key === 'Enter' && target instanceof HTMLButtonElement) target.click();
};
const type = (keys: [key: string, code: string][], gap: number, end = 'Enter') => {
  clock += 1000;
  for (const [key, code] of keys) press({ key, code }, gap);
  press({ key: end, code: end }, gap);
};
const digits = (text: string) => [...text].map((digit): [string, string] => [digit, `Digit${digit}`]);

describe('with the payment dialog open', () => {
  const onPay = vi.fn();
  beforeEach(() => {
    onPay.mockClear();
    render(<PaymentDialog total={60} busy={false} error="" onPay={onPay} onClose={() => {}} />);
  });

  test('a scanned product does not pay for the sale', () => {
    type(digits('100'), 120, 'Shift');
    type(digits('6221033101234'), 8);
    expect(onPay).not.toHaveBeenCalled();
    expect(stray).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText<HTMLInputElement>('المستلم').value).toBe('100');
  });

  test('nor one with a short code', () => {
    type(digits('200'), 8);
    expect(onPay).not.toHaveBeenCalled();
    expect(stray).toHaveBeenCalledTimes(1);
  });

  test('nor by card, where the button has the focus', () => {
    fireEvent.click(screen.getByText('فيزا'));
    screen.getByText('تأكيد الدفع').focus();
    type(digits('6221033101234'), 8);
    expect(onPay).not.toHaveBeenCalled();
  });

  test('an amount typed by hand does', () => {
    type(digits('200'), 90);
    expect(onPay).toHaveBeenCalledWith([{ method: 'CASH', amount: 60 }], 200);
    expect(stray).not.toHaveBeenCalled();
  });

  test('even typed very fast', () => {
    type(digits('200'), 40);
    expect(onPay).toHaveBeenCalledTimes(1);
  });
});

describe('a field that expects a code', () => {
  const onSubmit = vi.fn();
  const Code = () => {
    const [text, setText] = useState('');
    return (
      <form onSubmit={(event) => { event.preventDefault(); onSubmit(text); }}>
        <input autoFocus data-scan="fill" value={text} onChange={(event) => setText(event.target.value)} />
      </form>
    );
  };
  // "K1-261228" from a scanner while Windows types Arabic.
  const receipt: [string, string][] = [['ن', 'KeyK'], ['1', 'Digit1'], ['-', 'Minus'], ...digits('261228')];
  beforeEach(() => onSubmit.mockClear());

  test.each(['Enter', 'Tab'])('gets it in Latin letters, ended by %s', (end) => {
    render(<Code />);
    type(receipt, 8, end);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('k1-261228');
    expect(stray).not.toHaveBeenCalled();
  });
});

describe('the search box', () => {
  const shirt: Product = {
    id: 'a', name: 'قميص', sku: null, barcode: '6221033101234', price: 60, stock: 9, trackInventory: true, mainImage: null, category: null, variants: [], removed: false,
  };
  const onFound = vi.fn();
  const onUnknown = vi.fn();
  const Box = () => {
    const [query, setQuery] = useState('');
    return (
      <SearchBox products={new Map([[shirt.id, shirt]])} loading={false} results={[shirt]} query={query} active onQuery={setQuery}
        onFound={(product) => onFound(product.id)} onReceipt={() => {}} onUnknown={onUnknown} />
    );
  };
  const box = () => screen.getByRole<HTMLInputElement>('textbox');
  beforeEach(() => {
    onFound.mockClear();
    onUnknown.mockClear();
    render(<Box />);
  });

  test.each(['Enter', 'Tab'])('takes a scan ended by %s, whatever was typed before it', (end) => {
    type([['ش', 'KeyA'], ['ن', 'KeyK']], 120, 'Shift');
    type(digits('6221033101234'), 8, end);
    expect(onFound.mock.calls).toEqual([['a']]);
    expect(box().value).toBe('');
  });

  test('a scanner that pauses half way still sells the right thing', () => {
    for (const split of [4, 9]) {
      type(digits('6221033101234').slice(0, split), 8, 'Shift');
      type(digits('6221033101234').slice(split), 8);
    }
    expect(onFound.mock.calls).toEqual([['a'], ['a']]);
    expect(onUnknown).not.toHaveBeenCalled();
  });

  test('part of a code sells nothing and does not spoil the next scan', () => {
    type(digits('62210331'), 8);
    expect(onFound).not.toHaveBeenCalled();
    expect(onUnknown).toHaveBeenCalledWith('62210331');
    type(digits('6221033101234'), 8);
    expect(onFound).toHaveBeenCalledTimes(1);
  });

  test('typing by hand still picks the only product left', () => {
    type(digits('62210331'), 120);
    expect(onFound).toHaveBeenCalledTimes(1);
  });
});
