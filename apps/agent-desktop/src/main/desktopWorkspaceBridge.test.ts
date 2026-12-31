// @vitest-environment node
import { expect, it, vi } from 'vitest';

vi.mock('electron', () => ({}));

import { handleDesktopCommand } from './desktopBridge';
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
});
