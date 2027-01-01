'use strict';

let cron;
try {
  cron = require('node-cron');
} catch {
  cron = { schedule: () => ({ start: () => {}, stop: () => {} }) };
}

let running = false;

/** Tells the managers about a request nobody answered in ten minutes, once. */
async function triggerPreparationRequestReminders(options = {}) {
  if (running) return { reminded: 0, skippedOverlap: true };
  running = true;
  try {
    const { bypass } = require('../services/tenantContext');
    return await bypass(() => require('../services/preparationRequests/decide').remindOverdue(options));
  } finally {
    running = false;
  }
}

function startPreparationRequestCron() {
  return cron.schedule('* * * * *', () => {
    triggerPreparationRequestReminders().catch((error) => {
      console.error('❌ [PREP-REQUEST-CRON]', error.message);
    });
  }, { timezone: 'Africa/Cairo' });
}

module.exports = { triggerPreparationRequestReminders, startPreparationRequestCron };
