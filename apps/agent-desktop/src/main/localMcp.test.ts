import { afterEach, describe, expect, it } from 'vitest';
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
});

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
