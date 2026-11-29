#!/usr/bin/env node
/**
 * Order alerts verification harness (new-order → WhatsApp/Telegram owner alerts).
 *
 * Runs the real service logic with injected stubs — no DB, no network, no WhatsApp session.
 * Usage: node scripts/verify-order-alerts.js
 * Exit code: 0 = all checks passed, 1 = at least one failed.
 */

const assert = require('node:assert/strict');
const {
  normalizeStatusAlertSettings,
  validateStatusAlertSettings,
  buildNewOrderMessages,
  alertNewOrder,
  sendOrderAlertNow,
} = require('../services/orderStatusAlertService');
const { clearStatusAlertDedupCache } = require('../utils/statusAlertDedup');

const results = [];
let current = '';

function check(name, fn) {
  current = name;
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error?.message || String(error) });
    console.log(`  FAIL  ${name}`);
    console.log(`        ${error?.message || error}`);
  }
}

async function checkAsync(name, fn) {
  current = name;
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error?.message || String(error) });
    console.log(`  FAIL  ${name}`);
    console.log(`        ${error?.message || error}`);
  }
}

function makePrisma(logs) {
  return {
    userCompany: { findMany: async () => [] },
    user: { findMany: async () => [] },
    hRSettings: { findUnique: async () => null },
    company: { findUnique: async () => ({ phone: null, name: 'Verify Co' }) },
    whatsAppNotificationLog: {
      create: async ({ data }) => {
        logs.push(data);
        return data;
      },
    },
  };
}

function makeOrder(overrides = {}) {
  return {
    id: 'ord-verify-1',
    orderNumber: 'ORD-VERIFY-1',
    customerName: 'أحمد محمد',
    customerPhone: '201001112223',
    total: 1250,
    currency: 'EGP',
    paymentMethod: 'CASH',
    governorate: 'القاهرة',
    city: 'مدينة نصر',
    shippingAddress: '12 شارع الجلاء',
    orderItems: [
      { productName: 'تيشيرت أحمر', quantity: 2, price: 350, total: 700, size: 'L' },
      { productName: 'بنطلون أسود', quantity: 1, price: 550, total: 550, size: '32' },
    ],
    ...overrides,
  };
}

function settingsWith(events, extra = {}) {
  return normalizeStatusAlertSettings({
    enabled: true,
    events,
    channels: { inApp: true, whatsapp: true, telegram: false },
    recipients: { roles: [], phones: ['201001112223'] },
    ...extra,
  });
}

