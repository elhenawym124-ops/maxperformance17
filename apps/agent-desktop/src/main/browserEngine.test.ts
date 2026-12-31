// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ folder: '' }));
vi.mock('electron', () => ({ app: { getPath: () => data.folder } }));

import {
  closeBrowserTab,
  deleteOldProfiles,
  executeBrowserBatch,
  executeBrowserCommand,
  listBrowserDownloads,
  listBrowserProfiles,
  listBrowserTabs,
  submitBrowserOtp,
  switchBrowserTab,
  uploadBrowserFile,
} from './browserEngine';
import { settings } from './store';

beforeEach(() => {
  data.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp-profiles-'));
});
afterEach(() => fs.rmSync(data.folder, { recursive: true, force: true }));

it('deletes the site sign-ins of the old profiles and nothing else', async () => {
  const kept = ['maxp-0123456789abcdef-default', 'something-else'];
  for (const name of ['maxp-client-default', 'maxp-client-shop_1', ...kept]) {
    fs.mkdirSync(path.join(data.folder, 'Partitions', name, 'Network'), { recursive: true });
    fs.writeFileSync(path.join(data.folder, 'Partitions', name, 'Network', 'Cookies'), 'x');
  }
  await deleteOldProfiles();
  expect(fs.readdirSync(path.join(data.folder, 'Partitions')).sort()).toEqual(kept);
  expect(fs.existsSync(path.join(data.folder, 'Partitions', kept[0]!, 'Network', 'Cookies'))).toBe(true);
});

it('has nothing to do on a new computer', async () => {
  await expect(deleteOldProfiles()).resolves.toBeUndefined();
});

it('runs a batch of browser steps in one round-trip and stops cleanly on failure', async () => {
  const okRes = await executeBrowserBatch({
    scope: 'scope-1',
    profileId: 'meta',
    steps: [
      { action: 'wait', ms: 100 },
      { action: 'wait', ms: 100 },
    ],
  });
  expect(okRes.completedSteps).toBe(2);
  expect(okRes.totalSteps).toBe(2);
  expect(okRes.failedAtStep).toBeUndefined();

  const failRes = await executeBrowserBatch({
    scope: 'scope-1',
    profileId: 'meta',
    steps: [
      { action: 'wait', ms: 100 },
      { action: 'click', selector: '#missing' },
    ],
  });
  expect(failRes.completedSteps).toBe(1);
  expect(failRes.failedAtStep).toBe(2);
  expect(failRes.error).toBeTruthy();
});

it('returns false when submitting an unknown OTP request id', () => {
  expect(submitBrowserOtp('non-existent', '123456')).toBe(false);
});

it('lists tabs/downloads cleanly and validates switch_tab, close_tab, and upload_file sandbox rules', async () => {
  const tabs = listBrowserTabs('scope-1', 'meta');
  expect(tabs).toEqual({ profileId: 'meta', activeTabId: null, tabs: [], count: 0, embedded: false });

  const downloads = listBrowserDownloads('scope-1', 'meta');
  expect(downloads.profileId).toBe('meta');
  expect(downloads.downloads).toEqual([]);

  expect(() => switchBrowserTab('scope-1', 'meta', '')).toThrow(/tabId|tab_id/);
  expect(() => closeBrowserTab('scope-1', 'meta', '')).toThrow(/tabId|tab_id/);
  await expect(
    uploadBrowserFile({ scope: 'scope-1', profileId: 'meta', relativePaths: ['../outside.csv'] }),
  ).rejects.toThrow(/مجلد عمل محلي|خارج مجلد العمل/);

  const listed = (await executeBrowserCommand('list_tabs', { profileId: 'meta' }, 'scope-1')) as { tabs: unknown[]; count: number };
  expect(listed.tabs).toEqual([]);
  expect(listed.count).toBe(0);
});

it('lists persisted profiles from Partitions and returns empty tabs when closed', () => {
  fs.mkdirSync(path.join(data.folder, 'Partitions', 'maxp-scope1-swan'), { recursive: true });
  fs.mkdirSync(path.join(data.folder, 'Partitions', 'maxp-scope2-other'), { recursive: true });

  const profiles = listBrowserProfiles('scope1');
  expect(profiles.map((p) => p.profileId)).toEqual(['swan']);
  expect(profiles[0]?.open).toBe(false);

  expect(listBrowserTabs('scope1', 'swan')).toMatchObject({ profileId: 'swan', tabs: [], count: 0 });
});

it('blocks upload_file outside the authorized local workspace path', async () => {
  const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp-ws-'));
  const prev = settings.get().localWorkspacePath;
  settings.set({ localWorkspacePath: wsDir });
  try {
    await expect(
      executeBrowserCommand('upload_file', { profileId: 'swan', filePath: '../secret.txt' }, 'scope1'),
    ).rejects.toThrow(/خارج مجلد العمل/);
    await expect(
      executeBrowserCommand('upload_file', { profileId: 'swan', filePath: 'malware.exe' }, 'scope1'),
    ).rejects.toThrow(/غير مسموح/);
  } finally {
    settings.set({ localWorkspacePath: prev ?? null });
    fs.rmSync(wsDir, { recursive: true, force: true });
  }
});
