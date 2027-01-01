'use strict';

let cron;
try {
  cron = require('node-cron');
} catch {
  cron = { schedule: () => ({ start: () => {}, stop: () => {} }) };
}

let running = false;

/** Tells the managers about a request nobody answered in ten minutes, once, and closes old cancel questions. */
async function triggerPreparationRequestReminders(options = {}) {
  if (running) return { reminded: 0, skippedOverlap: true };
  running = true;
  try {
    const tenantContext = require('../services/tenantContext');
    return await tenantContext.bypass(async () => {
      // One failing must not stop the other.
      const [reminders, questions] = await Promise.allSettled([
        require('../services/preparationRequests/decide').remindOverdue(options),
        require('../services/whatsapp/cancelOffer').closeUnanswered(options),
      ]);
      const failed = [reminders, questions].find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
      return { ...reminders.value, cancelQuestions: questions.value };
    });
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
