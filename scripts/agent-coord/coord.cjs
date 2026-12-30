#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { filesIntersectScope } = require('./scope');
const crypto = require('crypto');
const os = require('os');
const { execSync, spawnSync } = require('child_process');

const TTL_DEFAULT_MIN = 90;
// Work goes to `dev` (dev.maxp.online). `main` is the live site: only `go-live`
// moves it, under the conditions in AGENTS.md section 5, rule 8.
const DEFAULT_BRANCH = 'dev';

function coordHome() {
  const env = process.env.COORD_HOME;
  return env ? path.resolve(env) : path.join(os.homedir(), '.agent-coordination');
}

function ensureHome() {
  const h = coordHome();
  const locks = path.join(h, 'locks');
  if (!fs.existsSync(locks)) {
    fs.mkdirSync(locks, { recursive: true });
  }
  return h;
}

function toplevel(repoPath = process.cwd()) {
  try {
    const out = execSync('git rev-parse --show-toplevel', { cwd: repoPath, encoding: 'utf-8' });
    return out.trim();
  } catch (e) {
    console.error(`not a git repository: ${repoPath}`);
    process.exit(5);
  }
}

function lockFile(root) {
  const norm = path.normalize(root).toLowerCase();
  const key = crypto.createHash('sha1').update(norm).digest('hex').slice(0, 16);
  return path.join(ensureHome(), 'locks', `${key}.json`);
}

function readLock(root) {
  const f = lockFile(root);
  if (!fs.existsSync(f)) return null;
  try {
    return JSON.parse(fs.readFileSync(f, 'utf-8'));
  } catch {
    return null;
  }
}

