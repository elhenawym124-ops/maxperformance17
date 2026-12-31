import { app } from 'electron';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { bus } from './bus';
import { redact } from './log';
import type { ActivityEntry } from '../shared/contract';

const MAX_BYTES = 1024 * 1024;
const MAX_ENTRIES = 500;
const MAX_FIELD = 200;
const MAX_LABEL = 60;
const BROWSER_ACTIONS = new Set(['open', 'snapshot', 'click', 'type', 'screenshot', 'close_profile']);
const MCP_ACTIONS = new Set(['call_tool']);
const WORKSPACE_ACTIONS = new Set(['list_files', 'read_file', 'write_file']);

interface StoredActivityEntry extends ActivityEntry {
  scope: string;
}

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const clip = (text: string): string => (text ? redact(text.slice(0, MAX_FIELD * 10)).slice(0, MAX_FIELD) : '');

function cleanUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    return parsed.origin && parsed.origin !== 'null' ? `${parsed.origin}${parsed.pathname}` : '';
  } catch {
    return '';
  }
}

/** An error may quote the whole address that failed: its query and hash go, like everywhere else. */
const cleanError = (text: string): string =>
  clip(text.slice(0, MAX_FIELD * 10).replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]+/gi, (url) => cleanUrl(url) || '<link>'));

function activityFile(): string | null {
  if (typeof app?.getPath !== 'function') return null;
  return path.join(app.getPath('userData'), 'activity.jsonl');
}

export function recordActivity(input: {
  scope: string;
  companyId: string;
  kind: string;
  action: string;
  payload: Record<string, unknown>;
  agentName?: unknown;
  data?: unknown;
  error?: string | null;
}): void {
  try {
    const kind = String(input.kind || '').trim().toLowerCase();
    const action = String(input.action || '').trim().toLowerCase();
    if (kind === 'browser') {
      if (!BROWSER_ACTIONS.has(action)) return;
    } else if (kind === 'local_mcp') {
      if (!MCP_ACTIONS.has(action)) return;
    } else if (kind === 'workspace') {
      if (!WORKSPACE_ACTIONS.has(action)) return;
    } else {
      return;
    }

    const payload = input.payload && typeof input.payload === 'object' ? input.payload : {};
    const data = input.data && typeof input.data === 'object' ? (input.data as Record<string, unknown>) : null;
    // The page may answer that nothing was clicked or typed, without an error.
    const hasError = input.error !== undefined && input.error !== null;
    const done = !hasError && data?.clicked !== false && data?.typed !== false;

    let rawTarget = '';
    let rawWhere = '';
    let count: number | undefined;
    if (kind === 'browser') {
      const rawUrl = (!hasError && str(data?.url)) || (action === 'open' ? str(payload.url) : '');
      rawWhere = cleanUrl(rawUrl);
      if (action === 'click') {
        // What the agent asked to click comes first: the page's own text may hold more than the button's name.
        rawTarget = str(payload.text) || (!hasError && str(data?.target).slice(0, MAX_LABEL)) || str(payload.selector);
      } else if (action === 'type') {
        rawTarget = str(payload.selector);
        count = typeof data?.length === 'number' ? data.length : String(payload.text ?? '').length;
      }
    } else if (kind === 'workspace') {
      const rel = str(payload.relativePath) || str(payload.path);
      rawTarget = rel ? path.basename(rel) : '';
      rawWhere = 'مجلد العمل المحلي';
    } else {
      rawTarget = str(payload.toolName) || str(payload.tool);
      rawWhere = (!hasError && str(data?.serverName)) || str(payload.serverName) || str(payload.serverId);
    }

    const error = hasError ? cleanError(String(input.error)) : undefined;
    const agent = clip(str(input.agentName).replace(/\s+/g, ' ')).slice(0, MAX_LABEL);
    const entry: StoredActivityEntry = {
      id: randomUUID(),
      at: new Date().toISOString(),
      companyId: String(input.companyId || ''),
      kind,
      ...(agent ? { agent } : {}),
      action,
      target: clip(rawTarget),
      where: clip(rawWhere),
      ...(count === undefined ? {} : { count }),
      ok: done,
      ...(error ? { error } : {}),
      scope: input.scope,
    };

    const file = activityFile();
    if (!file) return;
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
    try {
      if (fs.statSync(file).size > MAX_BYTES) {
        const lines = readTail(file).split('\n').filter(Boolean);
        const kept = lines.slice(Math.floor(lines.length / 2));
        // Written beside the file and swapped in, so a crash half-way keeps the old record.
        fs.writeFileSync(`${file}.tmp`, kept.length ? `${kept.join('\n')}\n` : '', 'utf8');
        fs.renameSync(`${file}.tmp`, file);
      }
    } catch {
      /* the next entry tries again */
    }
    bus.emit('activity:changed');
  } catch {
    /* never throw from activity recording */
  }
}

/** At most the last 2 MB: a file that grew past its limit is never read whole. */
function readTail(file: string): string {
  const size = fs.statSync(file).size;
  if (size <= MAX_BYTES * 2) return fs.readFileSync(file, 'utf8');
  const buffer = Buffer.alloc(MAX_BYTES * 2);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, buffer, 0, buffer.length, size - buffer.length);
  } finally {
    fs.closeSync(fd);
  }
  const text = buffer.toString('utf8');
  return text.slice(text.indexOf('\n') + 1);
}

export function listActivity(scopes: Map<string, string>): ActivityEntry[] {
  try {
    if (!scopes || scopes.size === 0) return [];
    const file = activityFile();
    if (!file || !fs.existsSync(file)) return [];
    const lines = readTail(file).split('\n');
    const result: ActivityEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && result.length < MAX_ENTRIES; i -= 1) {
      const line = lines[i].trim();
      if (!line) continue;
      let parsed: Partial<StoredActivityEntry>;
      try {
        parsed = JSON.parse(line) as Partial<StoredActivityEntry>;
      } catch {
        continue;
      }
      if (!parsed || typeof parsed !== 'object') continue;
      if (typeof parsed.scope !== 'string' || !scopes.has(parsed.scope)) continue;
      if (parsed.kind !== 'browser' && parsed.kind !== 'local_mcp' && parsed.kind !== 'workspace') continue;
      const entry: ActivityEntry = {
        id: String(parsed.id || ''),
        at: String(parsed.at || ''),
        companyId: String(parsed.companyId || scopes.get(parsed.scope) || ''),
        kind: parsed.kind,
        ...(typeof parsed.agent === 'string' && parsed.agent ? { agent: parsed.agent } : {}),
        action: String(parsed.action || ''),
        target: typeof parsed.target === 'string' ? parsed.target : '',
        where: typeof parsed.where === 'string' ? parsed.where : '',
        ...(typeof parsed.count === 'number' ? { count: parsed.count } : {}),
        ok: Boolean(parsed.ok),
        ...(typeof parsed.error === 'string' && parsed.error ? { error: parsed.error } : {}),
      };
      result.push(entry);
    }
    return result;
  } catch {
    return [];
  }
}
