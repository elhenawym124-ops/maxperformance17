'use strict';

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../../..');

function testPhoneSuffixes() {
  const { buildPhoneSuffixes, normalizeDigits } = require(
    path.join(ROOT, 'apps/backend/services/customerChatHistoryService')
  );
  assert.strictEqual(normalizeDigits('+20 122-350-6237'), '201223506237');
  const suffixes = buildPhoneSuffixes('01223506237');
  assert(suffixes.includes('01223506237'));
  assert(suffixes.includes('201223506237'));
  assert(suffixes.includes('223506237'));
  console.log('  ✅ phone normalization and Egyptian prefix suffixes verified');
}

async function testCustomerChatHistoryAggregation() {
  const sharedDbPath = require.resolve(path.join(ROOT, 'apps/backend/services/sharedDatabase'));
  const originalExports = require.cache[sharedDbPath]?.exports;

  const mockPrisma = {
    order: {
      findFirst: async ({ where }) => {
        assert.strictEqual(where.companyId, 'comp_swan');
        return {
          id: 'ord_1',
          orderNumber: 'ORD-417662-747',
          status: 'RETURNED',
          total: 525,
          shipping: 60,
          customerId: 'cust_1',
          customerName: 'ماهي حسن',
          customerPhone: '01223506237',
          turboTrackingNumber: '39440526',
          turboShipmentStatus: 'returned_to_company',
          turboCaptainName: 'محمود',
          turboReturnReason: 'رفض الاستلام',
          turboDelayReason: null,
          createdAt: new Date('2026-12-18T10:00:00Z'),
        };
      },
    },
    customer: {
      findFirst: async ({ where }) => {
        assert.strictEqual(where.companyId, 'comp_swan');
        return {
          id: 'cust_1',
          firstName: 'ماهي',
          lastName: 'حسن',
          phone: '01223506237',
          email: null,
        };
      },
    },
    whatsAppMessage: {
      findMany: async ({ where }) => {
        assert.strictEqual(where.whatsAppSession.companyId, 'comp_swan');
        return [
          {
            id: 'wa_1',
            remoteJid: '201223506237@s.whatsapp.net',
            fromMe: false,
            messageType: 'TEXT',
            content: 'المندوب مجاش ليا ودفعت الشحن كمان',
            mediaUrl: null,
            mediaType: null,
            status: 'DELIVERED',
            timestamp: new Date('2026-12-20T04:00:00Z'),
            isAIResponse: false,
          },
        ];
      },
    },
    conversation: {
      findMany: async ({ where }) => {
        assert.strictEqual(where.companyId, 'comp_swan');
        return [
          {
            id: 'conv_fb_1',
            channel: 'FACEBOOK',
            status: 'ACTIVE',
            subject: 'Messenger',
            lastMessageAt: new Date('2026-12-19T12:00:00Z'),
            messages: [
              {
                id: 'msg_fb_1',
                type: 'TEXT',
                content: 'الاوردر فين؟',
                attachments: null,
                isFromCustomer: true,
                channel: 'FACEBOOK',
                createdAt: new Date('2026-12-19T12:00:00Z'),
              },
            ],
          },
        ];
      },
    },
    whatsAppNotificationLog: {
      findMany: async ({ where }) => {
        assert.strictEqual(where.companyId, 'comp_swan');
        return [
          {
            id: 'notif_1',
            orderId: 'ord_1',
            eventType: 'ORDER_RETURNED',
            status: 'DELIVERED',
            recipientPhone: '201223506237',
            content: 'تم إرجاع طلبك',
            sentAt: new Date('2026-12-20T04:56:00Z'),
            deliveredAt: new Date('2026-12-20T04:56:05Z'),
            readAt: null,
            failureReason: null,
            createdAt: new Date('2026-12-20T04:56:00Z'),
          },
        ];
      },
    },
  };

  require.cache[sharedDbPath] = {
    id: sharedDbPath,
    filename: sharedDbPath,
    loaded: true,
    exports: { getSharedPrismaClient: () => mockPrisma },
  };
  delete require.cache[require.resolve(path.join(ROOT, 'apps/backend/services/customerChatHistoryService'))];

  try {
    const { getCustomerChatHistory } = require(
      path.join(ROOT, 'apps/backend/services/customerChatHistoryService')
    );
    const res = await getCustomerChatHistory({
      companyId: 'comp_swan',
      orderNumber: 'ORD-417662-747',
      channel: 'ALL',
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.found, true);
    assert.strictEqual(res.counts.whatsapp, 1);
    assert.strictEqual(res.counts.messenger, 1);
    assert.strictEqual(res.counts.notifications, 1);
    assert.strictEqual(res.timeline.length, 2);
    assert.strictEqual(res.timeline[0].channel, 'FACEBOOK');
    assert.strictEqual(res.timeline[1].channel, 'WHATSAPP');
    console.log('  ✅ customerChatHistoryService aggregates WhatsApp + Messenger + notifications');
  } finally {
    if (originalExports) {
      require.cache[sharedDbPath].exports = originalExports;
    } else {
      delete require.cache[sharedDbPath];
    }
  }
}

function testTurboTrackingExtraction() {
  const Module = require('module');
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'axios') return { post: async () => ({}), get: async () => ({}) };
    return origLoad.apply(this, arguments);
  };
  try {
    const TrackingService = require(path.join(ROOT, 'apps/backend/services/turbo/trackingService'));
    const svc = new TrackingService({
      getApiKey: async () => 'k',
      getHeaders: async () => ({}),
      getMainClientCode: async () => 1,
    });
    const extracted = svc._extractTrackingFields({
      code: '39440526',
      status: 'returned_to_company',
      status_code: 5,
      captain: 'محمود عميره',
      captain_number1: '01000000000',
      branch: 'القاهرة',
      received_amount: '75',
      return_reason: 'رفض دفع الشحن',
      logs: [{ status: 'out_for_delivery', note: 'محاولة 1' }],
    });
    assert.strictEqual(extracted.receivedAmount, 75);
    assert.strictEqual(extracted.captainName, 'محمود عميره');
    assert.strictEqual(extracted.returnReason, 'رفض دفع الشحن');
    assert.strictEqual(extracted.deliveryAttempts.length, 1);
    console.log('  ✅ Turbo TrackingService extracts receivedAmount, captain, and deliveryAttempts');
  } finally {
    Module._load = origLoad;
  }
}

