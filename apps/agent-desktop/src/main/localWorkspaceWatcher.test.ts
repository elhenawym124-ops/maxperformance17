// @vitest-environment node
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { bus } from './bus';
import { stopWorkspaceWatcher, syncWorkspaceWatcher } from './localWorkspaceWatcher';
import type { WorkspaceFileDetectedPayload } from '../shared/contract';

describe('localWorkspaceWatcher', () => {
  let tmpDir: string | null = null;

  afterEach(async () => {
    stopWorkspaceWatcher();
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      tmpDir = null;
    }
  });

  it('emits local-workspace:file-added when an allowed CSV is dropped and ignores disallowed/temp files', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maxp-watch-'));
    const started = await syncWorkspaceWatcher(tmpDir, true);
    expect(started).toBe(true);

    const detected: WorkspaceFileDetectedPayload[] = [];
    const listener = (payload: WorkspaceFileDetectedPayload) => detected.push(payload);
    bus.on('local-workspace:file-added', listener);

    try {
      await fs.writeFile(path.join(tmpDir, 'ignore.tmp'), 'temp', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'script.exe'), 'nope', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'orders.csv'), 'order,total\n101,500\n', 'utf8');

      await new Promise((r) => setTimeout(r, 1100));
      expect(detected.some((d) => d.name === 'orders.csv' && d.ext === '.csv')).toBe(true);
      expect(detected.some((d) => d.name === 'ignore.tmp' || d.name === 'script.exe')).toBe(false);
    } finally {
      bus.off('local-workspace:file-added', listener);
    }
  });

  it('stops cleanly when disabled', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maxp-watch-off-'));
    expect(await syncWorkspaceWatcher(tmpDir, false)).toBe(false);
  });
});
