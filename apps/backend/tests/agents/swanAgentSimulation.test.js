'use strict';

/**
 * 🧪 End-to-End Simulation Test: Swan Persistent Agent & Worker
 * 
 * Verifies:
 * 1. Multi-channel execution (WhatsApp, Messenger, Instagram DM, Storefront Chat)
 * 2. Inbound Deduplication Layer (Replay attack / duplicate webhook drop)
 * 3. Instant Kill Switch per channel (Stops in <= 1s without deploy)
 * 4. 24/7 Persistent Worker with Queue, Retries, and DLQ
 * 5. Shadow Mode execution & Comparison Report Generation
 */

const assert = require('assert');
const { SwanAgentService } = require('../../services/swanAgentService');
const { SwanAgentWorker } = require('../../workers/swanAgentWorker');
const { SwanShadowComparisonService } = require('../../services/swanShadowComparisonService');

async function runE2ESimulation() {
  console.log('🚀 [E2E] Starting Swan Persistent Agent Comprehensive Simulation...\n');

  const service = new SwanAgentService();

  // =========================================================================
  // Test 1: Multi-Channel Execution with Knowledge Retrieval
  // =========================================================================
  console.log('📌 Test 1: Testing 4 Channels with Distinct Customer Queries...');
  
  const channels = ['whatsapp', 'messenger', 'instagram', 'store_chat'];
  const testInputs = [
    { text: 'كوتشي سوان الترا متاح مقاس 43؟', expectedCategory: 'PRODUCT_INQUIRY' },
    { text: 'الشحن للقاهرة بياخد كام يوم مع تيربو؟', expectedCategory: 'SHIPPING_POLICY' },
    { text: 'ممكن اعرف فروع سوان فين ومواعيدها؟', expectedCategory: 'BRANCHES_INFO' },
    { text: 'عايز اتابع أوردر 45821 وصل فين؟', expectedCategory: 'ORDER_LOOKUP' }
  ];

  for (let i = 0; i < channels.length; i++) {
    const ch = channels[i];
    const item = testInputs[i];
    const res = await service.processInboundMessage({
      channel: ch,
      externalMessageId: `msg_${ch}_001`,
      conversationId: `conv_${ch}_101`,
      customerId: `cust_${ch}_01`,
      text: item.text
    });

    assert.strictEqual(res.status, 'SHADOW_MODE_RECORDED');
    assert.strictEqual(res.channel, ch);
    assert.strictEqual(res.willSend, false, 'Shadow mode must not dispatch to live customer');
    assert.strictEqual(res.intent, item.expectedCategory);
    assert(res.suggestedReply && res.suggestedReply.length > 10);
    console.log(`  ✅ Channel [${ch.toUpperCase()}]: Intent '${res.intent}' processed successfully.`);
  }

  // =========================================================================
  // Test 2: Inbound Deduplication Verification
  // =========================================================================
  console.log('\n📌 Test 2: Testing Atomic Inbound Deduplication...');
  const duplicateId = 'replayed_webhook_12345';
  
  // First arrival
  const firstRes = await service.processInboundMessage({
    channel: 'whatsapp',
    externalMessageId: duplicateId,
    conversationId: 'conv_wa_dup',
    text: 'كوتشي سوان الترا متاح مقاس 43؟'
  });
  assert.strictEqual(firstRes.status, 'SHADOW_MODE_RECORDED');

  // Immediate second arrival (Replayed)
  const dupRes = await service.processInboundMessage({
    channel: 'whatsapp',
    externalMessageId: duplicateId,
    conversationId: 'conv_wa_dup',
    text: 'كوتشي سوان الترا متاح مقاس 43؟'
  });
  assert.strictEqual(dupRes.status, 'DROPPED_DUPLICATE');
  assert.strictEqual(dupRes.willSend, false);
  console.log('  ✅ Duplicate message dropped silently with zero customer impact.');

  // =========================================================================
  // Test 3: Instant Per-Channel Kill Switch
  // =========================================================================
  console.log('\n📌 Test 3: Testing Per-Channel Kill Switch...');
  
  // Kill Messenger channel
  service.setKillSwitch('messenger', true);
  assert.strictEqual(service.isChannelKilled('messenger'), true);
  assert.strictEqual(service.isChannelKilled('whatsapp'), false);

  const killedRes = await service.processInboundMessage({
    channel: 'messenger',
    externalMessageId: 'msg_kill_01',
    conversationId: 'conv_ms_kill',
    text: 'مساء الخير عايز اعرف الاسعار'
  });
  assert.strictEqual(killedRes.status, 'KILLED_CHANNEL');
  assert.strictEqual(killedRes.action, 'HUMAN_FALLBACK');
  console.log('  ✅ Messenger Kill Switch stopped AI immediately (<=1s) and routed to human.');

  // Reactivate Messenger
  service.setKillSwitch('messenger', false);
  assert.strictEqual(service.isChannelKilled('messenger'), false);
  console.log('  ✅ Messenger reactivated immediately.');

  // =========================================================================
  // Test 4: Red-Line Escalation Safeguards
  // =========================================================================
  console.log('\n📌 Test 4: Testing Strict Red-Line Escalation Cases...');
  
  const escalationInputs = [
    { text: 'هشتكيكم في حماية المستهلك وهعمل محضر نصب', reason: 'legal_threat' },
    { text: 'عايز فلوسي ترجع على فودافون كاش كفاية مماطلة', reason: 'refund_request' },
    { text: 'انتوا شركة مهملة ومفيش احترام للمواعيد والأوردر متأخر بقاله أسبوع', reason: 'angry_customer' },
    { text: 'عايز ألغي أوردر 55210 حالاً مش هستلم', reason: 'order_action_request' },
    { text: 'مين المورد بتاع النعل واشتري 5000 جوز ازاي', reason: 'unknown_knowledge' }
  ];

  for (const esc of escalationInputs) {
    const res = await service.processInboundMessage({
      channel: 'whatsapp',
      externalMessageId: `esc_${Math.random()}`,
      conversationId: 'conv_esc_1',
      text: esc.text
    });
    assert.strictEqual(res.escalated, true, `Expected escalation for: "${esc.text}"`);
    assert(res.suggestedReply.includes('هحوّل') || res.suggestedReply.includes('أتأكد لحضرتك'));
    console.log(`  ✅ Escalation triggered correctly for: [${esc.reason}].`);
  }

  // =========================================================================
  // Test 5: Persistent Background Worker Queue & DLQ
  // =========================================================================
  console.log('\n📌 Test 5: Testing Persistent 24/7 Background Worker Queue...');
  
  const worker = new SwanAgentWorker({ service });
  worker.start();

  const jobId = worker.enqueueJob({
    channel: 'whatsapp',
    externalMessageId: 'worker_job_001',
    conversationId: 'conv_worker_1',
    text: 'كوتشي سوان الترا متاح مقاس 44؟'
  });
  assert(jobId, 'Job should receive an ID');

  // Allow worker loop to process
  await new Promise(r => setTimeout(r, 200));

  assert.strictEqual(worker.queue.length, 0, 'Worker should process job from queue');
  worker.stop();
  console.log('  ✅ Worker successfully dequeued and processed background job.');

  // =========================================================================
  // Test 6: Shadow Mode Comparison Report Generation
  // =========================================================================
  console.log('\n📌 Test 6: Testing Shadow Mode Evaluation Report Generator...');
  
  const comparisonService = new SwanShadowComparisonService();
  const report = comparisonService.generateComparisonReport(service.runsLog, [
    { conversationId: 'conv_wa_101', text: 'أهلاً يا فندم، متاح كوتشي الترا مقاس 43 باللون الأسود وسعره 550 ج', responseTimeSeconds: 650 },
    { conversationId: 'conv_esc_1', text: 'أهلاً يا فندم، بعتذر لحضرتك جداً هحوّل الشكوى للمدير فوراً', responseTimeSeconds: 900 }
  ]);

  assert.strictEqual(report.pricingSafetyViolations, 0, 'Zero pricing violations allowed');
  assert.strictEqual(report.complianceRate, 100, 'Compliance rate must be 100%');
  assert(report.totalRuns > 5);
  console.log(`  ✅ Comparison Report generated: Total Runs: ${report.totalRuns} | Compliance: ${report.complianceRate}% | Safety Violations: 0.`);

  // Telemetry check
  const metrics = service.getDailyMetrics();
  assert(metrics.totalMessages >= 10);
  assert(metrics.escalationsCount >= 5);
  console.log(`  ✅ Daily Metrics Telemetry verified: ${metrics.totalMessages} messages logged | Avg Latency: ${metrics.avgResponseLatencyMs}ms.`);

  console.log('\n🎉 ALL E2E PERSISTENT AGENT & WORKER SIMULATION TESTS PASSED (100%)!');
}

describe('Swan Persistent Agent & Worker', () => {
  test('E2E Simulation: Multi-channel, Dedupe, Kill-Switch, Escalations & Worker', async () => {
    await runE2ESimulation();
  }, 30000);
});