function testTicketReplyPolicy() {
  const ticketThreadService = require(
    path.join(ROOT, 'apps/backend/services/shipping/ticketThreadService')
  );
  assert.strictEqual(
    ticketThreadService.applyReplyPolicy(
      {},
      { direction: 'INBOUND', body: 'العميل لا يرد وتم تأجيل التسليم' },
      { autoReply: true, autoReplyIntents: ['ADDRESS', 'APPOINTMENT', 'POSTPONE_CONFIRM'] }
    ),
    'AUTO_REPLY'
  );
  assert.strictEqual(
    ticketThreadService.applyReplyPolicy(
      {},
      { direction: 'INBOUND', body: 'مطلوب تعويض مالي أو استرداد المبلغ' },
      { autoReply: true, autoReplyIntents: ['ADDRESS', 'APPOINTMENT', 'POSTPONE_CONFIRM'] }
    ),
    'NEEDS_APPROVAL'
  );
  console.log('  ✅ TicketThreadService auto-reply policy preserves financial approval guard');
}

(async () => {
  console.log('🧪 Customer chat history, Turbo tracking & ticket policy tests\n');
  testPhoneSuffixes();
  await testCustomerChatHistoryAggregation();
  testTurboTrackingExtraction();
  testTicketReplyPolicy();
  console.log('\n🎉 ALL TESTS PASSED');
})().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
