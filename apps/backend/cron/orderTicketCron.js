'use strict';

let cron;
try {
  cron = require('node-cron');
} catch {
  cron = { schedule: () => ({ start: () => {}, stop: () => {} }) };
}

let running = false;

/** Links the returns and exchanges made for open tickets, closes the finished ones, and tells who is late. */
async function triggerOrderTicketSweep(options = {}) {
  if (running) return { skippedOverlap: true };
  running = true;
  try {
    const tenantContext = require('../services/tenantContext');
    return await tenantContext.bypass(() => require('../services/orderTickets/follow').sweep(options));
  } finally {
    running = false;
  }
}

function startOrderTicketCron() {
  return cron.schedule('*/2 * * * *', () => {
    triggerOrderTicketSweep().catch((error) => {
      console.error('❌ [ORDER-TICKET-CRON]', error.message);
    });
  }, { timezone: 'Africa/Cairo' });
}

module.exports = { triggerOrderTicketSweep, startOrderTicketCron };
