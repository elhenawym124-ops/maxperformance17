// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Receipt, SaleRequest } from '../shared/contract';

const { axiosRequest, folder } = vi.hoisted(() => ({ axiosRequest: vi.fn(), folder: { path: '' } }));
vi.mock('axios', () => ({ default: { request: axiosRequest } }));
vi.mock('electron', () => ({
  app: { getPath: () => folder.path, getVersion: () => '0' },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (text: string) => Buffer.from(`enc:${text}`), decryptString: (data: Buffer) => data.toString().slice(4) },
}));

import { login, sell } from './api';
import { device, initStore, pendingSale, session } from './store';

const sale = (id: string) => ({ clientSaleId: id }) as SaleRequest;
const receipt = {} as Receipt;
const saved = { data: { data: { sale: { receiptNumber: 'K1-1', soldAt: 'x' } } } };
const lost = { code: 'ECONNRESET' };
const offline = { code: 'ECONNREFUSED' };
const refused = { response: { status: 409, data: { code: 'OUT_OF_STOCK', message: 'خلص' } } };
const attempt = (id = 's1') => sell(sale(id), receipt, [0, 0]);

beforeEach(() => {
  folder.path = fs.mkdtempSync(path.join(os.tmpdir(), 'cashier-'));
  axiosRequest.mockReset();
  initStore();
  session.start('t', 'r', { id: 'u', name: 'n', email: 'e', companyId: 'c1' }, 'https://maxp.online');
});
afterEach(() => fs.rmSync(folder.path, { recursive: true, force: true }));

test('a lost answer is asked for again with the same id', async () => {
  axiosRequest.mockRejectedValueOnce(lost).mockResolvedValueOnce(saved);
  await expect(attempt()).resolves.toMatchObject({ receiptNumber: 'K1-1' });
  expect(axiosRequest.mock.calls.map(([config]) => config.data.clientSaleId)).toEqual(['s1', 's1']);
  expect(pendingSale.get()).toBeNull();
});

test('a sale in doubt survives a restart and blocks a different one', async () => {
  axiosRequest.mockRejectedValue(lost);
  await expect(attempt()).rejects.toMatchObject({ uncertain: true });
  initStore();
  expect(pendingSale.get()?.request.clientSaleId).toBe('s1');
  await expect(attempt('s2')).rejects.toMatchObject({ status: 409 });
  // Still in doubt when the line is fully down on the next try.
  axiosRequest.mockRejectedValue(offline);
  await expect(attempt()).rejects.toMatchObject({ uncertain: true });
  expect(pendingSale.get()).not.toBeNull();
  axiosRequest.mockRejectedValue(refused);
  await expect(attempt()).rejects.toMatchObject({ code: 'OUT_OF_STOCK', uncertain: false });
  expect(pendingSale.get()).toBeNull();
});

test('one lost answer among refusals to connect is still in doubt', async () => {
  axiosRequest.mockRejectedValueOnce(lost).mockRejectedValue(offline);
  await expect(attempt()).rejects.toMatchObject({ uncertain: true });
});

test('a sale that never left the machine is not in doubt', async () => {
  axiosRequest.mockRejectedValue(offline);
  await expect(attempt()).rejects.toMatchObject({ uncertain: false, status: 0 });
  expect(pendingSale.get()).toBeNull();
});

test('a proxy error is in doubt, our own error is not', async () => {
  axiosRequest.mockRejectedValue({ response: { status: 502, data: '<html>' } });
  await expect(attempt()).rejects.toMatchObject({ uncertain: true });
  axiosRequest.mockRejectedValue({ response: { status: 500, data: { message: 'حدث خطأ' } } });
  await expect(attempt()).rejects.toMatchObject({ uncertain: false, message: 'حدث خطأ' });
});

test('signing out keeps the register; another company starts without one', async () => {
  const answer = (companyId: string) => axiosRequest.mockResolvedValueOnce({ data: { token: 't', user: { id: 'u', companyId } } });
  const signIn = () => login({ email: 'a', password: 'b', serverUrl: 'https://maxp.online' });
  answer('c1');
  await signIn();
  device.set({ registerId: 'r1' });
  session.end();
  answer('c1');
  await signIn();
  expect(device.get().registerId).toBe('r1');
  answer('c2');
  await signIn();
  expect(device.get().registerId).toBeNull();
});

test('tokens are stored encrypted, and a password never goes over plain http', async () => {
  expect(fs.readFileSync(path.join(folder.path, 'cashier.json'), 'utf8')).not.toContain('"t"');
  await expect(login({ email: 'a', password: 'b', serverUrl: 'http://shop.example' })).rejects.toMatchObject({ status: 400 });
  expect(axiosRequest).not.toHaveBeenCalled();
});
