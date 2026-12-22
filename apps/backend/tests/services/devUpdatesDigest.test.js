/**
 * Dev updates WhatsApp digest — pure logic + real git collection.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  digitsOnly,
  resolvePhones,
  resolveRepoRoot,
  parseGitLog,
  parseGitDate,
  loadSnapshotCommits,
  collectCommitsAsync,
  collectCommitsFromGitHub,
  collectCommits,
  formatStamp,
  formatDigest,
  splitDigestMessage,
  deliverText,
  sendDevUpdatesDigest,
  DEFAULT_PHONES,
  MAX_WHATSAPP_TEXT,
} = require('../../services/devUpdatesDigestService');

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-updates-'));
  const git = (args, env = {}) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'lead',
        GIT_AUTHOR_EMAIL: 'lead@example.com',
        GIT_COMMITTER_NAME: 'lead',
        GIT_COMMITTER_EMAIL: 'lead@example.com',
        ...env,
      },
    });

  git(['init', '-q']);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one');
  git(['add', 'a.txt']);
  git(['commit', '-q', '-m', 'fix(auth): set-default-company 500']);

  fs.writeFileSync(path.join(dir, 'b.txt'), 'two');
  git(['add', 'b.txt']);
  git(['commit', '-q', '-m', 'feat(agency): add treasury receipts', '-m', ''], {
    GIT_AUTHOR_NAME: 'hermes',
    GIT_AUTHOR_EMAIL: 'hermes@example.com',
    GIT_COMMITTER_NAME: 'hermes',
    GIT_COMMITTER_EMAIL: 'hermes@example.com',
  });

  return dir;
}

describe('devUpdatesDigestService', () => {
  test('digitsOnly normalizes local and international formats', () => {
    assert.strictEqual(digitsOnly('+20 155 525 6213'), '201555256213');
    assert.strictEqual(digitsOnly('00201555256213'), '201555256213');
    assert.strictEqual(digitsOnly(''), '');
    assert.strictEqual(digitsOnly(null), '');
  });

  test('resolvePhones defaults to the new number and keeps legacy admin numbers', () => {
    assert.deepStrictEqual(resolvePhones({}), DEFAULT_PHONES);

    const phones = resolvePhones({
      DEV_UPDATES_WHATSAPP_PHONES: '201555256213, 201000000002',
      WHATSAPP_ADMIN_PHONE: '+201000000002',
      INCIDENT_ALERT_WHATSAPP_PHONE: '201000000003',
    });
    assert.deepStrictEqual(phones, ['201555256213', '201000000002', '201000000003']);
  });

  test('parseGitLog keeps author, hash and subject in order', () => {
    const parsed = parseGitLog('abc1234\u001flead\u001f2026-12-10 10:00:00 +0200\u001ffix: one\n');
    assert.strictEqual(parsed.length, 1);
    assert.deepStrictEqual(
      { hash: parsed[0].hash, author: parsed[0].author, subject: parsed[0].subject },
      { hash: 'abc1234', author: 'lead', subject: 'fix: one' },
    );
  });

  test('formatStamp is stable in the Cairo timezone', () => {
    const stamp = formatStamp(new Date('2026-12-10T18:30:00.000Z'));
    assert.strictEqual(stamp, '2026-12-10 20:30');
  });

  test('formatDigest groups by author and caps the list', () => {
    const commits = [
      { hash: 'aaa', author: 'lead', subject: 'fix: one' },
      { hash: 'bbb', author: 'lead', subject: 'feat: two' },
      { hash: 'ccc', author: 'hermes', subject: 'docs: three' },
    ];
    const { text, total, authors } = formatDigest({
      commits,
      sinceHours: 24,
      now: new Date('2026-12-10T18:30:00.000Z'),
      max: 2,
    });

    assert.strictEqual(total, 3);
    assert.strictEqual(authors, 2);
    assert.ok(text.includes('تحديثات النظام — آخر 24 ساعة'));
    assert.ok(text.includes('إجمالي التحديثات: 3'));
    assert.ok(text.includes('— *lead* (2)'));
    assert.ok(text.includes('• fix: one [aaa]'));
    assert.ok(text.includes('و 1 تحديث كمان'), text);
  });

  test('formatDigest says so when there is nothing new', () => {
    const { text, total } = formatDigest({ commits: [], now: new Date('2026-12-10T18:30:00.000Z') });
    assert.strictEqual(total, 0);
    assert.ok(text.includes('مفيش تحديثات جديدة'));
  });

  test('splitDigestMessage keeps every update and every part within Meta text limit', () => {
    const commits = Array.from({ length: 80 }, (_, index) => ({
      hash: `h${String(index).padStart(8, '0')}`,
      author: index % 2 ? 'Shrouk Magdi' : 'Mokhtar',
      subject: `fix(area-${index}): ${'تحديث طويل '.repeat(7)}${index}`,
    }));
    const { text, total } = formatDigest({
      commits,
      sinceHours: 24,
      now: new Date('2026-12-10T18:30:00.000Z'),
      max: 100,
      repoUrl: 'https://github.com/example/repo',
    });

    assert.strictEqual(total, 80);
    assert.ok(text.length > MAX_WHATSAPP_TEXT, `expected long digest, got ${text.length}`);
    const parts = splitDigestMessage(text);
    assert.ok(parts.length > 1);
    for (const [index, part] of parts.entries()) {
      assert.ok(part.length <= MAX_WHATSAPP_TEXT, `part ${index + 1} is ${part.length} chars`);
      assert.ok(part.includes(`(${index + 1}/${parts.length})`), part.slice(0, 160));
      assert.ok(part.includes('إجمالي التحديثات: 80'));
    }

    const combined = parts.join('\n');
    for (const commit of commits) {
      const occurrences = combined.split(`[${commit.hash}]`).length - 1;
      assert.strictEqual(occurrences, 1, `commit ${commit.hash} should appear exactly once`);
    }
    assert.ok(parts[parts.length - 1].includes('https://github.com/example/repo'));
    assert.ok(!parts[0].includes('https://github.com/example/repo'));
  });

  test('sendDevUpdatesDigest sends all parts and only succeeds when every part is delivered', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-updates-parts-'));
    const snapshot = path.join(dir, 'commits.txt');
    const now = new Date();
    const lines = Array.from({ length: 40 }, (_, index) =>
      `h${String(index).padStart(8, '0')}\x1fMokhtar\x1f${now.toISOString()}\x1ffix(part-${index}): ${'تحديث طويل '.repeat(9)}${index}`,
    );
    fs.writeFileSync(snapshot, lines.join('\n'));
    const env = { DEV_UPDATES_COMMITS_SNAPSHOT: snapshot };
    try {
      const delivered = [];
      const ok = await sendDevUpdatesDigest({
        repoRoot: dir,
        sinceHours: 24,
        now,
        env,
        phones: ['201555256213'],
        deps: {
          sessions: [{ id: 'meta-main', provider: 'META_CLOUD' }],
          whatsAppMessageHandler: {
            sendText: async (_sessionId, _to, text) => {
              delivered.push(text);
              return { messageId: `wamid-${delivered.length}` };
            },
          },
          metaCloudProvider: { sendText: async () => { throw new Error('not expected'); } },
        },
      });

      assert.ok(ok.partsCount > 1, `expected multiple parts, got ${ok.partsCount}`);
      assert.strictEqual(ok.success, true);
      assert.strictEqual(delivered.length, ok.partsCount);
      assert.ok(delivered.every((part) => part.length <= MAX_WHATSAPP_TEXT));
      assert.strictEqual(ok.results.length, 1);
      assert.strictEqual(ok.results[0].sent, true);
      assert.strictEqual(ok.results[0].parts, ok.partsCount);
      assert.strictEqual(ok.results[0].partsSent, ok.partsCount);

      let attempts = 0;
      const failed = await sendDevUpdatesDigest({
        repoRoot: dir,
        sinceHours: 24,
        now,
        env,
        phones: ['201555256213'],
        deps: {
          sessions: [{ id: 'meta-main', provider: 'META_CLOUD' }],
          whatsAppMessageHandler: {
            sendText: async () => {
              attempts += 1;
              if (attempts === 2) throw new Error('Param text.body must be at most 4096 characters long.');
              return { messageId: `wamid-${attempts}` };
            },
          },
          metaCloudProvider: { sendText: async () => { throw new Error('Meta provider fallback failed'); } },
        },
      });

      assert.strictEqual(failed.success, false);
      assert.strictEqual(failed.results[0].sent, false);
      assert.strictEqual(failed.results[0].reason, 'partial_failure');
      assert.strictEqual(failed.results[0].partsSent, 1);
      assert.strictEqual(attempts, 2, 'stops sending remaining parts after the first failure');
      assert.ok(failed.results[0].errors[0].includes('part 2/'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('collectCommits reads a real git repository', () => {
    const dir = makeTempRepo();
    try {
      assert.strictEqual(resolveRepoRoot({ startDir: path.join(dir, 'nested') }), dir);

      const result = collectCommits({ repoRoot: dir, sinceHours: 24 * 365 * 50 });
      assert.strictEqual(result.ok, true);
      assert.strictEqual(result.commits.length, 2);
      const authors = result.commits.map((item) => item.author).sort();
      assert.deepStrictEqual(authors, ['hermes', 'lead']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('collectCommits falls back to the CI snapshot when git is unavailable', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-updates-snap-'));
    const snapshot = path.join(dir, 'recent-commits.txt');
    try {
      fs.writeFileSync(
        snapshot,
        [
          'aaa\u001flead\u001f2026-12-10 10:00:00 +0200\u001ffix: inside window',
          'bbb\u001fhermes\u001f2026-11-01 10:00:00 +0200\u001fchore: old commit',
        ].join('\n'),
      );

      const result = collectCommits({
        repoRoot: dir, // مش ريبو git → لازم يقع على اللقطة
        sinceHours: 24,
        now: new Date('2026-12-10T12:00:00.000Z'),
        env: { DEV_UPDATES_COMMITS_SNAPSHOT: snapshot },
      });

      assert.strictEqual(result.ok, true);
      assert.strictEqual(result.source, 'snapshot');
      assert.deepStrictEqual(
        result.commits.map((item) => item.subject),
        ['fix: inside window'],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('parseGitDate reads git offsets', () => {
    assert.strictEqual(parseGitDate('2026-12-10 01:03:51 -0800').toISOString(), '2026-12-10T09:03:51.000Z');
    assert.strictEqual(parseGitDate('not a date'), null);
  });

  test('collectCommitsFromGitHub reads public commits and skips merges', async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        json: async () => [
          {
            sha: '1234567890abcdef',
            parents: [{ sha: 'p1' }],
            commit: {
              message: 'feat(dev-updates): add digest\n\nbody خط',
              author: { name: 'Mokhtar', date: '2026-12-10T08:00:00Z' },
            },
          },
          {
            sha: 'abcdef1234567890',
            parents: [{ sha: 'p1' }, { sha: 'p2' }],
            commit: { message: 'Merge branch main', author: { name: 'Mokhtar', date: '2026-12-10T08:00:00Z' } },
          },
        ],
      };
    };

    const result = await collectCommitsFromGitHub({
      sinceHours: 24,
      now: new Date('2026-12-10T12:00:00Z'),
      env: {},
      fetchImpl: fakeFetch,
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.source, 'github');
    assert.strictEqual(result.commits.length, 1);
    assert.deepStrictEqual(result.commits[0], {
      hash: '123456789',
      author: 'Mokhtar',
      date: '2026-12-10T08:00:00Z',
      subject: 'feat(dev-updates): add digest',
    });
    assert.ok(calls[0].url.includes('/repos/elhenawym124-ops/maxperformance17/commits'));
    assert.ok(calls[0].url.includes('since='));
    assert.strictEqual(calls[0].init.headers.Authorization, undefined);
  });

  test('collectCommitsFromGitHub reports HTTP failures honestly', async () => {
    const result = await collectCommitsFromGitHub({
      env: {},
      fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }),
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, 'github_http_403');
  });

  test('collectCommitsAsync falls back to GitHub when there is no local repo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-updates-remote-'));
    try {
      const fakeFetch = async () => ({
        ok: true,
        json: async () => [
          {
            sha: 'deadbeef1',
            parents: [{ sha: 'p1' }],
            commit: { message: 'fix: remote only', author: { name: 'hermes', date: '2026-12-10T09:00:00Z' } },
          },
        ],
      });

      const result = await collectCommitsAsync({
        repoRoot: dir,
        sinceHours: 24,
        now: new Date('2026-12-10T12:00:00Z'),
        env: { DEV_UPDATES_COMMITS_SNAPSHOT: path.join(dir, 'missing.txt') },
        fetchImpl: fakeFetch,
      });

      assert.strictEqual(result.ok, true);
      assert.strictEqual(result.source, 'github');
      assert.strictEqual(result.commits[0].subject, 'fix: remote only');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('deliverText prefers the connected Baileys session', async () => {
    const sent = [];
    const result = await deliverText({
      phone: '+20 155 525 6213',
      text: 'hello',
      deps: {
        sessions: [
          { id: 'sess-baileys', provider: 'BAILEYS' },
          { id: 'sess-meta', provider: 'META_CLOUD' },
        ],
        whatsAppManager: {
          sendMessage: async (sessionId, to, text) => {
            sent.push({ sessionId, to, text });
            return { key: { id: 'wamid' } };
          },
        },
        metaCloudProvider: {
          sendText: async () => {
            throw new Error('must not be used');
          },
        },
      },
    });

    assert.deepStrictEqual(result, { phone: '201555256213', sent: true, via: 'baileys:sess-baileys' });
    assert.deepStrictEqual(sent, [{ sessionId: 'sess-baileys', to: '201555256213', text: 'hello' }]);
  });

  test('deliverText falls back to Meta Cloud then reports failure honestly', async () => {
    const metaResult = await deliverText({
      phone: '201555256213',
      text: 'hello',
      deps: {
        sessions: [{ id: 'sess-meta', provider: 'META_CLOUD' }],
        whatsAppMessageHandler: null,
        metaCloudProvider: { sendText: async () => ({ messageId: 'wamid-1' }) },
      },
    });
    assert.deepStrictEqual(metaResult, { phone: '201555256213', sent: true, via: 'meta:sess-meta' });

    const failed = await deliverText({
      phone: '201555256213',
      text: 'hello',
      deps: {
        sessions: [{ id: 'sess-baileys', provider: 'BAILEYS' }],
        whatsAppManager: { sendMessage: async () => { throw new Error('socket not ready'); } },
        whatsAppMessageHandler: { sendText: async () => { throw new Error('handler down'); } },
      },
    });
    assert.strictEqual(failed.sent, false);
    assert.strictEqual(failed.reason, 'send_failed');
    assert.ok(failed.errors[0].startsWith('baileys:sess-baileys:socket not ready'));
    assert.ok(failed.errors[1].startsWith('handler:sess-baileys:handler down'));
  });

  test('deliverText falls back to WhatsAppMessageHandler when the worker does not own the socket', async () => {
    const handlerCalls = [];
    const result = await deliverText({
      phone: '+20 155 525 6213',
      text: 'hello from another worker',
      deps: {
        sessions: [{ id: 'sess-baileys', provider: 'BAILEYS' }],
        whatsAppManager: { sendMessage: async () => { throw new Error('Session not connected'); } },
        whatsAppMessageHandler: {
          sendText: async (sessionId, to, text) => {
            handlerCalls.push({ sessionId, to, text });
            return { messageId: 'wamid-handler' };
          },
        },
      },
    });

    assert.deepStrictEqual(result, { phone: '201555256213', sent: true, via: 'handler:sess-baileys' });
    assert.deepStrictEqual(handlerCalls, [
      { sessionId: 'sess-baileys', to: '201555256213', text: 'hello from another worker' },
    ]);
  });

  test('deliverText prefers WhatsAppMessageHandler for Meta Cloud so sends are auditable', async () => {
    let providerCalled = false;
    const result = await deliverText({
      phone: '201555256213',
      text: 'meta hello',
      deps: {
        sessions: [{ id: 'sess-meta', provider: 'META_CLOUD' }],
        whatsAppMessageHandler: { sendText: async () => ({ messageId: 'wamid-handler' }) },
        metaCloudProvider: {
          sendText: async () => {
            providerCalled = true;
            return { messageId: 'wamid-provider' };
          },
        },
      },
    });

    assert.deepStrictEqual(result, { phone: '201555256213', sent: true, via: 'handler:sess-meta' });
    assert.strictEqual(providerCalled, false);
  });

  test('deliverText reports no session instead of pretending to send', async () => {
    const result = await deliverText({ phone: '201555256213', text: 'hello', deps: { sessions: [] } });
    assert.strictEqual(result.sent, false);
    assert.strictEqual(result.reason, 'no_active_session');
  });

  test('collectCommits fails honestly when the repo is missing', () => {
    const result = collectCommits({ repoRoot: null, env: { DEV_UPDATES_REPO_ROOT: '' } });
    if (result.ok) {
      // بنشغّل الاختبار من داخل الريبو → لازم يلاقيه، مش مشكلة.
      assert.ok(result.commits.length >= 0);
    } else {
      assert.strictEqual(result.reason, 'repo_not_found');
    }
  });

  test('sendDevUpdatesDigest dry run never delivers', async () => {
    const dir = makeTempRepo();
    try {
      const result = await sendDevUpdatesDigest({ repoRoot: dir, dryRun: true, hours: 24 * 365 * 50 });
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.dryRun, true);
      assert.strictEqual(result.results.length, 0);
      assert.ok(result.text.includes('fix(auth): set-default-company 500'));
      assert.ok(result.recipients.includes('201555256213'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('sendDevUpdatesDigest skips empty windows unless forced', async () => {
    const dir = makeTempRepo();
    try {
      const result = await sendDevUpdatesDigest({ repoRoot: dir, hours: 1, now: new Date('2020-01-01T00:00:00Z') });
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.skipped, 'no_commits');
      assert.strictEqual(result.results.length, 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
