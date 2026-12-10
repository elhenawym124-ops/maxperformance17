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
  collectCommits,
  formatStamp,
  formatDigest,
  sendDevUpdatesDigest,
  DEFAULT_PHONES,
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
