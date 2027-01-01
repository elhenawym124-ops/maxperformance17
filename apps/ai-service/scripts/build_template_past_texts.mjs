#!/usr/bin/env node
// Fingerprints every past version of the agent template files, so the agent update can tell a text nobody
// edited from one the company wrote. Run from the repo root: node apps/ai-service/scripts/build_template_past_texts.mjs
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = 'apps/ai-service/src/agents/template_past_texts.json';
const KEYS = { 'SOUL.md': 'soulInstructions', 'AGENTS.md': 'agentInstructions', 'TOOLS.md': 'toolsInstructions', 'PERSONA.md': 'personaInstructions' };
const git = (args, input) => {
  const run = spawnSync('git', args, { input, maxBuffer: 1 << 30 });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  return run.stdout;
};

// Removed templates answer to their replacement, as in DEPRECATED_TEMPLATE_ALIASES.
const loader = readFileSync('apps/ai-service/src/agents/loader.py', 'utf8');
const aliasBlock = loader.slice(loader.indexOf('DEPRECATED_TEMPLATE_ALIASES'), loader.indexOf('def canonical_template_slug'));
const aliases = Object.fromEntries([...aliasBlock.matchAll(/"([\w-]+)":\s*"([\w-]+)"/g)].map((m) => [m[1], m[2]]));

const seen = new Map();
// -m: a text that exists only as the result of a merge counts too.
for (const line of git(['log', '--all', '-m', '--format=', '--raw', '--no-abbrev', '--no-renames', '--', '*agents/*.md']).toString().split('\n')) {
  const [meta, path] = line.split('\t');
  const found = path?.match(/^(?:apps\/)?backend\/agents\/([\w-]+)\/(SOUL|AGENTS|TOOLS|PERSONA)\.md$/);
  const blob = meta.split(' ')[3];
  if (found && !/^0+$/.test(blob)) seen.set(`${blob}\t${path}`, { blob, slug: aliases[found[1]] || found[1], key: KEYS[`${found[2]}.md`] });
}

const versions = [...seen.values()];
const contents = git(['cat-file', '--batch'], versions.map((v) => v.blob).join('\n') + '\n');
// What earlier runs recorded stays: a branch deleted since then may have been the only place a text was kept.
let past = {};
try { past = JSON.parse(readFileSync(OUT, 'utf8')); } catch { /* first run */ }
let at = 0;
for (const { slug, key } of versions) {
  const headerEnd = contents.indexOf(10, at);
  const size = Number(contents.subarray(at, headerEnd).toString().split(' ')[2]);
  const text = contents.subarray(headerEnd + 1, headerEnd + 1 + size).toString('utf8').replace(/\r\n/g, '\n').trim();
  at = headerEnd + 1 + size + 1;
  if (!text) continue;
  const marks = ((past[slug] ??= {})[key] ??= []);
  const mark = createHash('md5').update(text).digest('hex');
  if (!marks.includes(mark)) marks.push(mark);
}
const sorted = Object.fromEntries(Object.keys(past).sort().map((slug) => [slug, Object.fromEntries(Object.keys(past[slug]).sort().map((key) => [key, past[slug][key].sort()]))]));
writeFileSync(OUT, `${JSON.stringify(sorted, null, 1)}\n`);
console.log(`${Object.keys(sorted).length} templates, ${Object.values(sorted).flatMap((t) => Object.values(t)).flat().length} texts`);
