/**
 * TEMPORARY read-only production diagnostic (2026-12-03) — Facebook inbox staleness.
 * Uploaded to /tmp and executed by the existing "Run Meta Resubmit Fix Test" workflow.
 * No writes to the DB, no writes to Meta.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BACKEND_DIR = process.env.BACKEND_DIR || '/var/www/backend2';
const OUT = (tag, payload) => console.log(`${tag}:${JSON.stringify(payload)}`);

function loadEnv() {
  const out = {};
  try {
    const raw = fs.readFileSync(path.join(BACKEND_DIR, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  } catch (e) { console.log('ENV_READ_ERROR:', e.message); }
  return out;
}

function req(mod) {
  for (const c of [path.join(BACKEND_DIR, 'node_modules', mod), mod]) {
    try { return require(c); } catch (e) { /* next */ }
  }
  throw new Error(`module not found: ${mod}`);
}

function tailFile(file, bytes) {
  try {
    const st = fs.statSync(file);
    const start = Math.max(0, st.size - bytes);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch (e) { return ''; }
}

function scanLogs() {
  const home = process.env.HOME || '/root';
  const files = [
    path.join(home, '.pm2/logs/maxp-backend-out.log'),
    path.join(home, '.pm2/logs/maxp-backend-out-0.log'),
    path.join(BACKEND_DIR, 'logs/out-0.log'),
    path.join(BACKEND_DIR, 'logs/out.log'),
    path.join(BACKEND_DIR, 'logs/err-0.log'),
  ];
  const found = files.filter((f) => fs.existsSync(f));
  OUT('LOG_FILES', found.map((f) => ({ file: f, size: fs.statSync(f).size })));
  const counts = {};
  const sample = [];
  const keys = {
    webhookRcv: /WEBHOOK-RCV/g,
    webhookEvent: /WEBHOOK-EVENT/g,
    webhookIgnore: /WEBHOOK-IGNORE/g,
    strictReject: /Strict mode enabled/g,
    cooldown: /cooldown/gi,
    profileErr: /\[PROFILE\] Error/g,
    handleStart: /\[HANDLE\] Starting/g,
  };
  for (const f of found) {
    const text = tailFile(f, 3 * 1024 * 1024);
    for (const [k, re] of Object.entries(keys)) {
      const m = text.match(re);
      if (m) counts[`${path.basename(f)}:${k}`] = m.length;
    }
    const lines = text.split(/\r?\n/).filter((l) => /WEBHOOK|PROFILE|HANDLE|PAGE-CACHE|SECURITY|Strict/i.test(l));
    sample.push(...lines.slice(-12).map((l) => l.slice(0, 200)));
  }
  OUT('LOG_PATTERN_COUNTS', counts);
  OUT('LOG_SAMPLE', sample.slice(-20));
  let pm2raw = '';
  try { pm2raw = execSync('pm2 jlist 2>/dev/null', { timeout: 15000, encoding: 'utf8' }); } catch (e) { pm2raw = `ERR:${e.message}`; }
  const jsonStart = pm2raw.indexOf('[');
  try {
    const list = JSON.parse(pm2raw.slice(jsonStart));
    OUT('PM2', list.map((p) => ({ name: p.name, status: p.pm2_env.status, restarts: p.pm2_env.restart_time, uptime: new Date(p.pm2_env.pm_uptime).toISOString(), script: p.pm2_env.pm_exec_path })));
  } catch {
    OUT('PM2_RAW', String(pm2raw).slice(0, 500));
  }
  try {
    const used = execSync('free -m 2>/dev/null | head -3', { encoding: 'utf8', timeout: 5000 });
    OUT('MEM', used.trim());
  } catch { /* ignore */ }
}

async function main() {
  OUT('SERVER_NOW', { iso: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const env = loadEnv();
  if (!process.env.DATABASE_URL && env.DATABASE_URL) process.env.DATABASE_URL = env.DATABASE_URL;
  scanLogs();

  const { PrismaClient } = (() => {
    try { return require(path.join(BACKEND_DIR, 'node_modules', '@prisma', 'client')); }
    catch { return require(path.join(BACKEND_DIR, 'prisma', 'generated', 'postgresql_v2')); }
  })();
  const prisma = new PrismaClient();
  const axios = req('axios');
  const since72 = new Date(Date.now() - 72 * 60 * 60 * 1000);
  const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  try {
    OUT('TOTALS', {
      conversations: await prisma.conversation.count(),
      messages: await prisma.message.count(),
      pages: await prisma.facebookPage.count(),
    });

    // ══ 1. Did Meta deliver ANY webhook in the last 72h? ══
    try {
      const hourly = await prisma.$queryRaw`
        SELECT to_char(date_trunc('hour', "receivedAt"), 'MM-DD HH24:00') AS "hour", channel, count(*)::int AS "c"
        FROM "webhook_event_dedupe" WHERE "receivedAt" >= ${since72}
        GROUP BY 1, 2 ORDER BY 1 DESC LIMIT 30`;
      const last = await prisma.$queryRaw`
        SELECT channel, "externalMessageId", "receivedAt" FROM "webhook_event_dedupe"
        ORDER BY "receivedAt" DESC LIMIT 8`;
      OUT('WEBHOOK_DEDUPE', { hourly, last, total: await prisma.webhookEventDedupe.count() });
    } catch (e) { OUT('WEBHOOK_DEDUPE_ERROR', { message: e.message }); }

    // ══ 2. Company FB user token state ══
    const companies = await prisma.company.findMany({
      where: { facebookUserAccessToken: { not: null } },
      select: { id: true, name: true, slug: true, facebookAppKey: true, fbAppKey: true, facebookUserAccessToken: true, updatedAt: true },
      take: 10,
    });
    OUT('COMPANIES_WITH_FB', companies.map((c) => ({
      id: c.id, name: c.name, slug: c.slug, appKey: c.fbAppKey || c.facebookAppKey,
      userTokenPresent: Boolean(c.facebookUserAccessToken), userTokenLen: (c.facebookUserAccessToken || '').length,
      companyUpdatedAt: c.updatedAt,
    })));

    const base = `https://graph.facebook.com/${env.META_GRAPH_API_VERSION || 'v26.0'}`;
    for (const c of companies.slice(0, 3)) {
      const row = { company: c.name || c.slug, me: null, accounts: null };
      const token = c.facebookUserAccessToken;
      try {
        const me = await axios.get(`${base}/me`, { params: { fields: 'id,name', access_token: token }, timeout: 15000 });
        row.me = me.data;
      } catch (e) { row.me = { error: e.response?.data?.error?.message || e.message, code: e.response?.data?.error?.code }; }
      try {
        const acc = await axios.get(`${base}/me/accounts`, { params: { fields: 'id,name', limit: 25, access_token: token }, timeout: 20000 });
        row.accounts = { count: (acc.data?.data || []).length, sample: (acc.data?.data || []).slice(0, 3).map((a) => ({ id: a.id, name: a.name })) };
      } catch (e) { row.accounts = { error: e.response?.data?.error?.message || e.message, code: e.response?.data?.error?.code }; }
      OUT('USER_TOKEN_CHECK', row);
    }

    // ══ 3. Page-level: DB status vs Meta truth ══
    const pages = await prisma.facebookPage.findMany({
      where: companies[0]?.id ? { companyId: companies[0].id } : undefined,
      select: { pageId: true, pageName: true, status: true, pageAccessToken: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 3,
    });
    for (const p of pages) {
      const row = { pageId: p.pageId, pageName: p.pageName, dbStatus: p.status, updatedAt: p.updatedAt };
      try {
        const subs = await axios.get(`${base}/${p.pageId}/subscribed_apps`, { params: { access_token: p.pageAccessToken }, timeout: 15000 });
        row.subscribedApps = (subs.data?.data || []).map((a) => ({ name: a.name, fields: a.subscribed_fields }));
      } catch (e) { row.subsError = { message: e.response?.data?.error?.message, code: e.response?.data?.error?.code, subcode: e.response?.data?.error?.error_subcode }; }
      try {
        const conv = await axios.get(`${base}/${p.pageId}/conversations`, { params: { fields: 'id,updated_time,snippet', limit: 3, access_token: p.pageAccessToken }, timeout: 20000 });
        row.graphConversations = (conv.data?.data || []).map((x) => ({ updated_time: x.updated_time, snippet: String(x.snippet || '').slice(0, 30) }));
      } catch (e) { row.convError = { message: e.response?.data?.error?.message, code: e.response?.data?.error?.code }; }
      OUT('PAGE_GRAPH', row);
    }

    // ══ 4. Stored messages per day / channel ══
    try {
      const perDay = await prisma.$queryRaw`
        SELECT to_char(date_trunc('day', m."createdAt"), 'YYYY-MM-DD') AS "d", c.channel AS "ch", count(*)::int AS "c",
               sum(CASE WHEN m."isFromCustomer" THEN 1 ELSE 0 END)::int AS "inbound"
        FROM "messages" m LEFT JOIN "conversations" c ON c.id = m."conversationId"
        WHERE m."createdAt" >= ${since7} GROUP BY 1, 2 ORDER BY 1 DESC, 2`;
      OUT('MSGS_PER_DAY', perDay);
      const lastByChannel = await prisma.$queryRaw`
        SELECT c.channel AS "ch", max(m."createdAt") AS "last_msg", count(*)::int AS "c"
        FROM "messages" m JOIN "conversations" c ON c.id = m."conversationId"
        WHERE m."createdAt" >= ${since7} GROUP BY 1 ORDER BY 2 DESC`;
      OUT('LAST_MSG_BY_CHANNEL', lastByChannel);
      const lastInbound = await prisma.message.findMany({
        where: { isFromCustomer: true, channel: 'FACEBOOK' },
        orderBy: { createdAt: 'desc' }, take: 5,
        select: { createdAt: true, content: true },
      });
      OUT('LATEST_INBOUND_FB', lastInbound.map((m) => ({ at: m.createdAt, preview: (m.content || '').slice(0, 40) })));
      const topConvs = await prisma.conversation.findMany({
        where: { channel: 'FACEBOOK' }, orderBy: { lastMessageAt: 'desc' }, take: 5,
        select: { id: true, lastMessageAt: true, lastMessageIsFromCustomer: true, unreadCount: true, lastMessagePreview: true },
      });
      OUT('TOP_FB_CONVS', topConvs.map((c) => ({ ...c, lastMessagePreview: (c.lastMessagePreview || '').slice(0, 30) })));
    } catch (e) { OUT('MSGS_ERROR', { message: e.message }); }

    try {
      const conns = await prisma.facebookAccountConnection.findMany({
        select: { id: true, name: true, status: true, updatedAt: true, companyId: true }, take: 5,
      });
      OUT('FB_ACCOUNT_CONNECTIONS', conns);
    } catch (e) { OUT('FB_ACCOUNT_CONNECTIONS', { error: e.message }); }
  } catch (e) {
    OUT('FATAL', { message: e.message, stack: String(e.stack || '').split('\n').slice(0, 4) });
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().then(() => process.exit(process.exitCode || 0));
