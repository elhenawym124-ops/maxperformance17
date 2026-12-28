/**
 * Persistent Local MCP (stdio) server pool for MaxP Agent Studio (v3.5.0).
 *
 * Maintains a bounded warm persistent stdio session pool so stateful servers
 * (Playwright MCP, database/ERP servers, filesystem servers) preserve state
 * across calls and avoid cold-start latency:
 * - Only allowlisted executables (`node`, `npx`, `python`, `python3`, `uvx`, `uv`) with `shell: false`.
 * - Full MCP handshake (`initialize` -> `notifications/initialized`) once per server.
 * - JSON-RPC request multiplexing by `id` over the live child process.
 * - Safe environment variable passthrough, idle reaping, and clean shutdown on app quit.
 */
import type { ChildProcessWithoutNullStreams } from 'child_process';
import { startLocalProcess, stopLocalProcess } from './localMcpProcess';
import type { LocalMcpServerConfig, LocalMcpToolInfo } from '../shared/contract';

const ALLOWED_COMMANDS = new Set(['node', 'npx', 'python', 'python3', 'uvx', 'uv']);
const MAX_POOL_SIZE = 8;
const DEFAULT_IDLE_TTL_MS = 10 * 60 * 1000;
const REAP_INTERVAL_MS = 60 * 1000;
const MAX_OUTPUT_CHARS = 12_000;
/** A first start may download the server. */
const START_TIMEOUT_MS = 120_000;
/** Shorter than the server waits for this computer, so one slow start does not cost the agent the other servers. */
const START_WAIT_MS = 15_000;

interface PendingRpc {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class PersistentStdioSession {
  readonly key: string;
  readonly config: LocalMcpServerConfig;
  private child: ChildProcessWithoutNullStreams | null = null;
  private initPromise: Promise<unknown> | null = null;
  private nextId = 1;
  private buffer = '';
  private pending = new Map<number, PendingRpc>();
  lastUsedAt = Date.now();
  private closed = false;

  constructor(key: string, config: LocalMcpServerConfig) {
    this.key = key;
    this.config = config;
  }

  isAlive(): boolean {
    return !this.closed && this.child !== null && !this.child.killed && this.child.exitCode === null;
  }

  private buildEnv(): NodeJS.ProcessEnv {
    const base: NodeJS.ProcessEnv = { ...process.env };
    const extra = (this.config as LocalMcpServerConfig & { env?: Record<string, string> }).env;
    if (extra && typeof extra === 'object') {
      for (const [k, v] of Object.entries(extra)) {
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && typeof v === 'string') {
          base[k] = v;
        }
      }
    }
    return base;
  }

  private rejectAll(reason: string): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  private spawnChild(): ChildProcessWithoutNullStreams {
    const child = startLocalProcess(this.config.command, this.config.args ?? [], this.buildEnv());
    this.child = child;
    this.buffer = '';

    child.stdout.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const msg = JSON.parse(trimmed) as {
            id?: number;
            result?: unknown;
            error?: { message?: string; code?: number };
          };
          if (typeof msg.id === 'number') {
            const entry = this.pending.get(msg.id);
            if (!entry) continue;
            clearTimeout(entry.timer);
            this.pending.delete(msg.id);
            if (msg.error) {
              entry.reject(new Error(msg.error.message || `MCP error ${msg.error.code ?? ''}`.trim()));
            } else {
              entry.resolve(msg.result);
            }
          }
        } catch {
          // ignore non-JSON log lines printed to stdout
        }
      }
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      this.child = null;
      this.initPromise = null;
      const missing = `«${this.config.command}» غير مثبت على هذا الجهاز. ثبّته ثم أعد تشغيل البرنامج`;
      this.rejectAll(err.code === 'ENOENT' ? missing : err.message);
    });

    child.on('exit', (code) => {
      this.child = null;
      this.initPromise = null;
      this.rejectAll(`توقف خادم MCP المحلي برمز ${code ?? 'غير معروف'}`);
    });

    return child;
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.child || !this.child.stdin.writable) {
      throw new Error('خادم MCP المحلي غير متصل');
    }
    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  private sendRequest(method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
    this.lastUsedAt = Date.now();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`انتهت مهلة الاستجابة (${Math.round(timeoutMs / 1000)} ثوانٍ)`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.sendRaw({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async ensureInitialized(): Promise<unknown> {
    this.lastUsedAt = Date.now();
    if (this.initPromise && this.isAlive()) {
      return this.initPromise;
    }
    this.closed = false;
    this.spawnChild();
    this.initPromise = (async () => {
      const result = await this.sendRequest(
        'initialize',
        {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'maxp-agent-studio', version: '3.6.12' },
        },
        START_TIMEOUT_MS,
      );
      try {
        this.sendRaw({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
      } catch {
        // non-fatal for servers that ignore notifications
      }
      return result;
    })().catch((err) => {
      this.close();
      throw err;
    });
    return this.initPromise;
  }

  async request(method: string, params: Record<string, unknown> = {}, timeoutMs = 20_000): Promise<unknown> {
    await this.waitForStart();
    return this.sendRequest(method, params, timeoutMs);
  }

  /** The caller stops waiting after a while; the start goes on, so the next call finds the server ready. */
  private async waitForStart(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('الخادم المحلي ما زال يبدأ. حاول مرة أخرى بعد قليل')), START_WAIT_MS);
    });
    try {
      await Promise.race([this.ensureInitialized(), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  close(): void {
    this.closed = true;
    this.initPromise = null;
    this.rejectAll('تم إغلاق جلسة خادم MCP المحلي');
    if (this.child) {
      try {
        stopLocalProcess(this.child);
      } catch {
        // ignore
      }
      this.child = null;
    }
  }
}

const sessionPool = new Map<string, PersistentStdioSession>();
let reapTimer: NodeJS.Timeout | null = null;

function sessionKey(server: LocalMcpServerConfig): string {
  const env = (server as LocalMcpServerConfig & { env?: Record<string, string> }).env;
  return JSON.stringify([
    server.id || server.name,
    server.command.trim().toLowerCase(),
    server.args ?? [],
    env ?? null,
    server.scope ?? null,
  ]);
}

function ensureReaper(): void {
  if (reapTimer) return;
  reapTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, sess] of sessionPool.entries()) {
      if (!sess.isAlive() || now - sess.lastUsedAt > DEFAULT_IDLE_TTL_MS) {
        sess.close();
        sessionPool.delete(key);
      }
    }
    if (sessionPool.size === 0 && reapTimer) {
      clearInterval(reapTimer);
      reapTimer = null;
    }
  }, REAP_INTERVAL_MS);
  if (typeof reapTimer.unref === 'function') reapTimer.unref();
}

