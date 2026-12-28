// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocalMcpServerConfig } from '../shared/contract';

const keychain = vi.hoisted(() => ({ dir: '', available: true, prefix: 'sealed:' }));
vi.mock('electron', () => ({
  app: { getPath: () => keychain.dir },
  safeStorage: {
    isEncryptionAvailable: () => keychain.available,
    // Stands in for the OS keychain: readable only with the same prefix, and never the text itself.
    encryptString: (text: string) => Buffer.from(keychain.prefix + Buffer.from(text, 'utf8').toString('hex')),
    decryptString: (sealed: Buffer) => {
      const text = sealed.toString();
      if (!text.startsWith(keychain.prefix)) throw new Error('not sealed here');
      return Buffer.from(text.slice(keychain.prefix.length), 'hex').toString('utf8');
    },
  },
}));

const SECRET = 'sk-live-do-not-leak';
const server: LocalMcpServerConfig = {
  id: 'a',
  name: 'مخزن',
  command: 'npx',
  args: ['-y', 'stock-server', `--api-key=${SECRET}`],
  enabled: true,
  env: { STOCK_TOKEN: SECRET },
  scope: 'u1@comp_a',
};

const file = () => path.join(keychain.dir, 'agent-studio-config.json');
const onDisk = () => fs.readFileSync(file(), 'utf8');

/** The store as a freshly started app sees it. */
async function start() {
  vi.resetModules();
  const store = await import('./store');
  store.initStore();
  return store;
}

beforeEach(() => {
  keychain.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-store-'));
  keychain.available = true;
  keychain.prefix = 'sealed:';
});

afterEach(() => fs.rmSync(keychain.dir, { recursive: true, force: true }));

it('keeps local servers out of the file in clear text, and reads them back after a restart', async () => {
  const first = await start();
  first.settings.set({ localMcpServers: [server], theme: 'dark' });

  expect(onDisk()).not.toContain(SECRET);
  expect(onDisk()).not.toContain('stock-server');
  expect(JSON.parse(onDisk()).settings.theme).toBe('dark');

  const second = await start();
  expect(second.settings.get().localMcpServers).toEqual([server]);
  expect(second.settings.get().theme).toBe('dark');

  // Other settings change without touching the list, and removing the last server leaves nothing sealed behind.
  second.settings.set({ theme: 'light' });
  expect((await start()).settings.get().localMcpServers).toEqual([server]);
  second.settings.set({ localMcpServers: [] });
  expect(JSON.parse(onDisk()).settings).not.toHaveProperty('localMcpServersEnc');
  expect((await start()).settings.get().localMcpServers).toEqual([]);
});

it('seals servers that an older version saved in clear text, on the first start', async () => {
  fs.writeFileSync(file(), JSON.stringify({ settings: { localMcpServers: [server], theme: 'dark' } }));
  expect(onDisk()).toContain(SECRET);

  const store = await start();
  expect(onDisk()).not.toContain(SECRET);
  expect(store.settings.get().localMcpServers).toEqual([server]);
  expect(store.settings.get().theme).toBe('dark');
});

it('saves as before where the computer has no keychain', async () => {
  keychain.available = false;
  const store = await start();
  store.settings.set({ localMcpServers: [server] });

  expect((await start()).settings.get().localMcpServers).toEqual([server]);
});

it('shows no servers when the keychain cannot open the list, and keeps it for the day it can', async () => {
  (await start()).settings.set({ localMcpServers: [server], theme: 'dark' });

  keychain.prefix = 'other-key:';
  const locked = await start();
  expect(locked.settings.get().localMcpServers).toEqual([]);
  expect(locked.settings.get().theme).toBe('dark');
  // Saving something else, as every start does, must not throw the list away.
  locked.settings.set({ theme: 'light' });

  keychain.prefix = 'sealed:';
  const back = await start();
  expect(back.settings.get().localMcpServers).toEqual([server]);
  expect(back.settings.get().theme).toBe('light');

  // A server added while the old list is locked replaces it.
  keychain.prefix = 'other-key:';
  const again = await start();
  const added = { ...server, id: 'b' };
  again.settings.set({ localMcpServers: [added] });
  expect((await start()).settings.get().localMcpServers).toEqual([added]);
});

it('keeps the readable copy when the keychain seals something it cannot open again', async () => {
  const store = await start();
  keychain.prefix = 'broken:';
  const electron = await import('electron');
  const seal = vi.spyOn(electron.safeStorage, 'encryptString').mockImplementation(() => Buffer.from('garbage'));
  store.settings.set({ localMcpServers: [server] });
  seal.mockRestore();

  keychain.prefix = 'sealed:';
  expect((await start()).settings.get().localMcpServers).toEqual([server]);
});
