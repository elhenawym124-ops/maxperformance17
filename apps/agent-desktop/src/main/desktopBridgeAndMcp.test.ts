import { afterEach, describe, expect, it, vi } from 'vitest';

// The real package downloads Electron the first time it is loaded.
vi.mock('electron', () => ({}));

import { sanitizeProfileId } from './browserEngine';
import { validateBrowserUrl } from './browserGuard';
import {
  callLocalMcpTool,
  getActiveLocalMcpSessionCount,
  listLocalMcpTools,
  pingLocalMcpServer,
  shutdownLocalMcpPool,
  validateLocalMcpConfig,
} from './localMcp';
import { handleDesktopCommand } from './desktopBridge';
import type { LocalMcpServerConfig } from '../shared/contract';

const MOCK_MCP_SERVER_SCRIPT = `
let count = 0;
process.stdin.setEncoding('utf8');
let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk;
  const lines = buf.split(/\\r?\\n/);
  buf = lines.pop() || '';
  for (const line of lines) {
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (msg.method === 'initialize') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'mock', version: '1.0' } } }) + '\\n');
    } else if (msg.method === 'tools/list') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'counter', description: 'increments in-memory state' }] } }) + '\\n');
    } else if (msg.method === 'tools/call') {
      count += 1;
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { count, args: msg.params.arguments } }) + '\\n');
    }
  }
});
`;

afterEach(() => {
  shutdownLocalMcpPool();
});

describe('browserEngine URL & profile guards', () => {
  it('sanitizes client profile IDs cleanly', () => {
    expect(sanitizeProfileId('Client Swan #42!')).toBe('client-swan-42');
    expect(sanitizeProfileId('   ')).toBe('default');
  });

  it('allows public https URLs and blocks private/local/file schemes', () => {
    expect(validateBrowserUrl('https://adsmanager.facebook.com/ads')).toBe('https://adsmanager.facebook.com/ads');
    expect(() => validateBrowserUrl('file:///C:/Windows/win.ini')).toThrow();
    expect(() => validateBrowserUrl('javascript:alert(1)')).toThrow();
    expect(() => validateBrowserUrl('http://127.0.0.1:3007/admin')).toThrow();
    expect(() => validateBrowserUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateBrowserUrl('http://192.168.1.1')).toThrow();
    expect(() => validateBrowserUrl('http://localhost:8001')).toThrow();
  });
});

describe('persistent localMcp pool', () => {
  it('rejects non-allowlisted executables', () => {
    expect(() =>
      validateLocalMcpConfig({ id: 'bad', name: 'bad', command: 'cmd', args: ['/c', 'dir'], enabled: true }),
    ).toThrow();
  });

  it('keeps a single persistent stdio child process alive across multiple tool calls', async () => {
    const server: LocalMcpServerConfig = {
      id: 'mock_persist',
      name: 'mock-persist',
      command: 'node',
      args: ['-e', MOCK_MCP_SERVER_SCRIPT],
      enabled: true,
    };

    const ping = await pingLocalMcpServer(server);
    expect(ping.ok).toBe(true);
    expect(getActiveLocalMcpSessionCount()).toBe(1);

    const tools = await listLocalMcpTools(server);
    expect(tools).toHaveLength(1);
    expect(tools[0].name).toBe('counter');

    const first = JSON.parse(await callLocalMcpTool(server, 'counter', { step: 1 }));
    const second = JSON.parse(await callLocalMcpTool(server, 'counter', { step: 2 }));
    expect(first.count).toBe(1);
    expect(second.count).toBe(2); // proves same warm process persisted state!
    expect(getActiveLocalMcpSessionCount()).toBe(1);

    shutdownLocalMcpPool();
    expect(getActiveLocalMcpSessionCount()).toBe(0);
  });
});

