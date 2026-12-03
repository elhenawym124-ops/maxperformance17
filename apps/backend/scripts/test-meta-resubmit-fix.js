/**
 * TEMPORARY read-only production diagnostic v3 (2026-12-03) — Facebook inbox staleness.
 * Read-only: no DB writes, no Meta writes. Uploaded to /tmp and executed by the
 * existing "Run Meta Resubmit Fix Test" workflow.
 */
const fs = require('fs');
const path = require('path');

const BACKEND_DIR = process.env.BACKEND_DIR || '/var/www/backend2';
const OUT = (tag, payload) => console.log(`${tag}:${JSON.stringify(payload)}`);
const ALPHA_ID = 'cmlc7quet0000ju403h74m5o9';

function loadEnv() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(BACKEND_DIR, '.env'), 'utf8').split(/\r?\n/)) {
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
    try { return require(c); } catch { /* next */ }
  }
  throw new Error(`module not found: ${mod}`);
}

async function main() {
  OUT('SERVER_NOW', { iso: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  const env = loadEnv();
  if (!process.env.DATABASE_URL && env.DATABASE_URL) process.env.DATABASE_URL = env.DATABASE_URL;

  const { PrismaClient } = (() => {
    try { return require(path.join(BACKEND_DIR, 'node_modules', '@prisma', 'client')); }
    catch { return require(path.join(BACKEND_DIR, 'prisma', 'generated', 'postgresql_v2')); }
  })();
  const prisma = new PrismaClient();
  const axios = req('axios');
  const base = `https://graph.facebook.com/${env.META_GRAPH_API_VERSION || 'v26.0'}`;

  try {
    // ── A. Which companies still receive FB messages? (platform-wide, 3 days)
    try {
      const perCompany = await prisma.$queryRaw`
        SELECT c."companyId" AS "companyId", co.name AS "name",
               max(m."createdAt") AS "last_msg",
               count(*) FILTER (WHERE m."isFromCustomer")::int AS "inbound"
        FROM "conversations" c
        JOIN "messages" m ON m."conversationId" = c.id
        LEFT JOIN "companies" co ON co.id = c."companyId"
        WHERE c.channel = 'FACEBOOK' AND m."createdAt" >= now() - interval '3 days'
        GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15`;
      OUT('FB_ACTIVITY_PER_COMPANY_3D', perCompany);
    } catch (e) { OUT('FB_ACTIVITY_PER_COMPANY_3D', { error: e.message }); }

    // ── B. Alpha company: page tokens minted from the (valid) user token
    const alpha = await prisma.company.findUnique({
      where: { id: ALPHA_ID },
      select: { id: true, name: true, facebookUserAccessToken: true, fbAppKey: true, facebookAppKey: true },
    });
    const userToken = alpha?.facebookUserAccessToken;
    OUT('ALPHA', { name: alpha?.name, appKey: alpha?.fbAppKey || alpha?.facebookAppKey, userTokenPresent: Boolean(userToken) });

    if (userToken) {
      try {
        const perms = await axios.get(`${base}/me/permissions`, { params: { access_token: userToken }, timeout: 15000 });
        OUT('ALPHA_PERMISSIONS', (perms.data?.data || []).map((p) => `${p.permission}:${p.status}`));
      } catch (e) { OUT('ALPHA_PERMISSIONS', { error: e.response?.data?.error?.message }); }

      let accounts = [];
      try {
        const acc = await axios.get(`${base}/me/accounts`, {
          params: { fields: 'id,name,access_token,tasks', limit: 50, access_token: userToken },
          timeout: 25000,
        });
        accounts = acc.data?.data || [];
        OUT('ALPHA_ACCOUNTS_FROM_META', accounts.map((a) => ({ id: a.id, name: a.name, tokenLen: (a.access_token || '').length, tasks: a.tasks })));
      } catch (e) { OUT('ALPHA_ACCOUNTS_FROM_META', { error: e.response?.data?.error?.message, code: e.response?.data?.error?.code }); }

      for (const a of accounts.slice(0, 6)) {
        const row = { pageId: a.id, pageName: a.name };
        if (!a.access_token) { row.noPageToken = true; OUT('ALPHA_PAGE_CHECK', row); continue; }
        try {
          const subs = await axios.get(`${base}/${a.id}/subscribed_apps`, { params: { access_token: a.access_token }, timeout: 15000 });
          row.subscribedApps = (subs.data?.data || []).map((s) => ({ name: s.name, fields: s.subscribed_fields }));
        } catch (e) { row.subsError = e.response?.data?.error?.message; }
        try {
          const conv = await axios.get(`${base}/${a.id}/conversations`, {
            params: { fields: 'id,updated_time,snippet', limit: 3, access_token: a.access_token }, timeout: 20000,
          });
          row.metaConversations = (conv.data?.data || []).map((x) => ({ updated_time: x.updated_time, snippet: String(x.snippet || '').slice(0, 25) }));
        } catch (e) { row.convError = e.response?.data?.error?.message; }
        OUT('ALPHA_PAGE_CHECK', row);
      }
    }

    // ── C. Alpha DB: pages + newest conversations
    const alphaPages = await prisma.facebookPage.findMany({
      where: { companyId: ALPHA_ID },
      select: { pageId: true, pageName: true, status: true, pageAccessToken: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 6,
    });
    OUT('ALPHA_DB_PAGES', alphaPages.map((p) => ({
      pageId: p.pageId, pageName: p.pageName, dbStatus: p.status,
      tokenLen: (p.pageAccessToken || '').length, updatedAt: p.updatedAt,
    })));

    const topConvs = await prisma.conversation.findMany({
      where: { companyId: ALPHA_ID, channel: 'FACEBOOK' },
      orderBy: { lastMessageAt: 'desc' },
      take: 8,
      select: { id: true, lastMessageAt: true, lastMessageIsFromCustomer: true, unreadCount: true, metadata: true },
    });
    OUT('ALPHA_TOP_CONVS', topConvs.map((c) => {
      let pageId = null;
      try { pageId = JSON.parse(c.metadata || '{}').pageId || null; } catch { /* ignore */ }
      return { id: c.id.slice(-6), pageId, lastMessageAt: c.lastMessageAt, fromCustomer: c.lastMessageIsFromCustomer, unread: c.unreadCount };
    }));

    // newest stored message per company (Alpha) to be explicit
    const alphaLast = await prisma.$queryRaw`
      SELECT max(m."createdAt") AS "last", count(*) FILTER (WHERE m."isFromCustomer")::int AS "inbound"
      FROM "conversations" c JOIN "messages" m ON m."conversationId" = c.id
      WHERE c."companyId" = ${ALPHA_ID} AND c.channel = 'FACEBOOK' AND m."createdAt" >= now() - interval '7 days'`;
    OUT('ALPHA_MSG_7D', alphaLast);

    // ── D. Webhook deliveries for Alpha pages in the last 24h (dedupe is global,
    //        so instead count Alpha conversations touched today)
    const alphaToday = await prisma.$queryRaw`
      SELECT count(*)::int AS "conv_today", max(m."createdAt") AS "last_today"
      FROM "conversations" c JOIN "messages" m ON m."conversationId" = c.id
      WHERE c."companyId" = ${ALPHA_ID} AND c.channel = 'FACEBOOK' AND m."createdAt" >= now() - interval '24 hours'`;
    OUT('ALPHA_24H', alphaToday);

    // ── E. Anything else stalled? companies with pages but 0 msgs in 48h
    try {
      const stalled = await prisma.$queryRaw`
        SELECT co.id AS "companyId", co.name AS "name", max(m."createdAt") AS "last_msg"
        FROM "companies" co
        JOIN "facebook_pages" p ON p."companyId" = co.id AND p.status = 'connected'
        LEFT JOIN "conversations" c ON c."companyId" = co.id AND c.channel = 'FACEBOOK'
        LEFT JOIN "messages" m ON m."conversationId" = c.id AND m."createdAt" >= now() - interval '10 days'
        GROUP BY 1, 2
        HAVING max(m."createdAt") IS NULL OR max(m."createdAt") < now() - interval '48 hours'
        ORDER BY 3 DESC NULLS LAST LIMIT 15`;
      OUT('STALLED_COMPANIES', stalled);
    } catch (e) { OUT('STALLED_COMPANIES', { error: e.message }); }
  } catch (e) {
    OUT('FATAL', { message: e.message, stack: String(e.stack || '').split('\n').slice(0, 4) });
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main().then(() => process.exit(process.exitCode || 0));
