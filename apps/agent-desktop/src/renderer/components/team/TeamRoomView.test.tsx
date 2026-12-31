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

  it('R2-H2 & R2-H3 regressions: cancelCheckpoint surfaces errors without flipping to stopped; resumeCheckpoint omits peerReview/pauseForApprovals and preserves effort', async () => {
    const { toast } = await import('sonner');
    mockApi.team.listRooms.mockResolvedValue({
      success: true as const,
      rooms: [
        {
          id: 'room_cp',
          title: 'غرفة توقف ديسكتوب',
          selectedAgentIds: [],
          runCount: 1,
          pendingDraftsCount: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    mockApi.team.getRoom.mockResolvedValue({
      success: true as const,
      room: {
        id: 'room_cp',
        title: 'غرفة توقف ديسكتوب',
        selectedAgentIds: [],
        runs: [
          {
            id: 'run_cp',
            roomId: 'room_cp',
            goal: 'هدف توقف ديسكتوب',
            mode: 'execute',
            status: 'awaiting_approval',
            telemetry: { effort: 'deep' },
            plan: [
              { id: 'agent_inv', agentId: 'inv', agentName: 'خبير المخزون', title: 'فحص', wave: 1, status: 'done' },
              { id: 'agent_ads', agentId: 'ads', agentName: 'عباس الميديا باير', title: 'إعلان', wave: 2, status: 'pending' },
            ],
            contributions: [],
            synthesis: '',
            conflicts: [],
            nextSteps: [],
            drafts: [],
            waveDecisions: [
              { waveIndex: 1, action: 'skip_tasks', reason: 'تم تخطي مهمة' },
              { waveIndex: 1, action: 'adjust_tasks', reason: 'تم تعديل المهام' },
            ],
            createdAt: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    mockApi.team.streamStop.mockResolvedValueOnce({ success: false as any, error: 'فشل إلغاء الجولة على الخادم' } as any);

    const resumeRequests: any[] = [];
    mockApi.team.streamStart.mockImplementation(async (req: any) => {
      resumeRequests.push(req);
      eventListener?.({
        requestId: 'req_cp_resume',
        event: {
          type: 'team_finished',
          bundleId: 'run_cp',
          runId: 'run_cp',
          summaries: [],
          synthesis: 'اكتمل الاستكمال في الديسكتوب',
          drafts: [],
          stopped: false,
        },
      });
      endListener?.({ requestId: 'req_cp_resume' });
      return { success: true as const, requestId: 'req_cp_resume' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('غرفة توقف ديسكتوب')).toBeTruthy());
    fireEvent.click(screen.getByText('غرفة توقف ديسكتوب'));

    await waitFor(() => expect(screen.getByRole('button', { name: /إلغاء المتبقي/ })).toBeTruthy());
    expect(screen.getByText('تخطي مهام')).toBeTruthy();
    expect(screen.getByText('تعديل المهام')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /إلغاء المتبقي/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('فشل إلغاء الجولة على الخادم'));
    expect(screen.getByRole('button', { name: /إلغاء المتبقي/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /استكمال الموجات المتبقية/ }));
    await waitFor(() => expect(screen.getByText('اكتمل الاستكمال في الديسكتوب')).toBeTruthy());

    expect(resumeRequests).toHaveLength(1);
    expect(resumeRequests[0].resumeCheckpointRunId).toBe('run_cp');
    expect(resumeRequests[0].effort).toBe('deep');
    expect('peerReview' in resumeRequests[0]).toBe(false);
    expect('pauseForApprovals' in resumeRequests[0]).toBe(false);
  });

  it('R2-H11 regression: clears epoch 1 cursor on resume, tracks epoch:seq, and auto-reconnects on premature EOF', async () => {
    let startCall = 0;
    mockApi.team.streamStart.mockImplementation(async () => {
      startCall += 1;
      if (startCall === 1) {
        eventListener?.({
          requestId: 'req_ep_1',
          event: { type: 'room_created', roomId: 'room_ep', runId: 'run_ep', bundleId: 'run_ep', title: 'إيبوك ديسكتوب', eventId: '1:1' },
        });
        eventListener?.({
          requestId: 'req_ep_1',
          event: {
            type: 'checkpoint_paused',
            bundleId: 'run_ep',
            runId: 'run_ep',
            roomId: 'room_ep',
            pendingDraftCount: 0,
            remainingTasksCount: 1,
            plan: [{ id: 'agent_ads', agentId: 'ads', agentName: 'عباس الميديا باير', title: 'إعلان', wave: 2, status: 'pending' }],
            drafts: [],
            eventId: '1:25',
          },
        });
        endListener?.({ requestId: 'req_ep_1' });
        return { success: true as const, requestId: 'req_ep_1' };
      }
      // Epoch 2 starts at "2:4" then drops prematurely
      eventListener?.({
        requestId: 'req_ep_2',
        event: {
          type: 'budget_updated',
          bundleId: 'run_ep',
          runId: 'run_ep',
          telemetry: { effort: 'standard', totalTokens: 600, budgetTokens: 50000 },
          eventId: '2:4',
        },
      });
      endListener?.({ requestId: 'req_ep_2' });
      return { success: true as const, requestId: 'req_ep_2' };
    });

    mockApi.team.streamReconnect.mockImplementation(async () => {
      eventListener?.({
        requestId: 'req_ep_rec',
        event: {
          type: 'team_finished',
          bundleId: 'run_ep',
          runId: 'run_ep',
          summaries: [],
          synthesis: 'اكتمل إيبوك 2 بعد الاستعادة التلقائية',
          drafts: [],
          stopped: false,
          eventId: '2:7',
        },
      });
      endListener?.({ requestId: 'req_ep_rec' });
      return { success: true as const, requestId: 'req_ep_rec' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'إيبوك ديسكتوب' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /استكمال الموجات المتبقية/ }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: /استكمال الموجات المتبقية/ }));

    await waitFor(() => expect(screen.getByText(/بعد الاستعادة التلقائية/)).toBeTruthy());
    expect(mockApi.team.streamReconnect).toHaveBeenCalledWith('run_ep', '2:4');
  });

  it('R2-H12 regressions: aborted TEAM_STREAM_END does NOT trigger failure notification, and pre-room_created stop passes tempRunId', async () => {
    const onBackgroundComplete = vi.fn();
    mockApi.team.streamStart.mockImplementationOnce(async () => {
      eventListener?.({
        requestId: 'req_switch',
        event: { type: 'room_created', roomId: 'room_sw', runId: 'run_sw', bundleId: 'run_sw', title: 'جولة شركة سابقة' },
      });
      return { success: true as const, requestId: 'req_switch' };
    });

    render(
      <TeamRoomView
        agents={AGENTS}
        onOpenApprovals={vi.fn()}
        onBackgroundComplete={onBackgroundComplete}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'هدف قبل التبديل' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /إيقاف التشغيل/ })).toBeTruthy());

    // Simulate COMPANIES_SWITCH abortTeamStreams() -> main sends TEAM_STREAM_END { aborted: true }
    act(() => {
      endListener?.({ requestId: 'req_switch', aborted: true });
    });

    await waitFor(() => expect(screen.queryByRole('button', { name: /إيقاف التشغيل/ })).toBeNull());
    expect(onBackgroundComplete).not.toHaveBeenCalled();
    expect(screen.queryByText(/تعذر التنفيذ/)).toBeNull();

    // Now test pre-room_created Stop race: streamStart stays pending while user clicks Stop
    let resolveLateStart!: (v: { success: true; requestId: string }) => void;
    let sentClientRunId = '';
    mockApi.team.streamStart.mockImplementationOnce((req: any) => {
      sentClientRunId = req.clientRunId;
      return new Promise((resolve) => {
        resolveLateStart = resolve;
      });
    });

    fireEvent.change(screen.getByPlaceholderText(/اكتب توجيه متابعة على نفس الخطة/), { target: { value: 'هدف إيقاف مبكر' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال المتابعة/ }));

    await waitFor(() => expect(screen.getByRole('button', { name: /إيقاف التشغيل/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /إيقاف التشغيل/ }));

    // Resolve streamStart late after Stop -> MUST call streamStop with tempRunId (clientRunId), NOT null!
    await act(async () => {
      resolveLateStart({ success: true, requestId: 'req_late' });
    });

    await waitFor(() =>
      expect(mockApi.team.streamStop).toHaveBeenCalledWith('req_late', sentClientRunId),
    );
    expect(sentClientRunId).toMatch(/^run_/);
  });

  it('M9 & M10 regressions: conflict sibling stays unchecked/disabled after sibling A approval, and liveSynthesis renders during retryAgent', async () => {
    let startCall = 0;
    mockApi.team.streamStart.mockImplementation(async (req: any) => {
      startCall += 1;
      if (startCall === 1) {
        eventListener?.({
          requestId: 'req_m9_1',
          event: { type: 'room_created', roomId: 'room_m9', runId: 'run_m9', bundleId: 'run_m9', title: 'جولة تعارض' },
        });
        eventListener?.({
          requestId: 'req_m9_1',
          event: {
            type: 'team_finished',
            bundleId: 'run_m9',
            runId: 'run_m9',
            telemetry: { effort: 'deep' },
            summaries: [{ agentId: 'inv', agentName: 'خبير المخزون', summary: 'تقرير قديم' }],
            synthesis: 'الملخص القديم في الديسكتوب',
            drafts: [
              {
                id: 'd_a',
                tool: 'discount_create',
                action_type: 'discount_create',
                action_args: { product_name: 'شوز ص', discount_value: 15 },
                status: 'pending',
                conflictGroupId: 'cg_1',
              },
              {
                id: 'd_b',
                tool: 'discount_create',
                action_type: 'discount_create',
                action_args: { product_name: 'شوز ص', discount_value: 30 },
                status: 'pending',
                conflictGroupId: 'cg_1',
              },
              {
                id: 'd_c',
                tool: 'discount_create',
                action_type: 'discount_create',
                action_args: { product_name: 'شوز ع', discount_value: 10 },
                status: 'pending',
              },
            ],
            stopped: false,
          },
        });
        endListener?.({ requestId: 'req_m9_1' });
        return { success: true as const, requestId: 'req_m9_1' };
      }
      expect(req.retryRunId).toBe('run_m9');
      expect(req.effort).toBe('deep');
      return { success: true as const, requestId: 'req_m9_retry' };
    });

    render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'تعارض وريتراي' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByText('الملخص القديم في الديسكتوب')).toBeTruthy());

    const approvalSection = screen.getByLabelText('حزمة اعتمادات الفريق');
    expect(screen.getByRole('button', { name: /اعتماد الحزمة المحددة \(2\)/ })).toBeTruthy();

    const approveButtons = within(approvalSection).getAllByRole('button', { name: 'اعتماد' });
    fireEvent.click(approveButtons[0]);

    await waitFor(() => expect(screen.getByRole('button', { name: /اعتماد الحزمة المحددة \(1\)/ })).toBeTruthy());
    const remainingCheckboxes = within(approvalSection).getAllByRole('checkbox') as HTMLInputElement[];
    expect(remainingCheckboxes).toHaveLength(2);
    expect(remainingCheckboxes[0].checked).toBe(false);
    expect(remainingCheckboxes[0].disabled).toBe(true);
    expect(remainingCheckboxes[1].checked).toBe(true);
    expect(remainingCheckboxes[1].disabled).toBe(false);

    // Trigger retryAgent -> liveSynthesis MUST render over stale run.synthesis
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }));
    await waitFor(() => expect(mockApi.team.streamStart).toHaveBeenCalledTimes(2));

    act(() => {
      eventListener?.({
        requestId: 'req_m9_retry',
        event: {
          type: 'synthesis_delta',
          bundleId: 'run_m9',
          runId: 'run_m9',
          delta: 'تجميع حي أثناء إعادة تشغيل وكيل ديسكتوب...',
        },
      });
    });

    await waitFor(() => expect(screen.getByText(/تجميع حي أثناء إعادة تشغيل وكيل ديسكتوب/)).toBeTruthy());
    expect(screen.queryByText('الملخص القديم في الديسكتوب')).toBeNull();

    act(() => {
      eventListener?.({
        requestId: 'req_m9_retry',
        event: {
          type: 'team_finished',
          bundleId: 'run_m9',
          runId: 'run_m9',
          summaries: [{ agentId: 'inv', agentName: 'خبير المخزون', summary: 'تقرير محدث' }],
          synthesis: 'الملخص النهائي المحدث في الديسكتوب',
          drafts: [],
          stopped: false,
        },
      });
      endListener?.({ requestId: 'req_m9_retry' });
    });

    await waitFor(() => expect(screen.getByText('الملخص النهائي المحدث في الديسكتوب')).toBeTruthy());
  });

  it('M8 regression: rejects SVG attachment and removes optimistic placeholder card on pre-room_created streamStart failure', async () => {
    const { toast } = await import('sonner');
    mockApi.team.streamStart.mockResolvedValueOnce({
      success: false as const,
      error: 'حجم المرفقات يتجاوز الحد المسموح',
    });

    const { container } = render(<TeamRoomView agents={AGENTS} onOpenApprovals={vi.fn()} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain('image/png,image/jpeg,image/webp,image/gif');
    expect(fileInput.accept).not.toContain('image/*');

    const svgFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    fireEvent.change(fileInput, { target: { files: [svgFile] } });
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('PNG / JPEG / WebP / GIF')),
    );

    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: 'هدف فاشل مبكرًا' } });
    fireEvent.click(screen.getByRole('button', { name: /توجيه الفريق/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('حجم المرفقات يتجاوز الحد المسموح'));
    expect(screen.queryByText('تعذر التنفيذ')).toBeNull();
  });
});
