#!/usr/bin/env node
'use strict';

// Enable/disable agent skills by editing SKILL.md frontmatter.
// Usage: skill-toggle.cjs list [query] | enable <name> | disable <name> [--json] [--dir <path>]

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const RAW = process.argv.slice(2);
const jsonOut = RAW.includes('--json');
const positional = [];
let extraDir = null;
for (let i = 0; i < RAW.length; i += 1) {
  const arg = RAW[i];
  if (arg === '--json') continue;
  if (arg === '--dir') {
    extraDir = RAW[i + 1] || null;
    i += 1;
    continue;
  }
  positional.push(arg);
}

const cmd = positional[0] || 'list';
const target = positional[1];

const TRUE_WORDS = new Set(['true', 'yes', 'on', '1']);
const FALSE_WORDS = new Set(['false', 'no', 'off', '0']);
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FLAG = 'disable-model-invocation';

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function clean(raw) {
  if (raw === undefined) return undefined;
  const cut = raw.replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '').trim();
  return cut === '' ? undefined : cut;
}

function parseBool(raw) {
  const value = clean(raw);
  if (value === undefined) return { ok: true, value: undefined };
  const lower = value.toLowerCase();
  if (TRUE_WORDS.has(lower)) return { ok: true, value: true };
  if (FALSE_WORDS.has(lower)) return { ok: true, value: false };
  return { ok: false };
}

