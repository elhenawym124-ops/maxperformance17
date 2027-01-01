const cron = require('node-cron');
const {
  captureAllTemplateCostSnapshots,
} = require('../services/whatsapp/WhatsAppTemplateAnalyticsService');

let task = null;
let running = false;

async function runOnce(days = 3) {
  if (running) return { skipped: true };
  running = true;
  try {
    const result = await captureAllTemplateCostSnapshots({ days });
    if (result.failed > 0) {
      console.warn(`⚠️ [WA-TEMPLATE-COST-CRON] ${result.succeeded}/${result.accounts} accounts captured, ${result.failed} failed`);
    } else {
      console.log(`✅ [WA-TEMPLATE-COST-CRON] ${result.succeeded}/${result.accounts} accounts captured`);
    }
    return result;
  } catch (error) {
    console.error('❌ [WA-TEMPLATE-COST-CRON] Failed:', error.message);
    return { error: error.message };
  } finally {
    running = false;
  }
}

function start() {
  if (task || process.env.WHATSAPP_TEMPLATE_COST_CRON === 'false') return task;
  task = cron.schedule('20 2 * * *', () => { void runOnce(); }, { timezone: 'UTC' });
  return task;
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop, runOnce };
