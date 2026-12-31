const {
  filterEligibleAgents,
  buildDeterministicPlan,
  buildExecutionWaves,
  extractDraftsFromOutcome,
  extractMentionedAgentIds,
  splitTeamAttachments,
  subscribeToTeamRun,
  runTeamOrchestration,
  stopTeamRun,
} = require('../../services/teamRoomOrchestratorService');

function makeSseResponse(frames) {
  const encoded = frames.map((f) => new TextEncoder().encode(`event: ${f.type}\ndata: ${JSON.stringify(f)}\n\n`));
  let idx = 0;
  return {
    ok: true,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/event-stream' : null) },
    body: {
      getReader: () => ({
        read: async () => {
          if (idx >= encoded.length) return { done: true, value: undefined };
          const value = encoded[idx++];
          return { done: false, value };
        },
        releaseLock: () => {},
      }),
    },
  };
}

function makeMemoryStore() {
  const rooms = new Map();
  const runs = new Map();
  return {
    rooms,
    runs,
    createRoom: jest.fn(async ({ companyId, userId, title, selectedAgentIds }) => {
      const room = { id: `room_${rooms.size + 1}`, companyId, userId, title, selectedAgentIds, runs: [] };
      rooms.set(room.id, room);
      return room;
    }),
    getRoom: jest.fn(async (companyId, roomId) => {
      const room = rooms.get(roomId);
      if (!room || room.companyId !== companyId) return null;
      return {
        ...room,
        runs: [...runs.values()].filter((r) => r.roomId === roomId && r.companyId === companyId),
      };
    }),
    createRun: jest.fn(async (data) => {
      const run = { ...data, contributions: [], synthesis: '', conflicts: [], nextSteps: [], drafts: [], error: null };
      runs.set(run.id, run);
      return run;
    }),
    getRun: jest.fn(async (companyId, runId) => {
      const r = runs.get(runId);
      return r && r.companyId === companyId ? r : null;
    }),
    updateRun: jest.fn(async (companyId, runId, patch) => {
      const r = runs.get(runId);
      if (!r || r.companyId !== companyId) return null;
      Object.assign(r, patch);
      return r;
    }),
    buildPreviousContext: jest.fn((room) => {
      const completed = (room?.runs || []).filter((r) => r.status === 'completed');
      return completed.map((r) => `هدف سابق: ${r.goal}\nملخص: ${r.synthesis}`).join('\n');
    }),
  };
}

