const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeStatusAlertSettings,
  validateStatusAlertSettings,
  isStatusAlertEnabled,
  alertStatusChange,
  alertNewOrder,
  sendOrderAlertNow,
  buildNewOrderMessages,
} = require('../../services/orderStatusAlertService');
const { clearStatusAlertDedupCache } = require('../../utils/statusAlertDedup');

test('TASK 1eff9f7a: statusAlertSettings normalization, validation, and gating', async (t) => {
  t.beforeEach(() => {
    clearStatusAlertDedupCache();
  });

  await t.test('new company defaults to SHIPPED only, inApp+whatsapp true, telegram false, OWNER included, 5m window', () => {
    const settings = normalizeStatusAlertSettings(undefined);
    assert.equal(settings.enabled, true);
    assert.deepEqual(settings.statuses, ['SHIPPED']);
    assert.deepEqual(settings.channels, { inApp: true, whatsapp: true, telegram: false });
    assert.deepEqual(settings.recipients, {
      roles: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'],
      userIds: [],
      phones: [],
      telegramChatIds: [],
    });
    assert.equal(settings.windowMinutes, 5);

    assert.equal(isStatusAlertEnabled(settings, 'SHIPPED'), true);
    assert.equal(isStatusAlertEnabled(settings, 'shipped'), true);
    assert.equal(isStatusAlertEnabled(settings, 'DELIVERED'), false);
    assert.equal(isStatusAlertEnabled(settings, 'CONFIRMED'), false);
  });

  await t.test('master toggle off blocks all statuses including SHIPPED', () => {
    const settings = normalizeStatusAlertSettings({ enabled: false, statuses: ['SHIPPED'] });
    assert.equal(isStatusAlertEnabled(settings, 'SHIPPED'), false);
  });

  await t.test('preserves explicit empty statuses list (locking SHIPPED off)', () => {
    const settings = normalizeStatusAlertSettings({
      enabled: true,
      statuses: [],
      channels: { inApp: true, whatsapp: false, telegram: true },
      recipients: {
        roles: [],
        userIds: ['user-1'],
        phones: '201012345678, 201098765432\n201012345678',
        telegramChatIds: ['123456789'],
      },
      windowMinutes: 15,
    });
    assert.deepEqual(settings.statuses, []);
    assert.deepEqual(settings.channels, { inApp: true, whatsapp: false, telegram: true });
    assert.deepEqual(settings.recipients.roles, []);
    assert.deepEqual(settings.recipients.userIds, ['user-1']);
    assert.deepEqual(settings.recipients.phones, ['201012345678', '201098765432']);
    assert.deepEqual(settings.recipients.telegramChatIds, ['123456789']);
    assert.equal(settings.windowMinutes, 15);
    assert.equal(isStatusAlertEnabled(settings, 'SHIPPED'), false);
  });

  await t.test('validates payloads cleanly including phones, roles, and telegram chat ids', () => {
    assert.equal(validateStatusAlertSettings({ enabled: true, statuses: ['SHIPPED'], windowMinutes: 5 }).isValid, true);
    assert.equal(validateStatusAlertSettings(null).isValid, false);
    assert.equal(validateStatusAlertSettings({ statuses: 'SHIPPED' }).isValid, false);
    assert.equal(validateStatusAlertSettings({ windowMinutes: 5000 }).isValid, false);
    assert.equal(validateStatusAlertSettings({ channels: [] }).isValid, false);
    assert.equal(validateStatusAlertSettings({ recipients: { roles: 'MANAGER' } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ recipients: { phones: ['bad-phone'] } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ recipients: { roles: ['HACKER_ROLE'] } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ unexpectedField: true }).isValid, false);
  });

  await t.test('alertStatusChange sends in-app + WhatsApp for SHIPPED and emits zero alerts for unselected status', async () => {
    const createdNotifications = [];
    const sentWhatsApps = [];

    const stubPrisma = {
      company: {
        findUnique: async () => ({
          settings: JSON.stringify({}),
          phone: '201000000001',
          name: 'Test Co',
        }),
      },
      userCompany: { findMany: async () => [] },
      user: { findMany: async () => [] },
      hRSettings: { findUnique: async () => null },
    };

    const stubNotificationSvc = {
      createNotification: async (payload) => {
        createdNotifications.push(payload);
        return { id: 'notif-1', ...payload };
      },
    };

    const stubWhatsappSvc = {
      sendNotification: async (payload) => {
        sentWhatsApps.push(payload);
        return { success: true };
      },
    };

    const order = {
      id: 'ord-100',
      orderNumber: 'ORD-100',
      customer: { firstName: 'أحمد', lastName: 'علي' },
    };

    // Unselected status -> 0 notifications, 0 WhatsApp
    const skippedRes = await alertStatusChange({
      companyId: 'comp-1',
      order,
      oldStatus: 'SHIPPED',
      newStatus: 'DELIVERED',
      changedByName: 'محمد',
      prisma: stubPrisma,
      notificationSvc: stubNotificationSvc,
      whatsappService: stubWhatsappSvc,
      now: 1_700_000_000_000,
    });
    assert.equal(skippedRes.skipped, true);
    assert.equal(skippedRes.reason, 'status_not_enabled');
    assert.equal(createdNotifications.length, 0);
    assert.equal(sentWhatsApps.length, 0);

    // Selected default status SHIPPED -> 1 company-wide notification + 1 ADMIN ANNOUNCEMENT WhatsApp
    const sentRes = await alertStatusChange({
      companyId: 'comp-1',
      order,
      oldStatus: 'PROCESSING',
      newStatus: 'SHIPPED',
      changedByName: 'محمد',
      prisma: stubPrisma,
      notificationSvc: stubNotificationSvc,
      whatsappService: stubWhatsappSvc,
      now: 1_700_000_010_000,
    });
    assert.equal(sentRes.skipped, false);
    assert.equal(sentRes.inApp, true);
    assert.equal(sentRes.whatsapp.success, true);
    assert.equal(createdNotifications.length, 1);
    assert.equal(createdNotifications[0].type, 'order_status_alert');
    assert.equal(createdNotifications[0].userId, null);
    assert.equal(createdNotifications[0].metadata.orderId, 'ord-100');
    assert.equal(sentWhatsApps.length, 1);
    assert.equal(sentWhatsApps[0].recipientType, 'ADMIN');
    assert.equal(sentWhatsApps[0].category, 'ORDER');
    assert.equal(sentWhatsApps[0].eventType, 'ANNOUNCEMENT');

    // Second call within 5 min -> deduplicated
    const dupRes = await alertStatusChange({
      companyId: 'comp-1',
      order,
      oldStatus: 'PROCESSING',
      newStatus: 'SHIPPED',
      changedByName: 'محمد',
      prisma: stubPrisma,
      notificationSvc: stubNotificationSvc,
      whatsappService: stubWhatsappSvc,
      now: 1_700_000_020_000,
    });
    assert.equal(dupRes.skipped, true);
    assert.equal(dupRes.reason, 'deduplicated');
    assert.equal(createdNotifications.length, 1);
    assert.equal(sentWhatsApps.length, 1);
  });

  await t.test('short-circuits non-retryable WhatsApp reason and skips dedup when both channels disabled', async () => {
    let waAttempts = 0;
    const stubPrismaNoChannels = {
      company: {
        findUnique: async () => ({
          settings: JSON.stringify({
            statusAlerts: {
              enabled: true,
              statuses: ['SHIPPED'],
              channels: { inApp: false, whatsapp: false },
              recipients: { roles: [], phones: ['201011111111', '201022222222'] },
              windowMinutes: 5,
            },
          }),
        }),
      },
      userCompany: { findMany: async () => [] },
      user: { findMany: async () => [] },
      hRSettings: { findUnique: async () => null },
    };

    const order = { id: 'ord-200', orderNumber: 'ORD-200' };
    const noChannelsRes = await alertStatusChange({
      companyId: 'comp-2',
      order,
      oldStatus: 'PROCESSING',
      newStatus: 'SHIPPED',
      prisma: stubPrismaNoChannels,
      now: 1_700_000_000_000,
    });
    assert.equal(noChannelsRes.skipped, true);
    assert.equal(noChannelsRes.reason, 'no_channels_enabled');

    // Now enable WhatsApp with 2 manual phones — dedup should NOT have been consumed,
    // and non-retryable 'no_template_configured' should stop after 1st recipient.
    const stubPrismaWa = {
      company: {
        findUnique: async () => ({
          settings: JSON.stringify({
            statusAlerts: {
              enabled: true,
              statuses: ['SHIPPED'],
              channels: { inApp: false, whatsapp: true },
              recipients: { roles: [], phones: ['201011111111', '201022222222'] },
              windowMinutes: 5,
            },
          }),
        }),
      },
      userCompany: { findMany: async () => [] },
      user: { findMany: async () => [] },
      hRSettings: { findUnique: async () => null },
    };

    const waRes = await alertStatusChange({
      companyId: 'comp-2',
      order,
      oldStatus: 'PROCESSING',
      newStatus: 'SHIPPED',
      prisma: stubPrismaWa,
      whatsappService: {
        sendNotification: async () => {
          waAttempts += 1;
          return { success: false, reason: 'no_template_configured' };
        },
      },
      now: 1_700_000_001_000,
    });

    assert.equal(waRes.skipped, false);
    assert.equal(waRes.whatsapp.success, false);
    assert.equal(waRes.whatsapp.reason, 'no_template_configured');
    assert.equal(waAttempts, 1);
  });

  await t.test('new-order event defaults to OFF and message fields default to ON (backward compatible)', () => {
    const settings = normalizeStatusAlertSettings(undefined);
    assert.deepEqual(settings.events, { newOrder: false, statusChange: true });
    assert.deepEqual(settings.messageFields, {
      items: true,
      totals: true,
      address: true,
      payment: true,
      orderLink: true,
    });

    const enabledSettings = normalizeStatusAlertSettings({
      enabled: true,
      events: { newOrder: true },
      messageFields: { totals: false },
    });
    assert.equal(enabledSettings.events.newOrder, true);
    assert.equal(enabledSettings.events.statusChange, true);
    assert.equal(enabledSettings.messageFields.totals, false);
    assert.equal(enabledSettings.messageFields.items, true);

    assert.equal(validateStatusAlertSettings({ events: { newOrder: true } }).isValid, true);
    assert.equal(validateStatusAlertSettings({ events: { unknownEvent: true } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ events: { newOrder: 'yes' } }).isValid, false);
    assert.equal(validateStatusAlertSettings({ messageFields: { items: false } }).isValid, true);
    assert.equal(validateStatusAlertSettings({ messageFields: { hacker: true } }).isValid, false);
  });

  await t.test('buildNewOrderMessages renders order details, respects field toggles, and uses latin digits', () => {
    const order = {
      id: 'ord-300',
      orderNumber: 'ORD-300',
      customerName: 'أحمد محمد',
      customerPhone: '01001234567',
      total: 1250,
      currency: 'EGP',
      paymentMethod: 'CASH',
      governorate: 'القاهرة',
      city: 'مدينة نصر',
      shippingAddress: '12 شارع الجلاء',
      orderItems: [
        { productName: 'تيشيرت أحمر', quantity: 2, price: 350, total: 700, size: 'L' },
      ],
    };

    const full = buildNewOrderMessages({
      order,
      orderNumber: 'ORD-300',
      fields: { items: true, totals: true, address: true, payment: true, orderLink: true },
      orderUrl: 'https://maxp.online/orders/ORD-300',
    });
    assert.match(full.whatsappContent, /طلب جديد #ORD-300/);
    assert.match(full.whatsappContent, /أحمد محمد/);
    assert.match(full.whatsappContent, /1,250 ج\.م/);
    assert.match(full.whatsappContent, /عند الاستلام/);
    assert.match(full.whatsappContent, /تيشيرت أحمر \(L\) ×2/);
    assert.match(full.whatsappContent, /القاهرة/);
    assert.match(full.whatsappContent, /https:\/\/maxp\.online\/orders\/ORD-300/);

    const minimal = buildNewOrderMessages({
      order,
      orderNumber: 'ORD-300',
      fields: { items: false, totals: false, address: false, payment: false, orderLink: false },
      orderUrl: 'https://maxp.online/orders/ORD-300',
    });
    assert.doesNotMatch(minimal.whatsappContent, /تيشيرت أحمر/);
    assert.doesNotMatch(minimal.whatsappContent, /1,250/);
    assert.doesNotMatch(minimal.whatsappContent, /القاهرة/);
    assert.doesNotMatch(minimal.whatsappContent, /https:\/\/maxp/);
  });

  await t.test('alertNewOrder stays silent until the new-order event is enabled, then dedups and logs delivery', async () => {
    const logs = [];
    const notifications = [];
    const sentMessages = [];

    const stubPrisma = {
      userCompany: { findMany: async () => [] },
      user: { findMany: async () => [] },
      hRSettings: { findUnique: async () => null },
      company: { findUnique: async () => ({ phone: null, name: 'Test Co' }) },
      whatsAppNotificationLog: {
        create: async ({ data }) => {
          logs.push(data);
          return data;
        },
      },
    };

    const order = {
      id: 'ord-400',
      orderNumber: 'ORD-400',
      customerName: 'سارة',
      customerPhone: '201001112223',
      total: 480,
      currency: 'EGP',
      paymentMethod: 'CASH',
      orderItems: [{ productName: 'حقيبة', quantity: 1, price: 480, total: 480 }],
    };

    const offSettings = normalizeStatusAlertSettings({ enabled: true, events: { newOrder: false } });
    const offRes = await alertNewOrder({
      companyId: 'comp-new-1',
      order,
      settings: offSettings,
      prisma: stubPrisma,
      notificationSvc: { createNotification: async (payload) => (notifications.push(payload), { id: 'n1' }) },
      whatsappService: { sendNotification: async (payload) => (sentMessages.push(payload), { success: true }) },
    });
    assert.equal(offRes.skipped, true);
    assert.equal(offRes.reason, 'event_disabled');
    assert.equal(notifications.length, 0);
    assert.equal(sentMessages.length, 0);
    assert.equal(logs.length, 0);

    const onSettings = normalizeStatusAlertSettings({
      enabled: true,
      events: { newOrder: true },
      channels: { inApp: true, whatsapp: true, telegram: false },
      recipients: { roles: [], phones: ['201001112223'] },
    });

    const sentRes = await alertNewOrder({
      companyId: 'comp-new-1',
      order,
      orderId: 'ord-400',
      source: 'storefront',
      settings: onSettings,
      prisma: stubPrisma,
      notificationSvc: { createNotification: async (payload) => (notifications.push(payload), { id: 'n1' }) },
      whatsappService: { sendNotification: async (payload) => (sentMessages.push(payload), { success: true }) },
      now: 1_700_000_100_000,
    });

    assert.equal(sentRes.skipped, false);
    assert.equal(sentRes.inApp, true);
    assert.equal(sentRes.whatsapp.success, true);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0].type, 'order_status_alert');
    assert.equal(notifications[0].metadata.eventType, 'NEW_ORDER');
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].recipientType, 'ADMIN');
    assert.equal(logs.length, 1);
    assert.equal(logs[0].recipientType, 'ADMIN');
    assert.equal(logs[0].eventType, 'ORDER_CREATED');
    assert.equal(logs[0].status, 'SENT');

    // Same order again -> deduplicated (24h guard)
    const dupRes = await alertNewOrder({
      companyId: 'comp-new-1',
      order,
      settings: onSettings,
      prisma: stubPrisma,
      notificationSvc: { createNotification: async (payload) => (notifications.push(payload), { id: 'n1' }) },
      whatsappService: { sendNotification: async (payload) => (sentMessages.push(payload), { success: true }) },
      now: 1_700_000_200_000,
    });
    assert.equal(dupRes.skipped, true);
    assert.equal(dupRes.reason, 'deduplicated');
    assert.equal(sentMessages.length, 1);

    // Manual send bypasses the event toggle and logs the attempt
    const manualSettings = normalizeStatusAlertSettings({
      enabled: true,
      events: { newOrder: false },
      channels: { inApp: false, whatsapp: true },
      recipients: { roles: [], phones: ['201001112223'] },
    });
    const manualRes = await sendOrderAlertNow({
      companyId: 'comp-new-2',
      order,
      settings: manualSettings,
      prisma: stubPrisma,
      channels: { whatsapp: true, telegram: false, inApp: false },
      whatsappService: { sendNotification: async (payload) => (sentMessages.push(payload), { success: true }) },
    });
    assert.equal(manualRes.skipped, false);
    assert.equal(manualRes.whatsapp.success, true);
    assert.equal(logs.length, 2);
  });
});