async function main() {
  console.log('\nOrder alerts verification\n========================');

  clearStatusAlertDedupCache();

  check('defaults keep status alerts ON and new-order alerts OFF (backward compatible)', () => {
    const settings = normalizeStatusAlertSettings(undefined);
    assert.deepEqual(settings.events, { newOrder: false, statusChange: true });
    assert.deepEqual(settings.messageFields, {
      items: true,
      totals: true,
      address: true,
      payment: true,
      orderLink: true,
    });
  });

  check('validation accepts known events/fields and rejects unknown keys', () => {
    assert.equal(validateStatusAlertSettings({ events: { newOrder: true } }).isValid, true);
    assert.equal(validateStatusAlertSettings({ messageFields: { totals: false } }).isValid, true);
    assert.equal(validateStatusAlertSettings({ events: { hacked: true } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ events: { newOrder: 'yes' } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ messageFields: { hacked: true } }).isValid, false);
  });

  check('new-order message includes order details and uses latin digits', () => {
    const message = buildNewOrderMessages({
      order: makeOrder(),
      orderNumber: 'ORD-VERIFY-1',
      fields: { items: true, totals: true, address: true, payment: true, orderLink: true },
      orderUrl: 'https://maxp.online/orders/ORD-VERIFY-1',
    });
    const text = message.whatsappContent;
    assert.match(text, /طلب جديد #ORD-VERIFY-1/);
    assert.match(text, /أحمد محمد/);
    assert.match(text, /1,250 ج\.م/);
    assert.match(text, /عند الاستلام/);
    assert.match(text, /تيشيرت أحمر \(L\) ×2/);
    assert.match(text, /القاهرة/);
    assert.match(text, /https:\/\/maxp\.online\/orders\/ORD-VERIFY-1/);
  });

  check('message field toggles hide lines', () => {
    const message = buildNewOrderMessages({
      order: makeOrder(),
      orderNumber: 'ORD-VERIFY-1',
      fields: { items: false, totals: false, address: false, payment: false, orderLink: false },
      orderUrl: 'https://maxp.online/orders/ORD-VERIFY-1',
    });
    assert.doesNotMatch(message.whatsappContent, /تيشيرت أحمر/);
    assert.doesNotMatch(message.whatsappContent, /1,250/);
    assert.doesNotMatch(message.whatsappContent, /القاهرة/);
    assert.doesNotMatch(message.whatsappContent, /https:\/\/maxp/);
  });

  const logs = [];
  const prisma = makePrisma(logs);
  const notifications = [];
  const whatsappSent = [];
  const telegramSent = [];

  const notificationSvc = {
    createNotification: async (payload) => {
      notifications.push(payload);
      return { id: 'notif-1', ...payload };
    },
  };
  const whatsappSvc = {
    sendNotification: async (payload) => {
      whatsappSent.push(payload);
      return { success: true };
    },
  };
  const telegramSvc = {
    sendDirectMessage: async (payload) => {
      telegramSent.push(payload);
      return { success: true };
    },
  };

  await checkAsync('new-order event OFF produces zero dispatches', async () => {
    const result = await alertNewOrder({
      companyId: 'verify-co-1',
      order: makeOrder(),
      settings: settingsWith({ newOrder: false }),
      prisma,
      notificationSvc,
      whatsappService: whatsappSvc,
      telegramService: telegramSvc,
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'event_disabled');
    assert.equal(notifications.length, 0);
    assert.equal(whatsappSent.length, 0);
    assert.equal(logs.length, 0);
  });

  await checkAsync('new-order event ON dispatches in-app + WhatsApp and writes an ADMIN log row', async () => {
    const result = await alertNewOrder({
      companyId: 'verify-co-1',
      order: makeOrder(),
      orderId: 'ord-verify-1',
      source: 'storefront',
      settings: settingsWith({ newOrder: true }),
      prisma,
      notificationSvc,
      whatsappService: whatsappSvc,
      telegramService: telegramSvc,
    });
    assert.equal(result.skipped, false, JSON.stringify(result));
    assert.equal(result.inApp, true);
    assert.equal(result.whatsapp.success, true);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].type, 'order_status_alert');
    assert.equal(notifications[0].metadata.eventType, 'NEW_ORDER');
    assert.equal(whatsappSent.length, 1);
    assert.equal(whatsappSent[0].recipientType, 'ADMIN');
    assert.equal(logs.length, 1);
    assert.equal(logs[0].recipientType, 'ADMIN');
    assert.equal(logs[0].status, 'SENT');
    assert.equal(logs[0].eventType, 'ORDER_CREATED');
    assert.match(logs[0].content, /ORD-VERIFY-1/);
  });

  await checkAsync('second trigger for the same order is deduplicated', async () => {
    const result = await alertNewOrder({
      companyId: 'verify-co-1',
      order: makeOrder(),
      settings: settingsWith({ newOrder: true }),
      prisma,
      notificationSvc,
      whatsappService: whatsappSvc,
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'deduplicated');
    assert.equal(whatsappSent.length, 1);
  });

  await checkAsync('duplicate orders never trigger a new-order alert', async () => {
    const result = await alertNewOrder({
      companyId: 'verify-co-2',
      order: makeOrder({ status: 'DUPLICATE_ORDER' }),
      settings: settingsWith({ newOrder: true }),
      prisma,
      notificationSvc,
      whatsappService: whatsappSvc,
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'duplicate_order');
  });

  await checkAsync('Telegram alert uses the telegram channel and logs messageType=TELEGRAM', async () => {
    clearStatusAlertDedupCache();
    const telegramLogs = [];
    const telegramPrisma = makePrisma(telegramLogs);
    const settings = normalizeStatusAlertSettings({
      enabled: true,
      events: { newOrder: true },
      channels: { inApp: false, whatsapp: false, telegram: true },
      recipients: { roles: [], phones: [], telegramChatIds: ['123456789'] },
    });
    const result = await alertNewOrder({
      companyId: 'verify-co-3',
      order: makeOrder(),
      orderId: 'ord-verify-1',
      settings,
      prisma: telegramPrisma,
      telegramService: telegramSvc,
    });
    assert.equal(result.skipped, false);
    assert.equal(result.telegram.success, true);
    assert.equal(telegramSent.length, 1);
    assert.equal(telegramLogs.length, 1);
    assert.equal(telegramLogs[0].messageType, 'TELEGRAM');
    assert.match(String(telegramLogs[0].sessionId), /^telegram:/);
    assert.equal(telegramLogs[0].status, 'SENT');
  });

  await checkAsync('WhatsApp failure is mapped (24h window) and persisted as FAILED', async () => {
    clearStatusAlertDedupCache();
    const failureLogs = [];
    const failurePrisma = makePrisma(failureLogs);
    const result = await alertNewOrder({
      companyId: 'verify-co-4',
      order: makeOrder({ id: 'ord-verify-fail', orderNumber: 'ORD-VERIFY-FAIL' }),
      orderId: 'ord-verify-fail',
      settings: settingsWith({ newOrder: true }),
      prisma: failurePrisma,
      notificationSvc,
      whatsappService: {
        sendNotification: async () => ({
          success: false,
          reason: '(#131047) Re-engagement message',
          errorCode: '131047',
        }),
      },
    });
    assert.equal(result.skipped, false);
    assert.equal(result.whatsapp.success, false);
    assert.equal(failureLogs.length, 1);
    assert.equal(failureLogs[0].status, 'FAILED');
    assert.equal(failureLogs[0].failureReason, 'outside_24h_window');
  });

  await checkAsync('manual send bypasses the event toggle and logs the attempt', async () => {
    const manualLogs = [];
    const manualPrisma = makePrisma(manualLogs);
    const result = await sendOrderAlertNow({
      companyId: 'verify-co-5',
      order: makeOrder(),
      orderId: 'ord-verify-1',
      settings: settingsWith({ newOrder: false }),
      prisma: manualPrisma,
      channels: { whatsapp: true, telegram: false, inApp: false },
      whatsappService: whatsappSvc,
    });
    assert.equal(result.skipped, false);
    assert.equal(result.whatsapp.success, true);
    assert.equal(manualLogs.length, 1);
    assert.equal(manualLogs[0].status, 'SENT');
  });

  await checkAsync('manual send with no channels selected is rejected', async () => {
    const result = await sendOrderAlertNow({
      companyId: 'verify-co-6',
      order: makeOrder(),
      settings: settingsWith({ newOrder: true }),
      prisma,
      channels: { whatsapp: false, telegram: false, inApp: false },
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'no_channels_selected');
  });

  const failed = results.filter((r) => !r.ok);
  console.log('\n------------------------');
  console.log(`checks: ${results.length} · passed: ${results.length - failed.length} · failed: ${failed.length}`);
  if (failed.length > 0) {
    console.log('failed checks:');
    for (const item of failed) console.log(` - ${item.name}: ${item.error}`);
    process.exit(1);
  }
  console.log('RESULT: PASS\n');
}

main().catch((error) => {
  console.error(`\nHarness crashed during "${current}":`, error);
  process.exit(1);
});
