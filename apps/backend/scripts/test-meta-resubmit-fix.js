/**
 * TEMPORARY read-only production diagnostic (2026-12-03) — Facebook inbox staleness.
 * Runs on the server via the existing "Run Meta Resubmit Fix Test" workflow
 * (this file is uploaded to /tmp and executed there). No writes to the DB.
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
  const candidates = [path.join(BACKEND_DIR, 'node_modules', mod), mod];
  for (const c of candidates) {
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
    path.join(home, '.pm2/logs/maxp-backend-out-0.log'),
    path.join(home, '.pm2/logs/maxp-backend-out.log'),
    path.join(BACKEND_DIR, 'logs/out-0.log'),
  ];
  const found = files.filter((f) => fs.existsSync(f));
  OUT('LOG_FILES', found.map((f) => ({ file: f, size: fs.statSync(f).size })));
  const patterns = /WEBHOOK-RCV|WEBHOOK-EVENT|WEBHOOK-IGNORE|WEBHOOK\]|PROFILE|Strict mode|cooldown|HANDLE\] Starting|PAGE-CACHE|SECURITY/;
  for (const f of found) {
    const text = tailFile(f, 4 * 1024 * 1024);
    const lines = text.split(/\r?\n/).filter((l) => patterns.test(l));
    OUT('LOG_MATCHES', { file: f, totalMatched: lines.length, last: lines.slice(-25).map((l) => l.slice(0, 240)) });
  }
  let pm2 = '';
  try { pm2 = execSync('pm2 jlist 2>/dev/null', { timeout: 15000, encoding: 'utf8' }); } catch (e) { pm2 = `ERR:${e.message}`; }
  try {
    const list = JSON.parse(pm2);
    OUT('PM2', list.map((p) => ({ name: p.name, status: p.pm2_env.status, restarts: p.pm2_env.restart_time, uptime: new Date(p.pm2_env.pm_uptime).toISOString() })));
  } catch {
    OUT('PM2_RAW', String(pm2).slice(0, 300));
  }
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
  const since7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since72 = new Date(Date.now() - 72 * 60 * 60 * 1000);

  try {
    const [totals, perDay, lastInbound, lastByChannel] = await Promise.all([
      Promise.all([prisma.conversation.count(), prisma.message.count(), prisma.facebookPage.count()]),
      prisma.$queryRaw`
        SELECT to_char(date_trunc('day', m."createdAt"), 'YYYY-MM-DD') day, c.channel channel, count(*)::int c,
               sum(CASE WHEN m."isFromCustomer" THEN 1 ELSE 0 END)::int inbound
        FROM "messages" m LEFT JOIN "conversations" c ON c.id = m."conversationId"
        WHERE m."createdAt" >= ${since7} GROUP BY 1,2 ORDER BY 1 DESC,2`,
      prisma.message.findMany({
        where: { isFromCustomer: true, channel: 'FACEBOOK' },
        orderBy: { createdAt: 'desc' }, take: 8,
        select: { createdAt: true, content: true, conversationId: true },
      }),
      prisma.$queryRaw`
        SELECT c.channel channel, max(m."createdAt") last_msg, count(*)::int c
        FROM "messages" m JOIN "conversations" c ON c.id = m."conversationId"
        WHERE m."createdAt" >= ${since7} GROUP BY 1 ORDER BY 2 DESC`,
    ]);
    OUT('TOTALS', { conversations: totals[0], messages: totals[1], pages: totals[2] });
    OUT('MSGS_PER_DAY', perDay);
    OUT('LATEST_INBOUND_FB', lastInbound.map((m) => ({ at: m.createdAt, preview: (m.content || '').slice(0, 40) })));
    OUT('LAST_MSG_BY_CHANNEL', lastByChannel);

    let dedupe = { error: 'n/a' };
    try {
      dedupe = {
        hourly: await prisma.$queryRaw`
          SELECT to_char(date_trunc('hour', "receivedAt"), 'MM-DD HH24:00') hour, channel, count(*)::int c
          FROM "webhook_event_dedupe" WHERE "receivedAt" >= ${since72} GROUP BY 1,2 ORDER BY 1 DESC LIMIT 24`,
        last: await prisma.$queryRaw`
          SELECT channel, "externalMessageId", "receivedAt" FROM "webhook_event_dedupe" ORDER BY "receivedAt" DESC LIMIT 8`,
        total: await prisma.webhookEventDedupe.count(),
      };
    } catch (e) { dedupe = { error: e.message }; }
    OUT('WEBHOOK_DEDUPE', dedupe);

    const companies = await prisma.company.findMany({
      where: { facebookUserAccessToken: { not: null } },
      select: { id: true, name: true, slug: true, facebookAppKey: true, fbAppKey: true, facebookUserAccessToken: true },
      take: 10,
    });
    const pageCountByCompany = await prisma.$queryRaw`
      SELECT "companyId", count(*)::int c, count(*) FILTER (WHERE status = 'connected')::int connected
      FROM "facebook_pages" GROUP BY 1 ORDER BY 2 DESC LIMIT 10`;
    OUT('COMPANIES_WITH_FB', companies.map((c) => ({
      id: c.id, name: c.name, slug: c.slug, appKey: c.fbAppKey || c.facebookAppKey,
      userTokenPresent: Boolean(c.facebookUserAccessToken), userTokenLen: (c.facebookUserAccessToken || '').length,
    })));
    OUT('PAGES_PER_COMPANY', pageCountByCompany);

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

    const pages = await prisma.facebookPage.findMany({
      where: { companyId: companies[0]?.id || undefined },
      select: { pageId: true, pageName: true, status: true, pageAccessToken: true, facebookAccountId: true, updatedAt: true },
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

    try {
      const conns = await prisma.facebookAccountConnection.findMany({
        select: { id: true, name: true, status: true, updatedAt: true, companyId: true },
        take: 5,
      });
      OUT('FB_ACCOUNT_CONNECTIONS', conns);
    } catch (e) { OUT('FB_ACCOUNT_CONNECTIONS', { error: e.message }); }
  } catch (e) {
    OUT('FATAL', { message: e.message, stack: String(e.stack || '').split('\n').slice(0, 5) });
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().then(() => process.exit(process.exitCode || 0));