// A plain YAML scalar cannot contain ": " — the parser reads it as a nested mapping
// and the provider drops the whole skill. Quoted and block-scalar descriptions are fine.
function breaksYaml(raw) {
  if (raw === undefined) return false;
  const value = raw.trim();
  if (value === '' || /^["'|>]/.test(value)) return false;
  const body = value.replace(/\s+#.*$/, '');
  return body.includes(': ') || body.endsWith(':');
}

function projectRoot(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return path.resolve(start);
    dir = up;
  }
}

function sourceRoots() {
  const project = projectRoot(process.cwd());
  const home = os.homedir();
  return [
    { rank: 100, source: 'project-dsh', dir: path.join(project, '.dsh', 'skills') },
    { rank: 200, source: 'project-agents', dir: path.join(project, '.agents', 'skills') },
    { rank: 300, source: 'custom', dir: extraDir },
    { rank: 400, source: 'user-dsh', dir: path.join(home, '.dsh', 'skills') },
    { rank: 500, source: 'user-agents', dir: path.join(home, '.agents', 'skills') },
  ].filter((root) => root.dir && fs.existsSync(root.dir));
}

function readSkill(file) {
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const hasOpen = lines[0].trim() === '---';
  const close = hasOpen ? lines.findIndex((line, i) => i > 0 && line.trim() === '---') : -1;
  const fm = hasOpen && close > 0 ? lines.slice(1, close) : [];
  const field = (key) => {
    const line = fm.find((entry) => entry.startsWith(`${key}:`));
    return line === undefined ? undefined : line.slice(key.length + 1);
  };

  const name = clean(field('name'));
  const modelFlag = parseBool(field(FLAG));
  const userFlag = parseBool(field('user-invocable'));

  let reason;
  if (!hasOpen) reason = 'no frontmatter';
  else if (close === -1) reason = 'unterminated frontmatter';
  else if (!name) reason = 'missing name';
  else if (!KEBAB.test(name)) reason = 'invalid name';
  else if (!modelFlag.ok || !userFlag.ok) reason = 'invalid invocation flag';
  else if (breaksYaml(field('description'))) reason = 'description must be quoted (": " breaks YAML)';

  const modelInvocable = modelFlag.value !== true;
  const userInvocable = userFlag.value !== false;

  return { name, modelInvocable, userInvocable, reason, file };
}

function rel(file) {
  const relative = path.relative(process.cwd(), file);
  return relative.startsWith('..') ? file : relative;
}

function collect() {
  const rows = [];
  for (const root of sourceRoots()) {
    let entries;
    try {
      entries = fs.readdirSync(root.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      let file = null;
      if (entry.isDirectory()) file = path.join(root.dir, entry.name, 'SKILL.md');
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) file = path.join(root.dir, entry.name);
      if (!file || !fs.existsSync(file)) continue;
      rows.push({ ...readSkill(file), source: root.source, rank: root.rank, dirName: entry.name.replace(/\.md$/i, '') });
    }
  }

  rows.sort((a, b) => a.rank - b.rank || a.dirName.localeCompare(b.dirName));

  const winners = new Map();
  for (const row of rows) {
    row.valid = row.reason === undefined;
    if (!row.valid) continue;
    const winner = winners.get(row.name);
    if (winner) row.shadowedBy = winner.file;
    else winners.set(row.name, row);
  }
  return { rows, winners };
}

function writeFlag(file, value) {
  const text = fs.readFileSync(file, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== '---') fail(`no frontmatter in ${rel(file)}`);
  const close = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
  if (close === -1) fail(`unterminated frontmatter in ${rel(file)}`);

  const index = lines.findIndex((line, i) => i > 0 && i < close && line.startsWith(`${FLAG}:`));
  if (value === null) {
    if (index === -1) return false;
    lines.splice(index, 1);
  } else if (index === -1) {
    lines.splice(close, 0, `${FLAG}: ${value}`);
  } else {
    lines[index] = `${FLAG}: ${value}`;
  }

  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, lines.join(eol), 'utf8');
  fs.renameSync(temporary, file);
  return true;
}

function stateOf(row) {
  if (!row.valid) return 'INVALID';
  return `model:${row.modelInvocable ? 'on' : 'off'} user:${row.userInvocable ? 'on' : 'off'}`;
}

function emit(rows) {
  if (jsonOut) {
    console.log(JSON.stringify(rows.map((row) => ({
      name: row.name,
      dirName: row.dirName,
      source: row.source,
      path: rel(row.file),
      modelInvocable: row.valid ? row.modelInvocable : null,
      userInvocable: row.valid ? row.userInvocable : null,
      status: row.valid ? 'ok' : 'invalid',
      reason: row.reason,
      shadowedBy: row.shadowedBy ? rel(row.shadowedBy) : undefined,
    })), null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log('No skills found.');
    return;
  }
  const stateWidth = Math.max(...rows.map((row) => stateOf(row).length));
  const sourceWidth = Math.max(...rows.map((row) => row.source.length));
  for (const row of rows) {
    const label = row.valid ? row.name : `${row.dirName} (${row.reason})`;
    const shadow = row.shadowedBy ? `  SHADOWED by ${rel(row.shadowedBy)}` : '';
    console.log(`${stateOf(row).padEnd(stateWidth)}  ${row.source.padEnd(sourceWidth)}  ${label.padEnd(28)}  ${rel(row.file)}${shadow}`);
  }
}

function main() {
  if (cmd === 'list') {
    const { rows } = collect();
    const filtered = target ? rows.filter((row) => (row.name || '').includes(target) || row.dirName.includes(target)) : rows;
    emit(filtered);
    return;
  }

  if (cmd !== 'enable' && cmd !== 'disable') fail(`unknown command "${cmd}" (use: list | enable <name> | disable <name>)`);
  if (!target) fail(`usage: skill-toggle.cjs ${cmd} <name>`);

  const { rows } = collect();
  const hit = rows.find((row) => row.valid && (row.name === target || row.dirName === target));
  if (!hit) {
    fail(`skill "${target}" not found on disk (package-provided skills cannot be toggled here)`);
  }

  if (hit.shadowedBy) {
    console.error(`Warning: "${hit.name}" is shadowed by ${rel(hit.shadowedBy)}; the catalog follows the winner, so this edit may not change what the model sees.`);
  }

  const changed = writeFlag(hit.file, cmd === 'disable' ? true : null);
  const after = readSkill(hit.file);
  const summary = { name: hit.name, command: cmd, path: rel(hit.file), changed, state: stateOf({ ...after, valid: after.reason === undefined }) };

  if (jsonOut) console.log(JSON.stringify(summary, null, 2));
  else if (!changed) console.log(`${cmd}: ${hit.name} already in that state (${summary.state}) — ${summary.path}`);
  else console.log(`${cmd}: ${hit.name} -> ${summary.state} — ${summary.path}`);

  if (!jsonOut) console.log('The provider watcher refreshes the catalog on the next step; run `list` to confirm.');
}

main();
