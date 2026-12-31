import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  Bot,
  CalendarClock,
  Check,
  FileSpreadsheet,
  Gauge,
  GitBranch,
  History,
  Loader2,
  Megaphone,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  PauseCircle,
  Pencil,
  Plus,
  Scale,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  AgentRecord,
  LookupItem,
  TeamApprovalDraft,
  TeamAttachment,
  TeamEffortLevel,
  TeamPlanStep,
  TeamRoomSummary,
  TeamRunRecord,
  TeamStreamEndEnvelope,
  TeamStreamEvent,
  TeamStreamEventEnvelope,
  TeamStreamRequest,
} from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { ComposerMenu } from '@/components/chat/ComposerMenu';
import { mentionAt, useLookup } from '@/components/chat/mentions';
import type { Mention } from '@/components/chat/mentions';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { TeamRoomRunCard, type DesktopLiveActivity } from './TeamRoomRunCard';
import { TeamRoomSchedulesPanel } from './TeamRoomSchedulesPanel';

const SAMPLE_GOALS = [
  {
    title: 'عرض نهاية الأسبوع للأصناف الراكدة',
    goal: 'جهّز عرض نهاية الأسبوع للأصناف الراكدة: افحص المخزون، اقترح كوبون خصم، وجهّز مسودة إعلان ورسالة متابعة.',
  },
  {
    title: 'خطة تقليل المرتجعات والشحنات المتأخرة',
    goal: 'راجع الشحنات المتأخرة والمرتجعات خلال آخر 7 أيام وجهّز خطة عملية لتقليل المرتجعات.',
  },
  {
    title: 'تحليل الحملات مقابل أسعار المنافسين',
    goal: 'حلّل أداء الحملات الإعلانية مقابل أسعار المنافسين واقترح خطة تحسين للأسبوع القادم.',
  },
];

const LOOKUP_ICONS = {
  order: Package,
  product: ShoppingBag,
  customer: User,
  agent: Bot,
  campaign: Megaphone,
  shipment: Truck,
};

export interface TeamRoomViewProps {
  agents: AgentRecord[];
  onOpenApprovals: () => void;
  onOpenAgent?: (agentId: string) => void;
  onRunningChange?: (running: boolean) => void;
  onBackgroundComplete?: (title: string, outcome: 'completed' | 'awaiting_plan' | 'awaiting_approval' | 'failed') => void;
}

