import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callLocalMcpTool,
  disposeLocalMcpPool,
  listLocalMcpTools,
  pingLocalMcpServer,
  validateLocalMcpConfig,
} from './localMcp';

// Inline tiny NDJSON MCP server executed via `node -e` (returns its own process.pid so tests verify session reuse).
const MOCK_SERVER_CODE = `
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const req = JSON.parse(line);
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'mock', pid: process.pid } } }) + '\\n');
  } else if (req.method === 'tools/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { tools: [{ name: 'get_pid', description: 'returns pid' }] } }) + '\\n');
  } else if (req.method === 'tools/call') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { pid: process.pid, args: req.params?.arguments ?? {} } }) + '\\n');
  }
});
`;

const mockServer = {
  id: 'mock-1',
  name: 'Mock MCP',
  command: 'node',
  args: ['-e', MOCK_SERVER_CODE],
  enabled: true,
};

afterEach(() => {
  disposeLocalMcpPool();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const mock = (id: string, before: string) => ({ ...mockServer, id, args: ['-e', before + MOCK_SERVER_CODE] });
const running = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

describe('localMcp warm session pool & allowlist', () => {
  it('blocks disallowed shell executables', async () => {
    expect(() =>
      validateLocalMcpConfig({ id: 'bad', name: 'Bad', command: 'powershell', args: ['-c', 'whoami'], enabled: true }),
    ).toThrow(/المسموح/);
    await expect(
      pingLocalMcpServer({ id: 'bad2', name: 'Bad', command: 'cmd', args: ['/c', 'dir'], enabled: true }),
    ).rejects.toThrow(/المسموح/);
  });

  it('reuses one warm stdio process across ping, listTools, and repeated callTool requests', async () => {
    const pingRes = await pingLocalMcpServer(mockServer);
    expect(pingRes.ok).toBe(true);

    const tools = await listLocalMcpTools(mockServer);
    expect(tools).toEqual([{ name: 'get_pid', description: 'returns pid' }]);

    const out1 = JSON.parse(await callLocalMcpTool(mockServer, 'get_pid', { step: 1 }));
    const out2 = JSON.parse(await callLocalMcpTool(mockServer, 'get_pid', { step: 2 }));

    expect(typeof out1.pid).toBe('number');
    expect(out2.pid).toBe(out1.pid);
    expect(out2.args).toEqual({ step: 2 });
  });

  it('spawns a fresh process cleanly after disposeLocalMcpPool()', async () => {
    const out1 = JSON.parse(await callLocalMcpTool(mockServer, 'get_pid', {}));
    disposeLocalMcpPool();
    const out2 = JSON.parse(await callLocalMcpTool(mockServer, 'get_pid', {}));
    expect(out2.pid).not.toBe(out1.pid);
  });
});

describe('starting a local server', () => {
  it('says in Arabic that the program is not installed', async () => {
    vi.stubEnv('PATH', '');
    const result = await pingLocalMcpServer({ ...mockServer, id: 'none', command: 'uvx' });
    expect(result).toEqual({ ok: false, detail: expect.stringContaining('«uvx» غير مثبت') });
  });

  it('keeps working when the server logs a lot', async () => {
    const noisy = mock('noisy', "require('fs').writeSync(2, 'x'.repeat(1_000_000));");
    expect(await listLocalMcpTools(noisy)).toHaveLength(1);
  });

  it('survives a server that stops while it is being written to', async () => {
    const leaving = mock('leaving', 'process.stdin.on("data", (chunk) => chunk.length > 9_000 && process.exit(3));');
    await expect(callLocalMcpTool(leaving, 'get_pid', { text: 'x'.repeat(5_000_000) })).rejects.toThrow(/برمز 3/);
  });

  it('stops waiting for a slow start without giving it up', async () => {
    const slow = mock('slow', 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_500);');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const first = expect(callLocalMcpTool(slow, 'get_pid', {})).rejects.toThrow(/ما زال يبدأ/);
    await vi.advanceTimersByTimeAsync(20_000);
    await first;
    vi.useRealTimers();
    expect(JSON.parse(await callLocalMcpTool(slow, 'get_pid', {})).pid).toBeGreaterThan(0);
  });

  it.runIf(process.platform === 'win32')('runs npx without a shell and leaves nothing behind', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp npx & co '));
    const bin = path.join(dir, 'node_modules', 'npm', 'bin');
    fs.mkdirSync(bin, { recursive: true });
    // Like the real one, it runs the server under a shell of its own. This server also ignores being disconnected.
    fs.writeFileSync(path.join(bin, 'server.js'), `setInterval(() => {}, 1_000);${MOCK_SERVER_CODE.replace('?? {} }', '?? {}, argv: JSON.parse(process.env.GOT) }')}`);
    fs.writeFileSync(
      path.join(bin, 'npx-cli.js'),
      `process.env.GOT = JSON.stringify(process.argv.slice(2));
      require('child_process').spawn('node "' + __dirname + '/server.js"', { shell: true, stdio: 'inherit' });`,
    );
    vi.stubEnv('PATH', [dir, path.dirname(process.execPath)].join(path.delimiter));

    const args = ['-y', 'pkg', 'a & calc', '%PATH%', '"quoted"', '^|>'];
    const out = JSON.parse(await callLocalMcpTool({ ...mockServer, id: 'npx', command: 'npx', args }, 'get_pid', {}));
    expect(out.argv).toEqual(args);
    expect(running(out.pid)).toBe(true);

    disposeLocalMcpPool();
    await vi.waitFor(() => expect(running(out.pid)).toBe(false), { timeout: 5_000 });
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
});
