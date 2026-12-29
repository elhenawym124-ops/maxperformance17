// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ dir: '' }));
vi.mock('electron', () => ({
  app: { getPath: () => fake.dir },
}));

import { listActivity, recordActivity } from './activity';
import { bus } from './bus';

const file = () => path.join(fake.dir, 'activity.jsonl');
const readRaw = () => (fs.existsSync(file()) ? fs.readFileSync(file(), 'utf8') : '');
const scopes = (entries: Array<[string, string]>) => new Map<string, string>(entries);

beforeEach(() => {
  fake.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-activity-'));
});

afterEach(() => {
  bus.removeAllListeners('activity:changed');
  fs.rmSync(fake.dir, { recursive: true, force: true });
});

it('drops query string and hash from browser URLs and keeps empty string for invalid URLs', () => {
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'open',
    payload: { url: 'https://example.com/path/to/page?token=secret123#section' },
  });
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'snapshot',
    payload: { url: 'https://ignored.example/should-not-use' },
    data: { url: 'https://ads.example/dashboard?access_token=abc#top' },
  });
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'open',
    payload: { url: 'not a valid url' },
  });

  const raw = readRaw();
  expect(raw).not.toContain('secret123');
  expect(raw).not.toContain('#section');
  expect(raw).not.toContain('access_token');
  expect(raw).not.toContain('#top');

  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items.map((item) => item.where)).toEqual([
    '',
    'https://ads.example/dashboard',
    'https://example.com/path/to/page',
  ]);
});

it('never stores typed text, only how long it was', () => {
  const secretText = 'SuperSecretPassword123!';
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'type',
    payload: { selector: 'input[name=q]', text: secretText },
    data: { typed: true, length: secretText.length },
  });

  expect(readRaw()).not.toContain(secretText);
  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items[0]).toMatchObject({ target: 'input[name=q]', count: secretText.length, ok: true });
});

it('never stores local_mcp tool arguments or command output', () => {
  const secretArg = 'top-secret-argument-value';
  const secretOut = 'private-tool-output-value';
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'local_mcp',
    action: 'call_tool',
    payload: { serverId: 'srv-1', toolName: 'query_db', arguments: { key: secretArg } },
    data: { serverName: 'Local DB', output: secretOut },
  });

  const raw = readRaw();
  expect(raw).not.toContain(secretArg);
  expect(raw).not.toContain(secretOut);
  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items[0]).toMatchObject({ kind: 'local_mcp', action: 'call_tool', target: 'query_db', where: 'Local DB', ok: true });
});

it('skips non-recorded actions and emits activity:changed only on write', () => {
  const changed = vi.fn();
  bus.on('activity:changed', changed);

  for (const [kind, action] of [
    ['browser', 'scroll'],
    ['browser', 'wait'],
    ['browser', 'list_profiles'],
    ['local_mcp', 'list_servers'],
    ['local_mcp', 'list_all_tools'],
    ['local_mcp', 'list_tools'],
    ['unknown', 'open'],
    ['browser', 'unknown_action'],
  ] as const) {
    recordActivity({ scope: 's1', companyId: 'c1', kind, action, payload: {} });
  }

  expect(fs.existsSync(file())).toBe(false);
  expect(changed).not.toHaveBeenCalled();

  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'screenshot', payload: {} });
  expect(changed).toHaveBeenCalledTimes(1);
});

it('returns only matching scopes, newest first, without the scope field, skipping corrupt lines', () => {
  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'open', payload: { url: 'https://first.example/' } });
  fs.appendFileSync(file(), 'not valid json\n', 'utf8');
  recordActivity({ scope: 'other', companyId: 'c2', kind: 'browser', action: 'open', payload: { url: 'https://other.example/' } });
  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'click', payload: { selector: '#buy' }, data: { target: 'شراء', url: 'https://second.example/' } });

  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({ action: 'click', target: 'شراء', where: 'https://second.example/' });
  expect(items[1]).toMatchObject({ action: 'open', where: 'https://first.example/' });
  expect('scope' in items[0]).toBe(false);
  expect('scope' in items[1]).toBe(false);
});

it('cuts the file in half past 1 MB and keeps the newest entries', () => {
  const longError = 'e'.repeat(180);
  const total = 3200;
  const seed: string[] = [];
  for (let i = 0; i < total; i += 1) {
    seed.push(
      JSON.stringify({
        id: `id-${i}`,
        at: new Date().toISOString(),
        companyId: 'c1',
        kind: 'browser',
        action: 'open',
        target: `t-${i}`,
        where: 'https://example.com/',
        ok: false,
        error: longError,
        scope: 's1',
      }),
    );
  }
  fs.writeFileSync(file(), `${seed.join('\n')}\n`, 'utf8');
  expect(fs.statSync(file()).size).toBeGreaterThan(1024 * 1024);

  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'close_profile', payload: {} });
  const lines = readRaw().trim().split('\n');
  expect(fs.statSync(file()).size).toBeLessThan(1024 * 1024);
  expect(lines.length).toBeGreaterThan(total * 0.4);
  expect(lines.length).toBeLessThan(total * 0.6);
  expect(fs.existsSync(`${file()}.tmp`)).toBe(false);
  expect(JSON.parse(lines[lines.length - 1]).action).toBe('close_profile');
  expect(JSON.parse(lines[lines.length - 2]).id).toBe(`id-${total - 1}`);
  expect(lines.some((line) => JSON.parse(line).id === 'id-0')).toBe(false);
});

