import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRecord, TeamRoomSummary, TeamStreamEndEnvelope, TeamStreamEventEnvelope } from '@shared/contract';
import { TeamRoomView } from './TeamRoomView';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const AGENTS: AgentRecord[] = [
  { id: 'inv', name: 'خبير المخزون', role: 'INVENTORY', status: 'ACTIVE' },
  { id: 'ads', name: 'عباس الميديا باير', role: 'MEDIA_BUYER', status: 'ACTIVE' },
];

let eventListener: ((env: TeamStreamEventEnvelope) => void) | null = null;
let endListener: ((env: TeamStreamEndEnvelope) => void) | null = null;

function createMockApi() {
  const streamStart = vi.fn();
  const streamReconnect = vi.fn();
  const streamStop = vi.fn(async () => ({ success: true as const, stopped: true }));
  const cancelRun = vi.fn(async () => ({ success: true as const, cancelled: true }));
  const listRooms = vi.fn(async () => ({ success: true as const, rooms: [] as TeamRoomSummary[] }));
  const getRoom = vi.fn();
  const renameRoom = vi.fn();
  const deleteRoom = vi.fn(async () => ({ success: true as const }));
  const syncDraftDecision = vi.fn(async () => ({ success: true as const }));
  const listSchedules = vi.fn(async () => ({ success: true as const, schedules: [] as any[] }));
  const createSchedule = vi.fn();
  const updateSchedule = vi.fn();
  const deleteSchedule = vi.fn(async () => ({ success: true as const }));
  const runScheduleNow = vi.fn();
  const decide = vi.fn(async () => ({ success: true as const, failed: false, note: 'تم التنفيذ' }));

  return {
    team: {
      streamStart,
      streamReconnect,
      streamStop,
      cancelRun,
      listRooms,
      getRoom,
      renameRoom,
      deleteRoom,
      syncDraftDecision,
      listSchedules,
      createSchedule,
      updateSchedule,
      deleteSchedule,
      runScheduleNow,
      onEvent: (cb: (env: TeamStreamEventEnvelope) => void) => {
        eventListener = cb;
        return () => {
          eventListener = null;
        };
      },
      onEnd: (cb: (env: TeamStreamEndEnvelope) => void) => {
        endListener = cb;
        return () => {
          endListener = null;
        };
      },
    },
    approvals: { decide },
    search: { lookup: vi.fn(async () => ({ success: true as const, items: [] })) },
    os: { saveExport: vi.fn(async () => ({ success: true as const, saved: true })) },
  };
}

let mockApi: ReturnType<typeof createMockApi>;

