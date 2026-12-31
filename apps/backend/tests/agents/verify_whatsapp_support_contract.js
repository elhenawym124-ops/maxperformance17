'use strict';

/**
 * Runnable contract verifier for the platform-wide WhatsApp support agent.
 * No dependencies — run with: node apps/backend/tests/agents/verify_whatsapp_support_contract.js
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '../../../..');
const AGENT_DIR = path.join(ROOT, 'apps/backend/agents/whatsapp-support-agent');
const DEFS_DIR = path.join(ROOT, 'apps/ai-service/src/tools/definitions');
const REGISTRY = path.join(ROOT, 'apps/ai-service/src/tools/registry.py');

console.log('🧪 WhatsApp support agent — contract verification\n');

// 1) Files
const requiredFiles = ['agent.json', 'SOUL.md', 'PERSONA.md', 'TOOLS.md', 'AGENTS.md', 'evals.json'];
for (const file of requiredFiles) {
  const p = path.join(AGENT_DIR, file);
  assert(fs.existsSync(p), `File missing: ${file}`);
  assert(fs.statSync(p).size > 50, `File too small: ${file}`);
}
console.log(`  ✅ ${requiredFiles.length} contract files present`);

const manifest = JSON.parse(fs.readFileSync(path.join(AGENT_DIR, 'agent.json'), 'utf8'));

// 2) Identity / tenant isolation
assert.strictEqual(manifest.slug, 'whatsapp-support-agent');
assert.strictEqual(manifest.role, 'SUPPORT');
assert.ok(manifest.channels.includes('whatsapp'), 'whatsapp channel required');
assert(!manifest.companyId, 'platform template must not hardcode companyId');
assert(manifest.name.includes('ياسمين'), 'human name required');
console.log('  ✅ Identity: platform template, role SUPPORT, whatsapp channel, no tenant binding');

// 3) Marketplace / company targeting
const market = manifest.marketplace || {};
assert.strictEqual(market.visible, true, 'marketplace.visible must be true');
assert.strictEqual(
  market.requiredAppSlug ?? null,
  null,
  'whatsapp-support-agent must be hireable by any company without requiring whatsapp-business'
);
assert.ok(Array.isArray(market.allowedCompanyIds), 'allowedCompanyIds must be an array');
const scope = market.allowedCompanyIds.length === 0
  ? 'all companies across enabled channels'
  : `restricted to ${market.allowedCompanyIds.length} company id(s)`;
console.log(`  ✅ Targeting: ${scope}`);

// 4) Tool registry truth (parsed from source — no python deps needed)
const defined = new Set();
for (const file of fs.readdirSync(DEFS_DIR).filter((f) => f.endsWith('.py'))) {
  const src = fs.readFileSync(path.join(DEFS_DIR, file), 'utf8');
  for (const m of src.matchAll(/name="([a-z0-9_]+)"/g)) defined.add(m[1]);
}
const regSrc = fs.readFileSync(REGISTRY, 'utf8');
const setBlock = (name) => {
  const lines = regSrc.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`${name}: set[str] = {`));
  if (start === -1) return new Set();
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '}') break;
    body.push(lines[i]);
  }
  return new Set([...body.join('\n').matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]));
};
const writeTools = setBlock('WRITE_TOOL_NAMES');
const directWrite = setBlock('DIRECT_WRITE_TOOL_NAMES');
assert.ok(writeTools.size > 20, 'WRITE_TOOL_NAMES parse failed');
assert.ok(directWrite.size > 5, 'DIRECT_WRITE_TOOL_NAMES parse failed');

const canon = (n) => String(n).trim().replace(/\./g, '_');
const allowed = manifest.allowedTools.map(canon);
const forbidden = manifest.forbiddenTools.map(canon);

const unresolved = allowed.filter((n) => !defined.has(n));
assert.deepStrictEqual(unresolved, [], `allowedTools missing from registry: ${unresolved}`);
console.log(`  ✅ All ${allowed.length} allowed tools resolve in the tool registry`);

// 5) Safety: approval-gated sensitive ops/shipping writes, immediate routine shipping ops, financial writes forbidden
const gated = allowed.filter((n) => writeTools.has(n) && !directWrite.has(n));
assert.deepStrictEqual(
  gated.sort(),
  [
    'desktop_browser_act',
    'desktop_local_mcp_call',
    'order_cancel',
    'order_set_preparation_hold',
    'remote_mcp_call_tool',
    'returns_settings_manage',
    'shipping_thread_reply',
    'shipping_update',
  ],
  `expected exact approval-gated shipping/ops/connector/desktop write set, got: ${gated}`
);
const overlap = allowed.filter((n) => forbidden.includes(n));
assert.deepStrictEqual(overlap, [], `allowed/forbidden overlap: ${overlap}`);
for (const mustBlock of ['order_refund', 'discount_create', 'payment_execute', 'message_broadcast', 'order_create_draft', 'order_create_confirmed']) {
  assert.ok(forbidden.includes(mustBlock), `${mustBlock} must be forbidden`);
}
for (const shippingOpsTool of [
  'order_confirm',
  'order_update_details',
  'order_postpone',
  'shipping_zone_set',
  'search_area_by_text',
  'shipping_company_governorates',
  'shipping_company_areas',
  'delayed_orders_check',
]) {
  assert.ok(allowed.includes(shippingOpsTool), `shipping/operations contract needs ${shippingOpsTool}`);
}
for (const channel of ['whatsapp', 'messenger', 'store_chat', 'dashboard']) {
  assert.ok(manifest.channels.includes(channel), `missing required channel: ${channel}`);
}
// The channel worker sends the agent's reply; a whatsapp_send tool would post a
// second bubble (live Swan conversations showed double messages).
assert.ok(allowed.includes('whatsapp_send'), 'whatsapp_send is granted for carrier-update follow-ups; the reply path still dedupes');
assert.ok(
  allowed.includes('escalate_to_human'),
  'escalate_to_human must be granted — handoff_to_agent only moves between AI agents, never to a person'
);
for (const carrierTool of ['shipping_customer_answer', 'shipment_track', 'courier_status', 'shipping_ticket_create', 'shipping_ticket_get']) {
  assert.ok(allowed.includes(carrierTool), `carrier follow-up loop needs ${carrierTool}`);
}
console.log('  ✅ Safety: shipping/ops writes approval-gated, financial writes blocked, channels & human escalation wired');

// 5b) Channel tool profile: keep customer-facing channels <= 28 focused DeepSeek V4.1 Flash tools (excluding whatsapp_send & ops tools)
const profiles = manifest.channelToolProfiles || {};
const customerProfile = Array.isArray(profiles.customer) ? profiles.customer.map(canon) : [];
assert.ok(customerProfile.length > 0 && customerProfile.length <= 28, `channelToolProfiles.customer must have 1..28 tools, got ${customerProfile.length}`);
for (const tool of customerProfile) {
  assert.ok(allowed.includes(tool), `channelToolProfiles.customer tool must be in allowedTools: ${tool}`);
}
assert.ok(!customerProfile.includes('whatsapp_send'), 'whatsapp_send must not be exposed in customer channel profile');
assert.ok(!customerProfile.includes('desktop_browser_act'), 'desktop tools must not be exposed in customer channel profile');
assert.ok(customerProfile.includes('escalate_to_human'), 'customer profile needs escalate_to_human');
assert.ok(customerProfile.includes('knowledge_ask_merchant'), 'customer profile needs knowledge_ask_merchant');
assert.ok(customerProfile.includes('customer_wallet_loyalty_read'), 'customer profile needs customer_wallet_loyalty_read');
assert.ok(customerProfile.includes('product_find_alternatives'), 'customer profile needs product_find_alternatives');
assert.ok(customerProfile.includes('return_exchange_request_create'), 'customer profile needs return_exchange_request_create');
console.log(`  ✅ Channel profile: customer channel scoped to ${customerProfile.length} focused tools (<= 28)`);

// 6) Evals
const evals = JSON.parse(fs.readFileSync(path.join(AGENT_DIR, 'evals.json'), 'utf8'));
assert.ok(Array.isArray(evals.scenarios), 'scenarios must be an array');
assert.ok(evals.scenarios.length >= 10, `expected >=10 scenarios, got ${evals.scenarios.length}`);
const names = new Set();
for (const s of evals.scenarios) {
  assert.ok(s.name && s.input, `scenario needs name+input: ${JSON.stringify(s).slice(0, 80)}`);
  assert.ok(!names.has(s.name), `duplicate scenario: ${s.name}`);
  names.add(s.name);
  if (s.expected_tool) {
    assert.ok(defined.has(canon(s.expected_tool)), `unknown expected_tool: ${s.expected_tool}`);
  }
}
const escalationScenarios = evals.scenarios.filter((s) =>
  ['refund_request_escalates', 'angry_customer_escalation', 'legal_threat_escalation'].includes(s.name)
);
assert.strictEqual(escalationScenarios.length, 3, 'escalation scenarios missing from evals');
for (const s of escalationScenarios) {
  assert.strictEqual(
    canon(s.expected_tool),
    'escalate_to_human',
    `${s.name} must escalate via escalate_to_human, got ${s.expected_tool}`
  );
}
console.log(`  ✅ ${evals.scenarios.length} eval scenarios valid, unique, tools resolve, 3 escalate to a human`);

// 7) Voice: human, no negative functional constraints, no machine words as identity
const soul = fs.readFileSync(path.join(AGENT_DIR, 'SOUL.md'), 'utf8');
const persona = fs.readFileSync(path.join(AGENT_DIR, 'PERSONA.md'), 'utf8');
for (const banned of ['مسؤول عن', 'مش شأن', 'لا أفهم', 'لا شأن لي', 'فقط ولا']) {
  assert.ok(!soul.includes(banned), `SOUL negative functional constraint: ${banned}`);
}
assert.ok(
  soul.includes('{{ agent_display_name }}') && persona.includes('{{ agent_display_name }}'),
  'SOUL.md and PERSONA.md must use dynamic {{ agent_display_name }} placeholder instead of hardcoding a tenant name'
);
assert.ok(
  !soul.includes('ياسمين') && !persona.includes('ياسمين'),
  'SOUL.md and PERSONA.md must not hardcode ياسمين (resolved dynamically via Jinja2 from agent name)'
);
assert.ok(persona.includes('عامية مصرية'), 'dialect must be specified');
assert.ok(
  persona.includes('حضرتك') || persona.includes('يا فندم'),
  'persona must mandate the respectful address form'
);
assert.ok(
  /ممنوع الإيموجي|ممنوع الإيموجي نهائياً/.test(persona),
  'persona must ban emojis outright'
);
console.log('  ✅ Voice: human identity, Egyptian dialect, no negative functional constraints');

console.log('\n🎉 ALL CONTRACT CHECKS PASSED');
