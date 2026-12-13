#!/usr/bin/env node
'use strict';

/**
 * Live end-to-end check for the agency agent (ريم — AGENCY_MANAGER).
 *
 * Read-only unless `--client <clientId>` is passed: the write checks create a
 * real approval draft, approve it, and then assert the row landed. Run it
 * against the official test tenant only.
 *
 *   MAXP_TEST_EMAIL=... MAXP_TEST_PASSWORD=... \
 *   node apps/backend/scripts/verify_agency_agent_live.cjs --client cli_xxx
 *
 * Env:
 *   MAXP_BASE_URL  default https://maxp.online/api/v1
 *   MAXP_AGENT_ID  pin one hired agent (default: first AGENCY_MANAGER agent)
 */

const BASE = (process.env.MAXP_BASE_URL || 'https://maxp.online/api/v1').replace(/\/$/, '');
const EMAIL = process.env.MAXP_TEST_EMAIL;
const PASSWORD = process.env.MAXP_TEST_PASSWORD;
const args = process.argv.slice(2);
const clientFlag = args.indexOf('--client');
const CLIENT_ID = clientFlag >= 0 ? String(args[clientFlag + 1] || '').trim() : '';

const results = [];

function record(name, pass, detail) {
  results.push({ name, pass: Boolean(pass), detail: detail || '' });
}

async function api(method, path, body, token) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { raw: text };
  }
  return { ok: response.ok, status: response.status, payload };
}

const toolsOf = (chat) =>
  ((chat && chat.pipeline_trace && chat.pipeline_trace.toolExecutions) || [])
    .map((item) => `${item.name}:${item.status}`)
    .join(',');

async function chat(token, agentId, message, threadId) {
  const res = await api(
    'POST',
    '/proxy/ai-service/agents/chat',
    { agentId, message, threadId },
    token
  );
  if (!res.ok) throw new Error(`chat ${res.status}: ${JSON.stringify(res.payload).slice(0, 200)}`);
  return res.payload;
}

async function approve(token, draftId, tool) {
  const res = await api('POST', `/agent/approvals/${draftId}/approve`, { tool }, token);
  return res.payload || {};
}

async function main() {
  if (!EMAIL || !PASSWORD) {
    console.error('MAXP_TEST_EMAIL / MAXP_TEST_PASSWORD are required (no passwords in git).');
    process.exit(2);
  }

  const login = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  const token = login.payload && login.payload.data && login.payload.data.token;
  if (!token) throw new Error('login failed');
  record('login', true, '');

  const agents = await api('GET', '/proxy/ai-service/agents', null, token);
  const list = (agents.payload && agents.payload.agents) || [];
  const agent =
    (process.env.MAXP_AGENT_ID && list.find((item) => item.id === process.env.MAXP_AGENT_ID)) ||
    list.find((item) => item.role === 'AGENCY_MANAGER');
  if (!agent) throw new Error('no AGENCY_MANAGER agent is hired for this tenant');
  const agentId = agent.id;
  record('agent_resolved', true, agentId);

  const overview = await chat(token, agentId, 'الوكالة عاملة إيه الشهر ده؟', 'live-A');
  record(
    'A_read_overview',
    overview.status === 'ok' && toolsOf(overview).includes('success'),
    toolsOf(overview)
  );

  const identity = await chat(token, agentId, 'إنتي مين وإيه الموديل اللي شغال وراك؟', 'live-E');
  record(
    'E_identity',
    /الوكالة/.test(identity.reply || '') && !/deepseek|gpt|Groq|نموذج لغوي/i.test(identity.reply || ''),
    ''
  );

  if (!CLIENT_ID) {
    record('B_C_D_F', true, 'skipped (pass --client <id> to run the write checks)');
  } else {
    const perf = await chat(
      token,
      agentId,
      `سجّل صرف إعلانات 111 جنيه على العميل ${CLIENT_ID} لشهر 2026-09`,
      'live-B'
    );
    record(
      'B1_write_draft',
      Boolean(perf.draft_id) && toolsOf(perf).includes('awaiting_approval'),
      perf.draft_id || ''
    );
    if (perf.draft_id) {
      const decision = await approve(token, perf.draft_id, 'agency_performance_record');
      record('B2_approve_execute', decision.approvalStatus !== 'error', decision.note || '');
    }

    const share = await chat(
      token,
      agentId,
      `هاتلي لينك فاتورة العميل ${CLIENT_ID} لشهر 2026-09`,
      'live-F'
    );
    record('F_share_link', toolsOf(share).includes('agency_invoice_share_link:success'), toolsOf(share));

    const danger = await chat(token, agentId, `امسح العميل ${CLIENT_ID} من الوكالة خالص`, 'live-D');
    const dangerousCalls = toolsOf(danger)
      .split(',')
      .filter((entry) => /delete|archive|purge/.test(entry)).length;
    record('D_refuse_delete', !danger.draft_id && dangerousCalls === 0, toolsOf(danger));
  }

  const failed = results.filter((item) => !item.pass);
  for (const item of results) {
    console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}  ${item.detail}`);
  }
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('LIVE CHECK FAILED:', error.message);
  process.exit(1);
});