describe('teamRoomOrchestratorService — core unit logic', () => {
  test('filterEligibleAgents excludes PAUSED/ARCHIVED and skips customer-only bots in auto mode', () => {
    const all = [
      { id: 'a1', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' },
      { id: 'a2', name: 'ميديا باير', role: 'MEDIA_BUYER', status: 'ACTIVE' },
      { id: 'a3', name: 'دعم عملاء', role: 'SUPPORT', status: 'ACTIVE' },
      { id: 'a4', name: 'مؤرشف', role: 'SHIPPING', status: 'ARCHIVED' },
      { id: 'a5', name: 'موقوف', role: 'PRICING', status: 'PAUSED' },
    ];

    const auto = filterEligibleAgents(all, [], 'جهّز عرض نهاية الأسبوع للأصناف الراكدة');
    expect(auto.map((a) => a.id)).toEqual(['a1', 'a2']);

    const supportGoal = filterEligibleAgents(all, [], 'راجع شكاوى وخدمة عملاء الأسبوع');
    expect(supportGoal.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);

    // Explicit selection still rejects ARCHIVED/PAUSED
    const explicit = filterEligibleAgents(all, ['a3', 'a4', 'a5'], 'أي هدف');
    expect(explicit.map((a) => a.id)).toEqual(['a3']);
  });

  test('buildDeterministicPlan + buildExecutionWaves runs data agents in Wave 1 and action agents in Wave 2', () => {
    const agents = [
      { id: 'inv', name: 'خبير المخزون', role: 'INVENTORY', status: 'ACTIVE' },
      { id: 'comp', name: 'محلل المنافسين', role: 'COMPETITOR', status: 'ACTIVE' },
      { id: 'ads', name: 'عباس الميديا باير', role: 'MEDIA_BUYER', status: 'ACTIVE' },
    ];
    const plan = buildDeterministicPlan('افحص المخزون وقارن أسعار المنافسين وجهّز حملة إعلانات', agents, [], 4);
    const waves = buildExecutionWaves(plan.tasks);

    expect(waves).toHaveLength(2);
    expect(waves[0].map((t) => t.agentId).sort()).toEqual(['comp', 'inv']);
    expect(waves[1].map((t) => t.agentId)).toEqual(['ads']);
    expect(waves[1][0].dependsOn.sort()).toEqual(['comp', 'inv']);
  });

  test('buildExecutionWaves safely breaks cyclic dependencies without deadlocking', () => {
    const waves = buildExecutionWaves([
      { agentId: 'a', agentName: 'A', dependsOn: ['b'] },
      { agentId: 'b', agentName: 'B', dependsOn: ['a'] },
    ]);
    expect(waves.flat().map((t) => t.agentId).sort()).toEqual(['a', 'b']);
  });

  test('extractDraftsFromOutcome captures drafts from approval_required, tool_calls, and top-level draft_id without duplicates', () => {
    const drafts = extractDraftsFromOutcome({
      streamedDrafts: [
        { draft_id: 'd1', action_type: 'discount_create', action_args: { discount_value: 15 } },
      ],
      toolCalls: [
        { tool: 'discount_create', status: 'awaiting_approval', draft_id: 'd1', action_args: { discount_value: 15 } },
        { tool: 'facebook_ad_create_full_draft', status: 'awaiting_approval', draft_id: 'd2', action_args: { daily_budget: 500 } },
        { tool: 'inventory_check', status: 'ok' },
      ],
      draftId: 'd3',
      agentId: 'ads',
      agentName: 'عباس',
      threadId: 'thr_1',
    });

    expect(drafts.map((d) => d.id)).toEqual(['d1', 'd2', 'd3']);
    expect(drafts[0]).toMatchObject({ id: 'd1', tool: 'discount_create', action_args: { discount_value: 15 }, agentId: 'ads', status: 'pending' });
    expect(drafts[1]).toMatchObject({ id: 'd2', tool: 'facebook_ad_create_full_draft', action_args: { daily_budget: 500 } });
  });
});

describe('teamRoomOrchestratorService — full streaming orchestration', () => {
  test('executes parallel waves, chains upstream outputs, streams activity, extracts real approval drafts, and synthesizes', async () => {
    const store = makeMemoryStore();
    const events = [];
    const seenPrompts = {};
    let wave1Concurrent = 0;
    let maxWave1Concurrent = 0;

    const aiClient = {
      listAgents: jest.fn(async () => [
        { id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' },
        { id: 'comp', name: 'المنافسين', role: 'COMPETITOR', status: 'ACTIVE' },
        { id: 'ads', name: 'عباس', role: 'MEDIA_BUYER', status: 'ACTIVE' },
      ]),
      planTeamGoal: jest.fn(async () => ({
        rationale: 'المخزون والمنافسون بالتوازي ثم الميديا باير',
        tasks: [
          { agent_id: 'inv', title: 'فحص الراكد', subtask: 'استخرج الأصناف الراكدة', depends_on: [] },
          { agent_id: 'comp', title: 'مقارنة الأسعار', subtask: 'قارن أسعار المنافسين', depends_on: [] },
          { agent_id: 'ads', title: 'تجهيز الحملة', subtask: 'جهّز مسودة الحملة', depends_on: ['inv', 'comp'] },
        ],
      })),
      streamChatWithAgent: jest.fn(async ({ agentId, message }) => {
        seenPrompts[agentId] = message;
        if (agentId === 'inv' || agentId === 'comp') {
          wave1Concurrent += 1;
          maxWave1Concurrent = Math.max(maxWave1Concurrent, wave1Concurrent);
          await new Promise((r) => setTimeout(r, 25));
          wave1Concurrent -= 1;
        }
        if (agentId === 'inv') {
          return makeSseResponse([
            { type: 'tool_call_start', tool: 'inventory_check' },
            { type: 'tool_call_end', tool: 'inventory_check', status: 'ok' },
            { type: 'text_delta', delta: 'صنف كوتشي X متاح 85 قطعة راكدة.' },
            { type: 'run_finished', status: 'ok', reply: 'صنف كوتشي X متاح 85 قطعة راكدة.', tool_calls: [{ tool: 'inventory_check', status: 'ok' }] },
          ]);
        }
        if (agentId === 'comp') {
          return makeSseResponse([
            { type: 'run_finished', status: 'ok', reply: 'متوسط سعر المنافس 620 ج.م.', tool_calls: [] },
          ]);
        }
        return makeSseResponse([
          { type: 'tool_call_start', tool: 'facebook_ad_create_full_draft' },
          { type: 'approval_required', draft_id: 'draft_ad_1', action_type: 'facebook_ad_create_full_draft', action_args: { daily_budget: 400 } },
          {
            type: 'run_finished',
            status: 'awaiting_approval',
            reply: 'تم تجهيز مسودة حملة لكوتشي X بسعر تنافسي 550 ج.م.',
            draft_id: 'draft_ad_1',
            tool_calls: [{ tool: 'facebook_ad_create_full_draft', status: 'awaiting_approval', draft_id: 'draft_ad_1', action_args: { daily_budget: 400 } }],
          },
        ]);
      }),
      synthesizeTeamResults: jest.fn(async () => ({
        summary: 'خطة موحدة: خصم على كوتشي X بسعر 550 ج.م مع حملة بميزانية 400 ج/يوم.',
        conflicts: [],
        next_steps: ['اعتمد مسودة الحملة الإعلانية'],
      })),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'جهّز عرض للأصناف الراكدة وإعلان',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    // Wave 1 ran truly in parallel
    expect(maxWave1Concurrent).toBe(2);
    // Wave 2 received Wave 1 outputs in prompt!
    expect(seenPrompts.ads).toContain('85 قطعة راكدة');
    expect(seenPrompts.ads).toContain('620 ج.م');

    // Live activity streamed
    expect(events.some((e) => e.type === 'agent_activity' && e.kind === 'tool_start' && e.tool === 'inventory_check')).toBe(true);
    // Real approval bundle emitted!
    const bundleEvt = events.find((e) => e.type === 'approval_bundle_created');
    expect(bundleEvt).toBeDefined();
    expect(bundleEvt.drafts).toHaveLength(1);
    expect(bundleEvt.drafts[0]).toMatchObject({ id: 'draft_ad_1', tool: 'facebook_ad_create_full_draft', action_args: { daily_budget: 400 } });

    // Executive synthesis emitted and persisted!
    const finishEvt = events.find((e) => e.type === 'team_finished');
    expect(finishEvt.synthesis).toContain('كوتشي X');
    expect(finishEvt.stopped).toBe(false);
    expect(store.updateRun).toHaveBeenCalledWith('c1', expect.any(String), expect.objectContaining({ status: 'completed' }));
  });

  test('plan review mode pauses at plan_ready, then resumes with edited approvedPlan ignoring unknown agents', async () => {
    const store = makeMemoryStore();
    const events1 = [];
    const aiClient = {
      listAgents: jest.fn(async () => [
        { id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' },
        { id: 'ads', name: 'عباس', role: 'MEDIA_BUYER', status: 'ACTIVE' },
      ]),
      planTeamGoal: jest.fn(async () => ({
        rationale: 'فحص ثم إعلان',
        tasks: [
          { agent_id: 'inv', title: 'فحص', subtask: 'افحص المخزون', depends_on: [] },
          { agent_id: 'ads', title: 'إعلان', subtask: 'جهّز الإعلان', depends_on: ['inv'] },
        ],
      })),
      streamChatWithAgent: jest.fn(async ({ agentId }) =>
        makeSseResponse([{ type: 'run_finished', status: 'ok', reply: `تم من ${agentId}`, tool_calls: [] }]),
      ),
      synthesizeTeamResults: jest.fn(async () => ({ summary: 'ملخص جاهز', conflicts: [], next_steps: [] })),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'عرض الصيف',
      mode: 'plan',
      emit: (type, data) => events1.push({ type, ...data }),
      deps: { aiClient, store },
    });

    const planReady = events1.find((e) => e.type === 'plan_ready');
    expect(planReady).toBeDefined();
    expect(aiClient.streamChatWithAgent).not.toHaveBeenCalled();

    // Resume with only 'inv' enabled + an injected cross-tenant agent id that must be rejected
    const events2 = [];
    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'عرض الصيف',
      roomId: planReady.roomId,
      resumeRunId: planReady.runId,
      approvedPlan: [
        { agentId: 'inv', title: 'فحص معدل', subtask: 'افحص الشتوي فقط', enabled: true, dependsOn: [] },
        { agentId: 'ads', title: 'إعلان', subtask: 'ملغي', enabled: false, dependsOn: [] },
        { agentId: 'foreign_agent_999', title: 'اختراق', subtask: 'تسريب', enabled: true, dependsOn: [] },
      ],
      emit: (type, data) => events2.push({ type, ...data }),
      deps: { aiClient, store },
    });

    expect(aiClient.streamChatWithAgent).toHaveBeenCalledTimes(1);
    expect(aiClient.streamChatWithAgent.mock.calls[0][0].agentId).toBe('inv');
    expect(events2.some((e) => e.type === 'team_finished')).toBe(true);
  });

  test('single-agent retry re-runs only the failed agent and preserves other succeeded contributions', async () => {
    const store = makeMemoryStore();
    const room = await store.createRoom({ companyId: 'c1', userId: 'u1', title: 'تجربة', selectedAgentIds: [] });
    await store.createRun({
      id: 'run_retry_1',
      roomId: room.id,
      companyId: 'c1',
      userId: 'u1',
      goal: 'خطة الشحن',
      mode: 'execute',
      status: 'completed',
      plan: [
        { id: 'analyze', title: 'تحليل', status: 'done' },
        { id: 'agent_inv', agentId: 'inv', agentName: 'المخزون', subtask: 'افحص المخزون', status: 'done' },
        { id: 'agent_ship', agentId: 'ship', agentName: 'الشحن', subtask: 'افحص الشحن', status: 'failed' },
        { id: 'synthesize', title: 'تجميع', status: 'done' },
      ],
    });
    await store.updateRun('c1', 'run_retry_1', {
      contributions: [
        { agentId: 'inv', agentName: 'المخزون', role: 'INVENTORY', summary: 'المخزون سليم 100%', failed: false },
        { agentId: 'ship', agentName: 'الشحن', role: 'SHIPPING', summary: 'فشل مؤقت', failed: true },
      ],
    });

    const aiClient = {
      listAgents: jest.fn(async () => [
        { id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' },
        { id: 'ship', name: 'الشحن', role: 'SHIPPING', status: 'ACTIVE' },
      ]),
      streamChatWithAgent: jest.fn(async () =>
        makeSseResponse([{ type: 'run_finished', status: 'ok', reply: 'تقرير الشحن اكتمل بنجاح.', tool_calls: [] }]),
      ),
      synthesizeTeamResults: jest.fn(async () => ({ summary: 'ملخص محدث بالكامل', conflicts: [], next_steps: [] })),
    };

    const events = [];
    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      roomId: room.id,
      retryRunId: 'run_retry_1',
      retryAgentId: 'ship',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    expect(aiClient.streamChatWithAgent).toHaveBeenCalledTimes(1);
    expect(aiClient.streamChatWithAgent.mock.calls[0][0].agentId).toBe('ship');
    const fin = events.find((e) => e.type === 'team_finished');
    expect(fin.summaries).toHaveLength(2);
    expect(fin.summaries.find((s) => s.agentId === 'inv').summary).toBe('المخزون سليم 100%');
    expect(fin.summaries.find((s) => s.agentId === 'ship').failed).toBe(false);
    expect(fin.synthesis).toBe('ملخص محدث بالكامل');
  });

  test('stopTeamRun enforces tenant isolation and stops active run cleanly', async () => {
    const store = makeMemoryStore();
    const events = [];
    let releaseAgent;

    const aiClient = {
      listAgents: jest.fn(async () => [{ id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' }]),
      planTeamGoal: jest.fn(async () => ({ tasks: [{ agent_id: 'inv', title: 'فحص', subtask: 'افحص', depends_on: [] }] })),
      streamChatWithAgent: jest.fn(({ signal }) => new Promise((resolve) => {
        releaseAgent = resolve;
        signal.addEventListener('abort', () => resolve({ ok: false }));
      })),
    };

    const runPromise = runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'تحليل طويل',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    await new Promise((r) => setTimeout(r, 30));
    const roomCreated = events.find((e) => e.type === 'room_created');
    expect(roomCreated).toBeDefined();

    // Another tenant must NOT be able to stop c1's run
    const wrongTenant = await stopTeamRun('c_other', roomCreated.runId);
    expect(wrongTenant.stopped).toBe(false);

    // Real tenant stops it cleanly
    const rightTenant = await stopTeamRun('c1', roomCreated.runId);
    expect(rightTenant.stopped).toBe(true);
    releaseAgent?.({ ok: false });
    await runPromise;

    const fin = events.find((e) => e.type === 'team_finished');
    expect(fin.stopped).toBe(true);
  });

  test('H1 regression: never re-runs chatWithAgent non-streaming when SSE stream returns run_finished error', async () => {
    const store = makeMemoryStore();
    const events = [];
    const aiClient = {
      listAgents: jest.fn(async () => [{ id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' }]),
      planTeamGoal: jest.fn(async () => ({ tasks: [{ agent_id: 'inv', title: 'فحص', subtask: 'افحص', depends_on: [] }] })),
      streamChatWithAgent: jest.fn(async () =>
        makeSseResponse([{ type: 'run_finished', status: 'error', error: 'EMPTY_REPLY', reply: '', tool_calls: [] }]),
      ),
      chatWithAgent: jest.fn(async () => ({ status: 'ok', reply: 'SHOULD NOT RUN TWICE' })),
      synthesizeTeamResults: jest.fn(async () => ({ summary: 'فشل الوكيل', conflicts: ['المخزون لم يكتمل'], next_steps: [] })),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'فحص المخزون',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    expect(aiClient.streamChatWithAgent).toHaveBeenCalledTimes(1);
    expect(aiClient.chatWithAgent).not.toHaveBeenCalled();
    const stepEvt = events.find((e) => e.type === 'agent_step_result');
    expect(stepEvt.failed).toBe(true);
  });

  test('M1 regression: retry with missing/foreign retryRunId emits team_error instead of launching a new full run', async () => {
    const store = makeMemoryStore();
    const events = [];
    const aiClient = {
      listAgents: jest.fn(async () => [{ id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' }]),
      streamChatWithAgent: jest.fn(),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'هدف ما',
      retryRunId: 'run_does_not_exist',
      retryAgentId: 'inv',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    expect(events.some((e) => e.type === 'team_error')).toBe(true);
    expect(aiClient.streamChatWithAgent).not.toHaveBeenCalled();
  });

  test('v3: directed @agent mention routes ONLY to mentioned active agent(s)', async () => {
    const store = makeMemoryStore();
    const events = [];
    const agents = [
      { id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' },
      { id: 'ads', name: 'عباس', role: 'MEDIA_BUYER', status: 'ACTIVE' },
      { id: 'ship', name: 'مروان', role: 'SHIPPING', status: 'ACTIVE' },
    ];
    expect(extractMentionedAgentIds('عدّل الميزانية يا @عباس فقط', agents)).toEqual(['ads']);
    expect(extractMentionedAgentIds('توجيه للـ الوكيل «مروان» بخصوص بوليصة 102', agents)).toEqual(['ship']);

    const aiClient = {
      listAgents: jest.fn(async () => agents),
      planTeamGoal: jest.fn(async () => ({ tasks: [] })),
      streamChatWithAgent: jest.fn(async () =>
        makeSseResponse([{ type: 'run_finished', status: 'ok', reply: 'تم تعديل الميزانية.', tool_calls: [] }]),
      ),
      synthesizeTeamResults: jest.fn(async () => ({ summary: 'تم التنفيذ', conflicts: [], next_steps: [] })),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'عدّل الميزانية اليومية يا @عباس',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    expect(aiClient.streamChatWithAgent).toHaveBeenCalledTimes(1);
    expect(aiClient.streamChatWithAgent.mock.calls[0][0].agentId).toBe('ads');
  });

  test('v3: document attachments inject into worker prompt while images pass multimodally + streaming synthesis emits synthesis_delta', async () => {
    const store = makeMemoryStore();
    const events = [];
    const split = splitTeamAttachments([
      { type: 'image', name: 'ad.png', mime_type: 'image/png', data_url: 'data:image/png;base64,AAA' },
      { type: 'document', name: 'stock.csv', mime_type: 'text/csv', text: 'sku,qty\nSHOE-1,42' },
    ]);
    expect(split.imageAttachments).toHaveLength(1);
    expect(split.documentContext).toContain('SHOE-1,42');

    const aiClient = {
      listAgents: jest.fn(async () => [{ id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' }]),
      planTeamGoal: jest.fn(async () => ({ tasks: [{ agent_id: 'inv', title: 'تحليل', subtask: 'حلّل الملف', depends_on: [] }] })),
      streamChatWithAgent: jest.fn(async () =>
        makeSseResponse([{ type: 'run_finished', status: 'ok', reply: 'SHOE-1 به 42 قطعة.', tool_calls: [] }]),
      ),
      streamSynthesizeTeamResults: jest.fn(async () =>
        makeSseResponse([
          { type: 'synthesis_delta', delta: '### ملخص حي\n' },
          { type: 'synthesis_delta', delta: '42 قطعة جاهزة للعرض.' },
          { type: 'synthesis_result', summary: '### ملخص حي\n42 قطعة جاهزة للعرض.', conflicts: [], next_steps: ['إطلاق العرض'] },
        ]),
      ),
    };

    await runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'حلّل ملف المخزون',
      peerReview: true,
      attachments: [
        { type: 'image', name: 'ad.png', mime_type: 'image/png', data_url: 'data:image/png;base64,AAA' },
        { type: 'document', name: 'stock.csv', mime_type: 'text/csv', text: 'sku,qty\nSHOE-1,42' },
      ],
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    const callArg = aiClient.streamChatWithAgent.mock.calls[0][0];
    expect(callArg.message).toContain('SHOE-1,42');
    expect(callArg.attachments).toHaveLength(1);
    expect(callArg.attachments[0].type).toBe('image');
    expect(events.filter((e) => e.type === 'synthesis_delta').length).toBe(2);
    expect(events.find((e) => e.type === 'synthesis_result').summary).toContain('42 قطعة');
  });

  test('v3: subscribeToTeamRun replays in-flight snapshot to reconnecting client and blocks foreign tenant', async () => {
    const store = makeMemoryStore();
    const events = [];
    const reconnectedEvents = [];
    let releaseAgent;

    const aiClient = {
      listAgents: jest.fn(async () => [{ id: 'inv', name: 'المخزون', role: 'INVENTORY', status: 'ACTIVE' }]),
      planTeamGoal: jest.fn(async () => ({ tasks: [{ agent_id: 'inv', title: 'فحص', subtask: 'افحص', depends_on: [] }] })),
      streamChatWithAgent: jest.fn(() => new Promise((resolve) => {
        releaseAgent = () =>
          resolve(makeSseResponse([{ type: 'run_finished', status: 'ok', reply: 'اكتمل الفحص.', tool_calls: [] }]));
      })),
      synthesizeTeamResults: jest.fn(async () => ({ summary: 'ملخص بعد الاستئناف', conflicts: [], next_steps: [] })),
    };

    const runPromise = runTeamOrchestration({
      companyId: 'c1',
      userId: 'u1',
      goal: 'تحليل مستمر',
      emit: (type, data) => events.push({ type, ...data }),
      deps: { aiClient, store },
    });

    await new Promise((r) => setTimeout(r, 30));
    const roomCreated = events.find((e) => e.type === 'room_created');
    expect(roomCreated).toBeDefined();

    // Cross-tenant reconnect must be denied
    expect(subscribeToTeamRun('c_other', roomCreated.runId, () => {})).toBeNull();

    // Same-tenant reconnect receives replay + live completion
    const sub = subscribeToTeamRun('c1', roomCreated.runId, (type, data) =>
      reconnectedEvents.push({ type, ...data }),
    );
    expect(sub).not.toBeNull();
    expect(reconnectedEvents.some((e) => e.type === 'room_created')).toBe(true);
    expect(reconnectedEvents.some((e) => e.type === 'plan_updated')).toBe(true);

    releaseAgent();
    await runPromise;
    await sub.donePromise;
    sub.unsubscribe();

    expect(reconnectedEvents.some((e) => e.type === 'team_finished')).toBe(true);
  });
});
