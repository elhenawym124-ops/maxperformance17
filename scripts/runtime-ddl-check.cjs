/**
 * Runtime DDL ↔ prisma/schema.
 *
 * Backend services create some tables and columns with raw SQL (CREATE TABLE IF NOT
 * EXISTS, ADD COLUMN IF NOT EXISTS). `prisma db push` drops whatever prisma/schema does
 * not declare, so the deploy SCHEMA GUARD then refuses every later schema change.
 *
 * Text check only: no database, nothing is loaded. It compares names, not types.
 */

const { execFileSync } = require('child_process');

const EXCLUDED_DIRS = /^apps\/backend\/(scripts|prisma|legacy_mysql|tests|migrations|node_modules)\/|\/__tests__\/|\.test\.js$/;

/** Code the server runs: apps/backend/<dir>/** plus server.js. One-off scripts are left out. */
function isRuntimeFile(rel) {
  if (!/^apps\/backend\/.+\.js$/.test(rel) || EXCLUDED_DIRS.test(rel)) return false;
  return rel.split('/').length > 3 || rel === 'apps/backend/server.js';
}

/** Postgres folds unquoted names to lower case. Returns null for a schema other than public. */
function sqlName(raw) {
  const parts = raw.split('.').map((p) => (p.startsWith('"') ? p.slice(1, -1) : p.toLowerCase()));
  if (parts.length > 1 && parts[0] !== 'public') return null;
  return parts[parts.length - 1];
}

/** Splits on commas that are not inside parentheses or quotes. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0 && !quote) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Text between the "(" at `open` and its matching ")". */
function parenBody(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '(') depth += 1;
    else if (source[i] === ')' && (depth -= 1) === 0) return source.slice(open + 1, i);
  }
  return '';
}

const NAME = String.raw`((?:"\w+"|\w+)(?:\.(?:"\w+"|\w+))?)`;
const CREATE_TABLE_RE = new RegExp(String.raw`CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${NAME}\s*\(`, 'gi');
const ALTER_TABLE_RE = new RegExp(String.raw`ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${NAME}\s+`, 'gi');
const ADD_COLUMN_RE = /ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?("\w+"|\w+)/gi;
const NOT_A_COLUMN = /^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK|EXCLUDE|LIKE)\b/i;

/** Tables and columns that a source file creates: [{ table, column, line }], column null for the table itself. */
function runtimeDdl(rawSource) {
  // Blank out comment lines but keep line numbers.
  const source = rawSource.replace(/^[ \t]*(?:\/\/|\*|\/\*|--).*$/gm, '');
  const lineAt = (index) => source.slice(0, index).split('\n').length;
  const found = [];
  for (const m of source.matchAll(CREATE_TABLE_RE)) {
    const table = sqlName(m[1]);
    if (!table) continue;
    const line = lineAt(m.index);
    found.push({ table, column: null, line });
    for (const part of splitTopLevel(parenBody(source, m.index + m[0].length - 1))) {
      const name = part.match(/^("\w+"|\w+)\s+\S/);
      if (name && !NOT_A_COLUMN.test(part)) found.push({ table, column: sqlName(name[1]), line });
    }
  }
  for (const m of source.matchAll(ALTER_TABLE_RE)) {
    const table = sqlName(m[1]);
    if (!table) continue;
    const start = m.index + m[0].length;
    const statement = source.slice(start).split(/;|`|\bALTER\s+TABLE\b/i)[0];
    for (const c of statement.matchAll(ADD_COLUMN_RE)) {
      found.push({ table, column: sqlName(c[1]), line: lineAt(start + c.index) });
    }
  }
  return found;
}

/** Map of table name → Set of column names declared in the Prisma schema text. */
function declaredTables(schemaText) {
  const blocks = [...schemaText.matchAll(/^(?:model|view)\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
  const models = new Set(blocks.map((b) => b[1]));
  const tables = new Map();
  for (const [, model, body] of blocks) {
    const columns = new Set();
    let table = model;
    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim();
      const mapped = line.match(/^@@map\(\s*(?:name:\s*)?"([^"]+)"/);
      if (mapped) [, table] = mapped;
      const field = line.match(/^(\w+)\s+(\w+)/);
      if (!field || models.has(field[2])) continue; // relation fields are not columns
      const column = line.match(/\s@map\(\s*(?:name:\s*)?"([^"]+)"/);
      columns.add(column ? column[1] : field[1]);
    }
    tables.set(table, columns);
  }
  return tables;
}

/** files: [{ rel, source }]. Returns one entry per undeclared table or column. */
function findUndeclared(files, schemaText) {
  const tables = declaredTables(schemaText);
  const problems = new Map();
  for (const { rel, source } of files) {
    for (const { table, column, line } of runtimeDdl(source)) {
      const columns = tables.get(table);
      if (columns && (column === null || columns.has(column))) continue;
      const name = columns ? `${table}.${column}` : table; // a missing table is one problem, not one per column
      if (!problems.has(name)) problems.set(name, { name, kind: columns ? 'column' : 'table', file: rel, line });
    }
  }
  return [...problems.values()];
}

/**
 * Reads the commit being pushed, not the working tree: a schema edit that is not committed
 * must not hide the problem. One `cat-file` call reads every file.
 */
function checkCommit(root, ref = 'HEAD') {
  const git = (args, input) => execFileSync('git', args, { cwd: root, input, maxBuffer: 256 * 1024 * 1024 });
  const list = (args) => git(args).toString('utf-8').split('\n').filter(Boolean);
  let sources = [];
  try {
    sources = list(['grep', '-lIiE', 'CREATE +(UNLOGGED +)?TABLE|ADD +COLUMN', ref, '--', 'apps/backend'])
      .map((line) => line.slice(ref.length + 1))
      .filter(isRuntimeFile);
  } catch (err) {
    if (err.status !== 1) throw err; // 1 = no match
  }
  const schemas = list(['ls-tree', '-r', '--name-only', ref, '--', 'apps/backend/prisma/schema']).filter((f) => f.endsWith('.prisma'));
  if (!schemas.length) return [];

  const paths = [...sources, ...schemas];
  const output = git(['cat-file', '--batch'], paths.map((p) => `${ref}:${p}`).join('\n'));
  const texts = [];
  for (let at = 0; texts.length < paths.length; ) {
    const eol = output.indexOf(10, at);
    const size = Number(output.toString('utf-8', at, eol).split(' ')[2]);
    texts.push(output.toString('utf-8', eol + 1, eol + 1 + size));
    at = eol + 1 + size + 1;
  }
  const files = sources.map((rel, i) => ({ rel, source: texts[i] }));
  return findUndeclared(files, texts.slice(sources.length).join('\n'));
}

module.exports = { checkCommit, isRuntimeFile, runtimeDdl, declaredTables, findUndeclared };