function getOrCreateSession(server: LocalMcpServerConfig): PersistentStdioSession {
  validateLocalMcpConfig(server);
  const key = sessionKey(server);
  const existing = sessionPool.get(key);
  if (existing && existing.isAlive()) {
    existing.lastUsedAt = Date.now();
    return existing;
  }
  if (existing) {
    existing.close();
    sessionPool.delete(key);
  }
  if (sessionPool.size >= MAX_POOL_SIZE) {
    let oldestKey: string | null = null;
    let oldestAt = Infinity;
    for (const [k, s] of sessionPool.entries()) {
      if (s.lastUsedAt < oldestAt) {
        oldestAt = s.lastUsedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      sessionPool.get(oldestKey)?.close();
      sessionPool.delete(oldestKey);
    }
  }
  const created = new PersistentStdioSession(key, server);
  sessionPool.set(key, created);
  ensureReaper();
  return created;
}

export function validateLocalMcpConfig(server: LocalMcpServerConfig): void {
  const cmd = String(server.command || '').trim().toLowerCase();
  if (!ALLOWED_COMMANDS.has(cmd)) {
    throw new Error('الأمر المسموح لخادم MCP المحلي هو: node أو npx أو python أو uvx فقط');
  }
  if (!String(server.name || '').trim()) {
    throw new Error('أدخل اسمًا للخادم المحلي');
  }
  if ((server.args ?? []).some((arg) => typeof arg !== 'string')) {
    throw new Error('أمر تشغيل الخادم المحلي غير صالح');
  }
}

/** Verifies the server initializes cleanly and keeps it warm in the persistent pool. */
export async function pingLocalMcpServer(server: LocalMcpServerConfig): Promise<{ ok: boolean; detail: string }> {
  validateLocalMcpConfig(server);
  try {
    const sess = getOrCreateSession(server);
    await sess.ensureInitialized();
    return { ok: true, detail: 'خادم MCP المحلي متصل ويعمل بجلسة مستمرة' };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Discovers available tools on a local stdio MCP server (`tools/list`), reusing warm sessions. */
export async function listLocalMcpTools(server: LocalMcpServerConfig): Promise<LocalMcpToolInfo[]> {
  const sess = getOrCreateSession(server);
  const result = await sess.request('tools/list', {}, 12_000);
  const raw = (result as { tools?: Array<{ name?: string; description?: string; inputSchema?: Record<string, unknown> }> } | undefined)?.tools;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t) => t?.name)
    .slice(0, 80)
    .map((t) => {
      const info: LocalMcpToolInfo = {
        name: String(t.name),
        ...(t.description ? { description: String(t.description) } : {}),
        ...(t.inputSchema !== undefined ? { inputSchema: t.inputSchema } : {}),
      };
      return info;
    });
}

/** Lists tools across all enabled configured local MCP servers. */
export async function listAllLocalMcpTools(
  servers: LocalMcpServerConfig[],
): Promise<Array<{ serverId: string; serverName: string; ok: boolean; tools: LocalMcpToolInfo[]; error?: string }>> {
  const enabled = (servers || []).filter((s) => s && s.enabled !== false);
  return Promise.all(
    enabled.map(async (srv) => {
      try {
        const tools = await listLocalMcpTools(srv);
        return { serverId: srv.id, serverName: srv.name, ok: true, tools };
      } catch (err) {
        return {
          serverId: srv.id,
          serverName: srv.name,
          ok: false,
          tools: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );
}

/** Calls a specific tool on a persistent local stdio MCP server (`tools/call`). */
export async function callLocalMcpTool(
  server: LocalMcpServerConfig,
  toolName: string,
  args: Record<string, unknown> = {},
  timeoutMs = 30_000,
): Promise<string> {
  if (!String(toolName || '').trim()) throw new Error('اسم الأداة مطلوب');
  const sess = getOrCreateSession(server);
  const result = await sess.request('tools/call', { name: toolName, arguments: args }, timeoutMs);
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? {}, null, 2);
  return text.slice(0, MAX_OUTPUT_CHARS);
}

/** Cleanly terminates every warm local MCP server process (call on app quit or test teardown). */
export function disposeLocalMcpPool(): void {
  if (reapTimer) {
    clearInterval(reapTimer);
    reapTimer = null;
  }
  for (const sess of sessionPool.values()) {
    sess.close();
  }
  sessionPool.clear();
}

export const shutdownLocalMcpPool = disposeLocalMcpPool;

export function getActiveLocalMcpSessionCount(): number {
  let count = 0;
  for (const sess of sessionPool.values()) {
    if (sess.isAlive()) count += 1;
  }
  return count;
}
