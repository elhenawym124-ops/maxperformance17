// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ folder: '' }));
vi.mock('electron', () => ({ app: { getPath: () => data.folder } }));

import { deleteOldProfiles, executeBrowserBatch, submitBrowserOtp } from './browserEngine';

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
