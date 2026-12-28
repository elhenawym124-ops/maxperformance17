const assert = require('node:assert/strict');
const autonomousSupportService = require('../../services/shipping/autonomousSupportService');
const ticketThreadService = require('../../services/shipping/ticketThreadService');

// Shape of ai-service /admin/agents/chat tool_calls entries for write tools.
function executedTool(tool, success) {
  return {
    tool,
    status: 'success',
    result: { status: 'EXECUTED', action: tool.toUpperCase(), result: { success } },
  };
}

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
          const sentTool = args.message.includes('39499999') ? 'shipment_conversation_send' : 'shipping_ticket_reply';
          return {
            status: 'ok',
            reply: 'تمت المعالجة',
            tool_calls: [executedTool(sentTool, true)],
          };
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

  // 4b. toolCallSucceeded reads the inner backend result, not the pipeline status
  {
    const { toolCallSucceeded } = autonomousSupportService;
    assert.equal(toolCallSucceeded({ tool_calls: [executedTool('shipping_ticket_reply', true)] }, 'shipping_ticket_reply'), true);
    assert.equal(toolCallSucceeded({ tool_calls: [executedTool('shipping_ticket_reply', false)] }, 'shipping_ticket_reply'), false);
    assert.equal(toolCallSucceeded({ tool_calls: [executedTool('shipping_ticket_get', true)] }, 'shipping_ticket_reply'), false);
    assert.equal(toolCallSucceeded({ status: 'ok', reply: 'تم الرد' }, 'shipping_ticket_reply'), false);
    assert.equal(
      toolCallSucceeded({ tool_calls: [{ tool: 'shipping_ticket_reply', status: 'awaiting_approval' }] }, 'shipping_ticket_reply'),
      false
    );
  }

  // 4c. Reply not actually sent => FAILED, retried on later cycles up to 3 attempts, no "done" notification
  {
    const ledgerByKey = new Map();
    const notifications = [];
    let chatCount = 0;
    const mockPrisma = {
      returnRequest: { findMany: async () => [] },
      carrierTicket: {
        findMany: async () => [{ id: 't_1', externalId: '3199001', code: '3941', unreadCount: 1 }],
      },
      carrierTicketMessage: {
        findFirst: async () => ({ id: 'm1', externalId: 'ext1', direction: 'INBOUND', body: 'برجاء تأكيد موعد التسليم' }),
      },
      company: { findUnique: async () => null },
      aiRuntimeLedger: {
        findFirst: async () => null,
        findUnique: async ({ where }) => ledgerByKey.get(where.idempotencyKey) || null,
        create: async ({ data }) => {
          ledgerByKey.set(data.idempotencyKey, { id: 'l1', ...data });
          return data;
        },
        update: async ({ where, data }) => {
          for (const v of ledgerByKey.values()) if (v.id === where.id) Object.assign(v, data);
        },
        updateMany: async ({ where, data }) => {
          const row = ledgerByKey.get(where.idempotencyKey);
          if (row) Object.assign(row, data);
        },
      },
      aiNotification: { create: async ({ data }) => notifications.push(data) },
    };
    const deps = {
      prisma: mockPrisma,
      ticketThreadService: {
        getSettings: async () => ({
          enabled: true,
          autoReturns: false,
          autoReply: true,
          autoShipmentConversations: false,
          autoReplyIntents: ['ADDRESS', 'APPOINTMENT', 'POSTPONE_CONFIRM'],
        }),
        applyReplyPolicy: ticketThreadService.applyReplyPolicy,
      },
      listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
      // Agent talks about replying but the send itself failed at Turbo.
      chatWithAgent: async () => {
        chatCount++;
        return { status: 'ok', reply: 'تم الرد على التذكرة', tool_calls: [executedTool('shipping_ticket_reply', false)] };
      },
    };

    const key = 'autosupport:v2:ticket:comp_3:t_1:ext1';
    for (let cycle = 1; cycle <= 4; cycle++) {
      const res = await autonomousSupportService.runCompanyCycle('comp_3', {}, deps);
      if (cycle <= 3) assert.equal(res.processed.tickets, 0);
      else assert.equal(res.reason, 'NO_PENDING_WORK', 'Stops retrying after 3 attempts');
      assert.equal(ledgerByKey.get(key).status, 'FAILED');
    }
    assert.equal(chatCount, 3);
    assert.equal(JSON.parse(ledgerByKey.get(key).metadata).attempts, 3);
    assert.equal(notifications.length, 0);
  }

  // 4d. An ai-service error turn is never counted as done (default verify)
  {
    const ledgerByKey = new Map();
    const mockPrisma = {
      returnRequest: { findMany: async () => [] },
      carrierTicket: {
        findMany: async () => [{ id: 't_2', externalId: '3199003', code: '3943', unreadCount: 1 }],
      },
      carrierTicketMessage: {
        findFirst: async () => ({ id: 'm3', externalId: 'ext3', direction: 'INBOUND', body: 'برجاء تأكيد العنوان' }),
      },
      company: { findUnique: async () => null },
      aiRuntimeLedger: {
        findFirst: async () => null,
        findUnique: async ({ where }) => ledgerByKey.get(where.idempotencyKey) || null,
        create: async ({ data }) => ledgerByKey.set(data.idempotencyKey, { id: 'l2', ...data }),
        updateMany: async ({ where, data }) => Object.assign(ledgerByKey.get(where.idempotencyKey), data),
      },
    };
    const res = await autonomousSupportService.runCompanyCycle('comp_4', {}, {
      prisma: mockPrisma,
      ticketThreadService: {
        getSettings: async () => ({ enabled: true, autoReply: true, autoReplyIntents: ['ADDRESS'] }),
        applyReplyPolicy: ticketThreadService.applyReplyPolicy,
      },
      listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
      chatWithAgent: async () => ({ status: 'error', error: 'LLM timeout', tool_calls: [] }),
    });
    assert.equal(res.processed.tickets, 0);
    assert.equal(ledgerByKey.get('autosupport:v2:ticket:comp_4:t_2:ext3').status, 'FAILED');
  }

  // 4e. Many tickets: all answered in one cycle, at most 3 at a time, before returns.
  //     A ticket at its daily cap is left alone.
  {
    const tickets = Array.from({ length: 9 }, (_, i) => ({ id: `t_${i}`, externalId: `32000${i}`, status: 'OPEN' }));
    const order = [];
    let running = 0;
    let peak = 0;
    const res = await autonomousSupportService.runCompanyCycle(
      'comp_5',
      { force: true },
      {
        prisma: {
          returnRequest: {
            findMany: async () => [{ id: 'ret_1', orderNumber: '1', status: 'PENDING', order: { orderNumber: '1' } }],
            findUnique: async () => ({ isReviewed: true }),
          },
          carrierTicket: { findMany: async () => tickets },
          carrierTicketMessage: {
            findFirst: async ({ where }) => ({
              id: `m_${where.ticketId}`,
              externalId: `ext_${where.ticketId}`,
              direction: 'INBOUND',
              body: 'برجاء المتابعة',
            }),
          },
          company: { findUnique: async () => null },
          aiRuntimeLedger: {
            findUnique: async () => null,
            count: async ({ where }) => (where.idempotencyKey.startsWith.endsWith(':t_8:') ? 8 : 0),
            create: async ({ data }) => ({ id: data.idempotencyKey, ...data }),
            update: async () => ({}),
          },
          aiNotification: { create: async () => ({}) },
        },
        ticketThreadService: {
          getSettings: async () => ({ enabled: true, autoReply: true, autoReturns: true, autoReplyIntents: [] }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async (payload) => {
          peak = Math.max(peak, ++running);
          order.push(/لتذكرة شحن/.test(JSON.stringify(payload)) ? 'ticket' : 'return');
          await new Promise((r) => setTimeout(r, 5));
          running--;
          return { success: true, tool_calls: [executedTool('shipping_ticket_reply', true)] };
        },
      }
    );
    assert.equal(res.processed.tickets, 8);
    assert.equal(peak, 3);
    assert.deepEqual(order.slice(0, 8), Array(8).fill('ticket'));
    assert.deepEqual(order.slice(8), ['return']);
  }

  // 4f. Turbo echoes the ticket number as `code`: it must never reach Yasmin as a shipment code
  {
    const { buildTicketMicroPrompt } = autonomousSupportService;
    assert.match(buildTicketMicroPrompt({ externalId: '3199558', code: 'HZ6003228' }), /\(شحنة HZ6003228\)/);
    for (const code of ['3199577', null]) {
      const prompt = buildTicketMicroPrompt({ externalId: '3199577', code });
      assert.doesNotMatch(prompt, /شحنة 3199577/);
      assert.match(prompt, /رقم التذكرة مش كود شحنة/);
    }
  }

  // 4g. A reply cut off by a restart is retried; one still being written is left alone
  for (const [ageMinutes, expectedReplies] of [[20, 1], [2, 0]]) {
    const row = { id: 'l1', status: 'RUNNING', lockedAt: new Date(Date.now() - ageMinutes * 60 * 1000), metadata: '{"attempts":1}' };
    const res = await autonomousSupportService.runCompanyCycle(
      'comp_6',
      { force: true, autoReturns: false },
      {
        prisma: {
          carrierTicket: { findMany: async () => [{ id: 't_9', externalId: '3199009', status: 'OPEN' }] },
          carrierTicketMessage: { findFirst: async () => ({ id: 'm9', externalId: 'ext9', direction: 'INBOUND', body: 'برجاء المتابعة' }) },
          company: { findUnique: async () => null },
          aiRuntimeLedger: {
            findUnique: async () => row,
            count: async () => 1,
            create: async () => { throw Object.assign(new Error('dup'), { code: 'P2002' }); },
            update: async ({ data }) => Object.assign(row, data),
            updateMany: async ({ data }) => Object.assign(row, data),
          },
          aiNotification: { create: async () => ({}) },
        },
        ticketThreadService: {
          getSettings: async () => ({ enabled: true, autoReply: true, autoReplyIntents: [] }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async () => ({ success: true, tool_calls: [executedTool('shipping_ticket_reply', true)] }),
      }
    );
    assert.equal(res.processed?.tickets || 0, expectedReplies);
  }

  // 4h. Live tickets 3199558/3200641/3200710: Mega shipments opened at Turbo by mistake
  for (const [carriers, isOther] of [[['MEGA'], true], [['MEGA', 'TURBO'], false], [['TURBO'], false], [['MANUAL'], false], [[], false], [['MEGA+T'], false]]) {
    let asked = null;
    const prompts = [];
    const alerts = [];
    await autonomousSupportService.runCompanyCycle(
      'comp_7',
      { force: true, autoReturns: false },
      {
        prisma: {
          carrierTicket: {
            findMany: async () => [{
              id: 't_m', providerKey: 'TURBO', externalId: '3199558', code: '3199558', status: 'OPEN',
              subject: 'الشحنة HZ6003228 (أوردر ORD-942383-457) رجعت مرتجع',
            }],
          },
          carrierTicketMessage: { findFirst: async () => ({ id: 'mm', externalId: 'extm', direction: 'INBOUND', body: 'الكود غير صحيح' }) },
          shipment: { findMany: async ({ where }) => { asked = where; return carriers.map((c) => ({ carrierType: c.split('+')[0], order: { turboTrackingNumber: c.includes('+T') ? '39412484' : null } })); } },
          company: { findUnique: async () => null },
          aiRuntimeLedger: { findUnique: async () => null, count: async () => 0, create: async ({ data }) => data, updateMany: async () => ({}) },
          aiNotification: { create: async ({ data }) => alerts.push(data) },
        },
        ticketThreadService: {
          getSettings: async () => ({ enabled: true, autoReply: true, autoReplyIntents: [] }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async ({ message }) => {
          prompts.push(message);
          return { success: true, tool_calls: [executedTool('shipping_ticket_reply', true)] };
        },
      }
    );
    assert.equal(asked.companyId, 'comp_7');
    assert.deepEqual(asked.OR[0].trackingNumber.in, ['HZ6003228', 'ORD-942383-457']);
    assert.equal(prompts.length, 1);
    assert.equal(/الشحنة مع شركة MEGA/.test(prompts[0]), isOther);
    // Either way the merchant hears about it: wrong carrier, or the carrier wants a code we lack.
    const urgent = alerts.filter((alert) => alert.severity === 'high');
    assert.equal(urgent.length, 1);
    assert.match(urgent[0].message, isOther ? /MEGA/ : /طالبة كود الشحنة/);
  }

  // 4i. Live tickets 3199490/3199577: once the store asks to close, Yasmin must not ask to keep it open
  const store = (body) => ({ body, authorName: 'المتجر' });
  const yasmin = (body) => ({ body, authorName: 'ياسمين (AI)' });
  const closeAsk = 'نعتذر، الشحنة دي مش معاكم والتذكرة اتفتحت بالغلط. برجاء غلق التذكرة.';
  const keepOpen = 'برجاء الاستمرار في التذكرة وعدم غلقها';
  for (const [newestFirst, isClose] of [
    [[store(closeAsk), yasmin(keepOpen)], true],
    [[yasmin('تمام، شكرًا لحضرتك'), store(closeAsk)], true],
    [[yasmin('نرجو من حضراتكم إغلاق التذكرة'), store('العميلة عايزة الشحنة السبت')], true],
    [[store('لسه محتاجين المتابعة'), store(closeAsk)], false],
    [[yasmin(keepOpen), store('العميلة عايزة الشحنة السبت')], false],
    [[store('برجاء عدم غلق التذكرة')], false],
    [[store('برجاء توضيح سبب غلق التذكرة')], false],
    [[], false],
  ]) {
    let asked = null;
    const prompts = [];
    const alerts = [];
    await autonomousSupportService.runCompanyCycle(
      'comp_8',
      { force: true, autoReturns: false },
      {
        prisma: {
          carrierTicket: { findMany: async () => [{ id: 't_c', providerKey: 'TURBO', externalId: '3199577', code: '3199577', status: 'OPEN' }] },
          carrierTicketMessage: {
            findFirst: async () => ({ id: 'mc', externalId: 'extc', direction: 'INBOUND', body: 'هنقفل التذكرة. برجاء ارسال كود الشحنة' }),
            findMany: async ({ where }) => { asked = where; return newestFirst; },
          },
          company: { findUnique: async () => null },
          aiRuntimeLedger: { findUnique: async () => null, count: async () => 0, create: async ({ data }) => data, updateMany: async () => ({}) },
          aiNotification: { create: async ({ data }) => alerts.push(data) },
        },
        ticketThreadService: {
          getSettings: async () => ({ enabled: true, autoReply: true, autoReplyIntents: [] }),
          applyReplyPolicy: ticketThreadService.applyReplyPolicy,
        },
        listAgents: async () => [{ id: 'agent_y', name: 'ياسمين', role: 'CUSTOMER_SUPPORT', status: 'ACTIVE' }],
        chatWithAgent: async ({ message }) => {
          prompts.push(message);
          return { success: true, tool_calls: [executedTool('shipping_ticket_reply', true)] };
        },
      }
    );
    const label = JSON.stringify(newestFirst);
    assert.deepEqual(asked, { ticketId: 't_c', direction: 'OUTBOUND' });
    assert.equal(prompts.length, 1, label);
    assert.equal(/المتجر طلب من شركة الشحن غلق التذكرة/.test(prompts[0]), isClose, label);
    assert.equal(/يفضّلها مفتوحة/.test(prompts[0]), !isClose, label);
    // The store already decided: do not nag it for a shipment code.
    assert.equal(alerts.filter((alert) => alert.severity === 'high').length, isClose ? 0 : 1, label);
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

  // 6. resolveSupportAgentFromList prefers whatsapp-support-agent over unrelated SUPPORT agents
  {
    const { resolveSupportAgentFromList, buildReturnMicroPrompt } = autonomousSupportService;
    const picked = resolveSupportAgentFromList([
      { id: 'agent_hr', name: 'حازم HR', role: 'SUPPORT', status: 'ACTIVE', template_slug: 'support-agent' },
      { id: 'agent_y', name: 'ياسمين — مسؤولة الدعم الفني', role: 'SUPPORT', status: 'ACTIVE', template_slug: 'whatsapp-support-agent' },
    ]);
    assert.equal(picked?.id, 'agent_y');

    // Explicit preferredId still wins
    const explicit = resolveSupportAgentFromList(
      [
        { id: 'agent_hr', name: 'حازم HR', role: 'SUPPORT', status: 'ACTIVE', template_slug: 'support-agent' },
        { id: 'agent_y', name: 'ياسمين', role: 'SUPPORT', status: 'ACTIVE', template_slug: 'whatsapp-support-agent' },
      ],
      'agent_hr'
    );
    assert.equal(explicit?.id, 'agent_hr');

    // Multi-carrier return prompt stays carrier-agnostic and carries providerKey when known
    const prompt = buildReturnMicroPrompt({ orderNumber: 'ORD-77', trackingNumber: 'BST-998', providerKey: 'BOSTA' });
    assert.match(prompt, /شركة الشحن: BOSTA/);
    assert.doesNotMatch(prompt, /تيربو/);

    // The return type is who paid the shipping; it is never derived from who is at fault
    assert.match(prompt, /suggestedReturnType\.id/);
    assert.match(prompt, /responsible_party "CUSTOMER" ونوع المرتجع SENDER_PAYS/);
    assert.doesNotMatch(prompt, /مرري[^\n]*shipping_return_cost/);
  }

  // 6b. The review queue: failed and cut-off returns come back, finished ones wait for the
  //     cooldown, and ones waiting for the owner never hide the older ones
  {
    const hoursAgo = (h) => new Date(Date.now() - h * 60 * 60 * 1000);
    const waiting = Array.from({ length: 12 }, (_, i) => [`ret_wait_${i}`, { status: 'COMPLETED', updatedAt: hoursAgo(1) }]);
    const cases = [
      ...waiting,
      ['ret_running', { status: 'RUNNING', lockedAt: new Date(), updatedAt: new Date() }],
      ['ret_gave_up', { status: 'FAILED', updatedAt: hoursAgo(1), metadata: JSON.stringify({ attempts: 3 }) }],
      ['ret_cut_off', { status: 'RUNNING', lockedAt: hoursAgo(1), updatedAt: hoursAgo(1) }],
      ['ret_failed_once', { status: 'FAILED', updatedAt: hoursAgo(1), metadata: JSON.stringify({ attempts: 1 }) }],
      ['ret_gave_up_yesterday', { status: 'FAILED', updatedAt: hoursAgo(13), metadata: JSON.stringify({ attempts: 3 }) }],
      ['ret_old_new', null],
    ];
    const ledger = new Map(cases.map(([id, row]) => [`autosupport:v2:ret:comp_q:${id}`, row]));
    const work = await autonomousSupportService.collectPendingWork(
      'comp_q',
      { enabled: true, autoReturns: true },
      {
        prisma: {
          returnRequest: { findMany: async ({ take }) => cases.slice(0, take).map(([id]) => ({ id, order: { orderNumber: id } })) },
          aiRuntimeLedger: { findUnique: async ({ where }) => ledger.get(where.idempotencyKey) },
        },
        ticketThreadService,
      }
    );
    assert.deepEqual(work.returns.map((r) => r.id), ['ret_cut_off', 'ret_failed_once', 'ret_gave_up_yesterday']);
  }

  // 7. collectPendingWork skips unsupported carrier tickets (e.g. BOSTA/MEGA/MANUAL)
  {
    const mockPrisma = {
      carrierTicket: {
        findMany: async () => [
          { id: 't_bosta', providerKey: 'BOSTA', externalId: 'B1', code: 'BST-1', status: 'OPEN', unreadCount: 1 },
          { id: 't_mega', providerKey: 'MEGA', externalId: 'M1', code: 'MG-1', status: 'OPEN', unreadCount: 1 },
          { id: 't_turbo', providerKey: 'TURBO', externalId: 'T1', code: '3941', status: 'OPEN', unreadCount: 1 },
        ],
      },
      carrierTicketMessage: {
        findFirst: async () => ({ id: 'msg1', externalId: 'e1', direction: 'INBOUND', body: 'برجاء تأكيد العنوان' }),
      },
      aiRuntimeLedger: {
        findUnique: async () => null,
        count: async () => 0,
      },
    };
    const work = await autonomousSupportService.collectPendingWork(
      'comp_multi',
      { enabled: true, autoReply: true, autoReturns: false, autoShipmentConversations: false, autoReplyIntents: ['ADDRESS'] },
      { prisma: mockPrisma, ticketThreadService }
    );
    assert.deepEqual(
      work.tickets.map((t) => t.id),
      ['t_turbo']
    );
  }

  console.log('ALL autonomousSupportService TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
