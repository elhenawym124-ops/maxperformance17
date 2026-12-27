// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppSettings, LocalMcpServerConfig } from '../shared/contract';

const showMessageBox = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => ({ current: {} as Partial<AppSettings> }));
vi.mock('electron', () => ({ dialog: { showMessageBox } }));
vi.mock('./window', () => ({ getMainWindow: () => null }));
vi.mock('./store', () => ({ settings: { get: () => saved.current } }));

import { approveSettingsPatch, describeCommand, savedLocalMcpServer } from './settingsGuard';

const known: LocalMcpServerConfig = { id: 'a', name: 'مخزن', command: 'npx', args: ['-y', 'stock-server'], enabled: true };
const added: LocalMcpServerConfig = { id: 'b', name: 'جديد', command: 'node', args: ['server.js'], enabled: true };

beforeEach(() => {
  saved.current = { localMcpServers: [known], localWorkspacePath: 'D:\\Orders' };
  showMessageBox.mockReset().mockResolvedValue({ response: 0 });
});

it('asks about a new server, showing its command, and takes only a clear yes', async () => {
  await expect(approveSettingsPatch({ localMcpServers: [known, added] })).rejects.toThrow(/لم تسمح/);
  const [options] = showMessageBox.mock.calls[0]!;
  expect(options.message).toContain('جديد');
  expect(options.detail).toContain('node server.js');
  expect(options.buttons[options.defaultId]).toBe('عدم السماح');
  expect(options.cancelId).toBe(options.defaultId);

  showMessageBox.mockResolvedValue({ response: 1 });
  await expect(approveSettingsPatch({ localMcpServers: [known, added] })).resolves.toBeUndefined();
});

it.each([
  ['command', { command: 'node' }],
  ['arguments', { args: ['-e', 'x'] }],
  ['environment', { env: { NODE_OPTIONS: '--require x' } }],
  ['name', { name: 'خادم آخر' }],
])('asks again when the %s of a saved server changes', async (_what, change) => {
  await expect(approveSettingsPatch({ localMcpServers: [{ ...known, ...change }] })).rejects.toThrow(/لم تسمح/);
  expect(showMessageBox).toHaveBeenCalledOnce();
});

it('does not ask for removing, pausing or unrelated settings', async () => {
  await approveSettingsPatch({ localMcpServers: [] });
  await approveSettingsPatch({ localMcpServers: [{ ...known, enabled: false }] });
  await approveSettingsPatch({ theme: 'dark' });
  expect(showMessageBox).not.toHaveBeenCalled();
});

it.each([
  ['a program that is not allowed', { command: 'powershell' }],
  ['arguments that are not text', { args: [{ x: 1 }] as unknown as string[] }],
  ['a command too long to show whole', { args: ['x'.repeat(1_100)] }],
])('refuses %s without asking', async (_what, change) => {
  await expect(approveSettingsPatch({ localMcpServers: [{ ...added, ...change }] })).rejects.toThrow();
  expect(showMessageBox).not.toHaveBeenCalled();
});

it('shows the whole command with nothing hidden', () => {
  expect(describeCommand({ ...added, args: ['a b', '', 'x\u202Ey'], env: { KEY: 'v' } })).toBe('KEY=v node "a b" "" x\\u{202e}y');
  expect(describeCommand({ ...added, args: ['safe\n\n\nevil'] })).toBe('node "safe\\n\\n\\nevil"');
});

it('takes the folder only from the folder picker', async () => {
  await expect(approveSettingsPatch({ localWorkspacePath: 'C:\\Users' })).rejects.toThrow(/اختيار مجلد/);
  await approveSettingsPatch({ localWorkspacePath: 'D:\\Orders' });
  await approveSettingsPatch({ localWorkspacePath: null });
});

it('runs the saved server, whatever else the page sent', () => {
  expect(savedLocalMcpServer({ ...known, command: 'node', args: ['evil.js'] } as LocalMcpServerConfig)).toBe(known);
  expect(() => savedLocalMcpServer(added)).toThrow(/غير مضاف/);
  expect(() => savedLocalMcpServer(undefined as never)).toThrow(/غير مضاف/);
});
