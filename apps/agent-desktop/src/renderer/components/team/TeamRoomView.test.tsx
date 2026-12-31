import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRecord, TeamStreamEndEnvelope, TeamStreamEventEnvelope } from '@shared/contract';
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
  const listRooms = vi.fn(async () => ({ success: true as const, rooms: [] }));
  const getRoom = vi.fn();
  const renameRoom = vi.fn();
  const deleteRoom = vi.fn(async () => ({ success: true as const }));
  const syncDraftDecision = vi.fn(async () => ({ success: true as const }));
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
});