const generateClientRunId = (): string =>
  `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const getDraftId = (draft: TeamApprovalDraft): string => String(draft.id || draft.draftId || '');

interface EventCursorState {
  epoch: number;
  seq: number;
  cursor: string;
}

function parseEventCursor(
  eventId?: string | number | null,
  fallbackSeq?: number,
  fallbackEpoch?: number,
): EventCursorState | null {
  if (typeof eventId === 'string') {
    const trimmed = eventId.trim();
    if (!trimmed) return null;
    const colon = trimmed.indexOf(':');
    if (colon !== -1) {
      const epoch = Number.parseInt(trimmed.slice(0, colon), 10);
      const seq = Number.parseInt(trimmed.slice(colon + 1), 10);
      if (Number.isFinite(epoch) && Number.isFinite(seq) && epoch >= 0 && seq > 0) {
        return { epoch, seq, cursor: `${epoch}:${seq}` };
      }
      return null;
    }
    const seq = Number.parseInt(trimmed, 10);
    if (Number.isFinite(seq) && seq > 0) {
      const epoch =
        typeof fallbackEpoch === 'number' && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
          ? Math.floor(fallbackEpoch)
          : 1;
      return { epoch, seq, cursor: fallbackEpoch !== undefined ? `${epoch}:${seq}` : String(seq) };
    }
    return null;
  }
  if (typeof eventId === 'number' && Number.isFinite(eventId) && eventId > 0) {
    const seq = Math.floor(eventId);
    const epoch =
      typeof fallbackEpoch === 'number' && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
        ? Math.floor(fallbackEpoch)
        : 1;
    return { epoch, seq, cursor: fallbackEpoch !== undefined ? `${epoch}:${seq}` : String(seq) };
  }
  if (typeof fallbackSeq === 'number' && Number.isFinite(fallbackSeq) && fallbackSeq > 0) {
    const seq = Math.floor(fallbackSeq);
    const epoch =
      typeof fallbackEpoch === 'number' && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
        ? Math.floor(fallbackEpoch)
        : 1;
    return { epoch, seq, cursor: fallbackEpoch !== undefined ? `${epoch}:${seq}` : String(seq) };
  }
  return null;
}

function isNewerCursor(next: EventCursorState, prev?: EventCursorState): boolean {
  if (!prev) return true;
  return next.epoch > prev.epoch || (next.epoch === prev.epoch && next.seq > prev.seq);
}

function resolveRunEffort(run: TeamRunRecord | undefined, fallback: TeamEffortLevel): TeamEffortLevel {
  const saved = run?.telemetry?.effort;
  return saved === 'fast' || saved === 'standard' || saved === 'deep' ? saved : fallback;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_SINGLE_IMAGE_DATA_URL_LEN = 2 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENTS_ENCODED_LEN = 4 * 1024 * 1024;

function getAttachmentEncodedLen(att: TeamAttachment): number {
  return att.type === 'image' ? att.data_url.length : att.text.length;
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read_error'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read_error'));
    reader.readAsText(file);
  });
}

export const TeamRoomView: React.FC<TeamRoomViewProps> = ({
  agents,
  onOpenApprovals,
  onOpenAgent,
  onRunningChange,
  onBackgroundComplete,
}) => {
  const [rooms, setRooms] = useState<TeamRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [subView, setSubView] = useState<'room' | 'schedules'>('room');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeRoomTitle, setActiveRoomTitle] = useState('غرفة الفريق (المنسّق الجماعي)');
  const [runs, setRuns] = useState<TeamRunRecord[]>([]);
  const [roomLoading, setRoomLoading] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [goal, setGoal] = useState('');
  const [reviewPlanFirst, setReviewPlanFirst] = useState(false);
  const [peerReview, setPeerReview] = useState(false);
  const [effort, setEffort] = useState<TeamEffortLevel>('standard');
  const [pauseForApprovals, setPauseForApprovals] = useState(false);
  const [attachments, setAttachments] = useState<TeamAttachment[]>([]);
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [liveActivities, setLiveActivities] = useState<Record<string, DesktopLiveActivity>>({});
  const [liveSynthesis, setLiveSynthesis] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cancellingCheckpointId, setCancellingCheckpointId] = useState<string | null>(null);

  const [mention, setMention] = useState<Mention | null>(null);
  const [mentionCursor, setMentionCursor] = useState(0);
  const lookupItems = useLookup(mention ? mention.query : null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activePickerAgents = useMemo(
    () => agents.filter((a) => String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE'),
    [agents],
  );

  const activeReqRef = useRef<string | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const activeRoomIdForStreamRef = useRef<string | null>(null);
  const roomCreatedRef = useRef(false);
  const activeIsExistingRunRef = useRef(false);
  const autoReconnectAttemptedRef = useRef(false);
  const lastEventIdByRunRef = useRef<Map<string, EventCursorState>>(new Map());
  const cancellingCheckpointIdsRef = useRef<Set<string>>(new Set());
  const streamEpochRef = useRef(0);
  const roomLoadReqRef = useRef(0);
  const onStreamOpenedRef = useRef<(() => void) | null>(null);
  const runningRef = useRef(false);
  const startingRef = useRef(false);
  const earlyEventsRef = useRef<TeamStreamEventEnvelope[]>([]);
  const earlyEndsRef = useRef<TeamStreamEndEnvelope[]>([]);
  const currentGoalTitleRef = useRef('');
  const lastOutcomeRef = useRef<'completed' | 'awaiting_plan' | 'awaiting_approval' | 'stopped' | 'failed' | null>(null);
  const manualStopRef = useRef(false);
  const finishStreamRef = useRef<(endErr?: string, aborted?: boolean) => void>(() => undefined);
  const onRunningChangeRef = useRef(onRunningChange);
  onRunningChangeRef.current = onRunningChange;
  const onBackgroundCompleteRef = useRef(onBackgroundComplete);
  onBackgroundCompleteRef.current = onBackgroundComplete;

  useEffect(() => {
    onRunningChangeRef.current?.(running);
  }, [running]);

  useEffect(() => {
    return () => {
      streamEpochRef.current += 1;
      const reqId = activeReqRef.current;
      activeReqRef.current = null;
      runningRef.current = false;
      startingRef.current = false;
      lastEventIdByRunRef.current.clear();
      if (reqId && bridge().team?.streamStop) {
        void bridge().team.streamStop(reqId, null).catch(() => null);
      }
      onRunningChangeRef.current?.(false);
    };
  }, []);

  const refreshRooms = useCallback(async () => {
    const team = bridge().team;
    if (!team?.listRooms) return;
    setRoomsLoading(true);
    try {
      const res = await team.listRooms();
      if (res.success) setRooms(res.rooms);
    } catch {
      // non-blocking
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshRooms();
  }, [refreshRooms]);

  const upsertRun = useCallback((runId: string, updater: (prev: TeamRunRecord) => TeamRunRecord, seed?: Partial<TeamRunRecord>) => {
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.id === runId);
      if (idx === -1) {
        const base: TeamRunRecord = {
          id: runId,
          roomId: seed?.roomId || '',
          goal: seed?.goal || '',
          mode: seed?.mode || 'execute',
          status: seed?.status || 'planning',
          rationale: seed?.rationale || '',
          plan: seed?.plan || [],
          contributions: seed?.contributions || [],
          synthesis: seed?.synthesis || '',
          conflicts: seed?.conflicts || [],
          nextSteps: seed?.nextSteps || [],
          drafts: seed?.drafts || [],
          error: seed?.error || null,
          createdAt: seed?.createdAt || new Date().toISOString(),
        };
        return [...prev, updater(base)];
      }
      const next = [...prev];
      next[idx] = updater(next[idx]);
      return next;
    });
  }, []);

  const handleStreamEvent = useCallback(
    (event: TeamStreamEvent) => {
      const seqRunId = event.runId || activeRunIdRef.current || '';
      const parsedCursor = parseEventCursor(event.eventId, event.seq, event.epoch);
      if (parsedCursor && seqRunId) {
        const prevCursor = lastEventIdByRunRef.current.get(seqRunId);
        if (isNewerCursor(parsedCursor, prevCursor)) {
          lastEventIdByRunRef.current.set(seqRunId, parsedCursor);
        }
      }
      if (event.type !== 'team_error' && onStreamOpenedRef.current) {
        const cb = onStreamOpenedRef.current;
        onStreamOpenedRef.current = null;
        cb();
      }
      if (event.type === 'room_created') {
        const prevTemp = activeRunIdRef.current;
        activeRunIdRef.current = event.runId;
        activeRoomIdForStreamRef.current = event.roomId;
        roomCreatedRef.current = true;
        setActiveRunId(event.runId);
        setActiveRoomId(event.roomId);
        setActiveRoomTitle(event.title || 'غرفة الفريق');
        currentGoalTitleRef.current = event.title || currentGoalTitleRef.current;
        if (prevTemp && prevTemp !== event.runId) {
          setRuns((prev) =>
            prev.map((r) =>
              r.id === prevTemp ? { ...r, id: event.runId, roomId: event.roomId, traceId: event.traceId ?? r.traceId } : r,
            ),
          );
        } else {
          upsertRun(event.runId, (r) => ({
            ...r,
            roomId: event.roomId || r.roomId,
            traceId: event.traceId ?? r.traceId,
          }));
        }
      } else if (event.type === 'plan_updated') {
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          status: r.status === 'planning' ? 'running' : r.status,
          plan: event.plan,
          rationale: event.rationale ?? r.rationale,
        }));
      } else if (event.type === 'plan_ready') {
        lastOutcomeRef.current = 'awaiting_plan';
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          status: 'awaiting_plan',
          mode: 'plan',
          plan: event.plan,
          rationale: event.rationale ?? r.rationale,
          telemetry: event.telemetry ?? r.telemetry,
        }));
      } else if (event.type === 'wave_decision') {
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => {
          const existing = r.waveDecisions || [];
          const isDup = existing.some(
            (d) =>
              (d.waveIndex ?? null) === (event.waveIndex ?? null) &&
              d.action === event.action &&
              (d.reason || '') === (event.reason || ''),
          );
          if (isDup) return r;
          return {
            ...r,
            waveDecisions: [
              ...existing,
              {
                waveIndex: event.waveIndex,
                action: event.action,
                reason: event.reason,
                skipAgentIds: event.skipAgentIds,
                updatedAgentIds: event.updatedAgentIds,
                spawnedAgentId: event.spawnedAgentId,
                verifierAgentId: event.verifierAgentId,
                source: event.source,
                ts: event.ts,
              },
            ],
          };
        });
      } else if (event.type === 'blackboard_updated') {
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({ ...r, blackboard: event.blackboard }));
      } else if (event.type === 'budget_updated') {
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          telemetry: event.telemetry,
          traceId: event.telemetry?.traceId ?? r.traceId,
        }));
      } else if (event.type === 'checkpoint_paused') {
        lastOutcomeRef.current = 'awaiting_approval';
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          status: 'awaiting_approval',
          traceId: event.traceId ?? r.traceId,
          plan: event.plan || r.plan,
          drafts: event.drafts ?? r.drafts,
          blackboard: event.blackboard ?? r.blackboard,
          telemetry: event.telemetry ?? r.telemetry,
          waveDecisions: event.waveDecisions ?? r.waveDecisions,
        }));
      } else if (event.type === 'agent_activity') {
        setLiveActivities((prev) => {
          const cur = prev[event.agentId] || {
            agentId: event.agentId,
            agentName: event.agentName,
            activeTool: null,
            toolsUsed: [],
            streamText: '',
          };
          const next = { ...cur, agentName: event.agentName };
          if (event.kind === 'tool_start' && event.tool) {
            next.activeTool = event.tool;
            if (!next.toolsUsed.includes(event.tool)) next.toolsUsed = [...next.toolsUsed, event.tool];
          } else if (event.kind === 'tool_end') {
            next.activeTool = null;
          } else if (event.kind === 'text_delta' && typeof event.delta === 'string') {
            next.streamText = event.replace ? event.delta : `${next.streamText}${event.delta}`;
          }
          return { ...prev, [event.agentId]: next };
        });
      } else if (event.type === 'agent_step_result') {
        setLiveActivities((prev) => {
          if (!(event.agentId in prev)) return prev;
          const next = { ...prev };
          delete next[event.agentId];
          return next;
        });
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          contributions: [
            ...r.contributions.filter(
              (c) => !(c.agentId === event.agentId && Boolean(c.isVerification) === Boolean(event.isVerification)),
            ),
            {
              agentId: event.agentId,
              agentName: event.agentName,
              role: event.role,
              subtask: event.subtask,
              summary: event.summary,
              failed: event.failed,
              stopped: event.stopped,
              error: event.error,
              toolsUsed: event.toolsUsed || [],
              durationMs: event.durationMs,
              threadId: event.threadId,
              isVerification: event.isVerification,
            },
          ],
        }));
      } else if (event.type === 'synthesis_delta') {
        setLiveSynthesis((prev) => (event.replace ? event.delta : `${prev}${event.delta}`));
      } else if (event.type === 'synthesis_result') {
        setLiveSynthesis('');
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          synthesis: event.summary,
          conflicts: event.conflicts || [],
          nextSteps: event.nextSteps || [],
        }));
      } else if (event.type === 'approval_bundle_created') {
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({ ...r, drafts: event.drafts || [] }));
      } else if (event.type === 'team_finished') {
        lastOutcomeRef.current = event.stopped ? 'stopped' : 'completed';
        setLiveSynthesis('');
        const rid = event.runId || activeRunIdRef.current || '';
        if (!rid) return;
        upsertRun(rid, (r) => ({
          ...r,
          status: event.stopped ? 'stopped' : 'completed',
          traceId: event.traceId ?? r.traceId,
          plan: event.plan || r.plan,
          contributions: event.summaries?.length ? event.summaries : r.contributions,
          synthesis: event.synthesis ?? r.synthesis,
          conflicts: event.conflicts ?? r.conflicts,
          nextSteps: event.nextSteps ?? r.nextSteps,
          drafts: event.drafts ?? r.drafts,
          blackboard: event.blackboard ?? r.blackboard,
          telemetry: event.telemetry ?? r.telemetry,
          waveDecisions: event.waveDecisions ?? r.waveDecisions,
        }));
      } else if (event.type === 'team_error') {
        lastOutcomeRef.current = 'failed';
        setError(event.error);
        const rid = event.runId || activeRunIdRef.current || '';
        if (rid) upsertRun(rid, (r) => ({ ...r, status: 'failed', error: event.error }));
      }
    },
    [upsertRun],
  );

  const reconcileRunFromDb = useCallback(
    async (
      runId: string,
      roomId: string | null,
      fallbackMsg: string,
      myEpoch: number,
      markFailedIfActive = true,
    ): Promise<boolean> => {
      if (roomId && bridge().team?.getRoom) {
        try {
          const fresh = await bridge().team.getRoom(roomId);
          if (streamEpochRef.current !== myEpoch || manualStopRef.current) return true;
          const freshRun = fresh?.success && fresh.room ? fresh.room.runs?.find((r) => r.id === runId) : undefined;
          if (freshRun && freshRun.status !== 'running' && freshRun.status !== 'planning') {
            setRuns(fresh.success && fresh.room ? fresh.room.runs || [] : []);
            runningRef.current = false;
            activeReqRef.current = null;
            manualStopRef.current = false;
            onStreamOpenedRef.current = null;
            setRunning(false);
            setLiveActivities({});
            setLiveSynthesis('');
            if (
              freshRun.status === 'completed' ||
              freshRun.status === 'awaiting_plan' ||
              freshRun.status === 'awaiting_approval' ||
              freshRun.status === 'failed'
            ) {
              onBackgroundCompleteRef.current?.(currentGoalTitleRef.current || 'خطة الفريق', freshRun.status);
            }
            void refreshRooms();
            return true;
          }
        } catch {
          // fall through to explicit failure below
        }
      }
      if (streamEpochRef.current !== myEpoch || manualStopRef.current) return true;
      if (markFailedIfActive) {
        runningRef.current = false;
        activeReqRef.current = null;
        manualStopRef.current = false;
        onStreamOpenedRef.current = null;
        setRunning(false);
        setLiveActivities({});
        setLiveSynthesis('');
        lastOutcomeRef.current = 'failed';
        setError(fallbackMsg);
        if (runId) {
          upsertRun(runId, (r) => ({
            ...r,
            status: r.status === 'completed' || r.status === 'stopped' ? r.status : 'failed',
            error: fallbackMsg,
          }));
        }
        onBackgroundCompleteRef.current?.(currentGoalTitleRef.current || 'خطة الفريق', 'failed');
        void refreshRooms();
      }
      return false;
    },
    [refreshRooms, upsertRun],
  );

  const finishStream = useCallback(
    (endErr?: string, aborted?: boolean) => {
      const myEpoch = streamEpochRef.current;
      const rid = activeRunIdRef.current;
      const roomIdForStream = activeRoomIdForStreamRef.current;
      const stoppedManually = manualStopRef.current;
      const outcome = lastOutcomeRef.current;
      const roomCreated = roomCreatedRef.current;
      const isExistingRun = activeIsExistingRunRef.current;

      if (aborted || stoppedManually) {
        runningRef.current = false;
        activeReqRef.current = null;
        manualStopRef.current = false;
        onStreamOpenedRef.current = null;
        setRunning(false);
        setLiveActivities({});
        setLiveSynthesis('');
        return;
      }

      if (!roomCreated && !isExistingRun && (endErr || outcome === null)) {
        const msg = endErr || 'تعذر تشغيل غرفة الفريق';
        runningRef.current = false;
        activeReqRef.current = null;
        onStreamOpenedRef.current = null;
        setRunning(false);
        setLiveActivities({});
        setLiveSynthesis('');
        if (rid) {
          setRuns((prev) => prev.filter((r) => r.id !== rid));
        }
        setError(msg);
        toast.error(msg);
        void refreshRooms();
        return;
      }

      if (endErr || outcome === null) {
        const fallbackMsg = endErr || 'انقطع الاتصال قبل اكتمال الجولة — أعد المحاولة أو حدّث الغرفة.';
        if (rid && roomCreated) {
          const reconnectFn = bridge().team?.streamReconnect;
          if (!autoReconnectAttemptedRef.current && reconnectFn) {
            autoReconnectAttemptedRef.current = true;
            const cursor: string | number = lastEventIdByRunRef.current.get(rid)?.cursor ?? 0;
            activeReqRef.current = null;
            startingRef.current = true;
            earlyEventsRef.current = [];
            earlyEndsRef.current = [];
            void (async () => {
              let res: { success: true; requestId: string } | { success: false; error: string } | undefined;
              try {
                res = await reconnectFn(rid, cursor);
              } catch {
                res = undefined;
              }
              if (streamEpochRef.current !== myEpoch || manualStopRef.current) {
                if (streamEpochRef.current === myEpoch) {
                  startingRef.current = false;
                  earlyEventsRef.current = [];
                  earlyEndsRef.current = [];
                }
                if (res?.success && bridge().team.streamStop) {
                  await bridge().team.streamStop(res.requestId, manualStopRef.current ? rid : null).catch(() => null);
                }
                return;
              }
              if (!res?.success) {
                startingRef.current = false;
                earlyEventsRef.current = [];
                earlyEndsRef.current = [];
                await reconcileRunFromDb(rid, roomIdForStream, fallbackMsg, myEpoch, true);
                return;
              }
              activeReqRef.current = res.requestId;
              startingRef.current = false;
              for (const env of earlyEventsRef.current) {
                if (env.requestId === res.requestId) handleStreamEvent(env.event);
              }
              earlyEventsRef.current = [];
              const finalEnd = earlyEndsRef.current.find((env) => env.requestId === res.requestId);
              earlyEndsRef.current = [];
              if (finalEnd) finishStreamRef.current(finalEnd.error, finalEnd.aborted);
            })();
            return;
          }
          activeReqRef.current = null;
          void reconcileRunFromDb(rid, roomIdForStream, fallbackMsg, myEpoch, true);
          return;
        }
        runningRef.current = false;
        activeReqRef.current = null;
        onStreamOpenedRef.current = null;
        setRunning(false);
        setLiveActivities({});
        setLiveSynthesis('');
        lastOutcomeRef.current = 'failed';
        setError(fallbackMsg);
        if (rid) {
          upsertRun(rid, (r) => ({
            ...r,
            status: r.status === 'completed' || r.status === 'stopped' ? r.status : 'failed',
            error: fallbackMsg,
          }));
        }
        onBackgroundCompleteRef.current?.(currentGoalTitleRef.current || 'خطة الفريق', 'failed');
        void refreshRooms();
        return;
      }

      runningRef.current = false;
      activeReqRef.current = null;
      manualStopRef.current = false;
      onStreamOpenedRef.current = null;
      setRunning(false);
      setLiveActivities({});
      setLiveSynthesis('');
      if (outcome && outcome !== 'stopped') {
        onBackgroundCompleteRef.current?.(currentGoalTitleRef.current || 'خطة الفريق', outcome);
      }
      void refreshRooms();
    },
    [handleStreamEvent, reconcileRunFromDb, refreshRooms, upsertRun],
  );
  finishStreamRef.current = finishStream;

  useEffect(() => {
    const api = bridge();
    if (!api.team) return;
    const offEvent = api.team.onEvent((envelope) => {
      if (startingRef.current) {
        earlyEventsRef.current.push(envelope);
        return;
      }
      if (envelope.requestId !== activeReqRef.current) return;
      handleStreamEvent(envelope.event);
    });
    const offEnd = api.team.onEnd((envelope) => {
      if (startingRef.current) {
        earlyEndsRef.current.push(envelope);
        return;
      }
      if (envelope.requestId !== activeReqRef.current) return;
      finishStream(envelope.error, envelope.aborted);
    });
    return () => {
      offEvent();
      offEnd();
    };
  }, [handleStreamEvent, finishStream]);

  const launchStream = useCallback(
    async (
      request: TeamStreamRequest,
      meta: { goalLabel: string; mode: 'execute' | 'plan'; existingRunId?: string | null; onOpened?: () => void },
    ) => {
      if (runningRef.current) return;
      const myEpoch = ++streamEpochRef.current;
      runningRef.current = true;
      setError(null);
      setRunning(true);
      setLiveActivities({});
      setLiveSynthesis('');
      manualStopRef.current = false;
      lastOutcomeRef.current = null;
      roomCreatedRef.current = Boolean(meta.existingRunId);
      activeIsExistingRunRef.current = Boolean(meta.existingRunId);
      autoReconnectAttemptedRef.current = false;
      activeRoomIdForStreamRef.current = request.roomId || activeRoomId || null;
      onStreamOpenedRef.current = meta.onOpened ?? null;
      currentGoalTitleRef.current = meta.goalLabel.slice(0, 64);

      if (meta.existingRunId) {
        lastEventIdByRunRef.current.delete(meta.existingRunId);
      }

      const clientRunId = meta.existingRunId ? undefined : generateClientRunId();
      const tempRunId = meta.existingRunId || clientRunId!;
      activeRunIdRef.current = tempRunId;
      setActiveRunId(tempRunId);

      if (!meta.existingRunId) {
        upsertRun(
          tempRunId,
          (r) => ({ ...r, status: 'planning', error: null }),
          { roomId: request.roomId || activeRoomId || '', goal: meta.goalLabel, mode: meta.mode, status: 'planning' },
        );
      } else {
        upsertRun(meta.existingRunId, (r) => ({ ...r, status: 'running', error: null }));
      }

      startingRef.current = true;
      earlyEventsRef.current = [];
      earlyEndsRef.current = [];

      const effectiveRequest: TeamStreamRequest = clientRunId ? { ...request, clientRunId } : request;
      const res = await bridge().team.streamStart(effectiveRequest);
      if (!res?.success) {
        if (streamEpochRef.current === myEpoch) {
          runningRef.current = false;
          startingRef.current = false;
          onStreamOpenedRef.current = null;
          earlyEventsRef.current = [];
          earlyEndsRef.current = [];
          setRunning(false);
          const msg = (res && !res.success && res.error) || 'تعذر تشغيل غرفة الفريق';
          setError(msg);
          toast.error(msg);
          if (!meta.existingRunId) {
            setRuns((prev) => prev.filter((r) => r.id !== tempRunId));
          } else {
            void reconcileRunFromDb(tempRunId, activeRoomIdForStreamRef.current, msg, myEpoch, false).then((restored) => {
              if (!restored) {
                upsertRun(tempRunId, (r) => ({ ...r, status: 'failed', error: msg }));
              }
            });
          }
        }
        return;
      }

      // If the user clicked Stop or unmounted/restarted while streamStart was in flight, cancel immediately.
      if (manualStopRef.current || streamEpochRef.current !== myEpoch) {
        if (streamEpochRef.current === myEpoch) {
          startingRef.current = false;
          onStreamOpenedRef.current = null;
          earlyEventsRef.current = [];
          earlyEndsRef.current = [];
        }
        if (bridge().team.streamStop) {
          await bridge().team.streamStop(res.requestId, manualStopRef.current ? tempRunId : null).catch(() => null);
        }
        return;
      }

      activeReqRef.current = res.requestId;
      startingRef.current = false;
      for (const env of earlyEventsRef.current) {
        if (env.requestId === res.requestId) handleStreamEvent(env.event);
      }
      earlyEventsRef.current = [];
      const finalEnd = earlyEndsRef.current.find((env) => env.requestId === res.requestId);
      earlyEndsRef.current = [];
      if (finalEnd) finishStream(finalEnd.error, finalEnd.aborted);
    },
    [activeRoomId, upsertRun, handleStreamEvent, finishStream, reconcileRunFromDb],
  );

  const reconnectToRun = useCallback(
    async (runId: string, goalLabel: string, resumeFromCursor = false, roomId?: string | null) => {
      const reconnectFn = bridge().team?.streamReconnect;
      if (!reconnectFn || runningRef.current) return;
      const myEpoch = ++streamEpochRef.current;
      runningRef.current = true;
      setError(null);
      setRunning(true);
      setLiveActivities({});
      setLiveSynthesis('');
      manualStopRef.current = false;
      lastOutcomeRef.current = null;
      roomCreatedRef.current = true;
      activeIsExistingRunRef.current = true;
      autoReconnectAttemptedRef.current = true;
      activeRoomIdForStreamRef.current = roomId || activeRoomId || null;
      onStreamOpenedRef.current = null;
      currentGoalTitleRef.current = goalLabel.slice(0, 64);
      activeRunIdRef.current = runId;
      setActiveRunId(runId);

      const cursor: string | number = resumeFromCursor
        ? (lastEventIdByRunRef.current.get(runId)?.cursor ?? 0)
        : 0;
      if (!resumeFromCursor) {
        lastEventIdByRunRef.current.delete(runId);
      }

      startingRef.current = true;
      earlyEventsRef.current = [];
      earlyEndsRef.current = [];

      const res = await reconnectFn(runId, cursor);
      if (!res?.success) {
        if (streamEpochRef.current === myEpoch) {
          startingRef.current = false;
          earlyEventsRef.current = [];
          earlyEndsRef.current = [];
          const msg = (res && !res.success && res.error) || 'تعذر إعادة الاتصال بالبث الحي للجولة.';
          toast.error(msg);
          await reconcileRunFromDb(runId, activeRoomIdForStreamRef.current, msg, myEpoch, true);
        }
        return;
      }

      // Guard late-resolving cancelled/superseded reconnect IPC starts
      if (manualStopRef.current || streamEpochRef.current !== myEpoch) {
        if (streamEpochRef.current === myEpoch) {
          startingRef.current = false;
          earlyEventsRef.current = [];
          earlyEndsRef.current = [];
        }
        if (bridge().team.streamStop) {
          await bridge().team.streamStop(res.requestId, manualStopRef.current ? runId : null).catch(() => null);
        }
        return;
      }

      activeReqRef.current = res.requestId;
      startingRef.current = false;
      for (const env of earlyEventsRef.current) {
        if (env.requestId === res.requestId) handleStreamEvent(env.event);
      }
      earlyEventsRef.current = [];
      const finalEnd = earlyEndsRef.current.find((env) => env.requestId === res.requestId);
      earlyEndsRef.current = [];
      if (finalEnd) finishStream(finalEnd.error, finalEnd.aborted);
    },
    [activeRoomId, handleStreamEvent, finishStream, reconcileRunFromDb],
  );

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 4 - attachments.length);
    const picked = Array.from(files).slice(0, remaining);
    const TEXT_EXT = /\.(csv|tsv|txt|md|json)$/i;
    const UNSUPPORTED_IMG_EXT = /\.(svg|bmp|heic|heif|ico|tiff?)$/i;
    let totalEncoded = attachments.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);

    for (const file of picked) {
      const mime = String(file.type || '').toLowerCase();
      if (mime.startsWith('image/') || UNSUPPORTED_IMG_EXT.test(file.name)) {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
          toast.error(`صيغة الصورة «${file.name}» غير مدعومة — الصيغ المسموحة فقط: PNG / JPEG / WebP / GIF`);
          continue;
        }
        if (file.size > MAX_SINGLE_IMAGE_DATA_URL_LEN) {
          toast.error(`الصورة «${file.name}» أكبر من الحد المسموح (1.5 ميجابايت للصورة الواحدة)`);
          continue;
        }
        let dataUrl = '';
        try {
          dataUrl = await readFileAsDataURL(file);
        } catch {
          toast.error(`تعذر قراءة الصورة «${file.name}»`);
          continue;
        }
        if (!dataUrl) continue;
        if (dataUrl.length > MAX_SINGLE_IMAGE_DATA_URL_LEN) {
          toast.error(`الصورة «${file.name}» تتجاوز الحد الأقصى المسموح (1.5 ميجابايت للصورة الواحدة)`);
          continue;
        }
        if (totalEncoded + dataUrl.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) {
          toast.error('إجمالي حجم المرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت)');
          continue;
        }
        totalEncoded += dataUrl.length;
        setAttachments((prev) => {
          const prevTotal = prev.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);
          if (prev.length >= 4 || prevTotal + dataUrl.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) return prev;
          return [...prev, { type: 'image', name: file.name, mime_type: mime, data_url: dataUrl }];
        });
        continue;
      }
      if (mime.startsWith('text/') || mime === 'application/json' || TEXT_EXT.test(file.name)) {
        if (file.size > 512 * 1024) {
          toast.error(`الملف «${file.name}» أكبر من 512 كيلوبايت`);
          continue;
        }
        let text = '';
        try {
          text = (await readFileAsText(file)).trim();
        } catch {
          toast.error(`تعذر قراءة الملف «${file.name}»`);
          continue;
        }
        if (!text) continue;
        const clipped = text.slice(0, 14_000);
        if (totalEncoded + clipped.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) {
          toast.error('إجمالي حجم المرفقات يتجاوز الحد الأقصى المسموح (4 ميجابايت)');
          continue;
        }
        totalEncoded += clipped.length;
        setAttachments((prev) => {
          const prevTotal = prev.reduce((sum, att) => sum + getAttachmentEncodedLen(att), 0);
          if (prev.length >= 4 || prevTotal + clipped.length > MAX_TOTAL_ATTACHMENTS_ENCODED_LEN) return prev;
          return [
            ...prev,
            {
              type: 'document',
              name: file.name,
              mime_type: mime || 'text/plain',
              text: clipped,
              sizeBytes: file.size,
            },
          ];
        });
        continue;
      }
      toast.error('الملفات المدعومة: صور PNG / JPEG / WebP / GIF أو ملفات CSV / TXT / JSON / MD');
    }
  };

  const startRun = async (customGoal?: string) => {
    const text = (customGoal ?? goal).trim();
    if (!text || running) return;
    const pickedAttachments = [...attachments];
    await launchStream(
      {
        goal: text,
        agentIds: selectedIds.length ? selectedIds : undefined,
        roomId: activeRoomId,
        mode: reviewPlanFirst ? 'plan' : 'execute',
        peerReview,
        effort,
        pauseForApprovals,
        attachments: pickedAttachments.length ? pickedAttachments : undefined,
      },
      {
        goalLabel: text,
        mode: reviewPlanFirst ? 'plan' : 'execute',
        onOpened: () => {
          setGoal('');
          setAttachments([]);
          setMention(null);
        },
      },
    );
  };

  const stopRun = async () => {
    const reqId = activeReqRef.current;
    const runId = activeRunIdRef.current;
    streamEpochRef.current += 1;
    manualStopRef.current = true;
    lastOutcomeRef.current = 'stopped';
    runningRef.current = false;
    startingRef.current = false;
    onStreamOpenedRef.current = null;
    const serverRunId = runId || null;
    if ((reqId || serverRunId) && bridge().team.streamStop) {
      await bridge().team.streamStop(reqId || '', serverRunId).catch(() => null);
    }
    activeReqRef.current = null;
    setRunning(false);
    setLiveActivities({});
    setLiveSynthesis('');
    if (runId) {
      upsertRun(runId, (r) => ({ ...r, status: r.status === 'completed' ? 'completed' : 'stopped' }));
    }
    toast.info('تم إيقاف التشغيل والاحتفاظ بالمساهمات المكتملة');
    void refreshRooms();
  };

  const executeApprovedPlan = async (runId: string, editedSteps: TeamPlanStep[]) => {
    const target = runs.find((r) => r.id === runId);
    if (!target) return;
    await launchStream(
      {
        goal: target.goal,
        roomId: target.roomId || activeRoomId,
        resumeRunId: runId,
        mode: 'execute',
        peerReview,
        effort: resolveRunEffort(target, effort),
        pauseForApprovals,
        approvedPlan: editedSteps,
      },
      { goalLabel: target.goal, mode: 'execute', existingRunId: runId },
    );
  };

  const resumeCheckpoint = async (runId: string) => {
    const target = runs.find((r) => r.id === runId);
    if (!target) return;
    await launchStream(
      {
        roomId: target.roomId || activeRoomId,
        resumeCheckpointRunId: runId,
        effort: resolveRunEffort(target, effort),
      },
      { goalLabel: target.goal, mode: 'execute', existingRunId: runId },
    );
  };

  const cancelCheckpoint = async (runId: string) => {
    if (!runId || cancellingCheckpointIdsRef.current.has(runId)) return;
    cancellingCheckpointIdsRef.current.add(runId);
    setCancellingCheckpointId(runId);
    try {
      let stopped = false;
      let errMsg = 'تعذر إلغاء الموجات المتبقية على الخادم';
      if (bridge().team.streamStop) {
        const res = await bridge().team.streamStop('', runId);
        if (res?.success && res.stopped) {
          stopped = true;
        } else if (res && !res.success && res.error) {
          errMsg = res.error;
        }
      } else if (bridge().team.cancelRun) {
        const res = await bridge().team.cancelRun(runId);
        if (res?.success && res.cancelled) {
          stopped = true;
        } else if (res && !res.success && res.error) {
          errMsg = res.error;
        }
      }
      if (!stopped) {
        throw new Error(errMsg);
      }
      upsertRun(runId, (r) => ({ ...r, status: 'stopped' }));
      toast.info('تم إلغاء الموجات المتبقية والاحتفاظ بالنتائج المكتملة');
      void refreshRooms();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'تعذر إلغاء الموجات المتبقية');
    } finally {
      cancellingCheckpointIdsRef.current.delete(runId);
      setCancellingCheckpointId((cur) => (cur === runId ? null : cur));
    }
  };

  const retryAgent = async (runId: string, agentId: string) => {
    const target = runs.find((r) => r.id === runId);
    if (!target) return;
    await launchStream(
      {
        goal: target.goal,
        roomId: target.roomId || activeRoomId,
        retryRunId: runId,
        retryAgentId: agentId,
        peerReview,
        effort: resolveRunEffort(target, effort),
      },
      { goalLabel: target.goal, mode: 'execute', existingRunId: runId },
    );
  };

  const decideDraft = async (runId: string, draft: TeamApprovalDraft, approved: boolean, silent = false) => {
    const draftId = getDraftId(draft);
    const res = await bridge().approvals.decide({
      id: draftId,
      approved,
      threadId: draft.threadId,
      tool: draft.tool || draft.action_type,
      agentId: draft.agentId,
      reason: approved ? 'اعتماد من غرفة الفريق' : 'رفض من غرفة الفريق',
    });
    if (!res.success) {
      toast.error(res.error || 'تعذر تسجيل القرار');
      throw new Error(res.error || 'تعذر تسجيل القرار');
    }
    const nextStatus: 'approved' | 'rejected' | 'failed' = !approved
      ? 'rejected'
      : res.failed
        ? 'failed'
        : 'approved';

    setRuns((prev) =>
      prev.map((r) =>
        r.id !== runId
          ? r
          : {
              ...r,
              drafts: r.drafts.map((d) =>
                getDraftId(d) === draftId ? { ...d, status: nextStatus, decisionNote: res.note || d.decisionNote } : d,
              ),
            },
      ),
    );
    if (bridge().team.syncDraftDecision) {
      await bridge().team.syncDraftDecision(runId, draftId, nextStatus, res.note).catch(() => null);
    }
    if (!silent) {
      if (nextStatus === 'approved') toast.success('تم اعتماد الإجراء وتنفيذه');
      else if (nextStatus === 'rejected') toast.info('تم رفض الإجراء');
      else toast.error(res.note || 'تم الاعتماد لكن فشل التنفيذ');
      void refreshRooms();
    } else if (nextStatus === 'failed') {
      toast.error(res.note || 'تم الاعتماد لكن فشل التنفيذ');
    }
  };

  const openSavedRoom = async (roomId: string) => {
    if (running) {
      toast.warning('أوقف الجولة الجارية أو انتظر انتهاءها قبل التبديل لغرفة أخرى');
      return;
    }
    if (!bridge().team.getRoom) return;
    const reqId = ++roomLoadReqRef.current;
    setRoomLoading(true);
    setError(null);
    try {
      const res = await bridge().team.getRoom(roomId);
      if (reqId !== roomLoadReqRef.current) return;
      if (!res.success || !res.room) {
        toast.error((!res.success && res.error) || 'تعذر فتح الغرفة');
        return;
      }
      setActiveRoomId(res.room.id);
      setActiveRoomTitle(res.room.title);
      setRuns(res.room.runs || []);
      setSelectedIds(res.room.selectedAgentIds || []);
      const liveRun = [...(res.room.runs || [])].reverse().find(
        (r) => r.status === 'running' || r.status === 'planning',
      );
      if (liveRun) {
        void reconnectToRun(liveRun.id, liveRun.goal || res.room.title, false, res.room.id);
      }
    } catch {
      if (reqId === roomLoadReqRef.current) toast.error('تعذر فتح الغرفة');
    } finally {
      if (reqId === roomLoadReqRef.current) setRoomLoading(false);
    }
  };

  const deleteSavedRoom = async (roomId: string) => {
    if (running && roomId === activeRoomId) {
      toast.warning('أوقف الجولة الجارية قبل حذف هذه الغرفة');
      return;
    }
    if (!bridge().team.deleteRoom) return;
    const res = await bridge().team.deleteRoom(roomId);
    if (res.success) {
      if (roomId === activeRoomId) {
        setActiveRoomId(null);
        setActiveRoomTitle('غرفة الفريق (المنسّق الجماعي)');
        setRuns([]);
      }
      await refreshRooms();
      toast.success('تم حذف الغرفة');
    } else {
      toast.error(res.error || 'تعذر حذف الغرفة');
    }
  };

  const commitRenameRoom = async (roomId: string) => {
    const trimmed = editingTitle.trim();
    setEditingRoomId(null);
    if (!trimmed || !bridge().team.renameRoom) return;
    const res = await bridge().team.renameRoom(roomId, trimmed);
    if (res.success) {
      if (roomId === activeRoomId) setActiveRoomTitle(trimmed);
      await refreshRooms();
      toast.success('تم تعديل عنوان الغرفة');
    } else {
      toast.error(res.error || 'تعذر تعديل العنوان');
    }
  };

  const cancelPlannedRun = async (runId: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== runId));
    if (runId && bridge().team.cancelRun) {
      await bridge().team.cancelRun(runId).catch(() => null);
      void refreshRooms();
    }
  };

  const startNewRoom = () => {
    if (running) {
      toast.warning('أوقف الجولة الجارية أولًا قبل فتح غرفة جديدة');
      return;
    }
    roomLoadReqRef.current += 1;
    setActiveRoomId(null);
    setActiveRoomTitle('غرفة الفريق (المنسّق الجماعي)');
    setRuns([]);
    setError(null);
  };

  const toggleAgent = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const menuItems = useMemo(() => {
    if (!lookupItems) return [];
    return lookupItems.map((item: LookupItem) => {
      const Icon = LOOKUP_ICONS[item.kind] || AtSign;
      return {
        key: `${item.kind}:${item.id}`,
        icon: <Icon className="size-4 shrink-0 text-petrol" />,
        title: item.title,
        detail: item.detail,
        item,
      };
    });
  }, [lookupItems]);

  const insertMention = (idx: number) => {
    const picked = menuItems[idx];
    if (!picked || !mention) return;
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? goal.length;
    const before = goal.slice(0, mention.start);
    const after = goal.slice(caret);
    setGoal(`${before}${picked.item.text} ${after}`);
    setMention(null);
    window.requestAnimationFrame(() => {
      const pos = before.length + picked.item.text.length + 1;
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame-stage">
      <PageHeader>
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          aria-label={historyOpen ? 'إخفاء سجل الغرف' : 'إظهار سجل الغرف'}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          {historyOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
        </button>
        <Users className="ms-1 size-5 text-petrol" />
        <h1 className="ms-2 flex-1 truncate text-lg font-semibold text-foreground">
          {subView === 'schedules' ? 'الجولات المجدولة للفريق' : activeRoomTitle}
        </h1>
        <div className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSubView('room')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors cursor-pointer',
              subView === 'room' ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Users className="size-3.5" />
            غرفة الفريق
          </button>
          <button
            type="button"
            onClick={() => setSubView('schedules')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors cursor-pointer',
              subView === 'schedules' ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <CalendarClock className="size-3.5" />
            الجولات المجدولة
          </button>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSubView('room');
            startNewRoom();
          }}
        >
          <Plus className="size-3.5" />
          غرفة جديدة
        </Button>
      </PageHeader>

      {subView === 'schedules' ? (
        <TeamRoomSchedulesPanel
          agents={agents}
          onOpenRoom={(roomId) => {
            setSubView('room');
            void openSavedRoom(roomId);
          }}
        />
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {historyOpen && (
          <aside className="flex w-60 shrink-0 flex-col border-e border-border/70 bg-canvas overflow-hidden">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <History className="size-3.5" />
                سجل غرف الفريق
              </span>
              {roomsLoading && <Loader2 className="size-3 animate-spin" />}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
              {rooms.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">لا توجد غرف محفوظة بعد</p>
              ) : (
                rooms.map((room) => (
                  <div
                    key={room.id}
                    className={cn(
                      'group flex items-start gap-1 rounded-lg border p-2 transition-colors',
                      room.id === activeRoomId
                        ? 'border-petrol/40 bg-petrol-tint/30'
                        : 'border-transparent hover:bg-surface-hover',
                    )}
                  >
                    {editingRoomId === room.id ? (
                      <div className="flex flex-1 items-center gap-1 min-w-0">
                        <input
                          type="text"
                          value={editingTitle}
                          autoFocus
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitRenameRoom(room.id);
                            if (e.key === 'Escape') setEditingRoomId(null);
                          }}
                          className="h-7 flex-1 min-w-0 rounded border border-petrol bg-surface px-2 text-xs text-foreground focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void commitRenameRoom(room.id)}
                          aria-label="حفظ العنوان"
                          className="p-1 text-petrol cursor-pointer"
                        >
                          <Check className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingRoomId(null)}
                          aria-label="إلغاء"
                          className="p-1 text-muted-foreground cursor-pointer"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void openSavedRoom(room.id)}
                          className="min-w-0 flex-1 text-start space-y-0.5 cursor-pointer"
                        >
                          <p className="truncate text-xs font-medium text-foreground">{room.title}</p>
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span>{room.runCount ?? 0} جولة</span>
                            {room.pendingDraftsCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-petrol font-medium">
                                <ShieldCheck className="size-3" />
                                {room.pendingDraftsCount}
                              </span>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRoomId(room.id);
                              setEditingTitle(room.title);
                            }}
                            aria-label="إعادة تسمية"
                            className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSavedRoom(room.id)}
                            aria-label="حذف الغرفة"
                            className="p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-5">
            <div className="mx-auto max-w-[920px] space-y-5">
              {error && (
                <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span className="flex-1">{error}</span>
                  <button type="button" onClick={() => setError(null)} className="text-xs underline cursor-pointer">
                    إغلاق
                  </button>
                </div>
              )}

              {roomLoading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  جاري تحميل سجل الجولات…
                </div>
              ) : runs.length === 0 ? (
                <div className="space-y-5 py-4">
                  <div className="text-center space-y-1.5">
                    <h2 className="text-base font-semibold text-foreground">وجّه هدفًا واحدًا ليتعاون عليه فريق الوكلاء</h2>
                    <p className="text-xs text-muted-foreground">
                      يوزّع المنسّق المهام في موجات متوازية، يمرّر نتائج كل مرحلة للتالية، ويقدّم ملخصًا تنفيذيًا موحّدًا وحزمة اعتمادات.
                    </p>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    {SAMPLE_GOALS.map((sample, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={running}
                        title={sample.goal}
                        onClick={() => setGoal(sample.goal)}
                        className="rounded-xl border border-border/80 bg-card p-3.5 text-start space-y-1.5 transition-colors hover:border-petrol/50 cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-petrol">
                          <Sparkles className="size-3.5 shrink-0" />
                          <span>{sample.title}</span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">{sample.goal}</p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                runs.map((run) => (
                  <TeamRoomRunCard
                    key={run.id}
                    run={run}
                    agents={agents}
                    isLive={running && run.id === activeRunId}
                    liveActivities={running && run.id === activeRunId ? liveActivities : {}}
                    liveSynthesis={running && run.id === activeRunId ? liveSynthesis : ''}
                    busy={running || cancellingCheckpointId === run.id}
                    onExecutePlan={(rid, steps) => void executeApprovedPlan(rid, steps)}
                    onCancelPlan={(rid) => void cancelPlannedRun(rid)}
                    onResumeCheckpoint={(rid) => void resumeCheckpoint(rid)}
                    onCancelCheckpoint={(rid) => void cancelCheckpoint(rid)}
                    onRetryAgent={(rid, aid) => void retryAgent(rid, aid)}
                    onOpenAgent={onOpenAgent}
                    onOpenApprovals={onOpenApprovals}
                    onDecideDraft={decideDraft}
                    onBulkDecideComplete={() => void refreshRooms()}
                  />
                ))
              )}
            </div>
          </div>

          {/* Sticky Composer */}
          <div className="shrink-0 border-t border-border/70 bg-frame-stage px-6 py-3">
            <div className="relative mx-auto max-w-[920px] rounded-2xl border border-border/80 bg-card p-3.5 space-y-3 shadow-xs">
              {mention && (
                <ComposerMenu
                  label="إشارة سريعة"
                  items={menuItems}
                  note={mention.query.length < 2 ? 'اكتب حرفين على الأقل للبحث في الطلبات والمنتجات والحملات والوكلاء' : 'لا توجد نتائج مطابقة'}
                  cursor={mentionCursor}
                  onCursor={setMentionCursor}
                  onPick={insertMention}
                />
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">الفريق المشارك:</span>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setSelectedIds([])}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                    selectedIds.length === 0 ? 'border-petrol bg-petrol-tint font-medium text-petrol' : 'border-border/70 text-muted-foreground hover:text-foreground',
                  )}
                >
                  تلقائي ذكي (حسب الهدف)
                </button>
                {activePickerAgents.map((agent) => {
                  const active = selectedIds.includes(agent.id);
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      disabled={running}
                      onClick={() => toggleAgent(agent.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border py-0.5 pe-2.5 ps-1 text-[12px] transition-colors cursor-pointer',
                        active ? 'border-petrol bg-petrol-tint font-medium text-petrol' : 'border-border/70 text-foreground hover:bg-surface-hover',
                      )}
                    >
                      <AgentFace agent={agent} size={20} />
                      <span>{agentTitle(agent).name}</span>
                    </button>
                  );
                })}
              </div>

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att, idx) =>
                    att.type === 'image' ? (
                      <div key={`${att.name}-${idx}`} className="relative size-14 overflow-hidden rounded-lg border border-border bg-surface-subtle">
                        <img src={att.data_url} alt={att.name} className="size-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`إزالة ${att.name}`}
                          className="absolute top-0.5 end-0.5 rounded-full bg-card/90 p-0.5 text-foreground shadow hover:bg-destructive hover:text-white cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={`${att.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-subtle px-2.5 py-1.5 text-xs text-foreground"
                      >
                        <FileSpreadsheet className="size-3.5 shrink-0 text-petrol" />
                        <span className="max-w-[160px] truncate font-medium">{att.name}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`إزالة ${att.name}`}
                          className="rounded p-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ),
                  )}
                </div>
              )}

              <textarea
                ref={textareaRef}
                rows={runs.length > 0 ? 2 : 3}
                value={goal}
                disabled={running}
                onChange={(e) => {
                  setGoal(e.target.value);
                  setMention(mentionAt(e.target.value, e.target.selectionStart));
                  setMentionCursor(0);
                }}
                onKeyDown={(e) => {
                  if (mention && menuItems.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionCursor((c) => (c + 1) % menuItems.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionCursor((c) => (c - 1 + menuItems.length) % menuItems.length);
                      return;
                    }
                    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                      e.preventDefault();
                      insertMention(mentionCursor);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setMention(null);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void startRun();
                  }
                }}
                placeholder={
                  runs.length > 0
                    ? 'اكتب توجيه متابعة على نفس الخطة… استخدم @ للإشارة لوكيل أو طلب أو منتج أو حملة'
                    : 'اكتب هدفًا تجاريًا مركّبًا ليتعاون عليه الفريق… استخدم @ للإشارة لوكيل أو طلب أو منتج أو حملة'
                }
                className="w-full resize-none rounded-xl border border-border/70 bg-surface p-3 text-[15px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,.csv,.tsv,.txt,.md,.json,text/csv,text/plain,application/json"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={running || attachments.length >= 4}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40"
                  >
                    <Paperclip className="size-3.5" />
                    إرفاق ملف / صورة
                  </button>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => {
                      const el = textareaRef.current;
                      const next = goal.endsWith(' ') || !goal ? `${goal}@` : `${goal} @`;
                      setGoal(next);
                      setMention({ start: next.length - 1, query: '' });
                      window.requestAnimationFrame(() => {
                        el?.focus();
                        el?.setSelectionRange(next.length, next.length);
                      });
                    }}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <AtSign className="size-3.5" />
                    إشارة @
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reviewPlanFirst}
                      disabled={running}
                      onChange={(e) => setReviewPlanFirst(e.target.checked)}
                      className="size-3.5 accent-petrol cursor-pointer"
                    />
                    <GitBranch className="size-3 text-petrol" />
                    مراجعة الخطة قبل التنفيذ
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={peerReview}
                      disabled={running}
                      onChange={(e) => setPeerReview(e.target.checked)}
                      className="size-3.5 accent-petrol cursor-pointer"
                    />
                    <Scale className="size-3 text-petrol" />
                    مراجعة متبادلة للتعارضات
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={pauseForApprovals}
                      disabled={running}
                      onChange={(e) => setPauseForApprovals(e.target.checked)}
                      className="size-3.5 accent-petrol cursor-pointer"
                    />
                    <PauseCircle className="size-3 text-petrol" />
                    إيقاف للاعتماد بين الموجات
                  </label>
                  <div
                    role="group"
                    aria-label="الجهد:"
                    className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-surface-subtle p-0.5"
                  >
                    <Gauge className="size-3 text-muted-foreground ms-1 me-0.5" />
                    {(['fast', 'standard', 'deep'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        disabled={running}
                        aria-pressed={effort === lvl}
                        onClick={() => setEffort(lvl)}
                        className={cn(
                          'rounded-md px-2 py-0.5 text-[11px] transition-colors cursor-pointer',
                          effort === lvl ? 'bg-card font-semibold text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {lvl === 'fast' ? 'سريع' : lvl === 'deep' ? 'عميق' : 'قياسي'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                    Ctrl + Enter
                  </span>
                  {running ? (
                    <Button size="md" variant="destructive" onClick={() => void stopRun()}>
                      <Square className="size-3.5" />
                      إيقاف التشغيل
                    </Button>
                  ) : (
                    <Button size="md" disabled={!goal.trim()} onClick={() => void startRun()}>
                      <Send className="size-4" />
                      {reviewPlanFirst ? 'تجهيز الخطة' : runs.length > 0 ? 'إرسال المتابعة' : 'توجيه الفريق'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