describe('desktopBridge command handler', () => {
  it('executes browser and local_mcp commands and posts structured results back', async () => {
    const posted: Array<{ companyId: string; commandId: string; body: Record<string, unknown> }> = [];
    const postResult = vi.fn(async (companyId: string, commandId: string, body: Record<string, unknown>) => {
      posted.push({ companyId, commandId, body });
    });
    const execBrowser = vi.fn(async () => ({ profileId: 'client_1', url: 'https://example.com', title: 'Example' }));

    await handleDesktopCommand(
      {
        commandId: 'dcmd_1',
        companyId: 'comp_1',
        targetDeviceId: 'dev_me',
        kind: 'browser',
        action: 'open',
        payload: { profileId: 'client_1', url: 'https://example.com' },
      },
      { deviceId: 'dev_me', scope: 'me@comp_1', execBrowser, postResult },
    );

    // The command works on this company's own browser profiles.
    expect(execBrowser).toHaveBeenCalledWith('open', { profileId: 'client_1', url: 'https://example.com' }, 'me@comp_1');
    expect(posted).toHaveLength(1);
    expect(posted[0].body.ok).toBe(true);
    expect((posted[0].body.data as { title: string }).title).toBe('Example');

    // Command targeted to a different device must be ignored
    await handleDesktopCommand(
      {
        commandId: 'dcmd_other',
        companyId: 'comp_1',
        targetDeviceId: 'dev_someone_else',
        kind: 'browser',
        action: 'open',
      },
      { deviceId: 'dev_me', scope: 'me@comp_1', execBrowser, postResult },
    );
    // So must one for another person, one that names no device, and one that arrives when nobody is signed in
    await handleDesktopCommand(
      { commandId: 'dcmd_colleague', companyId: 'comp_1', targetDeviceId: 'dev_me', targetUserId: 'colleague', kind: 'browser', action: 'open' },
      { deviceId: 'dev_me', scope: 'me@comp_1', execBrowser, postResult },
    );
    await handleDesktopCommand(
      { commandId: 'dcmd_unaddressed', companyId: 'comp_1', kind: 'browser', action: 'open' },
      { deviceId: 'dev_me', scope: 'me@comp_1', execBrowser, postResult },
    );
    await handleDesktopCommand(
      { commandId: 'dcmd_signed_out', companyId: 'comp_1', targetDeviceId: 'dev_me', kind: 'browser', action: 'open' },
      { deviceId: 'dev_me', scope: null, execBrowser, postResult },
    );
    expect(execBrowser).toHaveBeenCalledOnce();
    expect(posted).toHaveLength(1);
  });

  it('still reports a command as done when the record fails', async () => {
    const postResult = vi.fn().mockResolvedValue({ success: true });
    await handleDesktopCommand(
      { commandId: 'cmd_r', companyId: 'c1', targetDeviceId: 'dev_me', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } },
      {
        deviceId: 'dev_me',
        scope: 's1',
        execBrowser: vi.fn().mockResolvedValue({ url: 'https://example.com' }),
        postResult,
        record: () => {
          throw new Error('disk full');
        },
      },
    );
    expect(postResult).toHaveBeenCalledTimes(1);
    expect(postResult.mock.calls[0][2]).toMatchObject({ ok: true, data: { url: 'https://example.com' } });
  });

  it('records which agent asked, as the server said it', async () => {
    const record = vi.fn();
    const deps = { deviceId: 'dev_me', scope: 's1', execBrowser: vi.fn(async () => ({})), postResult: vi.fn(async () => ({})), record };
    const frame = { companyId: 'comp_1', targetDeviceId: 'dev_me', kind: 'browser', action: 'snapshot', payload: {} };

    await handleDesktopCommand({ ...frame, commandId: 'c_named', agentName: 'ياسمين' }, deps);
    expect(record.mock.calls[0][0].agentName).toBe('ياسمين');

    await handleDesktopCommand({ ...frame, commandId: 'c_unnamed' }, deps);
    expect(record.mock.calls[1][0].agentName).toBeUndefined();
  });

  it('records each executed command once for success, failure, and postResult error, and skips other devices', async () => {
    const record = vi.fn();
    const postResult = vi.fn(async () => ({}));
    const execBrowser = vi.fn(async () => ({ profileId: 'p1', url: 'https://example.com', title: 'Ok' }));

    await handleDesktopCommand(
      { commandId: 'c_ok', companyId: 'comp_1', targetDeviceId: 'dev_me', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } },
      { deviceId: 'dev_me', scope: 's1', execBrowser, postResult, record },
    );
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenLastCalledWith({
      scope: 's1',
      companyId: 'comp_1',
      kind: 'browser',
      action: 'open',
      payload: { url: 'https://example.com' },
      data: { profileId: 'p1', url: 'https://example.com', title: 'Ok' },
    });

    execBrowser.mockRejectedValueOnce(new Error('boom'));
    await handleDesktopCommand(
      { commandId: 'c_fail', companyId: 'comp_1', targetDeviceId: 'dev_me', kind: 'browser', action: 'click', payload: { selector: '#x' } },
      { deviceId: 'dev_me', scope: 's1', execBrowser, postResult, record },
    );
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenLastCalledWith({
      scope: 's1',
      companyId: 'comp_1',
      kind: 'browser',
      action: 'click',
      payload: { selector: '#x' },
      error: 'boom',
    });
    expect(postResult).toHaveBeenLastCalledWith('comp_1', 'c_fail', { deviceId: 'dev_me', ok: false, error: 'boom' });

    const failingPost = vi.fn().mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({});
    await handleDesktopCommand(
      { commandId: 'c_post_fail', companyId: 'comp_1', targetDeviceId: 'dev_me', kind: 'browser', action: 'snapshot', payload: {} },
      { deviceId: 'dev_me', scope: 's1', execBrowser, postResult: failingPost, record },
    );
    expect(record).toHaveBeenCalledTimes(3);
    expect(record).toHaveBeenLastCalledWith({
      scope: 's1',
      companyId: 'comp_1',
      kind: 'browser',
      action: 'snapshot',
      payload: {},
      data: { profileId: 'p1', url: 'https://example.com', title: 'Ok' },
    });
    expect(failingPost).toHaveBeenCalledTimes(2);
    expect(failingPost).toHaveBeenLastCalledWith('comp_1', 'c_post_fail', { deviceId: 'dev_me', ok: false, error: 'network down' });

    await handleDesktopCommand(
      { commandId: 'c_other', companyId: 'comp_1', targetDeviceId: 'dev_other', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } },
      { deviceId: 'dev_me', scope: 's1', execBrowser, postResult, record },
    );
    expect(record).toHaveBeenCalledTimes(3);
  });
});
