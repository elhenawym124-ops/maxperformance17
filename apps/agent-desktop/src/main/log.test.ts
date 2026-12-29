// @vitest-environment node
import { EventEmitter } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ dir: '', app: null as unknown as import('events').EventEmitter, errorBox: vi.fn(), shown: vi.fn() }));
vi.mock('electron', async () => {
  const { EventEmitter: Emitter } = await import('events');
  fake.app = new Emitter();
  return {
    app: Object.assign(fake.app, { getPath: () => fake.dir, getVersion: () => '9.9.9' }),
    dialog: { showErrorBox: fake.errorBox },
    shell: { showItemInFolder: fake.shown },
  };
});

const file = () => path.join(fake.dir, 'main.log');
let log: typeof import('./log');
/** What is on disk once the pending lines are written. */
const text = () => {
  log.flushLog();
  return fs.readFileSync(file(), 'utf8');
};
const lines = () => text().trim().split('\n');
const original = { log: console.log, info: console.info, warn: console.warn, error: console.error };
const processListeners = {
  uncaughtException: process.listeners('uncaughtException'),
  unhandledRejection: process.listeners('unhandledRejection'),
  exit: process.listeners('exit'),
};

/** The log as a freshly started app sees it. */
async function start() {
  vi.resetModules();
  log = await import('./log');
  log.initLog();
  return log;
}

beforeEach(() => {
  fake.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-log-'));
  for (const level of ['log', 'info', 'warn', 'error'] as const) console[level] = () => {};
});

afterEach(() => {
  Object.assign(console, original);
  fake.app.removeAllListeners();
  for (const name of ['uncaughtException', 'unhandledRejection', 'exit'] as const) {
    process.removeAllListeners(name);
    for (const listener of processListeners[name]) process.on(name, listener as () => void);
  }
  fs.rmSync(fake.dir, { recursive: true, force: true });
  vi.clearAllMocks();
});

it('writes what the app prints, starting with the version', async () => {
  await start();
  console.warn('[Updater]', new Error('feed unreachable'));

  expect(lines()[0]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z INFO \[App\] started 9\.9\.9 on /);
  expect(lines()[1]).toContain('WARN [Updater] Error: feed unreachable');
});

it('keeps tokens, passwords, emails, phone numbers and the Windows user name out of the file', async () => {
  await start();
  const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEifQ.c2lnbmF0dXJlLWhlcmU';
  console.error('[Api] 401', `Authorization: Bearer ${token}`, { password: 'hunter2-secret', apiKey: 'sk-live-abc123' });
  console.error(`request failed for owner@shop.example with ?token=abc123def456 from 201001234567 and ${token}`);
  console.error(new Error('ENOENT'), 'at C:\\Users\\somebody\\AppData\\Local\\app.js:1:1');
  console.error('Authorization: Token ghp_opaque123');
  console.error('Cookie: sid=cookie-one; csrf=cookie-two');
  console.error('Bearer short1', { passwd: 'two words', pwd: "it's" });
  console.error('installed pkg@1.2.3');

  const written = text();
  for (const secret of [token, 'hunter2-secret', 'sk-live-abc123', 'abc123def456', 'owner@shop.example', '201001234567', 'somebody', 'ghp_opaque123', 'cookie-one', 'cookie-two', 'short1', 'two words', "it's"]) {
    expect(written).not.toContain(secret);
  }
  expect(written).toContain('[Api] 401');
  expect(written).toContain('installed pkg@1.2.3');
});

it('writes a message repeated in a loop once, with its count', async () => {
  await start();
  for (let i = 0; i < 500; i += 1) console.error('render loop');
  console.warn('something else');

  expect(lines().slice(1).map((line) => line.replace(/^\S+ /, ''))).toEqual([
    'ERROR render loop',
    '(repeated 499 more times)',
    'WARN something else',
  ]);
});

it('is not held up by a very long message', async () => {
  await start();
  const began = Date.now();
  console.error('a'.repeat(3_000_000));

  expect(Date.now() - began).toBeLessThan(1000);
  expect(lines().at(-1)!.length).toBeLessThan(2100);
});

it('starts a new file at one megabyte and keeps the one before', async () => {
  await start();
  for (let i = 0; i < 700; i += 1) console.error(`${i} ${'x'.repeat(1900)}`);

  expect(lines().at(-1)).toContain('ERROR 699 ');
  expect(fs.statSync(file()).size).toBeLessThanOrEqual(1024 * 1024);
  const old = fs.readFileSync(path.join(fake.dir, 'main.old.log'), 'utf8');
  expect(old).toContain('[App] started');
  // Nothing is lost between the two files.
  expect((old + text()).match(/ERROR \d+ x/g)).toHaveLength(700);
});

it('records a crash of the main process, of a page and of a helper process', async () => {
  await start();
  process.emit('uncaughtException', new TypeError('boom in main'));
  process.emit('uncaughtException', new TypeError('boom again'));
  process.emit('unhandledRejection', new Error('forgotten promise'), Promise.resolve());
  fake.app.emit('render-process-gone', {}, { getType: () => 'window' }, { reason: 'crashed', exitCode: -1073741819 });
  fake.app.emit('render-process-gone', {}, { getType: () => 'window' }, { reason: 'clean-exit', exitCode: 0 });
  fake.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'oom', exitCode: 1 });

  const written = text();
  expect(written).toContain('[Crash] main process TypeError: boom in main');
  expect(written).toContain('[Crash] unhandled promise Error: forgotten promise');
  expect(written).toContain('[Crash] page window crashed 0xc0000005');
  expect(written).toContain('[Crash] GPU  oom 0x1');
  expect(written).not.toContain('clean-exit');
  // The user is told once, not at every repeat of the same fault.
  expect(fake.errorBox).toHaveBeenCalledOnce();
});

it('records errors of our own interface only', async () => {
  const log = await start();
  const page = new EventEmitter();
  log.logWindowErrors(page as never);
  page.emit('console-message', { level: 'info', message: 'rendered', sourceId: 'file:///app/index.js', lineNumber: 1 });
  page.emit('console-message', { level: 'error', message: 'Cannot read properties of undefined', sourceId: 'file:///app/assets/index-abc.js', lineNumber: 42 });

  const written = text();
  expect(written).toContain('ERROR [Window] Cannot read properties of undefined (index-abc.js:42)');
  expect(written).not.toContain('rendered');
});

it('writes in batches, and at once when the app crashes or exits', async () => {
  vi.useFakeTimers();
  try {
    await start();
    console.warn('first');
    expect(fs.existsSync(file())).toBe(false);
    vi.advanceTimersByTime(600);
    expect(fs.readFileSync(file(), 'utf8')).toContain('WARN first');

    process.emit('uncaughtException', new Error('fatal'));
    expect(fs.readFileSync(file(), 'utf8')).toContain('[Crash] main process Error: fatal');

    console.warn('last words');
    process.emit('exit', 0);
    expect(fs.readFileSync(file(), 'utf8')).toContain('WARN last words');
  } finally {
    vi.useRealTimers();
  }
});

it('shows the file in its folder, and says so when there is none', async () => {
  const log = await start();
  expect(fs.existsSync(file())).toBe(false);
  expect(log.showLogFile()).toBe(true);
  expect(fake.shown).toHaveBeenCalledWith(file());

  fs.rmSync(file());
  expect(log.showLogFile()).toBe(false);
});

it('never breaks the app when the file cannot be written', async () => {
  await start();
  fs.rmSync(fake.dir, { recursive: true, force: true });

  expect(() => {
    console.error('disk is gone');
    log.flushLog();
  }).not.toThrow();
});
