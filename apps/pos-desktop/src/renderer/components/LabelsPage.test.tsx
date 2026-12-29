import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_DEVICE, type DeviceSettings, type Label, type Product, type Result } from '../../shared/contract';
import { SCAN } from '../lib/scanGuard';
import { LabelsPage } from './LabelsPage';

const shirt: Product = {
  id: 'p1', name: 'قميص', sku: null, barcode: null, price: 200, stock: 10, trackInventory: true, mainImage: null, category: null, removed: false,
  variants: [
    { id: 'v-m', name: 'M', sku: null, barcode: '6221033101111', price: null, stock: 5, trackInventory: true },
    { id: 'v-l', name: 'L', sku: null, barcode: '6221033102222', price: 250, stock: 0, trackInventory: true },
  ],
};
const scarf: Product = {
  id: 'p2', name: 'طرحة', sku: null, barcode: '6221033103333', price: 80, stock: 7, trackInventory: false, mainImage: null, category: null, variants: [], removed: false,
};
const products = new Map<string, Product>([[shirt.id, shirt], [scarf.id, scarf]]);
const device: DeviceSettings = { ...DEFAULT_DEVICE, labelPrinterName: 'Zebra', labelSize: '38x25' };

const ok = <T,>(data: T): Promise<Result<T>> => Promise.resolve({ ok: true, data });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function setup(printLabels = vi.fn((_labels: Label[]): Promise<Result<null>> => ok(null))) {
  const saveDevice = vi.fn((patch: Partial<DeviceSettings>) => ok({ ...device, ...patch }));
  window.cashier = { printers: () => ok(['Zebra']), saveDevice, printLabels } as never;
  const onDevice = vi.fn();
  const onClose = vi.fn();
  render(<LabelsPage products={products} device={device} onDevice={onDevice} onClose={onClose} />);
  await screen.findByRole('option', { name: 'Zebra' });
  return { printLabels, saveDevice, onDevice, onClose };
}

test('prints two sizes in batches of 50 with price null when toggle is off', async () => {
  const { printLabels } = await setup();
  fireEvent.change(screen.getByLabelText('عدد ملصقات قميص M'), { target: { value: '40' } });
  fireEvent.change(screen.getByLabelText('عدد ملصقات قميص L'), { target: { value: '20' } });
  fireEvent.click(screen.getByLabelText('السعر'));
  fireEvent.click(screen.getByRole('button', { name: 'طباعة 60 ملصق' }));

  await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(2));
  const [first] = printLabels.mock.calls[0];
  const [second] = printLabels.mock.calls[1];
  expect(first).toHaveLength(50);
  expect(second).toHaveLength(10);
  expect(first.slice(0, 40).every((row) => row.detail === 'M' && row.code === '6221033101111' && row.price === null)).toBe(true);
  expect(first.slice(40).every((row) => row.detail === 'L' && row.code === '6221033102222' && row.price === null)).toBe(true);
  expect(second.every((row) => row.detail === 'L' && row.code === '6221033102222' && row.price === null)).toBe(true);
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص M').value).toBe(''));
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص L').value).toBe('');
});

test('stops on batch failure and keeps only unprinted count', async () => {
  const printLabels = vi.fn((_labels: Label[]): Promise<Result<null>> => ok(null))
    .mockImplementationOnce(() => ok(null))
    .mockImplementationOnce(() => Promise.resolve({ ok: false, error: { message: 'الطابعة وقفت', status: 500 } }));
  await setup(printLabels);

  fireEvent.change(screen.getByLabelText('عدد ملصقات قميص M'), { target: { value: '40' } });
  fireEvent.change(screen.getByLabelText('عدد ملصقات قميص L'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'طباعة 60 ملصق' }));

  expect((await screen.findByRole('alert')).textContent).toBe('الطابعة وقفت');
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص M').value).toBe('');
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص L').value).toBe('10');
});

test('fill from stock skips untracked and empty stock', async () => {
  await setup();
  fireEvent.click(screen.getByRole('button', { name: 'العدد = المخزون' }));

  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص M').value).toBe('5');
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص L').value).toBe('');
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات طرحة').value).toBe('');
});

test('scan event adds one to that size and clears search', async () => {
  await setup();
  const search = screen.getByLabelText<HTMLInputElement>('بحث أو باركود');
  fireEvent.change(search, { target: { value: 'قم' } });
  fireEvent(search, new CustomEvent<string[]>(SCAN, { detail: ['6221033102222', '6221033102222'] }));

  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص L').value).toBe('1');
  expect(screen.getByLabelText<HTMLInputElement>('عدد ملصقات قميص M').value).toBe('');
  expect(search.value).toBe('');
});
