// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { AppSettings, LocalMcpServerConfig } from '../shared/contract';

const showMessageBox = vi.hoisted(() => vi.fn());
const saved = vi.hoisted(() => ({ current: {} as Partial<AppSettings> }));
const who = vi.hoisted(() => ({ user: null as { id: string; companyId: string } | null }));
vi.mock('electron', () => ({ dialog: { showMessageBox } }));
vi.mock('./window', () => ({ getMainWindow: () => null }));
vi.mock('./store', () => ({
  settings: {
    get: () => saved.current,
    set: (patch: Partial<AppSettings>) => (saved.current = { ...saved.current, ...patch }),
  },
  session: who,
  scopeOf: (companyId?: string | null) => (who.user && companyId ? `${who.user.id}@${companyId}` : null),
}));

import { approveSettingsPatch, describeCommand, localServersOf, savedLocalMcpServer, shownSettings } from './settingsGuard';

const HERE = 'u1@comp_a';
const known: LocalMcpServerConfig = { id: 'a', name: 'مخزن', command: 'npx', args: ['-y', 'stock-server'], enabled: true, scope: HERE };
const added: LocalMcpServerConfig = { id: 'b', name: 'جديد', command: 'node', args: ['server.js'], enabled: true };

beforeEach(() => {
  who.user = { id: 'u1', companyId: 'comp_a' };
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
  await expect(approveSettingsPatch({ localMcpServers: [known, added] })).resolves.toEqual({
    localMcpServers: [known, { ...added, scope: HERE }],
  });
});

it('keeps the local servers of each company, and of each person, apart', async () => {
  who.user = { id: 'u1', companyId: 'comp_b' };
  expect(shownSettings().localMcpServers).toEqual([]);
  expect(() => savedLocalMcpServer(known)).toThrow(/غير مضاف/);

  // The same server in another company is a new one to agree to, and whatever scope the page names is ignored.
  showMessageBox.mockResolvedValue({ response: 1 });
  const patch = await approveSettingsPatch({ localMcpServers: [{ ...known, scope: HERE }] });
  expect(showMessageBox).toHaveBeenCalledOnce();
  expect(patch.localMcpServers).toEqual([known, { ...known, scope: 'u1@comp_b' }]);

  // Removing them here leaves the first company's server where it was, whatever the page sends to say "none".
  for (const none of [[], null, undefined, 'x']) {
    const cleared = await approveSettingsPatch({ localMcpServers: none as never });
    expect(cleared.localMcpServers).toEqual([known]);
  }

  who.user = { id: 'u2', companyId: 'comp_a' };
  expect(shownSettings().localMcpServers).toEqual([]);
  expect(localServersOf(HERE)).toEqual([known]);

  who.user = null;
  expect(shownSettings().localMcpServers).toEqual([]);
  await expect(approveSettingsPatch({ localMcpServers: [added] })).rejects.toThrow(/سجّل الدخول/);
});

it('gives servers saved before they were kept apart to whoever is signed in, once', () => {
  const { scope: _scope, ...old } = known;
  saved.current = { localMcpServers: [old] };
  who.user = null;
  expect(localServersOf(HERE)).toEqual([]);

  who.user = { id: 'u1', companyId: 'comp_a' };
  expect(shownSettings().localMcpServers).toEqual([known]);
  who.user = { id: 'u1', companyId: 'comp_b' };
  expect(shownSettings().localMcpServers).toEqual([]);
  expect(saved.current.localMcpServers).toEqual([known]);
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
  who.user = null;
  expect(() => savedLocalMcpServer(known)).toThrow(/غير مضاف/);
  expect(() => savedLocalMcpServer(added)).toThrow(/غير مضاف/);
  expect(() => savedLocalMcpServer(undefined as never)).toThrow(/غير مضاف/);
});
