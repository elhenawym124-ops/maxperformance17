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

  // 3. Active cycle claims pending return + ticket + unread shipment conv, avoids financial disputes, and calls chatWithAgent
  {
    const ledgerRows = [];
    const notifications = [];
    let capturedChatArgs = null;

    const mockPrisma = {
      returnRequest: {
        findMany: async () => [
          {
            id: 'ret_1',
            trackingNumber: '3944',
            order: { orderNumber: 'ORD-145743-802', turboTrackingNumber: '3944' },
          },
        ],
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
        findUnique: async () => null,
        create: async ({ data }) => {
          ledgerRows.push({ ...data });
          return data;
        },
        updateMany: async ({ data }) => {
          for (const row of ledgerRows) {
            row.status = data.status;
          }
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
          capturedChatArgs = args;
          return { success: true, reply: 'تمت معالجة المرتجع والمحادثات.' };
        },
      }
    );

    assert.equal(res.skipped, false);
    assert.deepEqual(res.processed, {
      returns: 1,
      shipmentConversations: 1,
      tickets: 1,
    });
    assert.equal(capturedChatArgs.agentId, 'agent_y');
    assert.equal(capturedChatArgs.channel, 'dashboard');
    assert.equal(capturedChatArgs.memoryContext?.chatMode, 'manager');
    assert.ok(capturedChatArgs.message.includes('ORD-145743-802'));
    assert.ok(capturedChatArgs.message.includes('39499999'));
    assert.ok(capturedChatArgs.message.includes('3199001'));
    assert.ok(!capturedChatArgs.message.includes('3199002'), 'Financial ticket must not be auto-dispatched');
    assert.equal(ledgerRows.length, 3);
    assert.ok(ledgerRows.every((r) => r.status === 'COMPLETED'));
    assert.equal(notifications.length, 1);
  }

  // 4. scheduleCompanyCycle debounces duplicate triggers and runs promptly after delayMs
  {
    let calls = 0;
    const first = autonomousSupportService.scheduleCompanyCycle(
      'comp_sched',
      { delayMs: 25 },
      {
        ticketThreadService: { getSettings: async () => { calls++; return { enabled: false }; } },
      }
    );
    const second = autonomousSupportService.scheduleCompanyCycle(
      'comp_sched',
      { delayMs: 25 },
      {
        ticketThreadService: { getSettings: async () => { calls++; return { enabled: false }; } },
      }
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
