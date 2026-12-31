// @vitest-environment node
import os from 'os';
import path from 'path';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { expect, it, vi } from 'vitest';

vi.mock('electron', () => ({}));

import { handleDesktopCommand } from './desktopBridge';
import { writeWorkspaceFileForAgent } from './localWorkspace';
import { activitySentence } from '../renderer/components/activity/activityText';

it('routes workspace list_files and read_file commands and records activity', async () => {
  const posted: Array<{ companyId: string; commandId: string; body: Record<string, unknown> }> = [];
  const recorded: Array<Record<string, unknown>> = [];
  const postResult = vi.fn(async (companyId: string, commandId: string, body: Record<string, unknown>) => {
    posted.push({ companyId, commandId, body });
  });
  const execWorkspace = vi.fn(async (action: string, payload: Record<string, unknown>) => {
    if (action === 'list_files') {
      return { folderConfigured: true, count: 1, files: [{ name: 'sales.csv', relativePath: 'sales.csv', ext: '.csv', size: 120, updatedAt: '2026-12-30T00:00:00Z' }] };
    }
    return { kind: 'text', name: String(payload.relativePath), content: 'sku,qty\nA1,10', totalLines: 2, truncated: false };
  });
  const record = vi.fn((entry: Record<string, unknown>) => {
    recorded.push(entry);
  });

  await handleDesktopCommand(
    {
      commandId: 'wcmd_1',
      companyId: 'comp_1',
      targetDeviceId: 'dev_me',
      agentName: 'عمر',
      kind: 'workspace',
      action: 'list_files',
      payload: {},
    },
    { deviceId: 'dev_me', scope: 'me@comp_1', execWorkspace, postResult, record: record as any },
  );

  await handleDesktopCommand(
    {
      commandId: 'wcmd_2',
      companyId: 'comp_1',
      targetDeviceId: 'dev_me',
      agentName: 'عمر',
      kind: 'workspace',
      action: 'read_file',
      payload: { relativePath: 'sales.csv' },
    },
    { deviceId: 'dev_me', scope: 'me@comp_1', execWorkspace, postResult, record: record as any },
  );

  expect(execWorkspace).toHaveBeenNthCalledWith(1, 'list_files', {});
  expect(execWorkspace).toHaveBeenNthCalledWith(2, 'read_file', { relativePath: 'sales.csv' });
  expect(posted).toHaveLength(2);
  expect(posted[0].body.ok).toBe(true);
  expect(posted[1].body.ok).toBe(true);
  expect(recorded).toHaveLength(2);
  expect(activitySentence({ action: 'list_files', target: '', where: 'مجلد العمل المحلي' })).toContain('مجلد العمل');
  expect(activitySentence({ action: 'read_file', target: 'sales.csv', where: 'مجلد العمل المحلي' })).toContain('sales.csv');
  expect(activitySentence({ action: 'write_file', target: 'daily-report.csv', where: 'مجلد العمل المحلي' })).toContain('daily-report.csv');
});

it('writes sandboxed CSV with UTF-8 BOM, blocks overwrites by default, and rejects traversal/scripts', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'maxp-ws-write-'));
  try {
    const first = await writeWorkspaceFileForAgent(dir, 'reports/daily.csv', 'المنتج,المبيعات\nسوان,150');
    expect(first.name).toBe('daily.csv');
    expect(first.relativePath).toBe('reports/daily.csv');
    expect(first.overwritten).toBe(false);
    const saved = await readFile(path.join(dir, 'reports', 'daily.csv'), 'utf8');
    expect(saved.startsWith('\uFEFF')).toBe(true);
    expect(saved).toContain('سوان,150');

    // Default overwrite=false protects existing files
    await expect(writeWorkspaceFileForAgent(dir, 'reports/daily.csv', 'new')).rejects.toThrow(/موجود بالفعل/);

    // Explicit overwrite=true replaces cleanly
    const second = await writeWorkspaceFileForAgent(dir, 'reports/daily.csv', 'المنتج,المبيعات\nسوان,300', { overwrite: true });
    expect(second.overwritten).toBe(true);

    // Path traversal and executable extensions are blocked
    await expect(writeWorkspaceFileForAgent(dir, '../escape.txt', 'bad')).rejects.toThrow(/خارج مجلد العمل/);
    await expect(writeWorkspaceFileForAgent(dir, 'run.ps1', 'Write-Host hi')).rejects.toThrow(/غير مسموح/);
    await expect(writeWorkspaceFileForAgent(dir, 'payload.exe', 'MZ')).rejects.toThrow(/غير مسموح/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
