/**
 * Local MCP (stdio) server manager for power users / agencies (v3.1.0).
 * Only allowlisted executables (node, npx, python, uvx) with `shell: false` — never arbitrary shell commands.
 */
import { spawn } from 'child_process';
import type { LocalMcpServerConfig } from '../shared/contract';

const ALLOWED_COMMANDS = new Set(['node', 'npx', 'python', 'python3', 'uvx', 'uv']);

export function validateLocalMcpConfig(server: LocalMcpServerConfig): void {
  const cmd = String(server.command || '').trim().toLowerCase();
  if (!ALLOWED_COMMANDS.has(cmd)) {
    throw new Error('الأمر المسموح لخادم MCP المحلي هو: node أو npx أو python أو uvx فقط');
  }
  if (!String(server.name || '').trim()) {
    throw new Error('أدخل اسمًا للخادم المحلي');
  }
}

/** Sends a single JSON-RPC `initialize` probe over stdio (without shell) to verify the server starts cleanly. */
export async function pingLocalMcpServer(server: LocalMcpServerConfig): Promise<{ ok: boolean; detail: string }> {
  validateLocalMcpConfig(server);
  return new Promise((resolve) => {
    const child = spawn(server.command, server.args ?? [], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let settled = false;
    const finish = (ok: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({ ok, detail });
    };

    const timer = setTimeout(() => finish(false, 'انتهت مهلة الاستجابة (6 ثوانٍ)'), 6_000);

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (text.includes('"jsonrpc"') || text.includes('"result"')) {
        finish(true, 'خادم MCP المحلي يستجيب بشكل سليم');
      }
    });
    child.on('error', (err) => finish(false, err.message));
    child.on('exit', (code) => finish(false, `توقف الخادم برمز ${code ?? 'غير معروف'}`));

    const initReq = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'maxp-agent-studio', version: '3.1.0' } },
    });
    child.stdin.write(`${initReq}\n`);
  });
}