it('marks a click or a typing the page did not do as not done', () => {
  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'click', payload: { text: 'شراء' }, data: { clicked: false, target: '', url: 'https://shop.example/' } });
  recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'type', payload: { selector: '#q', text: 'abc' }, data: { typed: false, length: 0 } });
  expect(listActivity(scopes([['s1', 'c1']])).map((item) => [item.action, item.ok, item.target])).toEqual([
    ['type', false, '#q'],
    ['click', false, 'شراء'],
  ]);
});

it('redacts secrets in error text', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEifQ.c2lnbmF0dXJlLWhlcmU';
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'local_mcp',
    action: 'call_tool',
    payload: { toolName: 'sync', serverName: 'srv' },
    error: `failed with Bearer ${jwt} password=hunter2-secret`,
  });

  const raw = readRaw();
  expect(raw).not.toContain(jwt);
  expect(raw).not.toContain('hunter2-secret');

  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items[0].ok).toBe(false);
  expect(items[0].error).toContain('***');
  expect(items[0].error).not.toContain('hunter2-secret');
});

it('never throws when folder does not exist and returns [] when file is missing', () => {
  expect(listActivity(scopes([['s1', 'c1']]))).toEqual([]);
  fs.rmSync(fake.dir, { recursive: true, force: true });
  expect(() =>
    recordActivity({ scope: 's1', companyId: 'c1', kind: 'browser', action: 'open', payload: { url: 'https://example.com' } }),
  ).not.toThrow();
  expect(listActivity(scopes([['s1', 'c1']]))).toEqual([]);
});

it('drops the query and hash of an address quoted inside an error', () => {
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'open',
    payload: { url: 'https://shop.example/oauth/callback?code=CODE-IN-ERROR#state=xyz' },
    error: "ERR_TIMED_OUT (-118) loading 'https://shop.example/oauth/callback?code=CODE-IN-ERROR&sid=s99#state=xyz'",
  });

  expect(readRaw()).not.toContain('CODE-IN-ERROR');
  expect(readRaw()).not.toContain('sid=');
  expect(listActivity(scopes([['s1', 'c1']]))[0].error).toBe("ERR_TIMED_OUT (-118) loading 'https://shop.example/oauth/callback'");
});

it('names a click by what the agent asked for, not by the text the page returned', () => {
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'click',
    payload: { text: 'تأكيد' },
    data: { clicked: true, target: 'PAGE-TEXT-AROUND-THE-BUTTON تأكيد', url: 'https://shop.example/pay' },
  });
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'click',
    payload: { selector: '#go' },
    data: { clicked: true, target: 'x'.repeat(80), url: 'https://shop.example/pay' },
  });

  expect(readRaw()).not.toContain('PAGE-TEXT-AROUND-THE-BUTTON');
  expect(listActivity(scopes([['s1', 'c1']])).map((item) => item.target)).toEqual(['x'.repeat(60), 'تأكيد']);
});

it('keeps a failure with an empty message as a failure', () => {
  recordActivity({ scope: 's1', companyId: 'c1', kind: 'local_mcp', action: 'call_tool', payload: { toolName: 'sync' }, error: '' });
  expect(listActivity(scopes([['s1', 'c1']]))[0].ok).toBe(false);
});

it('counts typed characters as the page reported them and keeps the page address', () => {
  recordActivity({
    scope: 's1',
    companyId: 'c1',
    kind: 'browser',
    action: 'type',
    payload: { selector: '#qty', text: 482910 },
    data: { typed: true, length: 6, url: 'https://shop.example/verify?step=2' },
  });
  const [item] = listActivity(scopes([['s1', 'c1']]));
  expect(item.count).toBe(6);
  expect(item.where).toBe('https://shop.example/verify');
  expect(readRaw()).not.toContain('482910');
});

it('reads only the end of a file that grew far past its limit', () => {
  const line = (id: string) => JSON.stringify({ id, at: new Date().toISOString(), companyId: 'c1', kind: 'browser', action: 'open', target: '', where: '', ok: true, scope: 's1', pad: 'p'.repeat(900) });
  const lines: string[] = [];
  for (let i = 0; i < 5000; i += 1) lines.push(line(`id-${i}`));
  fs.writeFileSync(file(), `${lines.join('\n')}\n`, 'utf8');
  expect(fs.statSync(file()).size).toBeGreaterThan(4 * 1024 * 1024);

  const items = listActivity(scopes([['s1', 'c1']]));
  expect(items[0].id).toBe('id-4999');
  expect(items).toHaveLength(500);
});

it('keeps the name of the agent that asked, short and without secrets, and nothing when the server named none', () => {
  const base = { scope: 's1', companyId: 'c1', kind: 'browser', action: 'snapshot', payload: {} };
  recordActivity({ ...base, agentName: '  ياسمين\n المبيعات ' });
  recordActivity({ ...base, agentName: 'ن'.repeat(200) });
  recordActivity({ ...base, agentName: 'وكيل owner@example.com' });
  recordActivity({ ...base });
  recordActivity({ ...base, agentName: '   ' });
  recordActivity({ ...base, agentName: { name: 'not a label' } });

  const entries = listActivity(scopes([['s1', 'c1']])).reverse();
  expect(entries[0].agent).toBe('ياسمين المبيعات');
  expect(entries[1].agent).toBe('ن'.repeat(60));
  expect(entries[2].agent).toBe('وكيل ***@***');
  for (const entry of entries.slice(3)) expect(entry).not.toHaveProperty('agent');
  expect(entries).toHaveLength(6);
});
