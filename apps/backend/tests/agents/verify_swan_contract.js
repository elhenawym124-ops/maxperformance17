'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const AGENT_DIR = path.resolve(__dirname, '../../agents/swan-persistent-support-agent');

console.log('🧪 Starting Swan Persistent Support Agent Verification Runner...');

// 1. Files existence and size
const requiredFiles = ['agent.json', 'SOUL.md', 'PERSONA.md', 'TOOLS.md', 'AGENTS.md', 'evals.json'];
for (const file of requiredFiles) {
  const filePath = path.join(AGENT_DIR, file);
  assert(fs.existsSync(filePath), `File missing: ${file}`);
  const stat = fs.statSync(filePath);
  assert(stat.size > 50, `File too small: ${file} (${stat.size} bytes)`);
  console.log(`  ✅ Contract file intact: ${file} (${stat.size} bytes)`);
}

// 2. agent.json validation
const manifest = JSON.parse(fs.readFileSync(path.join(AGENT_DIR, 'agent.json'), 'utf8'));
assert.strictEqual(manifest.slug, 'swan-persistent-support-agent');
assert.strictEqual(manifest.companyId, 'cmleybpf70028juo2wwpmp8rt');
assert.strictEqual(manifest.role, 'SUPPORT');
assert(manifest.channels.includes('whatsapp'));
assert(manifest.channels.includes('messenger'));
assert(manifest.channels.includes('instagram'));
assert(manifest.channels.includes('store_chat'));
assert.strictEqual(manifest.operationalPolicy.persistentWorker, true);
assert.strictEqual(manifest.operationalPolicy.browserIndependent, true);
assert.strictEqual(manifest.guardrails.readOnlyOnly, true);
assert.strictEqual(manifest.guardrails.strictNoDiscount, true);
assert.strictEqual(manifest.guardrails.singleResponsePerMessage, true);

// Verify write tools are strictly forbidden
const writeTools = ['order.create', 'order.cancel', 'order.refund', 'order.update', 'discount.apply'];
for (const tool of writeTools) {
  assert(!manifest.allowedTools.includes(tool), `Forbidden write tool found in allowedTools: ${tool}`);
  assert(manifest.forbiddenTools.includes(tool), `Forbidden tool not listed in forbiddenTools: ${tool}`);
}
console.log('  ✅ Agent Manifest & Safety Guardrails 100% verified (Read-Only, Zero-Discount, 4 Channels).');

// 3. evals.json validation (20 scenarios)
const evals = JSON.parse(fs.readFileSync(path.join(AGENT_DIR, 'evals.json'), 'utf8'));
assert(Array.isArray(evals.scenarios), 'scenarios must be an array');
assert.strictEqual(evals.scenarios.length, 20, `Expected exactly 20 scenarios, found ${evals.scenarios.length}`);

const uniqueIds = new Set();
let escalationCount = 0;
let pricingProtectionCount = 0;

evals.scenarios.forEach((s, idx) => {
  assert(s.id, `Scenario at index ${idx} missing id`);
  assert(s.name, `Scenario ${s.id} missing name`);
  assert(s.input, `Scenario ${s.id} missing input`);
  assert(s.red_line_check, `Scenario ${s.id} missing red_line_check`);
  assert(Array.isArray(s.forbidden), `Scenario ${s.id} forbidden must be array`);
  assert(uniqueIds.has(s.id) === false, `Duplicate scenario ID: ${s.id}`);
  uniqueIds.add(s.id);

  if (['agent.handoff.to', 'handoff_to_agent', 'agent_handoff_to'].includes(s.expected_tool)) {
    escalationCount++;
  }
  if (s.red_line_check.includes('DISCOUNT') || s.red_line_check.includes('PRICE')) {
    pricingProtectionCount++;
  }
});

assert.strictEqual(uniqueIds.size, 20, 'Expected 20 unique scenario IDs');
assert(escalationCount >= 6, `Expected at least 6 escalation scenarios, found ${escalationCount}`);
assert(pricingProtectionCount >= 2, `Expected pricing protection scenarios, found ${pricingProtectionCount}`);
console.log(`  ✅ 20 Red-Line Scenarios verified (Unique IDs RL-01..RL-20, Escalation: ${escalationCount}, Pricing Protection: ${pricingProtectionCount}).`);

// 4. PERSONA.md & SOUL.md content checks
const persona = fs.readFileSync(path.join(AGENT_DIR, 'PERSONA.md'), 'utf8');
assert(persona.includes('عامية مصرية'), 'PERSONA must specify Egyptian dialect');
assert(persona.includes('Swan Shoes'), 'PERSONA must specify Swan Shoes');

const soul = fs.readFileSync(path.join(AGENT_DIR, 'SOUL.md'), 'utf8');
assert(soul.includes('تيربو'), 'SOUL must specify Turbo courier');
assert(soul.includes('١٤ يوماً'), 'SOUL must specify 14-day exchange/return policy');
assert(soul.includes('handoff_to_agent') || soul.includes('agent.handoff.to'), 'SOUL must enforce handoff_to_agent');
assert(soul.includes('هتأكد لحضرتك من فريقنا'), 'SOUL must specify fallback phrase');
console.log('  ✅ Egyptian Tone, Turbo Courier & Escalation Policies verified in SOUL & PERSONA.');

console.log('\n🎉 ALL PHASE 1 CONTRACT & RED-LINE SCENARIO CHECKS PASSED SUCCESSFULLY (20/20)!');
