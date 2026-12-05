/**
 * Live smoke test against the official TikTok for Business MCP server.
 *
 *   set TIKTOK_MCP_TOKEN=...
 *   set TIKTOK_ADVERTISER_ID=7708030272117227526
 *   node apps/backend/scripts/tiktok/mcp-smoke.js
 *
 * Read-only: reports, forms and lead exports. No writes.
 */

const { TikTokMcpClient } = require('../../services/tiktok/tiktokMcpClient');
const {
  getPerformance,
  listInstantForms,
  fetchLeads
} = require('../../services/tiktok/tiktokAdsService');

const log = (label, value) => console.log(`\n=== ${label} ===\n`, value);

const today = () => new Date().toISOString().slice(0, 10);

(async () => {
  const token = process.env.TIKTOK_MCP_TOKEN;
  const advertiserId = process.env.TIKTOK_ADVERTISER_ID;

  if (!token) throw new Error('TIKTOK_MCP_TOKEN is required');
  if (!advertiserId) throw new Error('TIKTOK_ADVERTISER_ID is required');

  const client = new TikTokMcpClient({ accessToken: token });

  const server = await client.initialize();
  log('serverInfo', server);

  const groups = await client.listToolGroups();
  log('tool groups', { count: groups.length, tools: groups.reduce((n, g) => n + (g.tools?.length || 0), 0) });

  const perf = await getPerformance(client, {
    advertiserId,
    startDate: process.env.SMOKE_DATE || today()
  });
  log('performance', perf);

  const forms = await listInstantForms(client, advertiserId);
  log('instant forms', forms);

  if (process.env.SMOKE_LEADS === '1') {
    const target = forms[0];
    const leads = await fetchLeads(client, { advertiserId, pageId: target?.pageId, dedupe: true });
    log('unique leads', { count: leads.length, sample: leads.slice(0, 3) });
  }

  console.log('\nOK');
})().catch((error) => {
  console.error('\nFAILED:', error.message);
  if (error.body) console.error(error.body);
  process.exit(1);
});
