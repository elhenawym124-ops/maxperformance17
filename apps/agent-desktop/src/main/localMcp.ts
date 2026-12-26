/**
 * Local MCP (stdio) server manager for power users / agencies (v3.1.0 -> v3.4.0).
 * Only allowlisted executables (node, npx, python, uvx) with `shell: false` — never arbitrary shell commands.
 */
import { spawn } from 'child_process';
import type { LocalMcpServerConfig, LocalMcpToolInfo } from '../shared/contract';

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

/** Runs a short-lived JSON-RPC session (`initialize` -> optional follow-up request) over stdio without a shell. */
async function runStdioRpc(
  server: LocalMcpServerConfig,
  followUp?: { method: string; params?: Record<string, unknown> },
  timeoutMs = 8_000,
): Promise<{ ok: boolean; result?: unknown; detail: string }> {
  validateLocalMcpConfig(server);
  return new Promise((resolve) => {
    const child = spawn(server.command, server.args ?? [], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let settled = false;
    let buffer = '';
    let sentFollowUp = false;

    const finish = (ok: boolean, detail: string, result?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({ ok, detail, result });
    };

    const timer = setTimeout(() => finish(false, `انتهت مهلة الاستجابة (${Math.round(timeoutMs / 1000)} ثوانٍ)`), timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const msg = JSON.parse(trimmed) as { id?: number; result?: unknown; error?: { message?: string } };
          if (msg.id === 1) {
            if (msg.error) return finish(false, msg.error.message || 'فشل تهيئة خادم MCP');
            if (!followUp) return finish(true, 'خادم MCP المحلي يستجيب بشكل سليم', msg.result);
            if (!sentFollowUp) {
              sentFollowUp = true;
              const req2 = JSON.stringify({ jsonrpc: '2.0', id: 2, method: followUp.method, params: followUp.params ?? {} });
              child.stdin.write(`${req2}\n`);
            }
          } else if (msg.id === 2) {
            if (msg.error) return finish(false, msg.error.message || 'فشل تنفيذ طلب MCP');
            return finish(true, 'تم تنفيذ الطلب بنجاح', msg.result);
          }
        } catch {
          // ignore non-JSON log lines on stdout
        }
      }
    });
    child.on('error', (err) => finish(false, err.message));
    child.on('exit', (code) => finish(false, `توقف الخادم برمز ${code ?? 'غير معروف'}`));

    const initReq = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'maxp-agent-studio', version: '3.4.0' } },
    });
    child.stdin.write(`${initReq}\n`);
  });
}

/** Sends a single JSON-RPC `initialize` probe over stdio (without shell) to verify the server starts cleanly. */
export async function pingLocalMcpServer(server: LocalMcpServerConfig): Promise<{ ok: boolean; detail: string }> {
  const res = await runStdioRpc(server, undefined, 6_000);
  return { ok: res.ok, detail: res.detail };
}

/** Discovers available tools on a local stdio MCP server (`tools/list`). */
export async function listLocalMcpTools(server: LocalMcpServerConfig): Promise<LocalMcpToolInfo[]> {
  const res = await runStdioRpc(server, { method: 'tools/list', params: {} }, 8_000);
  if (!res.ok) throw new Error(res.detail);
  const raw = (res.result as { tools?: Array<{ name?: string; description?: string }> } | undefined)?.tools;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t) => t?.name)
    .slice(0, 50)
    .map((t) => ({ name: String(t.name), description: t.description ? String(t.description) : undefined }));
}

/** Calls a specific tool on a local stdio MCP server (`tools/call`) after explicit merchant confirmation. */
export async function callLocalMcpTool(
  server: LocalMcpServerConfig,
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  if (!String(toolName || '').trim()) throw new Error('اسم الأداة مطلوب');
  const res = await runStdioRpc(server, { method: 'tools/call', params: { name: toolName, arguments: args } }, 15_000);
  if (!res.ok) throw new Error(res.detail);
  const text = typeof res.result === 'string' ? res.result : JSON.stringify(res.result ?? {}, null, 2);
  return text.slice(0, 6_000);
}
