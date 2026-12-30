import { app, dialog, shell } from 'electron';
import type { WebContents } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { bus } from './bus';
import { crashState } from './store';

const MAX_BYTES = 1024 * 1024;
const MAX_LINE = 2000;
const LEVELS = ['log', 'info', 'warn', 'error'] as const;

let file: string | null = null;
let size = 0;
let last = '';
let repeats = 0;
let warned = false;
let pending = '';
let timer: NodeJS.Timeout | null = null;

/** Windows names a crash by this code, e.g. 0xc0000005. */
const code = (exitCode: number) => `0x${(exitCode >>> 0).toString(16)}`;

/** The file may be sent to support: no access token, password, email, phone number or Windows user name stays in it. */
export function redact(text: string): string {
  return text
    // A whole header: its value may be several words (`Token abc`, `sid=1; csrf=2`).
    .replace(/((?:authorization|cookie)["']?\s*[:=]\s*).*/gi, '$1***')
    .replace(/\bBearer\s+\S+/gi, 'Bearer ***')
    .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '***')
    .replace(/((?:pass(?:word|wd)?|pwd|secret|token|api[_-]?key)["']?\s*[:=]\s*)("(?:[^"\\]|\\.)*"?|'[^']*'?|[^\s,;&}]+)/gi, '$1***')
    .replace(/[\w.+-]{1,64}@[\w.-]{1,255}\.[a-z]{2,}/gi, '***@***')
    .replace(/\+?\d{10,15}\b/g, '<number>')
    .replace(/([\\/]Users[\\/])[^\\/]+/gi, '$1***');
}

function show(part: unknown): string {
  if (part instanceof Error) return part.stack || part.message;
  if (typeof part === 'string') return part;
  try {
    return JSON.stringify(part) ?? String(part);
  } catch {
    return String(part);
  }
}

function append(line: string): void {
  if (!file) return;
  pending += `${new Date().toISOString()} ${line}\n`;
  if (pending.length > MAX_BYTES / 4) flushLog();
  else timer ??= setTimeout(flushLog, 500);
}

/** Lines reach the disk in batches: a storm of errors must not hold the app at the disk. Never throws. */
export function flushLog(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!file || !pending) return;
  const out = pending;
  pending = '';
  try {
    const bytes = Buffer.byteLength(out);
    if (size + bytes > MAX_BYTES) {
      try {
        fs.renameSync(file, file.replace(/\.log$/, '.old.log'));
      } catch {
        fs.rmSync(file, { force: true });
      }
      size = 0;
    }
    fs.appendFileSync(file, out);
    size += bytes;
  } catch {
    /* a full or read-only disk */
  }
}

/** A message repeated in a loop is written once, with its count. Never throws: an odd value must not break the app. */
function write(level: string, parts: unknown[]): void {
  try {
    // Cut first: a megabyte pasted into one message must not hold the app while it is searched.
    const text = `${level.toUpperCase()} ${redact(parts.map(show).join(' ').slice(0, MAX_LINE * 2)).slice(0, MAX_LINE)}`;
    if (text === last) {
      repeats += 1;
      return;
    }
    if (repeats) append(`(repeated ${repeats} more times)`);
    repeats = 0;
    last = text;
    append(text);
  } catch {
    /* a value that cannot be shown */
  }
}

/** Errors of our own interface. Not for the pages an agent opens: those are other people's sites. */
export function logWindowErrors(contents: WebContents): void {
  contents.on('console-message', (event) => {
    if (event.level === 'error') write('error', ['[Window]', event.message, `(${path.basename(event.sourceId)}:${event.lineNumber})`]);
  });
}

export function showLogFile(): boolean {
  flushLog();
  if (!file || !fs.existsSync(file)) return false;
  shell.showItemInFolder(file);
  return true;
}

/** Everything the app already prints goes to one file on this computer, and so does every crash. */
export function initLog(): void {
  try {
    const dir = app.getPath('logs');
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, 'main.log');
    size = fs.existsSync(file) ? fs.statSync(file).size : 0;
  } catch {
    file = null;
    return;
  }
  for (const level of LEVELS) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      original(...args);
      write(level, args);
    };
  }
  console.info(`[App] started ${app.getVersion()} on ${process.platform} ${os.release()}, electron ${process.versions.electron}`);

  process.on('uncaughtException', (err) => {
    console.error('[Crash] main process', err);
    crashState.record('حدث خطأ غير متوقع في العملية الرئيسية وتم تسجيله.');
    flushLog();
    if (warned) return;
    warned = true;
    dialog.showErrorBox('MaxP Agent Studio', 'حدث خطأ غير متوقع. التفاصيل محفوظة في سجل الأخطاء: الإعدادات ← حول.');
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[Crash] unhandled promise', reason);
    flushLog();
  });
  app.on('render-process-gone', (_event, contents, details) => {
    if (details.reason !== 'clean-exit') {
      console.error(`[Crash] page ${contents.getType()} ${details.reason} ${code(details.exitCode)}`);
      const info = crashState.record('تمت استعادة واجهة التطبيق بعد تعثّر مفاجئ.');
      bus.emit('crash-detected', info);
    }
  });
  app.on('child-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') console.error(`[Crash] ${details.type} ${details.name ?? ''} ${details.reason} ${code(details.exitCode)}`);
  });
  app.on('will-quit', () => {
    crashState.markCleanExit();
    console.info('[App] quit');
  });
  process.on('exit', flushLog);
}
