/**
 * The shared install serves port 5432 for every session on the machine. A second
 * `pg_ctl start` on its data directory removes postmaster.pid and the running
 * server then shuts itself down, so the helper must never issue one by mistake.
 *
 * Everything outside the helper is mocked: no socket, no process, no real install.
 */
jest.mock('child_process', () => ({ spawnSync: jest.fn() }));

const fs = require('fs');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { spawnSync } = require('child_process');

const BASE_DIR = path.join('C:\\', 'Program Files', 'PostgreSQL');
const DATA_DIR = path.join(BASE_DIR, '17', 'data');
const PID_FILE = path.join(DATA_DIR, 'postmaster.pid');
const logger = { log: jest.fn(), warn: jest.fn() };

const realPlatform = process.platform;
const realEnv = { ...process.env };

let answersOnAttempt; // which connection attempt gets an answer; Infinity = never
let configuredPort; // what `postgres -C port` prints; null = it fails
let pidFile; // postmaster.pid text; null = no file; Error = unreadable
let tasklist; // what tasklist returns for that PID

const startCalls = () => spawnSync.mock.calls.filter(([, args]) => args[0] === 'start');

const helpers = [
  ['services', require('../../services/ensureLocalPostgres')],
  ['scripts', require('../../scripts/ensureLocalPostgres')],
];

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  jest.clearAllMocks();
  Object.defineProperty(process, 'platform', { value: 'win32' });
  delete process.env.POSTGRES_URL;
  process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:5432/db';

  answersOnAttempt = Infinity;
  configuredPort = 5432;
  pidFile = null;
  tasklist = { status: 0, stdout: 'INFO: No tasks are running which match the specified criteria.' };

  let attempts = 0;
  jest.spyOn(net, 'createConnection').mockImplementation(() => {
    const socket = new EventEmitter();
    socket.setTimeout = () => {};
    socket.destroy = () => {};
    attempts += 1;
    const event = attempts >= answersOnAttempt ? 'connect' : 'timeout';
    process.nextTick(() => socket.emit(event));
    return socket;
  });

  const { existsSync, readdirSync, readFileSync } = fs;
  jest.spyOn(fs, 'mkdirSync').mockImplementation(() => {});
  jest.spyOn(fs, 'existsSync').mockImplementation((p) => (String(p).startsWith(BASE_DIR) ? true : existsSync(p)));
  jest.spyOn(fs, 'readdirSync').mockImplementation((p, ...rest) =>
    p === BASE_DIR ? [{ name: '17', isDirectory: () => true }] : readdirSync(p, ...rest)
  );
  jest.spyOn(fs, 'readFileSync').mockImplementation((p, ...rest) => {
    if (p !== PID_FILE) return readFileSync(p, ...rest);
    if (pidFile instanceof Error) throw pidFile;
    if (pidFile === null) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
    return pidFile;
  });

  spawnSync.mockImplementation((command, args) => {
    if (args[0] === '-C') {
      return configuredPort === null ? { status: 1, stdout: '' } : { status: 0, stdout: `${configuredPort}\r\n` };
    }
    if (command === 'tasklist') return tasklist;
    if (args[0] === 'start') {
      answersOnAttempt = 0; // the server comes up
      return { status: 0 };
    }
    throw new Error(`unexpected command: ${command} ${args.join(' ')}`);
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  Object.defineProperty(process, 'platform', { value: realPlatform });
  process.env = { ...realEnv };
});

/** Runs the helper to the end, moving the fake clock past its waits. */
async function run(helper) {
  const outcome = helper.ensureLocalPostgres({ logger }).then(
    (value) => ({ value }),
    (error) => ({ error })
  );
  await jest.advanceTimersByTimeAsync(60000);
  return outcome;
}

describe.each(helpers)('%s/ensureLocalPostgres', (_name, helper) => {
  test('starts the install when the server is really down', async () => {
    const { value } = await run(helper);

    expect(value).toMatchObject({ status: 'started', port: 5432, version: '17' });
    expect(startCalls()).toHaveLength(1);
    expect(startCalls()[0][1]).toEqual(expect.arrayContaining(['start', '-D', DATA_DIR]));
    // With pipes the server inherits them and the helper hangs until it stops.
    expect(startCalls()[0][2]).toMatchObject({ stdio: 'ignore' });
  });

  test('starts it when postmaster.pid is left over from a crash', async () => {
    pidFile = '4321\nC:/Program Files/PostgreSQL/17/data\n';

    expect((await run(helper)).value).toMatchObject({ status: 'started' });
  });

  test('never starts an install that serves another port', async () => {
    process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:5439/db';

    const { error } = await run(helper);

    expect(startCalls()).toHaveLength(0);
    expect(error.message).toContain('127.0.0.1:5439');
    expect(error.message).toContain('port 5432');
    expect(error.message).not.toContain('pg_ctl'); // that command would hit the wrong server
  });

  test('never starts an install whose port cannot be read', async () => {
    configuredPort = null;

    const { error } = await run(helper);

    expect(startCalls()).toHaveLength(0);
    expect(error.message).toContain('Not starting PostgreSQL 17');
  });

  test('never starts a second server on a data directory that is in use', async () => {
    pidFile = '10252\nC:/Program Files/PostgreSQL/17/data\n1798395570\n5432\n';
    tasklist = { status: 0, stdout: '"postgres.exe","10252","Services","0","22,744 K"\r\n' };

    const { error } = await run(helper);

    expect(startCalls()).toHaveLength(0);
    expect(error.message).toContain(DATA_DIR);
    expect(error.message).toContain('Start-Service postgresql-x64-17');
  });

  test.each([
    ['tasklist fails', '10252\n', { status: 1, stdout: '' }],
    ['postmaster.pid is unreadable', Object.assign(new Error('denied'), { code: 'EPERM' }), undefined],
  ])('does not start when unsure: %s', async (_case, pid, result) => {
    pidFile = pid;
    if (result) tasklist = result;

    const { error } = await run(helper);

    expect(startCalls()).toHaveLength(0);
    expect(error).toBeInstanceOf(Error);
  });

  test('one missed probe is not taken as a stopped server', async () => {
    answersOnAttempt = 3;

    expect((await run(helper)).value).toMatchObject({ status: 'ready' });
    expect(startCalls()).toHaveLength(0);
  });
});
