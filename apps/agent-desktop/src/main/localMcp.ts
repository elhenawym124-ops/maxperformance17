/**
 * Local MCP (stdio) server manager for power users / agencies (v3.1.0 -> v3.4.1).
 * Only allowlisted executables (node, npx, python, uvx) with `shell: false` — never arbitrary shell commands.
 * Maintains a small bounded warm-session pool (idle TTL 60s) so repeated tool calls avoid cold-start latency.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import type { LocalMcpServerConfig, LocalMcpToolInfo } from '../shared/contract';

const ALLOWED_COMMANDS = new Set(['node', 'npx', 'python', 'python3', 'uvx', 'uv']);
const MAX_POOL_SIZE = 4;
const IDLE_TTL_MS = 60_000;

export function validateLocalMcpConfig(server: LocalMcpServerConfig): void {
  const cmd = String(server.command || '').trim().toLowerCase();
  if (!ALLOWED_COMMANDS.has(cmd)) {
    throw new Error('الأمر المسموح لخادم MCP المحلي هو: node أو npx أو python أو uvx فقط');
  }
  if (!String(server.name || '').trim()) {
    throw new Error('أدخل اسمًا للخادم المحلي');
  }
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WarmStdioSession {
  key: string;
  child: ChildProcessWithoutNullStreams;
  nextId: number;
  buffer: string;
  pending: Map<number, PendingRpc>;
  idleTimer: ReturnType<typeof setTimeout> | null;
  initialized: Promise<unknown>;
  closed: boolean;
}

const sessionPool = new Map<string, WarmStdioSession>();

function poolKey(server: LocalMcpServerConfig): string {
  return JSON.stringify([String(server.command || '').trim(), server.args ?? []]);
}

function destroySession(session: WarmStdioSession, reason?: string): void {
  if (session.closed) return;
  session.closed = true;
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
  if (sessionPool.get(session.key) === session) {
    sessionPool.delete(session.key);
  }
  const err = new Error(reason || 'توقف خادم MCP المحلي');
  for (const [, p] of session.pending) {
    clearTimeout(p.timer);
    p.reject(err);
  }
  session.pending.clear();
  try {
    session.child.kill();
  } catch {
    // ignore
  }
}

function touchIdleTimer(session: WarmStdioSession): void {
  if (session.idleTimer) clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    if (session.pending.size === 0) {
      destroySession(session, 'انتهت مهلة الخمول لخادم MCP المحلي');
    } else {
      touchIdleTimer(session);
    }
  }, IDLE_TTL_MS);
  if (typeof session.idleTimer.unref === 'function') session.idleTimer.unref();
}

function sendRpc(session: WarmStdioSession, method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
  if (session.closed) return Promise.reject(new Error('جلسة خادم MCP المحلي مغلقة'));
  const id = session.nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      session.pending.delete(id);
      reject(new Error(`انتهت مهلة الاستجابة (${Math.round(timeoutMs / 1000)} ثوانٍ)`));
    }, timeoutMs);
    session.pending.set(id, { resolve, reject, timer });
    try {
      const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
      session.child.stdin.write(`${payload}\n`);
    } catch (err) {
      clearTimeout(timer);
      session.pending.delete(id);
      reject(err instanceof Error ? err : new Error('تعذر الإرسال إلى خادم MCP المحلي'));
    }
  });
}

function getOrCreateSession(server: LocalMcpServerConfig, initTimeoutMs = 6_000): WarmStdioSession {
  validateLocalMcpConfig(server);
  const key = poolKey(server);
  const existing = sessionPool.get(key);
  if (existing && !existing.closed && existing.child.exitCode === null && !existing.child.killed) {
    touchIdleTimer(existing);
    return existing;
  }

  // Evict oldest idle session if pool reached capacity.
  if (sessionPool.size >= MAX_POOL_SIZE) {
    const oldest = sessionPool.values().next().value;
    if (oldest) destroySession(oldest, 'تجاوز الحد الأقصى لجلسات MCP النشطة');
  }

  const child = spawn(server.command, server.args ?? [], {
    shell: false,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const session: WarmStdioSession = {
    key,
    child,
    nextId: 1,
    buffer: '',
    pending: new Map(),
    idleTimer: null,
    initialized: Promise.resolve(),
    closed: false,
  };

  child.stdout.on('data', (chunk: Buffer) => {
    session.buffer += chunk.toString('utf8');
    const lines = session.buffer.split(/\r?\n/);
    session.buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        const msg = JSON.parse(trimmed) as { id?: number; result?: unknown; error?: { message?: string } };
        if (typeof msg.id !== 'number') continue;
        const entry = session.pending.get(msg.id);
        if (!entry) continue;
        session.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) entry.reject(new Error(msg.error.message || 'فشل تنفيذ طلب MCP'));
        else entry.resolve(msg.result);
      } catch {
        // ignore non-JSON log lines on stdout
      }
    }
  });

  child.on('error', (err) => destroySession(session, err.message));
  child.on('exit', (code) => destroySession(session, `توقف الخادم برمز ${code ?? 'غير معروف'}`));

  session.initialized = sendRpc(
    session,
    'initialize',
    { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'maxp-agent-studio', version: '3.4.1' } },
    initTimeoutMs,
  ).catch((err) => {
    destroySession(session, err instanceof Error ? err.message : 'فشل تهيئة خادم MCP');
    throw err;
  });

  sessionPool.set(key, session);
  touchIdleTimer(session);
  return session;
}

/** Terminates all pooled local MCP child processes cleanly (called on app quit). */
export function disposeLocalMcpPool(): void {
  for (const session of Array.from(sessionPool.values())) {
    destroySession(session, 'إغلاق التطبيق');
  }
  sessionPool.clear();
}

/** Sends or verifies JSON-RPC `initialize` over stdio (without shell) to verify the server responds cleanly. */
export async function pingLocalMcpServer(server: LocalMcpServerConfig): Promise<{ ok: boolean; detail: string }> {
  validateLocalMcpConfig(server);
  try {
    const session = getOrCreateSession(server, 6_000);
    await session.initialized;
    touchIdleTimer(session);
    return { ok: true, detail: 'خادم MCP المحلي يستجيب بشكل سليم' };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : 'تعذر الاتصال بخادم MCP المحلي' };
  }
}

/** Discovers available tools on a local stdio MCP server (`tools/list`), reusing warm sessions. */
export async function listLocalMcpTools(server: LocalMcpServerConfig): Promise<LocalMcpToolInfo[]> {
  const session = getOrCreateSession(server, 8_000);
  await session.initialized;
  const result = await sendRpc(session, 'tools/list', {}, 8_000);
  touchIdleTimer(session);
  const raw = (result as { tools?: Array<{ name?: string; description?: string }> } | undefined)?.tools;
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
  const session = getOrCreateSession(server, 8_000);
  await session.initialized;
  const result = await sendRpc(session, 'tools/call', { name: toolName, arguments: args }, 15_000);
  touchIdleTimer(session);
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? {}, null, 2);
  return text.slice(0, 6_000);
}