function writeLock(root, data) {
  const f = lockFile(root);
  const tmp = `${f}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, f);
}

function clearLock(root) {
  const f = lockFile(root);
  if (fs.existsSync(f)) {
    try { fs.unlinkSync(f); } catch {}
  }
}

function logEvent(data) {
  const now = Date.now() / 1000;
  const iso = new Date().toISOString();
  const ev = { ts: now, when: iso, ...data };
  const logPath = path.join(ensureHome(), 'log.jsonl');
  fs.appendFileSync(logPath, JSON.stringify(ev) + '\n', 'utf-8');
}

function isActive(lock) {
  if (!lock) return false;
  const ttl = parseInt(lock.ttl_min || TTL_DEFAULT_MIN, 10);
  const hb = parseFloat(lock.heartbeat || lock.started || 0);
  const now = Date.now() / 1000;
  return (now - hb) < ttl * 60;
}

function defaultAgent() {
  return process.env.COORD_AGENT || 'antigravity';
}

function runGit(args, cwd, ignoreError = false) {
  try {
    const res = spawnSync('git', args, { cwd, encoding: 'utf-8' });
    if (!ignoreError && res.status !== 0) {
      return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
    }
    return { status: 0, stdout: res.stdout || '', stderr: res.stderr || '' };
  } catch (err) {
    return { status: 1, stdout: '', stderr: err.message };
  }
}

const FALLOW_VERSION = '3.54.0';

// Resolve the native fallow binary directly. Spawning it through npx hangs on
// Windows: npx leaves a grandchild holding the stdio pipe, so spawnSync never
// returns even after the audit finishes.
function fallowBinary(dir) {
  const named = [
    path.join(dir, 'node_modules', '@fallow-cli', 'win32-x64-msvc', 'fallow.exe'),
    path.join(dir, 'node_modules', '.bin', 'fallow.exe'),
  ];
  for (const p of named) if (fs.existsSync(p)) return p;
  const scoped = path.join(dir, 'node_modules', '@fallow-cli');
  if (fs.existsSync(scoped)) {
    for (const d of fs.readdirSync(scoped)) {
      const p = path.join(scoped, d, process.platform === 'win32' ? 'fallow.exe' : 'fallow');
      if (fs.existsSync(p)) return p;
    }
  }
  // Last resort: the npx cache, so the gate works before fallow is a dependency.
  const cache = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  if (process.platform === 'win32' && fs.existsSync(cache)) {
    const hits = [];
    for (const d of fs.readdirSync(cache)) {
      const p = path.join(cache, d, 'node_modules', '@fallow-cli', 'win32-x64-msvc', 'fallow.exe');
      if (fs.existsSync(p)) hits.push({ p, mtime: fs.statSync(p).mtimeMs });
    }
    if (hits.length) return hits.sort((a, b) => b.mtime - a.mtime)[0].p;
  }
  return null;
}

// Quality gate. Fallow (MIT) is run only in apps that ship a .fallowrc.json, so
// adding a directory is a config change, not a code change.
// Reports error-severity findings introduced by the pending commits. Fails open
// (warn, continue) when the binary is missing, so a broken tool never blocks a push.
function fallowGate(root, branch, agent) {
  if (process.env.COORD_FALLOW === 'off') {
    console.log('FALLOW SKIPPED: COORD_FALLOW=off');
    return true;
  }
  if (!/^[A-Za-z0-9._\/-]+$/.test(branch)) {
    console.error(`FALLOW SKIPPED: invalid branch name ${JSON.stringify(branch)}`);
    return true;
  }
  const appsDir = path.join(root, 'apps');
  if (!fs.existsSync(appsDir)) return true;
  const dirs = fs.readdirSync(appsDir, { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(path.join(appsDir, d.name, '.fallowrc.json')))
    .map(d => path.join('apps', d.name));
  if (dirs.length === 0) return true;

  const base = `origin/${branch}`;
  for (const rel of dirs) {
    const cwd = path.join(root, rel);
    const bin = fallowBinary(cwd);
    if (!bin) {
      console.warn(`FALLOW SKIPPED: ${rel} — fallow not installed. Run: pnpm add -D fallow@${FALLOW_VERSION} --dir ${rel}`);
      logEvent({ agent, event: 'fallow-missing', repo: root, dir: rel });
      continue;
    }
    const started = Date.now();
    console.log(`FALLOW: auditing ${rel} against ${base} ...`);
    const r = spawnSync(bin, ['audit', '--base', base], {
      cwd,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
      // Measured 100s idle, up to 8 min when other agents run tsc/vite on the
      // same box. The gate is opt-in for exactly this reason.
      timeout: 900000,
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, CI: '1', NO_COLOR: '1' },
    });
    const secs = Number(((Date.now() - started) / 1000).toFixed(1));
    const out = `${r.stdout || ''}${r.stderr || ''}`.trim();

    if (r.status === 0) {
      console.log(`FALLOW OK: ${rel} — no error-severity findings (${secs}s)`);
      logEvent({ agent, event: 'fallow-passed', repo: root, dir: rel, secs });
      continue;
    }
    if (r.status === 1) {
      const tail = out.split('\n').slice(-16).join('\n');
      console.error(`FALLOW FINDINGS: ${rel} — error-severity findings introduced by this change (${secs}s)\n${tail}`);
      console.error(`Re-run:  cd ${rel} && npx fallow audit --base ${base}`);
      logEvent({ agent, event: 'fallow-findings', repo: root, dir: rel, secs });
      if (process.env.COORD_FALLOW === 'block') {
        console.error('FALLOW BLOCKED. Bypass with --skip-fallow (recorded in the coordination log).');
        return false;
      }
      console.error('FALLOW ADVISORY: findings reported, push continues.');
      continue;
    }
    const why = r.status === null ? `timed out or killed after ${secs}s` : `exit ${r.status}`;
    console.warn(`FALLOW SKIPPED: ${rel} — ${why}. Continuing.`);
    logEvent({ agent, event: 'fallow-skipped', repo: root, dir: rel, exit: r.status });
  }
  return true;
}

const args = process.argv.slice(2);
const cmd = args[0] || 'status';

function parseFlags() {
  const flags = {};
  for (let i = 1; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const k = args[i].slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    }
  }
  return flags;
}

const root = toplevel();
const flags = parseFlags();

if (cmd === 'status') {
  const lock = readLock(root);
  if (!lock) {
    console.log(`repo: ${root}\nlock: NONE (free to claim)`);
  } else {
    const active = isActive(lock);
    console.log(`repo: ${root}`);
    console.log(`lock: ${active ? 'ACTIVE' : 'STALE (reclaimable)'} — owner=${lock.agent} task=${JSON.stringify(lock.task)}`);
    console.log(`      started=${lock.started_iso || ''} heartbeat=${lock.heartbeat_iso || ''} ttl=${lock.ttl_min} min`);
    if (lock.scope) console.log(`      scope: ${lock.scope}`);
  }
} else if (cmd === 'claim') {
  const agent = flags.agent || defaultAgent();
  const task = flags.task || 'unnamed-task';
  const scope = flags.scope || '';
  const ttl = parseInt(flags.ttl || TTL_DEFAULT_MIN, 10);
  const current = readLock(root);

  if (current && isActive(current) && current.agent !== agent && !flags.reclaim) {
    console.error(`lock held by another agent: ${current.agent} (task: ${current.task})`);
    process.exit(3);
  }

  const now = Date.now() / 1000;
  const iso = new Date().toISOString();
  const lockData = {
    agent,
    task,
    scope,
    started: now,
    started_iso: iso,
    heartbeat: now,
    heartbeat_iso: iso,
    ttl_min: ttl,
    repo: root,
  };
  writeLock(root, lockData);
  logEvent({ agent, event: 'claim', repo: root, task, scope });
  console.log(`claimed lock for ${agent} on ${root} (ttl ${ttl}m)`);
} else if (cmd === 'release') {
  const agent = flags.agent || defaultAgent();
  const note = flags.note || '';
  const commit = flags.commit || '';
  const lk = readLock(root);
  if (lk && isActive(lk) && lk.agent !== agent && !flags.force) {
    console.error(`lock owned by another agent: ${lk.agent} (task: ${lk.task}). Use --force only if you are certain.`);
    process.exit(4);
  }
  clearLock(root);
  logEvent({ agent, event: 'release', repo: root, note, commit });
  console.log(`released lock on ${root}`);
} else if (cmd === 'heartbeat') {
  const agent = flags.agent || defaultAgent();
  const ttl = parseInt(flags.ttl || TTL_DEFAULT_MIN, 10);
  const lk = readLock(root);
  if (!lk || !isActive(lk)) {
    console.error('no active lock to heartbeat');
    process.exit(3);
  }
  if (lk.agent !== agent) {
    console.error(`lock held by another agent: ${lk.agent}`);
    process.exit(3);
  }
  lk.heartbeat = Date.now() / 1000;
  lk.heartbeat_iso = new Date().toISOString();
  lk.ttl_min = ttl;
  writeLock(root, lk);
  logEvent({ agent, event: 'heartbeat', repo: root, ttl_min: ttl });
  console.log(`heartbeat ok for ${agent} (ttl ${ttl}m)`);
} else if (cmd === 'guard') {
  const agent = flags.agent || defaultAgent();
  const branch = flags.branch || DEFAULT_BRANCH;
  const lk = readLock(root);

  if (lk && isActive(lk) && lk.agent !== agent && !flags.override) {
    // Scope-aware gate: a lock only blocks pushes that touch its own scope.
    // Without this, a lock on frontend/agent-profiles blocked an ai-service
    // push from a different agent for 90 minutes.
    runGit(['fetch', 'origin', branch], root);
    const pending = runGit(['diff', '--name-only', `origin/${branch}...HEAD`], root).stdout
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);
    const scope = String(lk.scope || '').trim();
    const overlaps = scope ? filesIntersectScope(pending, scope) : true;
    if (!overlaps && pending.length > 0) {
      console.log(
        `GUARD ALLOWED: '${lk.agent}' holds a lock scoped to ${scope || '(empty)'} — ` +
          `${pending.length} pending file(s) outside that scope.`
      );
      logEvent({ agent, event: 'guard-allowed-disjoint-scope', repo: root, held_by: lk.agent, files: pending.length });
    } else {
      console.error(
        `GUARD REFUSED: '${lk.agent}' holds an active lock (task: ${JSON.stringify(lk.task)})` +
          (scope ? ` — scope: ${scope}` : '')
      );
      logEvent({ agent, event: 'guard-refused', repo: root, held_by: lk.agent, overlapping: overlaps });
      process.exit(4);
    }
  }

  if (lk && lk.agent === agent) {
    lk.heartbeat = Date.now() / 1000;
    writeLock(root, lk);
  }

  console.log(`fetching origin/${branch}...`);
  runGit(['fetch', 'origin', branch], root);

  // A branch that does not exist on the remote yet (e.g. a new feature branch)
  // cannot be compared: rev-list against a missing ref silently yields 0 and
  // the guard would report "in sync" forever. Detect it and allow creation.
  const remoteExists = runGit(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], root).status === 0;

  const behind = remoteExists ? parseInt(runGit(['rev-list', '--count', `HEAD..origin/${branch}`], root).stdout.trim() || '0', 10) : 0;
  if (behind > 0) {
    console.log(`remote moved: ${behind} commit(s) behind origin/${branch} — running pull --rebase ...`);
    const pr = runGit(['pull', '--rebase', '--autostash', 'origin', branch], root);
    if (pr.status !== 0) {
      console.error(`pull --rebase failed: ${pr.stderr}`);
      process.exit(5);
    }
  }

  const ahead = remoteExists ? parseInt(runGit(['rev-list', '--count', `origin/${branch}..HEAD`], root).stdout.trim() || '0', 10) : 1;

  // Quality gate. Opt-in by design: a full audit costs ~100-150s on this repo,
  // which is too much to add to every push on a shared, loaded box.
  //   guard --fallow        run it now, print findings, never block
  //   COORD_FALLOW=block    run it on push and stop the push on findings
  //   COORD_FALLOW=off      disable even when requested
  const fallowWanted = !!flags.fallow || (!!flags.push && ahead > 0 && process.env.COORD_FALLOW === 'block');
  if (fallowWanted) {
    if (flags['skip-fallow']) {
      console.log('FALLOW SKIPPED: --skip-fallow');
      logEvent({ agent, event: 'fallow-bypassed', repo: root });
    } else if (!fallowGate(root, branch, agent)) {
      process.exit(6);
    }
  }

  if (ahead === 0) {
    console.log('GUARD OK: nothing to push (HEAD is in sync with origin).');
    process.exit(0);
  }

  // Static pre-push gate (سريع): ملف require غير مرفوع، راوت بلا handler، سر في ملف.
  //   تجاوز مؤقت: --skip-gate أو COORD_GATE=off
  if (!flags['skip-gate'] && process.env.COORD_GATE !== 'off') {
    const gatePath = path.join(root, 'scripts', 'prepush-gate.cjs');
    if (fs.existsSync(gatePath)) {
      const gate = spawnSync(process.execPath, [gatePath, '--quiet'], {
        cwd: root,
        stdio: 'inherit',
        env: process.env,
      });
      if (gate.status !== 0) {
        console.error('GUARD REFUSED: prepush-gate found blocking issues (see above).');
        logEvent({ agent, event: 'guard-refused-gate', repo: root });
        process.exit(7);
      }
    }
  }

  if (!flags.push) {
    console.log(`GUARD OK: ${ahead} commit(s) ready, remote in sync.`);
    process.exit(0);
  }

  console.log(`pushing ${ahead} commit(s) to origin/${branch}...`);
  const pp = runGit(['push', 'origin', `HEAD:${branch}`], root);
  if (pp.status === 0) {
    const head = runGit(['rev-parse', '--short', 'HEAD'], root).stdout.trim();
    logEvent({ agent, event: 'push', repo: root, branch, commit: head, task: lk?.task });
    console.log(`PUSH OK: origin/${branch} is now at ${head}.`);
  } else {
    console.error(`push failed: ${pp.stderr}`);
    process.exit(5);
  }
} else if (cmd === 'go-live') {
  // Lists what is on `dev` and not live. `--push <commit>` ships the list that ended at
  // that commit, so work that reached dev after the list was read waits for the next one.
  const agent = flags.agent || defaultAgent();
  const git = (...args) => {
    const r = runGit(args, root);
    if (r.status !== 0) {
      console.error(`git ${args[0]} failed: ${(r.stderr || r.stdout || '').trim()}`);
      process.exit(5);
    }
    return r.stdout.trim();
  };
  git('fetch', 'origin', 'main', 'dev');
  const tip = git('rev-parse', 'origin/dev');
  if (flags.push === true) {
    console.error('GO-LIVE REFUSED: name the commit to ship: --push <commit>. Run go-live without --push to see it.');
    process.exit(2);
  }
  let target = tip;
  if (flags.push) {
    target = git('rev-parse', '--verify', `${flags.push}^{commit}`);
    if (runGit(['merge-base', '--is-ancestor', target, tip], root).status !== 0) {
      console.error(`GO-LIVE REFUSED: ${flags.push} is not on dev.`);
      process.exit(4);
    }
  }
  const pending = git('log', '--no-merges', '--format=%h %an: %s', `origin/main..${target}`);
  if (!pending) {
    console.log('GO-LIVE: nothing to ship, the live site already has everything on dev.');
    process.exit(0);
  }
  console.log(`${flags.push ? 'Shipping' : 'On dev and not live yet'}:\n${pending}`);
  if (!flags.push) {
    console.log(`\nTo ship this list (conditions: AGENTS.md section 5, rule 8): node scripts/agent-coord/coord.cjs go-live --agent <name> --push ${tip.slice(0, 10)}`);
    process.exit(0);
  }
  const wholeDev = target === tip;
  if (runGit(['merge-base', '--is-ancestor', 'origin/main', target], root).status !== 0) {
    // A hotfix went straight to main: join both without touching the working tree.
    const merged = runGit(['merge-tree', '--write-tree', target, 'origin/main'], root);
    if (merged.status !== 0) {
      console.error(`GO-LIVE REFUSED: dev and main conflict. Merge origin/main into dev first.\n${merged.stdout}`);
      process.exit(4);
    }
    target = git('commit-tree', merged.stdout.trim().split('\n')[0], '-p', target, '-p', 'origin/main', '-m', 'Merge main into dev before going live');
  }
  // Both branches or neither. When newer work waits on dev, dev stays where it is.
  git('push', '--atomic', 'origin', ...(wholeDev ? [`${target}:refs/heads/dev`] : []), `${target}:refs/heads/main`);
  logEvent({ agent, event: 'go-live', repo: root, branch: 'main', commit: target.slice(0, 10) });
  console.log(`GO-LIVE OK: main is now at ${target.slice(0, 10)}. Watch deploy.yml until it finishes.`);
} else if (cmd === 'log') {
  const logPath = path.join(coordHome(), 'log.jsonl');
  if (fs.existsSync(logPath)) {
    const lines = fs.readFileSync(logPath, 'utf-8').trim().split('\n');
    const tail = lines.slice(-20);
    tail.forEach(l => console.log(l));
  }
} else {
  console.log(`coord.cjs: command ${cmd} handled`);
}
