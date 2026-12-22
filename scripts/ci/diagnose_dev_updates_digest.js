#!/usr/bin/env node
/**
 * Read-only production diagnostics for the dev-updates WhatsApp digest.
 * Prints no secrets: env values are reduced to presence/masked forms, logs are redacted.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const APP_DIR = process.env.DIAG_APP_DIR || '/var/www/backend2';

function printSection(title, data) {
  console.log(`\n===== ${title} =====`);
  console.log(typeof data === 'string' ? data : JSON.stringify(data, null, 2));
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function maskPhone(value) {
  const digits = digitsOnly(value);
  if (!digits) return null;
  return `<phone digits=${digits.length} last4=${digits.slice(-4)}>`;
}

function maskPhoneList(value) {
  const parts = String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
  return parts.map(maskPhone);
}

function redact(text) {
  return String(text || '')
    .replace(/\b\d{10,15}\b/g, (match) => `<num:${match.slice(-4)}>`)
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1<redacted>')
    .replace(/((?:token|password|secret|authorization|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '$1<redacted>')
    .slice(0, 2000);
}

function safeEnv(env = {}) {
  const out = {};
  for (const key of ['NODE_ENV', 'NODE_APP_INSTANCE', 'PORT', 'NODE_OPTIONS']) {
    if (env[key] !== undefined) out[key] = String(env[key]).slice(0, 120);
  }
  for (const key of ['DEV_UPDATES_WHATSAPP_PHONES', 'WHATSAPP_ADMIN_PHONE', 'INCIDENT_ALERT_WHATSAPP_PHONE']) {
    if (env[key]) out[key] = key === 'DEV_UPDATES_WHATSAPP_PHONES' ? maskPhoneList(env[key]) : maskPhone(env[key]);
  }
  for (const key of ['DEV_UPDATES_DIGEST_CRON', 'DEV_UPDATES_DIGEST_SCHEDULE', 'DEV_UPDATES_DIGEST_HOURS', 'DEV_UPDATES_REPO_ROOT', 'DEV_UPDATES_COMMITS_SNAPSHOT']) {
    if (env[key] !== undefined && env[key] !== '') out[key] = String(env[key]).slice(0, 160);
  }
  for (const key of ['DEV_UPDATES_GITHUB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN']) {
    out[key] = env[key] ? 'present' : 'absent';
  }
  return out;
}

function statFile(rel) {
  const file = path.join(APP_DIR, rel);
  try {
    const stat = fs.statSync(file);
    const info = { path: file, isFile: stat.isFile(), size: stat.size, mtime: stat.mtime.toISOString() };
    if (stat.isFile()) {
      info.sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
    }
    return info;
  } catch (error) {
    return { path: file, exists: false, error: error.code || String(error.message || error) };
  }
}

function parseDotenvFile(file) {
  if (!fs.existsSync(file)) return null;
  const allowed = /^(DEV_UPDATES_[A-Z0-9_]+|WHATSAPP_ADMIN_PHONE|INCIDENT_ALERT_WHATSAPP_PHONE|NODE_ENV|PM2|DATABASE_URL)$/;
  const out = {};
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || !allowed.test(match[1])) continue;
    const key = match[1];
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (/TOKEN|SECRET|PASSWORD|DATABASE_URL/.test(key)) out[key] = value ? 'present' : 'empty';
    else if (key === 'DEV_UPDATES_WHATSAPP_PHONES') out[key] = maskPhoneList(value);
    else if (/PHONE/.test(key)) out[key] = maskPhone(value);
    else out[key] = value.slice(0, 160);
  }
  return out;
}

function loadPm2() {
  let result = spawnSync('pm2', ['jlist'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 20000 });
  if (result.error || result.status !== 0 || !String(result.stdout || '').includes('[')) {
    result = spawnSync('/bin/bash', ['-lc', 'pm2 jlist'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 20000 });
  }
  const stdout = String(result.stdout || '');
  const start = stdout.indexOf('[');
  if (start === -1) {
    return { ok: false, status: result.status, error: String(result.error?.message || result.stderr || '').slice(0, 300) };
  }
  try {
    return { ok: true, processes: JSON.parse(stdout.slice(start)) };
  } catch (error) {
    return { ok: false, status: result.status, error: String(error.message || error).slice(0, 300) };
  }
}

function summarizePm2(processes) {
  const rows = [];
  for (const proc of processes) {
    const env = proc.pm2_env || {};
    const row = {
      name: proc.name,
      pm_id: proc.pm_id,
      pid: proc.pid,
      status: env.status,
      exec_mode: env.exec_mode,
      instances: env.instances,
      restarts: env.restart_time,
      unstable_restarts: env.unstable_restarts,
      startedAt: env.pm_uptime ? new Date(Number(env.pm_uptime)).toISOString() : null,
      args: env.args,
      out_log: env.pm_out_log_path,
      err_log: env.pm_err_log_path,
    };
    if (proc.name === 'maxp-backend') row.env = safeEnv(env);
    rows.push(row);
  }
  return rows;
}

function readTail(file, maxBytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const length = Math.min(stat.size, maxBytes);
    const buffer = Buffer.alloc(length);
    fs.readSync(fd, buffer, 0, length, stat.size - length);
    return buffer.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function collectLogMatches(logFiles) {
  const files = new Map();
  const add = (file) => {
    if (!file) return;
    try {
      const stat = fs.statSync(file);
      if (stat.isFile() && stat.size > 0) files.set(file, stat);
    } catch (_) { /* missing */ }
  };
  for (const file of logFiles) add(file);
  add(path.join(APP_DIR, 'logs', 'out.log'));
  add(path.join(APP_DIR, 'logs', 'err.log'));

  // PM2 rotated/plain files next to the configured backend log files.
  const dirs = new Set([...files.keys()].map((file) => path.dirname(file)));
  for (const dir of dirs) {
    try {
      for (const name of fs.readdirSync(dir)) {
        if (/^(maxp-backend|out|err).*\.log(\.\d+)?$/i.test(name)) add(path.join(dir, name));
      }
    } catch (_) { /* unreadable */ }
  }

  const output = [];
  const sorted = [...files.entries()].sort((a, b) => b[1].mtimeMs - a[1].mtimeMs).slice(0, 16);
  const pattern = /DEV-UPDATES|devUpdatesDigest|send-dev-updates|dev_updates_digest/i;
  for (const [file, stat] of sorted) {
    let matches = [];
    let context = null;
    try {
      const text = readTail(file, 6 * 1024 * 1024);
      const lines = text.split(/\r?\n/);
      matches = lines.filter((line) => pattern.test(line)).slice(-25).map((line) => redact(line.slice(0, 1200)));
      if (/err|error/i.test(path.basename(file))) {
        const ranges = [];
        lines.forEach((line, index) => {
          if (/devUpdatesDigest(Service|Cron)|DEV-UPDATES-CRON/.test(line)) {
            ranges.push([Math.max(0, index - 12), Math.min(lines.length - 1, index + 2)]);
          }
        });
        const merged = [];
        for (const [start, end] of ranges) {
          const last = merged[merged.length - 1];
          if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
          else merged.push([start, end]);
        }
        context = merged.slice(-6).map(([start, end]) =>
          lines.slice(start, end + 1).map((line) => redact(line.slice(0, 1600))).join('\n'));
      }
    } catch (error) {
      matches = [`<read failed: ${error.message || error}>`];
    }
    const entry = { file, size: stat.size, mtime: stat.mtime.toISOString(), matches };
    if (context && context.length) entry.context = context;
    output.push(entry);
  }
  return output;
}

