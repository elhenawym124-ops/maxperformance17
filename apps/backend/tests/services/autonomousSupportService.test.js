const assert = require('node:assert/strict');
const autonomousSupportService = require('../../services/shipping/autonomousSupportService');
const ticketThreadService = require('../../services/shipping/ticketThreadService');

async function runTests() {
  // 1. Disabled automation skips without invoking AI
  {
    let chatCalled = false;
    const res = await autonomousSupportService.runCompanyCycle(
      'comp_1',
      {},
      {
        ticketThreadService: {
          getSettings: async () => ({ enabled: false, autoReturns: true, autoReply: true }),
        },
        chatWithAgent: async () => {
          chatCalled = true;
          return { success: true };
        },
      }
    );
    assert.equal(res.skipped, true);
    assert.equal(res.reason, 'AUTOMATION_DISABLED');
    assert.equal(chatCalled, false);
  }

  // 2. Active company with NO pending returns/tickets/conversations uses 0 LLM calls
  {
    let chatCalled = false;
    const mockPrisma = {
      returnRequest: { findMany: async () => [] },
      carrierTicket: { findMany: async () => [] },
      company: { findUnique: async () => null },
    };
    const res = await autonomousSupportService.runCompanyCycle(
      'comp_1',
      {},
      {
        prisma: mockPrisma,
        ticketThreadService: {
          getSettings: async () => ({
            enabled: true,
            autoReturns: true,
            autoReply: true,
            autoShipmentConversations: true,
          }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async () => {
          chatCalled = true;
          return { success: true };
        },
      }
    );
    assert.equal(res.skipped, true);
    assert.equal(res.reason, 'NO_PENDING_WORK');
    assert.equal(chatCalled, false);
  }

  // 3. Micro-tasks execute one item per call, avoid financial tickets, and verify DB writes
  {
    const ledgerByKey = new Map();
    const notifications = [];
    const chatCalls = [];
    let retReviewedInDb = false;

    const mockPrisma = {
      returnRequest: {
        findMany: async () => [
          {
            id: 'ret_1',
            trackingNumber: '3944',
            adminNotes: 'auto created',
            order: { orderNumber: 'ORD-230530-776', turboTrackingNumber: '3944' },
          },
        ],
        findUnique: async () => ({
          isReviewed: retReviewedInDb,
          adminNotes: retReviewedInDb ? 'تم الحفظ [بواسطة: ياسمين]' : 'auto created',
        }),
      },
      carrierTicket: {
        findMany: async () => [
          { id: 't_ok', externalId: '3199001', code: '3941', subject: 'تأكيد موعد', unreadCount: 1 },
          { id: 't_fin', externalId: '3199002', code: '3942', subject: 'تعويض مالي', unreadCount: 1 },
        ],
      },
      carrierTicketMessage: {
        findFirst: async ({ where }) =>
          where.ticketId === 't_ok'
            ? { id: 'm1', externalId: 'ext1', direction: 'INBOUND', body: 'برجاء تأكيد موعد التسليم' }
            : { id: 'm2', externalId: 'ext2', direction: 'INBOUND', body: 'طلب خصم تعويض مالي 100 جنيه' },
      },
      company: {
        findUnique: async () => ({ turboApiKey: 'key', turboMainClientCode: '123', turboEnabled: true }),
      },
      aiRuntimeLedger: {
        findFirst: async () => null,
        findUnique: async ({ where }) => ledgerByKey.get(where.idempotencyKey) || null,
        create: async ({ data }) => {
          ledgerByKey.set(data.idempotencyKey, { id: `l_${ledgerByKey.size + 1}`, ...data });
          return data;
        },
        update: async ({ where, data }) => {
          for (const v of ledgerByKey.values()) {
            if (v.id === where.id) Object.assign(v, data);
          }
        },
        updateMany: async ({ where, data }) => {
          const row = ledgerByKey.get(where.idempotencyKey);
          if (row) Object.assign(row, data);
        },
      },
      aiNotification: {
        create: async ({ data }) => {
          notifications.push(data);
          return data;
        },
      },
    };

    class MockTurboService {
      async getConversations() {
        return {
          success: true,
          conversations: [
            {
              code: '39499999',
              un_read_messages_count: 1,
              last_message: { id: 'lm1', message: 'العميل لا يرد' },
            },
          ],
        };
      }
    }

    const res = await autonomousSupportService.runCompanyCycle(
      'comp_1',
      {},
      {
        prisma: mockPrisma,
        TurboService: MockTurboService,
        ticketThreadService: {
          getSettings: async () => ({
            enabled: true,
            autoReturns: true,
            autoReply: true,
            autoShipmentConversations: true,
            autoReplyIntents: ['ADDRESS', 'APPOINTMENT', 'POSTPONE_CONFIRM'],
          }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async (args) => {
          chatCalls.push(args);
          if (args.message.includes('ORD-230530-776')) {
            retReviewedInDb = true;
          }
          return { success: true, reply: 'تمت المعالجة' };
        },
      }
    );

    assert.equal(res.skipped, false);
    assert.deepEqual(res.processed, { returns: 1, shipmentConversations: 1, tickets: 1 });
    assert.equal(chatCalls.length, 3, 'Each pending item runs in its own focused micro-task');
    assert.ok(chatCalls.every((c) => c.channel === 'dashboard' && c.memoryContext?.chatMode === 'manager'));
    assert.ok(!chatCalls.some((c) => c.message.includes('3199002')), 'Financial ticket must never auto-execute');
    assert.equal(ledgerByKey.size, 3);
    assert.ok([...ledgerByKey.values()].every((r) => r.status === 'COMPLETED'));
    assert.equal(notifications.length, 1);
  }

  // 4. Unpersisted return write does NOT mark ledger COMPLETED (marks FAILED for retry)
  {
    const ledgerByKey = new Map();
    const mockPrisma = {
      returnRequest: {
        findMany: async () => [
          { id: 'ret_unwritten', adminNotes: 'old', order: { orderNumber: 'ORD-UNWRITTEN' } },
        ],
        findUnique: async () => ({ isReviewed: false, adminNotes: 'old' }),
      },
      carrierTicket: { findMany: async () => [] },
      company: { findUnique: async () => null },
      aiRuntimeLedger: {
        findFirst: async () => null,
        findUnique: async () => null,
        create: async ({ data }) => {
          ledgerByKey.set(data.idempotencyKey, { id: 'l1', ...data });
          return data;
        },
        updateMany: async ({ where, data }) => {
          const row = ledgerByKey.get(where.idempotencyKey);
          if (row) Object.assign(row, data);
        },
      },
    };

    const res = await autonomousSupportService.runCompanyCycle(
      'comp_2',
      {},
      {
        prisma: mockPrisma,
        ticketThreadService: {
          getSettings: async () => ({ enabled: true, autoReturns: true, autoReply: false, autoShipmentConversations: false }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async () => ({ success: true, reply: 'فحصت فقط ولم أحفظ' }),
      }
    );

    assert.equal(res.processed.returns, 0);
    const ledgerRow = ledgerByKey.get('autosupport:v2:ret:comp_2:ret_unwritten');
    assert.equal(ledgerRow.status, 'FAILED');
  }

  // 5. scheduleCompanyCycle debounces duplicate triggers
  {
    let calls = 0;
    const first = autonomousSupportService.scheduleCompanyCycle(
      'comp_sched',
      { delayMs: 25 },
      { ticketThreadService: { getSettings: async () => { calls++; return { enabled: false }; } } }
    );
    const second = autonomousSupportService.scheduleCompanyCycle(
      'comp_sched',
      { delayMs: 25 },
      { ticketThreadService: { getSettings: async () => { calls++; return { enabled: false }; } } }
    );
    assert.equal(first, true);
    assert.equal(second, false);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(calls, 1);
  }

  console.log('ALL autonomousSupportService TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