beforeEach(() => {
  mockApi = createMockApi();
  (window as any).electronAPI = mockApi;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TeamRoomView (Desktop Agent Studio)', () => {
  it('buffers early IPC frames before streamStart resolves, renders synthesis & approval bundle, and syncs decision', async () => {
    const onOpenAgent = vi.fn();
    mockApi.team.streamStart.mockImplementation(async () => {
      // Emit early events BEFORE streamStart returns its requestId (regression guard for IPC race condition)
      eventListener?.({
        requestId: 'req_1',
        event: { type: 'room_created', roomId: 'room_1', runId: 'run_1', bundleId: 'run_1', title: 'عرض نهاية الأسبوع' },
      });
      eventListener?.({
        requestId: 'req_1',
        event: {
          type: 'synthesis_result',
          bundleId: 'run_1',
          runId: 'run_1',
          summary: 'الملخص الموحّد جاهز للتنفيذ.',
          conflicts: [],
          nextSteps: ['اعتمد الكوبون'],
        },
      });
      eventListener?.({
        requestId: 'req_1',
        event: {
          type: 'approval_bundle_created',
          bundleId: 'run_1',
          runId: 'run_1',
          drafts: [
            {
              id: 'd_1',
              tool: 'discount_create',
              action_type: 'discount_create',
              action_args: { product_name: 'حذاء رياضي', discount_value: 20 },
              agentId: 'ads',
              agentName: 'عباس الميديا باير',
              status: 'pending',
            },
          ],
        },
      });
      eventListener?.({
        requestId: 'req_1',
        event: {
          type: 'team_finished',
          bundleId: 'run_1',
          runId: 'run_1',
          summaries: [{ agentId: 'inv', agentName: 'خبير المخزون', summary: 'تقرير المخزون.' }],
          synthesis: 'الملخص الموحّد جاهز للتنفيذ.',
          drafts: [
            {
              id: 'd_1',
              tool: 'discount_create',
              action_type: 'discount_create',
              action_args: { product_name: 'حذاء رياضي', discount_value: 20 },
              agentId: 'ads',
              agentName: 'عباس الميديا باير',
              status: 'pending',
            },
          ],
          stopped: false,
        },
      });
      endListener?.({ requestId: 'req_1' });
      return { success: true as const, requestId: 'req_1' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} onOpenAgent={onOpenAgent} />);

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), {
      target: { value: 'جهّز عرض نهاية الأسبوع' },
    });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByText('الملخص الموحّد جاهز للتنفيذ.')).toBeTruthy());
    expect(screen.getByText(/حذاء رياضي/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'اعتماد' }));
    await waitFor(() =>
      expect(mockApi.approvals.decide).toHaveBeenCalledWith(expect.objectContaining({ id: 'd_1', approved: true })),
    );
    await waitFor(() =>
      expect(mockApi.team.syncDraftDecision).toHaveBeenCalledWith('run_1', 'd_1', 'approved', 'تم التنفيذ'),
    );

    fireEvent.click(screen.getByRole('button', { name: /شات الوكيل/ }));
    expect(onOpenAgent).toHaveBeenCalledWith('inv');
  });

  it('calls team.streamStop with both requestId and runId when user stops an active run', async () => {
    mockApi.team.streamStart.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_stop',
        event: { type: 'room_created', roomId: 'room_9', runId: 'run_9', bundleId: 'run_9', title: 'جولة طويلة' },
      });
      return { success: true as const, requestId: 'req_stop' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), {
      target: { value: 'تحليل شامل' },
    });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByRole('button', { name: /إيقاف التشغيل/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /إيقاف التشغيل/ }));

    await waitFor(() => expect(mockApi.team.streamStop).toHaveBeenCalledWith('req_stop', 'run_9'));
  });

  it('H5 & M7 regressions: flags premature EOF as failed (never false success) and hides paused agents from picker', async () => {
    const onBackgroundComplete = vi.fn();
    mockApi.team.streamStart.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_eof',
        event: { type: 'room_created', roomId: 'room_eof', runId: 'run_eof', bundleId: 'run_eof', title: 'جولة مقطوعة' },
      });
      // Clean EOF without team_finished / plan_ready / team_error
      endListener?.({ requestId: 'req_eof' });
      return { success: true as const, requestId: 'req_eof' };
    });

    const mixedAgents: AgentRecord[] = [
      ...AGENTS,
      { id: 'paused_1', name: 'وكيل متوقف', role: 'SHIPPING', status: 'INACTIVE' },
    ];

    render(
      <TeamRoomView
        agents={mixedAgents}
        onOpenApprovals={vi.fn()}
        onBackgroundComplete={onBackgroundComplete}
      />,
    );

    expect(screen.queryByText('وكيل متوقف')).toBeNull();

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), {
      target: { value: 'هدف متقطع' },
    });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getAllByText(/انقطع الاتصال قبل اكتمال الجولة/).length).toBeGreaterThan(0));
    expect(onBackgroundComplete).toHaveBeenCalledWith('جولة مقطوعة', 'failed');
  });

  it('v3: supports live synthesis_delta streaming and peer-review toggle in desktop parity', async () => {
    mockApi.team.streamStart.mockImplementation(async (req: any) => {
      expect(req.peerReview).toBe(true);
      eventListener?.({
        requestId: 'req_v3',
        event: { type: 'room_created', roomId: 'room_v3', runId: 'run_v3', bundleId: 'run_v3', title: 'اختبار v3' },
      });
      eventListener?.({
        requestId: 'req_v3',
        event: { type: 'synthesis_delta', bundleId: 'run_v3', runId: 'run_v3', delta: 'جاري كتابة الملخص الحي...' },
      });
      return { success: true as const, requestId: 'req_v3' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.click(screen.getByLabelText(/مراجعة متبادلة للتعارضات/));
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), {
      target: { value: 'هدف v3 مع مراجعة متبادلة' },
    });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByText('جاري كتابة الملخص الحي...')).toBeTruthy());
  });

  it('v4: renders telemetry, wave decisions, Blackboard, mutually-exclusive conflicting drafts, and resumes mid-run checkpoint', async () => {
    let callNum = 0;
    mockApi.team.streamStart.mockImplementation(async (req: any) => {
      callNum += 1;
      if (callNum === 1) {
        expect(req.effort).toBe('deep');
        expect(req.pauseForApprovals).toBe(true);
        eventListener?.({
          requestId: 'req_v4_1',
          event: { type: 'room_created', roomId: 'room_v4', runId: 'run_v4', bundleId: 'run_v4', title: 'جولة v4 ديسكتوب', traceId: 'tr_team_desk99' },
        });
        eventListener?.({
          requestId: 'req_v4_1',
          event: {
            type: 'budget_updated',
            bundleId: 'run_v4',
            runId: 'run_v4',
            telemetry: { traceId: 'tr_team_desk99', effort: 'deep', budgetTokens: 120000, totalTokens: 3200, estimatedCostUsd: 0.0016 },
          },
        });
        eventListener?.({
          requestId: 'req_v4_1',
          event: {
            type: 'blackboard_updated',
            bundleId: 'run_v4',
            runId: 'run_v4',
            blackboard: {
              version: 1,
              signals: { zeroStockDetected: false, blockers: [] },
              entities: ['SKU-777'],
              entries: [{ agentId: 'inv', agentName: 'خبير المخزون', wave: 1, metrics: { 'الكمية': '25' } }],
            },
          },
        });
        eventListener?.({
          requestId: 'req_v4_1',
          event: {
            type: 'wave_decision',
            bundleId: 'run_v4',
            runId: 'run_v4',
            action: 'peer_verify',
            reason: 'تم حسم تعارض الخصم عبر خبير المخزون.',
          },
        });
        eventListener?.({
          requestId: 'req_v4_1',
          event: {
            type: 'checkpoint_paused',
            bundleId: 'run_v4',
            runId: 'run_v4',
            roomId: 'room_v4',
            pendingDraftCount: 2,
            remainingTasksCount: 1,
            plan: [
              { id: 'analyze', title: 'تحليل', status: 'done' },
              { id: 'agent_inv', agentId: 'inv', agentName: 'خبير المخزون', title: 'فحص', wave: 1, status: 'done' },
              { id: 'agent_ads', agentId: 'ads', agentName: 'عباس الميديا باير', title: 'إعلان', wave: 2, status: 'pending' },
              { id: 'synthesize', title: 'تجميع', status: 'pending' },
            ],
            drafts: [
              {
                id: 'd_a',
                tool: 'discount_create',
                action_type: 'discount_create',
                action_args: { product_name: 'شوز Z', discount_value: 15 },
                agentId: 'inv',
                agentName: 'خبير المخزون',
                status: 'pending',
                conflictGroupId: 'cg_1',
                conflictWarning: 'تعارض نسبة الخصم على نفس المنتج',
              },
              {
                id: 'd_b',
                tool: 'discount_create',
                action_type: 'discount_create',
                action_args: { product_name: 'شوز Z', discount_value: 30 },
                agentId: 'ads',
                agentName: 'عباس الميديا باير',
                status: 'pending',
                conflictGroupId: 'cg_1',
                conflictWarning: 'تعارض نسبة الخصم على نفس المنتج',
              },
            ],
          },
        });
        endListener?.({ requestId: 'req_v4_1' });
        return { success: true as const, requestId: 'req_v4_1' };
      }

      expect(req.resumeCheckpointRunId).toBe('run_v4');
      eventListener?.({
        requestId: 'req_v4_2',
        event: {
          type: 'team_finished',
          bundleId: 'run_v4',
          runId: 'run_v4',
          summaries: [],
          synthesis: 'اكتملت الموجة الثانية بنجاح بعد اعتماد الديسكتوب.',
          drafts: [],
          stopped: false,
        },
      });
      endListener?.({ requestId: 'req_v4_2' });
      return { success: true as const, requestId: 'req_v4_2' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'عميق' }));
    fireEvent.click(screen.getByLabelText(/إيقاف للاعتماد بين الموجات/));
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), {
      target: { value: 'هدف v4 ديسكتوب' },
    });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByText(/3,200 \/ 120,000/)).toBeTruthy());
    expect(screen.getByText(/tr_team_desk99/)).toBeTruthy();
    expect(screen.getByText(/تم حسم تعارض الخصم/)).toBeTruthy();

    const approvalSection = screen.getByLabelText('حزمة اعتمادات الفريق');
    const checkboxes = within(approvalSection).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('button', { name: /اعتماد الحزمة المحددة \(1\)/ })).toBeTruthy();
    expect(within(approvalSection).getAllByText('تعارض نسبة الخصم على نفس المنتج')).toHaveLength(2);

    // Toggle sibling -> auto-deselects first; toggle again -> 0 selected
    fireEvent.click(checkboxes[1]);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(false);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(checkboxes[1]);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('button', { name: /اعتماد الحزمة المحددة \(0\)/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /البيانات المشتركة \(Blackboard\)/ }));
    await waitFor(() => expect(screen.getByText('SKU-777')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /استكمال الموجات المتبقية/ }));
    await waitFor(() => expect(screen.getByText('اكتملت الموجة الثانية بنجاح بعد اعتماد الديسكتوب.')).toBeTruthy());
  });

  it('H7 regression: isolates lastEventId per runId so opening Room B reconnects from 0', async () => {
    mockApi.team.listRooms.mockResolvedValue({
      success: true as const,
      rooms: [
        {
          id: 'room_b',
          title: 'غرفة ب الجارية',
          selectedAgentIds: [],
          runCount: 1,
          pendingDraftsCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    mockApi.team.streamStart.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_a',
        event: { type: 'room_created', roomId: 'room_a', runId: 'run_a', bundleId: 'run_a', title: 'غرفة أ', eventId: 40 },
      });
      eventListener?.({
        requestId: 'req_a',
        event: {
          type: 'team_finished',
          bundleId: 'run_a',
          runId: 'run_a',
          summaries: [],
          synthesis: 'انتهت غرفة أ',
          drafts: [],
          stopped: false,
          eventId: 55,
        },
      });
      endListener?.({ requestId: 'req_a' });
      return { success: true as const, requestId: 'req_a' };
    });
    mockApi.team.getRoom.mockResolvedValue({
      success: true as const,
      room: {
        id: 'room_b',
        title: 'غرفة ب الجارية',
        selectedAgentIds: [],
        runs: [
          {
            id: 'run_b',
            roomId: 'room_b',
            goal: 'هدف ب',
            mode: 'execute',
            status: 'running',
            plan: [],
            contributions: [],
            synthesis: '',
            conflicts: [],
            nextSteps: [],
            drafts: [],
            createdAt: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    mockApi.team.streamReconnect.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_b',
        event: {
          type: 'team_finished',
          bundleId: 'run_b',
          runId: 'run_b',
          summaries: [],
          synthesis: 'انتهت غرفة ب بعد إعادة الاتصال',
          drafts: [],
          stopped: false,
          eventId: 4,
        },
      });
      endListener?.({ requestId: 'req_b' });
      return { success: true as const, requestId: 'req_b' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('غرفة ب الجارية')).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'هدف أ' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));
    await waitFor(() => expect(screen.getByText('انتهت غرفة أ')).toBeTruthy());

    fireEvent.click(screen.getByText('غرفة ب الجارية'));
    await waitFor(() => expect(mockApi.team.streamReconnect).toHaveBeenCalledWith('run_b', 0));
    await waitFor(() => expect(screen.getByText('انتهت غرفة ب بعد إعادة الاتصال')).toBeTruthy());
  });

  it('H8 & v4 localization regressions: renders live peer_verify, deduplicates replay wave_decision & verification cards, and localizes Blackboard', async () => {
    mockApi.team.streamStart.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_pv',
        event: { type: 'room_created', roomId: 'room_pv', runId: 'run_pv', bundleId: 'run_pv', title: 'جولة تحقق ديسكتوب' },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'plan_updated',
          bundleId: 'run_pv',
          runId: 'run_pv',
          plan: [{ id: 'agent_inv', agentId: 'inv', agentName: 'خبير المخزون', title: 'فحص', wave: 1, status: 'done' }],
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'agent_activity',
          bundleId: 'run_pv',
          runId: 'run_pv',
          agentId: 'inv',
          agentName: 'خبير المخزون',
          kind: 'text_delta',
          delta: 'بث الموجة الأولى المؤقت',
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'agent_step_result',
          bundleId: 'run_pv',
          runId: 'run_pv',
          agentId: 'inv',
          agentName: 'خبير المخزون',
          summary: 'ملخص الموجة الأولى',
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'agent_activity',
          bundleId: 'run_pv',
          runId: 'run_pv',
          agentId: 'inv',
          agentName: 'خبير المخزون',
          kind: 'text_delta',
          delta: 'تحقق حي من التعارض الآن...',
        },
      });
      return { success: true as const, requestId: 'req_pv' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'تحقق ديسكتوب' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    const liveRegion = await screen.findByLabelText('النشاط الحي للوكلاء');
    expect(within(liveRegion).getByText(/تحقق حي من التعارض الآن/)).toBeTruthy();
    expect(within(liveRegion).queryByText(/بث الموجة الأولى المؤقت/)).toBeNull();

    // Emit duplicate wave_decision (continue) & duplicate verification step result + Blackboard with blockers, keyFacts & decisions
    act(() => {
      eventListener?.({
        requestId: 'req_pv',
        event: { type: 'wave_decision', bundleId: 'run_pv', runId: 'run_pv', waveIndex: 1, action: 'continue', reason: 'الاستكمال بعد التحقق' },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: { type: 'wave_decision', bundleId: 'run_pv', runId: 'run_pv', waveIndex: 1, action: 'continue', reason: 'الاستكمال بعد التحقق' },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'agent_step_result',
          bundleId: 'run_pv',
          runId: 'run_pv',
          agentId: 'inv',
          agentName: 'خبير المخزون',
          summary: 'نتيجة التحقق من التعارض',
          isVerification: true,
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'agent_step_result',
          bundleId: 'run_pv',
          runId: 'run_pv',
          agentId: 'inv',
          agentName: 'خبير المخزون',
          summary: 'نتيجة التحقق من التعارض',
          isVerification: true,
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'blackboard_updated',
          bundleId: 'run_pv',
          runId: 'run_pv',
          blackboard: {
            version: 2,
            signals: { blockers: ['المنتج شبه نافد'] },
            entities: ['SKU-202'],
            entries: [{ agentId: 'inv', agentName: 'خبير المخزون', wave: 1, keyFacts: ['متاح قطعتان فقط'] }],
            approvedDecisions: [{ draftId: 'd_88', actionType: 'discount_create', status: 'approved' }],
          },
        },
      });
      eventListener?.({
        requestId: 'req_pv',
        event: {
          type: 'team_finished',
          bundleId: 'run_pv',
          runId: 'run_pv',
          summaries: [],
          synthesis: 'اكتمل تحقق الديسكتوب',
          drafts: [],
          stopped: false,
        },
      });
      endListener?.({ requestId: 'req_pv' });
    });

    await waitFor(() => expect(screen.getByText('اكتمل تحقق الديسكتوب')).toBeTruthy());

    const waveSection = screen.getByLabelText('قرارات التخطيط التكيّفي');
    expect(within(waveSection).getAllByText('الاستكمال بعد التحقق')).toHaveLength(1);
    expect(within(waveSection).getByText('استكمال')).toBeTruthy();
    expect(within(waveSection).queryByText('continue')).toBeNull();

    expect(screen.getByText('مساهمات الوكلاء التفصيلية (2)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /البيانات المشتركة \(Blackboard\)/ }));
    await waitFor(() => expect(screen.getByText('متاح قطعتان فقط')).toBeTruthy());
    expect(screen.getByText('المنتج شبه نافد')).toBeTruthy();
    expect(screen.getByText(/إنشاء كوبون خصم.*تم الاعتماد/)).toBeTruthy();
    expect(screen.queryByText(/discount_create/)).toBeNull();
    expect(screen.queryByText(/\bapproved\b/)).toBeNull();
  });

  it('v4.1: supports Desktop Scheduled Team Runs tab (create & run-now opening live room)', async () => {
    mockApi.team.createSchedule.mockResolvedValue({
      success: true,
      schedule: {
        id: 'tsched_d1',
        companyId: 'c1',
        title: 'مراجعة الخميس ديسكتوب',
        goal: 'فحص الراكد أسبوعيًا',
        cadence: 'weekly',
        dayOfWeek: 4,
        timeOfDay: '09:00',
        agentIds: [],
        effort: 'standard',
        peerReview: true,
        pauseForApprovals: false,
        enabled: true,
      },
    });
    mockApi.team.runScheduleNow.mockResolvedValue({ success: true, started: true, roomId: 'room_desk_sched' });
    mockApi.team.getRoom.mockResolvedValue({
      success: true,
      room: { id: 'room_desk_sched', title: '⏱ مراجعة الخميس ديسكتوب', selectedAgentIds: [], runs: [], createdAt: '2026-12-31T08:00:00Z', updatedAt: '2026-12-31T08:00:00Z' },
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /الجولات المجدولة/ }));
    await waitFor(() => expect(screen.getByPlaceholderText(/هدف الجولة المجدولة/)).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText(/عنوان مختصر/), { target: { value: 'مراجعة الخميس ديسكتوب' } });
    fireEvent.change(screen.getByPlaceholderText(/هدف الجولة المجدولة/), { target: { value: 'فحص الراكد أسبوعيًا' } });
    fireEvent.click(screen.getByRole('button', { name: /إضافة جدولة/ }));

    await waitFor(() => expect(screen.getByText('مراجعة الخميس ديسكتوب')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /تشغيل الآن/ }));
    await waitFor(() => expect(mockApi.team.runScheduleNow).toHaveBeenCalledWith('tsched_d1'));
    await waitFor(() => expect(mockApi.team.getRoom).toHaveBeenCalledWith('room_desk_sched'));
  });
});
