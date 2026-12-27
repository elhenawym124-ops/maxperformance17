// node --test scripts/runtime-ddl-check.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { isRuntimeFile, findUndeclared, checkCommit } = require('./runtime-ddl-check.cjs');

const SCHEMA = `
model User {
  id    String @id
  notes Note[]
}

model Note {
  id        String   @id
  body      String?
  ownerId   String   @map("owner_id")
  owner     User     @relation(fields: [ownerId], references: [id])
  createdAt DateTime @default(now()) @db.Timestamptz(6)

  @@index([ownerId], map: "notes_owner_idx")
  @@map("notes")
}
`;
const names = (source, schema = SCHEMA) => findUndeclared([{ rel: 'apps/backend/services/x.js', source }], schema).map((p) => p.name);

test('a declared table and its columns pass', () => {
  assert.deepStrictEqual(names(`
    CREATE TABLE IF NOT EXISTS public.notes (
      id TEXT PRIMARY KEY,
      body TEXT DEFAULT 'a, b (c)',
      "owner_id" TEXT NOT NULL REFERENCES "User"(id),
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT one_per_owner UNIQUE ("owner_id", body)
    );
    ALTER TABLE "notes" ADD COLUMN IF NOT EXISTS "body" TEXT;`), []);
});

test('a missing table is reported once, with its line', () => {
  const [p, ...rest] = findUndeclared([{ rel: 'a.js', source: '\n`CREATE TABLE IF NOT EXISTS "ghosts" ("id" TEXT, "name" TEXT)`' }], SCHEMA);
  assert.deepStrictEqual({ p, rest }, { p: { name: 'ghosts', kind: 'table', file: 'a.js', line: 2 }, rest: [] });
});

test('missing columns are reported from CREATE TABLE and from every ADD COLUMN', () => {
  assert.deepStrictEqual(names('`CREATE TABLE notes (id TEXT, "extra" JSONB DEFAULT \'{}\'::jsonb)`'), ['notes.extra']);
  assert.deepStrictEqual(names('`ALTER TABLE "notes" ADD COLUMN "a" TEXT, ADD COLUMN IF NOT EXISTS "b" DECIMAL(10, 2)`'), ['notes.a', 'notes.b']);
});

test('names follow Postgres: unquoted is lower case, @map wins, a relation is not a column', () => {
  assert.deepStrictEqual(names('`ALTER TABLE notes ADD COLUMN createdAt TEXT`'), ['notes.createdat']);
  assert.deepStrictEqual(names('`ALTER TABLE notes ADD COLUMN "ownerId" TEXT`'), ['notes.ownerId']);
  assert.deepStrictEqual(names('`ALTER TABLE notes ADD COLUMN "owner" TEXT`'), ['notes.owner']);
});

test('other schemas, temporary tables and comments are ignored', () => {
  assert.deepStrictEqual(names('`CREATE TABLE IF NOT EXISTS ai.facts (id TEXT)`; `CREATE TEMP TABLE t (id TEXT)`;\n// CREATE TABLE old (id TEXT)\n * CREATE TABLE doc (id TEXT)'), []);
});

test('only code the server runs is read', () => {
  assert.ok(isRuntimeFile('apps/backend/services/hr/a.js') && isRuntimeFile('apps/backend/server.js'));
  for (const f of ['apps/backend/scripts/a.js', 'apps/backend/create_tables.js', 'apps/backend/services/__tests__/a.js', 'apps/backend/tests/a.test.js', 'apps/frontend/src/a.js']) {
    assert.ok(!isRuntimeFile(f), f);
  }
});

/** A small repository with the schema and one clean service committed. */
function withRepo(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ddl-check-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, stdio: 'pipe' });
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  const commit = (files) => {
    for (const [rel, text] of Object.entries(files)) write(rel, text);
    git('add', '.');
    git('commit', '-qm', 'x');
  };
  try {
    git('init', '-q');
    commit({ 'apps/backend/prisma/schema/a.prisma': SCHEMA, 'apps/backend/services/s.js': '// عربي\n' });
    run({ root, git, write, commit });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const GHOSTS_SQL = { 'apps/backend/services/s.js': '// عربي\n`CREATE TABLE IF NOT EXISTS "ghosts" ("id" TEXT)`' };
const GHOSTS_MODEL = { 'apps/backend/prisma/schema/b.prisma': 'model Ghost {\n  id String @id\n  @@map("ghosts")\n}\n' };

test('checkCommit reads the commit: an uncommitted schema edit does not hide the problem', () => withRepo(({ root, write, commit }) => {
  commit(GHOSTS_SQL);
  for (const [rel, text] of Object.entries(GHOSTS_MODEL)) write(rel, text);
  assert.deepStrictEqual(checkCommit(root).map((p) => `${p.name}:${p.line}`), ['ghosts:2']);
  commit(GHOSTS_MODEL);
  assert.deepStrictEqual(checkCommit(root), []);
}));

test('the gate blocks a new problem or a schema push, and only warns about one already on main', () => withRepo(({ root, git, commit }) => {
  const scripts = Object.fromEntries(['prepush-gate.cjs', 'runtime-ddl-check.cjs'].map((f) => [`scripts/${f}`, fs.readFileSync(path.join(__dirname, f), 'utf8')]));
  const pushed = () => git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const gate = () => {
    const r = spawnSync(process.execPath, ['scripts/prepush-gate.cjs', '--quiet'], { cwd: root, encoding: 'utf8' });
    return { code: r.status, mentions: r.stdout.includes('ghosts') };
  };
  commit(scripts);
  pushed();
  commit(GHOSTS_SQL);
  assert.deepStrictEqual(gate(), { code: 1, mentions: true }, 'new table without a model');
  pushed();
  commit({ 'apps/backend/services/other.js': '// x\n' });
  assert.deepStrictEqual(gate(), { code: 0, mentions: true }, 'someone else\'s problem');
  commit({ 'apps/backend/prisma/schema/c.prisma': 'model Other {\n  id String @id\n}\n' });
  assert.deepStrictEqual(gate(), { code: 1, mentions: true }, 'a schema push would be refused');
  commit(GHOSTS_MODEL);
  assert.deepStrictEqual(gate(), { code: 0, mentions: false }, 'declared');
  pushed();
  git('rm', '-q', Object.keys(GHOSTS_MODEL)[0]);
  commit({});
  assert.deepStrictEqual(gate(), { code: 1, mentions: true }, 'model removed, SQL still there');
}));
