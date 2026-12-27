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
});