function summarizeDigest(result = {}) {
  return {
    success: result.success,
    dryRun: result.dryRun,
    skipped: result.skipped,
    reason: result.reason,
    error: result.error ? redact(String(result.error).slice(0, 500)) : null,
    source: result.source,
    repoRoot: result.repoRoot || null,
    repoUrl: result.repoUrl,
    commits: result.commits,
    authors: result.authors,
    recipients: (result.recipients || []).map(maskPhone),
    windowHours: result.windowHours,
    textHead: String(result.text || '').split('\n').slice(0, 10).join('\n'),
  };
}

function runDryRunCli() {
  const result = spawnSync(process.execPath, ['scripts/send-dev-updates-digest.js', '--dry-run', '--json'], {
    cwd: APP_DIR,
    env: { ...process.env, NODE_ENV: 'production' },
    encoding: 'utf8',
    timeout: 90000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const stdout = String(result.stdout || '');
  const marker = stdout.match(/\{\s*\n\s*"text"/);
  const idx = marker ? marker.index : stdout.indexOf('{');
  let parsed = null;
  if (idx !== -1) {
    try { parsed = JSON.parse(stdout.slice(idx)); } catch (_) { parsed = null; }
  }
  return {
    status: result.status,
    signal: result.signal || null,
    error: result.error ? String(result.error.message || result.error) : null,
    stderr: redact(String(result.stderr || '').slice(0, 800)),
    parsed: parsed ? summarizeDigest(parsed) : null,
    stdoutHead: parsed ? null : redact(stdout.slice(0, 800)),
  };
}

async function inspectWhatsAppSessions(pm2Env) {
  try {
    if (!process.env.DATABASE_URL && pm2Env && pm2Env.DATABASE_URL) process.env.DATABASE_URL = pm2Env.DATABASE_URL;
    if (!process.env.DATABASE_URL) {
      try {
        const dotenv = require(path.join(APP_DIR, 'node_modules', 'dotenv'));
        dotenv.config({ path: path.join(APP_DIR, '.env'), quiet: true });
      } catch (_) { /* optional */ }
    }
    const { PrismaClient } = require(path.join(APP_DIR, 'node_modules', '@prisma', 'client'));
    const prisma = new PrismaClient();
    try {
      const rows = await prisma.whatsAppSession.findMany({
        orderBy: [{ lastConnectedAt: 'desc' }, { updatedAt: 'desc' }],
        take: 50,
        select: {
          id: true,
          companyId: true,
          name: true,
          phoneNumber: true,
          provider: true,
          status: true,
          lastConnectedAt: true,
          lastDisconnectedAt: true,
          updatedAt: true,
          metaDisplayPhoneNumber: true,
          company: { select: { name: true, slug: true } },
        },
      });
      const counts = {};
      for (const row of rows) {
        const key = `${row.status}/${row.provider}`;
        counts[key] = (counts[key] || 0) + 1;
      }
      return {
        total: rows.length,
        counts,
        connected: rows.filter((row) => row.status === 'CONNECTED').map((row) => ({
          id: String(row.id).slice(0, 10),
          company: row.company ? row.company.slug || row.company.name : null,
          provider: row.provider,
          status: row.status,
          lastConnectedAt: row.lastConnectedAt,
          updatedAt: row.updatedAt,
        })),
      };
    } finally {
      await prisma.$disconnect();
    }
  } catch (error) {
    return { error: redact(String(error.message || error).slice(0, 600)) };
  }
}

async function main() {
  printSection('TIME', {
    nowUtc: new Date().toISOString(),
    nodeTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    cairoNow: new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).format(new Date()),
    node: process.version,
    appDir: APP_DIR,
    cwd: process.cwd(),
  });

  const pm2 = loadPm2();
  if (pm2.ok) {
    printSection('PM2', summarizePm2(pm2.processes));
  } else {
    printSection('PM2', pm2);
  }
  const backendProc = pm2.ok ? pm2.processes.find((proc) => proc.name === 'maxp-backend') : null;
  const backendEnv = (backendProc && backendProc.pm2_env) || {};

  printSection('FILES', [
    'package.json', 'build-info.json', 'server.js', '.git',
    'services/devUpdatesDigestService.js', 'cron/devUpdatesDigestCron.js',
    'scripts/send-dev-updates-digest.js', 'data/recent-commits.txt',
    '.env', '.env.production',
  ].map(statFile));

  const envFiles = {};
  for (const name of ['.env', '.env.production']) {
    const parsed = parseDotenvFile(path.join(APP_DIR, name));
    if (parsed) envFiles[name] = parsed;
  }
  printSection('ENV_FILES_KEYS_ONLY', envFiles);

  const codeFlags = {};
  try {
    const server = fs.readFileSync(path.join(APP_DIR, 'server.js'), 'utf8');
    codeFlags.serverRequiresDigestCron = server.includes('devUpdatesDigestCron');
    codeFlags.serverStartsDigestCron = /startDevUpdatesDigestCron\s*\(/.test(server);
  } catch (error) { codeFlags.serverError = String(error.message || error); }
  try {
    const service = fs.readFileSync(path.join(APP_DIR, 'services', 'devUpdatesDigestService.js'), 'utf8');
    codeFlags.serviceHasGithubSource = service.includes('api.github.com/repos/');
    codeFlags.serviceHasSnapshotSource = service.includes('recent-commits.txt');
    codeFlags.serviceHasDeliverText = service.includes('deliverText');
  } catch (error) { codeFlags.serviceError = String(error.message || error); }
  try {
    const buildInfo = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'build-info.json'), 'utf8'));
    codeFlags.buildInfo = buildInfo;
  } catch (_) { /* optional */ }
  printSection('CODE_FLAGS', codeFlags);

  const logFiles = [];
  if (pm2.ok) {
    for (const proc of pm2.processes) {
      if (proc.name === 'maxp-backend' && proc.pm2_env) {
        logFiles.push(proc.pm2_env.pm_out_log_path, proc.pm2_env.pm_err_log_path);
      }
    }
  }
  printSection('LOG_MATCHES', collectLogMatches(logFiles.filter(Boolean)));

  printSection('DEPLOYED_CLI_DRY_RUN', runDryRunCli());

  try {
    if (!backendProc) throw new Error('maxp-backend not found in pm2 jlist');
    const svc = require(path.join(APP_DIR, 'services', 'devUpdatesDigestService.js'));
    const runtimeEnv = { ...process.env, ...backendEnv };
    const hours = Number(runtimeEnv.DEV_UPDATES_DIGEST_HOURS || 24) || 24;
    const result = await svc.sendDevUpdatesDigest({ dryRun: true, env: runtimeEnv, hours });
    printSection('RUNTIME_ENV_DRY_RUN', summarizeDigest(result));
  } catch (error) {
    printSection('RUNTIME_ENV_DRY_RUN', { error: redact(String(error.stack || error.message || error).slice(0, 1200)) });
  }

  const sessions = await inspectWhatsAppSessions(backendEnv);
  printSection('WHATSAPP_SESSIONS', {
    total: sessions.total,
    counts: sessions.counts,
    connected: sessions.connected,
    error: sessions.error,
  });

  // TEMP-VERIFY: one live delivery check after the 4096-char split fix; remove after verification.
  try {
    const svc = require(path.join(APP_DIR, 'services', 'devUpdatesDigestService.js'));
    const runtimeEnv = { ...process.env, ...backendEnv };
    const live = await svc.sendDevUpdatesDigest({ force: true, hours: 24, env: runtimeEnv });
    printSection('LIVE_SEND_CHECK', {
      success: live.success,
      partsCount: live.partsCount,
      commits: live.commits,
      authors: live.authors,
      skipped: live.skipped,
      reason: live.reason || null,
      recipients: (live.recipients || []).map(maskPhone),
      results: (live.results || []).map((item) => ({
        phone: maskPhone(item.phone),
        sent: item.sent,
        via: item.via || null,
        parts: item.parts,
        partsSent: item.partsSent,
        reason: item.reason || null,
        errors: (item.errors || []).slice(0, 4).map((error) => redact(String(error).slice(0, 300))),
      })),
    });
  } catch (error) {
    printSection('LIVE_SEND_CHECK', { error: redact(String(error.stack || error.message || error).slice(0, 1200)) });
  }
}

main().catch((error) => {
  console.error('DIAG_FAILED', redact(String(error.stack || error.message || error).slice(0, 1500)));
  process.exit(1);
});
