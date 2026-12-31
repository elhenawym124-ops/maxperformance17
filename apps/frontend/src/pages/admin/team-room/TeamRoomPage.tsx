import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  GitBranch,
  History,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import {
  cancelPlannedTeamRun,
  decideTeamDraft,
  deleteTeamRoom,
  fetchActiveTeamAgents,
  getTeamRoom,
  listTeamRooms,
  reconnectTeamRunStream,
  renameTeamRoom,
  stopTeamRun,
  streamTeamOrchestration,
  type StreamTeamPayload,
} from "./teamRoomApi";
import { TeamRoomSidebar } from "./TeamRoomSidebar";
import { TeamRoomComposer } from "./TeamRoomComposer";
import { TeamRunView } from "./TeamRunView";
import { TeamOrgMapPanel } from "./TeamOrgMapPanel";
import { TeamRoomSchedulesPanel } from "./TeamRoomSchedulesPanel";
import { useTeamRoomI18n } from "./teamRoomI18n";
import type {
  TeamAgent,
  TeamApprovalDraft,
  TeamAttachment,
  TeamEffortLevel,
  TeamLiveActivity,
  TeamPlanStep,
  TeamRoomSummary,
  TeamRun,
  TeamStreamEvent,
} from "./types";

const SAMPLE_GOALS = [
  {
    title: "عرض للأصناف الراكدة من المخزون حتى الإعلان",
    goal: "جهّز عرض نهاية الأسبوع للأصناف الراكدة: افحص المخزون والكميات المتبقية، اقترح كوبون خصم يحافظ على الهامش، وجهّز مسودة إعلان ورسالة متابعة.",
  },
  {
    title: "تحليل المرتجعات والشحنات المتأخرة",
    goal: "راجع الشحنات المتأخرة والمرتجعات خلال آخر 7 أيام، حدّد أكثر المناطق أو شركات الشحن تسببًا في التأخير، وجهّز خطة عملية لتقليل المرتجعات.",
  },
  {
    title: "مقارنة الحملات بأسعار المنافسين",
    goal: "حلّل أداء الحملات الإعلانية الحالية مقابل أسعار وعروض المنافسين، وحدّد المنتجات الأعلى فرصة لزيادة المبيعات مع خطة تحسين للأسبوع القادم.",
  },
];

export interface TeamRoomPageProps {
  companyIdOverride?: string | null;
}

const generateClientRunId = (): string =>
  `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const getDraftId = (draft: TeamApprovalDraft): string => String(draft.id || draft.draftId || "");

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
  if (typeof eventId === "string") {
    const trimmed = eventId.trim();
    if (!trimmed) return null;
    const colon = trimmed.indexOf(":");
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
      const epoch = typeof fallbackEpoch === "number" && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
        ? Math.floor(fallbackEpoch)
        : 1;
      return { epoch, seq, cursor: fallbackEpoch !== undefined ? `${epoch}:${seq}` : String(seq) };
    }
    return null;
  }
  if (typeof eventId === "number" && Number.isFinite(eventId) && eventId > 0) {
    const seq = Math.floor(eventId);
    const epoch = typeof fallbackEpoch === "number" && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
      ? Math.floor(fallbackEpoch)
      : 1;
    return { epoch, seq, cursor: fallbackEpoch !== undefined ? `${epoch}:${seq}` : String(seq) };
  }
  if (typeof fallbackSeq === "number" && Number.isFinite(fallbackSeq) && fallbackSeq > 0) {
    const seq = Math.floor(fallbackSeq);
    const epoch = typeof fallbackEpoch === "number" && Number.isFinite(fallbackEpoch) && fallbackEpoch >= 0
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

function resolveRunEffort(run: TeamRun | undefined, fallback: TeamEffortLevel): TeamEffortLevel {
  const saved = run?.telemetry?.effort;
  return saved === "fast" || saved === "standard" || saved === "deep" ? saved : fallback;
}

interface StreamReducerContext {
  runId: string;
  roomId: string;
  roomCreated: boolean;
  opened: boolean;
  receivedTerminal: boolean;
  onOpened?: () => void;
}

export default function TeamRoomPage({ companyIdOverride = null }: TeamRoomPageProps = {}) {
  const navigate = useNavigate();
  const { dir, t } = useTeamRoomI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
  const activeTab: "room" | "schedules" | "map" =
    viewParam === "map" ? "map" : viewParam === "schedules" ? "schedules" : "room";
  const initialRoomParam = searchParams.get("room");

  const [agents, setAgents] = useState<TeamAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [rooms, setRooms] = useState<TeamRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(companyIdOverride ? null : initialRoomParam);
  const [activeRoomTitle, setActiveRoomTitle] = useState<string>("غرفة الفريق");
  const [runs, setRuns] = useState<TeamRun[]>([]);
  const [roomLoading, setRoomLoading] = useState(false);

  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [goal, setGoal] = useState("");
  const [reviewPlanFirst, setReviewPlanFirst] = useState(false);
  const [peerReview, setPeerReview] = useState(false);
  const [effort, setEffort] = useState<TeamEffortLevel>("standard");
  const [pauseForApprovals, setPauseForApprovals] = useState(false);
  const [attachments, setAttachments] = useState<TeamAttachment[]>([]);

  const [running, setRunning] = useState(false);
  const [runningRoomId, setRunningRoomId] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [liveActivities, setLiveActivities] = useState<Record<string, TeamLiveActivity>>({});
  const [liveSynthesis, setLiveSynthesis] = useState("");
  const [pageError, setPageError] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [cancellingCheckpointIds, setCancellingCheckpointIds] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const manualStopRef = useRef(false);
  const activeRunIdRef = useRef<string | null>(null);
  const lastEventIdByRunRef = useRef<Map<string, EventCursorState>>(new Map());
  const cancellingCheckpointIdsRef = useRef<Set<string>>(new Set());
  const roomsReqIdRef = useRef(0);
  const roomDetailReqIdRef = useRef(0);
  const agentsReqIdRef = useRef(0);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const upsertRun = useCallback((runId: string, updater: (prev: TeamRun) => TeamRun, seed?: Partial<TeamRun>) => {
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.id === runId);
      if (idx === -1) {
        const base: TeamRun = {
          id: runId,
          roomId: seed?.roomId || "",
          goal: seed?.goal || "",
          mode: seed?.mode || "execute",
          status: seed?.status || "planning",
          rationale: seed?.rationale || "",
          plan: seed?.plan || [],
          contributions: seed?.contributions || [],
          synthesis: seed?.synthesis || "",
          conflicts: seed?.conflicts || [],
          nextSteps: seed?.nextSteps || [],
          drafts: seed?.drafts || [],
          error: seed?.error || null,
          createdAt: seed?.createdAt || new Date().toISOString(),
        };
        return [...prev, updater(base)];
      }
      const existing = prev[idx];
      if (!existing) return prev;
      const next = [...prev];
      next[idx] = updater(existing);
      return next;
    });
  }, []);

  const refreshRooms = useCallback(async () => {
    const reqId = ++roomsReqIdRef.current;
    setRoomsLoading(true);
    try {
      const list = await listTeamRooms(40, companyIdOverride);
      if (reqId !== roomsReqIdRef.current) return;
      setRooms(list);
    } catch {
      // non-blocking
    } finally {
      if (reqId === roomsReqIdRef.current) setRoomsLoading(false);
    }
  }, [companyIdOverride]);

  const applyTeamStreamEvent = useCallback(
    (evt: TeamStreamEvent, ctx: StreamReducerContext) => {
      const seqRunId = evt.runId || ctx.runId;
      const parsedCursor = parseEventCursor(evt.eventId, evt.seq, evt.epoch);
      if (parsedCursor && seqRunId) {
        const prevCursor = lastEventIdByRunRef.current.get(seqRunId);
        if (isNewerCursor(parsedCursor, prevCursor)) {
          lastEventIdByRunRef.current.set(seqRunId, parsedCursor);
        }
      }
      if (evt.type !== "team_error") {
        ctx.opened = true;
        ctx.onOpened?.();
      }

      if (evt.type === "room_created") {
        const oldId = ctx.runId;
        ctx.runId = evt.runId;
        ctx.roomId = evt.roomId;
        ctx.roomCreated = true;
        activeRunIdRef.current = evt.runId;
        setActiveRunId(evt.runId);
        setActiveRoomId(evt.roomId);
        setRunningRoomId(evt.roomId);
        setActiveRoomTitle(evt.title);
        if (!companyIdOverride) {
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set("room", evt.roomId);
              next.delete("view");
              return next;
            },
            { replace: true },
          );
        }
        if (oldId !== evt.runId) {
          setRuns((prev) =>
            prev.map((r) =>
              r.id === oldId ? { ...r, id: evt.runId, roomId: evt.roomId, traceId: evt.traceId ?? r.traceId } : r,
            ),
          );
        } else {
          upsertRun(evt.runId, (r) => ({
            ...r,
            roomId: evt.roomId || r.roomId,
            traceId: evt.traceId ?? r.traceId,
          }));
        }
      } else if (evt.type === "plan_updated") {
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          status: r.status === "planning" ? "running" : r.status,
          plan: evt.plan,
          rationale: evt.rationale ?? r.rationale,
        }));
      } else if (evt.type === "plan_ready") {
        ctx.receivedTerminal = true;
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          status: "awaiting_plan",
          mode: "plan",
          plan: evt.plan,
          rationale: evt.rationale ?? r.rationale,
          telemetry: evt.telemetry ?? r.telemetry,
        }));
      } else if (evt.type === "wave_decision") {
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => {
          const existing = r.waveDecisions || [];
          const isDup = existing.some(
            (d) =>
              (d.waveIndex ?? null) === (evt.waveIndex ?? null) &&
              d.action === evt.action &&
              (d.reason || "") === (evt.reason || ""),
          );
          if (isDup) return r;
          return {
            ...r,
            waveDecisions: [
              ...existing,
              {
                waveIndex: evt.waveIndex,
                action: evt.action,
                reason: evt.reason,
                skipAgentIds: evt.skipAgentIds,
                updatedAgentIds: evt.updatedAgentIds,
                spawnedAgentId: evt.spawnedAgentId,
                verifierAgentId: evt.verifierAgentId,
                source: evt.source,
                ts: evt.ts,
              },
            ],
          };
        });
      } else if (evt.type === "blackboard_updated") {
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({ ...r, blackboard: evt.blackboard }));
      } else if (evt.type === "budget_updated") {
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          telemetry: evt.telemetry,
          traceId: evt.telemetry?.traceId ?? r.traceId,
        }));
      } else if (evt.type === "checkpoint_paused") {
        ctx.receivedTerminal = true;
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          status: "awaiting_approval",
          traceId: evt.traceId ?? r.traceId,
          plan: evt.plan || r.plan,
          drafts: evt.drafts ?? r.drafts,
          blackboard: evt.blackboard ?? r.blackboard,
          telemetry: evt.telemetry ?? r.telemetry,
          waveDecisions: evt.waveDecisions ?? r.waveDecisions,
        }));
      } else if (evt.type === "agent_activity") {
        setLiveActivities((prev) => {
          const cur = prev[evt.agentId] || {
            agentId: evt.agentId,
            agentName: evt.agentName,
            activeTool: null,
            toolsUsed: [],
            streamText: "",
          };
          const next = { ...cur, agentName: evt.agentName };
          if (evt.kind === "tool_start" && evt.tool) {
            next.activeTool = evt.tool;
            if (!next.toolsUsed.includes(evt.tool)) {
              next.toolsUsed = [...next.toolsUsed, evt.tool];
            }
          } else if (evt.kind === "tool_end") {
            next.activeTool = null;
          } else if (evt.kind === "text_delta" && typeof evt.delta === "string") {
            next.streamText = evt.replace ? evt.delta : `${next.streamText}${evt.delta}`;
          }
          return { ...prev, [evt.agentId]: next };
        });
      } else if (evt.type === "agent_step_result") {
        setLiveActivities((prev) => {
          if (!(evt.agentId in prev)) return prev;
          const next = { ...prev };
          delete next[evt.agentId];
          return next;
        });
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          contributions: [
            ...r.contributions.filter(
              (c) => !(c.agentId === evt.agentId && Boolean(c.isVerification) === Boolean(evt.isVerification)),
            ),
            {
              agentId: evt.agentId,
              agentName: evt.agentName,
              role: evt.role,
              subtask: evt.subtask,
              summary: evt.summary,
              failed: evt.failed,
              stopped: evt.stopped,
              error: evt.error,
              toolsUsed: evt.toolsUsed || [],
              durationMs: evt.durationMs,
              threadId: evt.threadId,
              isVerification: evt.isVerification,
            },
          ],
        }));
      } else if (evt.type === "synthesis_delta") {
        setLiveSynthesis((prev) => (evt.replace ? evt.delta : `${prev}${evt.delta}`));
      } else if (evt.type === "synthesis_result") {
        setLiveSynthesis("");
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          synthesis: evt.summary,
          conflicts: evt.conflicts || [],
          nextSteps: evt.nextSteps || [],
        }));
      } else if (evt.type === "approval_bundle_created") {
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({ ...r, drafts: evt.drafts || [] }));
      } else if (evt.type === "team_finished") {
        ctx.receivedTerminal = true;
        setLiveSynthesis("");
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({
          ...r,
          status: evt.stopped ? "stopped" : "completed",
          traceId: evt.traceId ?? r.traceId,
          plan: evt.plan || r.plan,
          contributions: evt.summaries?.length ? evt.summaries : r.contributions,
          synthesis: evt.synthesis ?? r.synthesis,
          conflicts: evt.conflicts ?? r.conflicts,
          nextSteps: evt.nextSteps ?? r.nextSteps,
          drafts: evt.drafts ?? r.drafts,
          blackboard: evt.blackboard ?? r.blackboard,
          telemetry: evt.telemetry ?? r.telemetry,
          waveDecisions: evt.waveDecisions ?? r.waveDecisions,
        }));
      } else if (evt.type === "team_error") {
        ctx.receivedTerminal = true;
        const targetId = evt.runId || ctx.runId;
        upsertRun(targetId, (r) => ({ ...r, status: "failed", error: evt.error }));
        setPageError(evt.error);
      }
    },
    [companyIdOverride, setSearchParams, upsertRun],
  );

  const reconcileAfterAbnormalEnd = useCallback(
    async (
      runId: string,
      roomId: string,
      signal: AbortSignal,
      fallbackMsg: string,
      markFailedIfActive = true,
    ): Promise<boolean> => {
      if (signal.aborted) return true;
      if (roomId) {
        try {
          const fresh = await getTeamRoom(roomId, companyIdOverride);
          if (signal.aborted) return true;
          const freshRun = fresh?.runs?.find((r) => r.id === runId);
          if (freshRun && freshRun.status !== "running" && freshRun.status !== "planning") {
            setRuns(fresh.runs || []);
            return true;
          }
        } catch {
          // fall through to explicit error
        }
      }
      if (signal.aborted) return true;
      if (markFailedIfActive) {
        upsertRun(runId, (r) => ({ ...r, status: "failed", error: fallbackMsg }));
        setPageError(fallbackMsg);
      }
      return false;
    },
    [companyIdOverride, upsertRun],
  );

  const attachToRunningStream = useCallback(
    async (runId: string, roomId: string, resumeFromCursor = false) => {
      if (runningRef.current) return;
      runningRef.current = true;
      manualStopRef.current = false;
      setRunning(true);
      setRunningRoomId(roomId);
      setActiveRunId(runId);
      activeRunIdRef.current = runId;
      setLiveActivities({});
      setLiveSynthesis("");
      const controller = new AbortController();
      abortRef.current = controller;

      const cursor: string | number = resumeFromCursor
        ? (lastEventIdByRunRef.current.get(runId)?.cursor ?? 0)
        : 0;
      if (!resumeFromCursor) {
        lastEventIdByRunRef.current.delete(runId);
      }

      const ctx: StreamReducerContext = {
        runId,
        roomId,
        roomCreated: true,
        opened: false,
        receivedTerminal: false,
      };

      try {
        await reconnectTeamRunStream(
          runId,
          (evt) => applyTeamStreamEvent(evt, ctx),
          controller.signal,
          companyIdOverride,
          cursor,
        );
        if (!ctx.receivedTerminal && !controller.signal.aborted && !manualStopRef.current) {
          await reconcileAfterAbnormalEnd(
            runId,
            roomId,
            controller.signal,
            "انقطع الاتصال بالبث الحي للجولة — حدّث الغرفة أو أعد المحاولة.",
          );
        }
      } catch (err: any) {
        if (!controller.signal.aborted && !manualStopRef.current) {
          await reconcileAfterAbnormalEnd(
            runId,
            roomId,
            controller.signal,
            err?.message || "تعذر إعادة الاتصال بالبث الحي للجولة.",
          );
        }
      } finally {
        if (abortRef.current === controller) {
          runningRef.current = false;
          abortRef.current = null;
          activeRunIdRef.current = null;
          setRunning(false);
          setRunningRoomId(null);
          setActiveRunId(null);
          setLiveActivities({});
          setLiveSynthesis("");
          void refreshRooms();
        }
      }
    },
    [applyTeamStreamEvent, companyIdOverride, reconcileAfterAbnormalEnd, refreshRooms],
  );

  const loadRoomDetail = useCallback(
    async (roomId: string) => {
      if (running) {
        toast.warning("أوقف الجولة الجارية أو انتظر انتهاءها قبل التبديل لغرفة أخرى");
        return;
      }
      const reqId = ++roomDetailReqIdRef.current;
      setRoomLoading(true);
      setPageError(null);
      try {
        const detail = await getTeamRoom(roomId, companyIdOverride);
        if (reqId !== roomDetailReqIdRef.current) return;
        setActiveRoomId(detail.id);
        setActiveRoomTitle(detail.title);
        setRuns(detail.runs || []);
        setSelectedAgentIds(detail.selectedAgentIds || []);
        if (!companyIdOverride) {
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set("room", detail.id);
              next.delete("view");
              return next;
            },
            { replace: true },
          );
        }
        const liveRun = [...(detail.runs || [])].reverse().find(
          (r) => r.status === "running" || r.status === "planning",
        );
        if (liveRun) {
          void attachToRunningStream(liveRun.id, detail.id, false);
        }
      } catch (err: any) {
        if (reqId !== roomDetailReqIdRef.current) return;
        setActiveRoomId(null);
        setActiveRoomTitle("غرفة الفريق");
        setRuns([]);
        if (!companyIdOverride) {
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.delete("room");
              return next;
            },
            { replace: true },
          );
        }
        setPageError(err?.message || "تعذر تحميل غرفة الفريق");
      } finally {
        if (reqId === roomDetailReqIdRef.current) setRoomLoading(false);
      }
    },
    [running, companyIdOverride, setSearchParams, attachToRunningStream],
  );

  useEffect(() => {
    let mounted = true;
    // Abort any active stream & reset transient state on company switch
    abortRef.current?.abort();
    abortRef.current = null;
    runningRef.current = false;
    activeRunIdRef.current = null;
    lastEventIdByRunRef.current.clear();
    roomDetailReqIdRef.current += 1;
    setRunning(false);
    setRunningRoomId(null);
    setActiveRunId(null);
    setLiveActivities({});
    setLiveSynthesis("");
    setPageError(null);

    setActiveRoomId(companyIdOverride ? null : initialRoomParam);
    setActiveRoomTitle("غرفة الفريق");
    setRuns([]);
    setSelectedAgentIds([]);
    const agentReqId = ++agentsReqIdRef.current;
    (async () => {
      setAgentsLoading(true);
      try {
        const list = await fetchActiveTeamAgents(companyIdOverride);
        if (mounted && agentReqId === agentsReqIdRef.current) setAgents(list);
      } catch (err: any) {
        if (mounted && agentReqId === agentsReqIdRef.current) {
          setPageError(err?.message || "تعذر تحميل قائمة الوكلاء");
        }
      } finally {
        if (mounted && agentReqId === agentsReqIdRef.current) setAgentsLoading(false);
      }
    })();
    void refreshRooms();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshRooms, companyIdOverride]);

  useEffect(() => {
    if (initialRoomParam && !companyIdOverride) {
      void loadRoomDetail(initialRoomParam);
    }
    // only on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      runningRef.current = false;
      activeRunIdRef.current = null;
      lastEventIdByRunRef.current.clear();
    };
  }, []);

  const runStream = useCallback(
    async (
      payload: StreamTeamPayload,
      meta: {
        goalLabel: string;
        mode: "execute" | "plan";
        existingRunId?: string | null;
        onOpened?: () => void;
      },
    ) => {
      if (runningRef.current) return;
      runningRef.current = true;
      manualStopRef.current = false;
      setPageError(null);
      setRunning(true);
      setLiveActivities({});
      setLiveSynthesis("");

      if (meta.existingRunId) {
        lastEventIdByRunRef.current.delete(meta.existingRunId);
      }

      const clientRunId = meta.existingRunId ? undefined : generateClientRunId();
      const tempRunId = meta.existingRunId || clientRunId!;
      const resolvedRoomId = payload.roomId || activeRoomId || "";
      let opened = false;
      const ctx: StreamReducerContext = {
        runId: tempRunId,
        roomId: resolvedRoomId,
        roomCreated: Boolean(meta.existingRunId),
        opened: false,
        receivedTerminal: false,
        onOpened: () => {
          if (opened) return;
          opened = true;
          meta.onOpened?.();
        },
      };

      if (!meta.existingRunId) {
        upsertRun(
          tempRunId,
          (r) => ({ ...r, status: "planning", error: null }),
          {
            roomId: resolvedRoomId,
            goal: meta.goalLabel,
            mode: meta.mode,
            status: "planning",
          },
        );
        window.requestAnimationFrame(() => {
          if (typeof scrollEndRef.current?.scrollIntoView === "function") {
            scrollEndRef.current.scrollIntoView({ behavior: "smooth" });
          }
        });
      } else {
        upsertRun(meta.existingRunId, (r) => ({
          ...r,
          status: "running",
          error: null,
        }));
      }

      const controller = new AbortController();
      abortRef.current = controller;
      activeRunIdRef.current = tempRunId;
      setActiveRunId(tempRunId);
      if (resolvedRoomId) setRunningRoomId(resolvedRoomId);

      const effectivePayload: StreamTeamPayload = clientRunId ? { ...payload, clientRunId } : payload;

      const attemptBoundedReconnectAndReconcile = async (fallbackMsg: string) => {
        if (controller.signal.aborted || manualStopRef.current) return;
        const cursor: string | number = lastEventIdByRunRef.current.get(ctx.runId)?.cursor ?? 0;
        try {
          await reconnectTeamRunStream(
            ctx.runId,
            (evt) => applyTeamStreamEvent(evt, ctx),
            controller.signal,
            companyIdOverride,
            cursor,
          );
        } catch {
          // fall through to DB reconciliation below
        }
        if (!ctx.receivedTerminal && !controller.signal.aborted && !manualStopRef.current) {
          await reconcileAfterAbnormalEnd(ctx.runId, ctx.roomId, controller.signal, fallbackMsg);
        }
      };

      try {
        await streamTeamOrchestration(
          effectivePayload,
          (evt) => applyTeamStreamEvent(evt, ctx),
          controller.signal,
          companyIdOverride,
        );
        if (!ctx.receivedTerminal && !controller.signal.aborted && !manualStopRef.current) {
          const msg = "انقطع الاتصال قبل اكتمال الجولة — أعد المحاولة أو حدّث الغرفة.";
          if (ctx.roomCreated) {
            await attemptBoundedReconnectAndReconcile(msg);
          } else if (!meta.existingRunId) {
            setRuns((prev) => prev.filter((r) => r.id !== tempRunId));
            setPageError(msg);
            toast.error(msg);
          } else {
            upsertRun(ctx.runId, (r) => ({ ...r, status: "failed", error: msg }));
            setPageError(msg);
          }
        }
      } catch (err: any) {
        if (controller.signal.aborted) {
          upsertRun(ctx.runId, (r) => ({
            ...r,
            status: r.status === "completed" ? "completed" : "stopped",
          }));
        } else {
          const msg = err?.message || "تعذر تشغيل غرفة الفريق";
          const isClientReject =
            typeof err?.status === "number" && err.status >= 400 && err.status < 500 && !ctx.opened;
          if (!ctx.roomCreated && !meta.existingRunId && ctx.runId === tempRunId) {
            setRuns((prev) => prev.filter((r) => r.id !== tempRunId));
            setPageError(msg);
            toast.error(msg);
          } else if (ctx.roomCreated && !manualStopRef.current && !isClientReject) {
            await attemptBoundedReconnectAndReconcile(msg);
          } else {
            const restored = await reconcileAfterAbnormalEnd(
              ctx.runId,
              ctx.roomId,
              controller.signal,
              msg,
              false,
            );
            if (!restored) {
              upsertRun(ctx.runId, (r) => ({ ...r, status: "failed", error: msg }));
            }
            setPageError(msg);
            toast.error(msg);
          }
        }
      } finally {
        if (abortRef.current === controller) {
          runningRef.current = false;
          abortRef.current = null;
          activeRunIdRef.current = null;
          setRunning(false);
          setRunningRoomId(null);
          setActiveRunId(null);
          setLiveActivities({});
          setLiveSynthesis("");
          void refreshRooms();
        }
      }
    },
    [activeRoomId, applyTeamStreamEvent, companyIdOverride, reconcileAfterAbnormalEnd, upsertRun, refreshRooms],
  );

  const handleSubmitGoal = async () => {
    const trimmed = goal.trim();
    if (!trimmed || running) return;
    const pickedAttachments = [...attachments];
    await runStream(
      {
        goal: trimmed,
        agentIds: selectedAgentIds.length ? selectedAgentIds : undefined,
        roomId: activeRoomId,
        mode: reviewPlanFirst ? "plan" : "execute",
        peerReview,
        effort,
        pauseForApprovals,
        attachments: pickedAttachments.length ? pickedAttachments : undefined,
      },
      {
        goalLabel: trimmed,
        mode: reviewPlanFirst ? "plan" : "execute",
        onOpened: () => {
          setGoal("");
          setAttachments([]);
        },
      },
    );
    window.requestAnimationFrame(() => {
      if (typeof scrollEndRef.current?.scrollIntoView === "function") {
        scrollEndRef.current.scrollIntoView({ behavior: "smooth" });
      }
    });
  };

  const handleExecuteApprovedPlan = async (runId: string, editedSteps: TeamPlanStep[]) => {
    const targetRun = runs.find((r) => r.id === runId);
    if (!targetRun) return;
    await runStream(
      {
        goal: targetRun.goal,
        roomId: targetRun.roomId || activeRoomId,
        resumeRunId: runId,
        mode: "execute",
        peerReview,
        effort: resolveRunEffort(targetRun, effort),
        pauseForApprovals,
        approvedPlan: editedSteps,
      },
      { goalLabel: targetRun.goal, mode: "execute", existingRunId: runId },
    );
  };

  const handleResumeCheckpoint = async (runId: string) => {
    const targetRun = runs.find((r) => r.id === runId);
    if (!targetRun) return;
    await runStream(
      {
        roomId: targetRun.roomId || activeRoomId,
        resumeCheckpointRunId: runId,
        effort: resolveRunEffort(targetRun, effort),
      },
      { goalLabel: targetRun.goal, mode: "execute", existingRunId: runId },
    );
  };

  const handleCancelCheckpoint = async (runId: string) => {
    if (!runId || cancellingCheckpointIdsRef.current.has(runId)) return;
    cancellingCheckpointIdsRef.current.add(runId);
    setCancellingCheckpointIds((prev) => ({ ...prev, [runId]: true }));
    try {
      const res = await stopTeamRun(runId, companyIdOverride);
      if (!res?.stopped) {
        throw new Error("تعذر إلغاء الموجات المتبقية على الخادم");
      }
      upsertRun(runId, (r) => ({ ...r, status: "stopped" }));
      toast.info("تم إلغاء الموجات المتبقية والاحتفاظ بالنتائج المكتملة");
      void refreshRooms();
    } catch (err: any) {
      toast.error(err?.message || "تعذر إلغاء الموجات المتبقية");
    } finally {
      cancellingCheckpointIdsRef.current.delete(runId);
      setCancellingCheckpointIds((prev) => {
        if (!(runId in prev)) return prev;
        const next = { ...prev };
        delete next[runId];
        return next;
      });
    }
  };

  const handleCancelPlannedRun = async (runId: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== runId));
    if (runId) {
      await cancelPlannedTeamRun(runId, companyIdOverride).catch(() => null);
      void refreshRooms();
    }
  };

  const handleRetryAgent = async (runId: string, agentId: string) => {
    const targetRun = runs.find((r) => r.id === runId);
    if (!targetRun) return;
    await runStream(
      {
        goal: targetRun.goal,
        roomId: targetRun.roomId || activeRoomId,
        retryRunId: runId,
        retryAgentId: agentId,
        peerReview,
        effort: resolveRunEffort(targetRun, effort),
      },
      { goalLabel: targetRun.goal, mode: "execute", existingRunId: runId },
    );
  };

  const handleStop = async () => {
    const rid = activeRunIdRef.current;
    manualStopRef.current = true;
    abortRef.current?.abort();
    if (rid) {
      await stopTeamRun(rid, companyIdOverride).catch(() => null);
    }
    toast.info("تم إيقاف التشغيل والاحتفاظ بالمساهمات المكتملة");
  };

  const handleDecideDraft = async (
    runId: string,
    draft: TeamApprovalDraft,
    approved: boolean,
    silent = false,
  ) => {
    const targetDraftId = getDraftId(draft);
    try {
      const outcome = companyIdOverride
        ? await decideTeamDraft(runId, draft, approved, undefined, companyIdOverride)
        : await decideTeamDraft(runId, draft, approved);
      setRuns((prev) =>
        prev.map((r) =>
          r.id !== runId
            ? r
            : {
                ...r,
                drafts: r.drafts.map((d) =>
                  getDraftId(d) === targetDraftId
                    ? { ...d, status: outcome.status, decisionNote: outcome.note || d.decisionNote }
                    : d,
                ),
              },
        ),
      );
      if (!silent) {
        if (outcome.status === "approved") {
          toast.success("تم اعتماد الإجراء وتنفيذه بنجاح");
        } else if (outcome.status === "rejected") {
          toast.info("تم رفض الإجراء");
        } else {
          toast.error(outcome.note || "تم الاعتماد لكن تعذر التنفيذ");
        }
        void refreshRooms();
      } else if (outcome.status === "failed") {
        toast.error(outcome.note || "تم الاعتماد لكن تعذر التنفيذ");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر تسجيل القرار");
      throw err;
    }
  };

  const handleNewRoom = () => {
    if (running) {
      toast.warning("أوقف الجولة الجارية أولًا قبل فتح غرفة جديدة");
      return;
    }
    roomDetailReqIdRef.current += 1;
    setActiveRoomId(null);
    setActiveRoomTitle("غرفة الفريق");
    setRuns([]);
    setPageError(null);
    setMobileDrawerOpen(false);
    if (!companyIdOverride) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("room");
          next.delete("view");
          return next;
        },
        { replace: true },
      );
    }
  };

  const handleRenameRoom = async (roomId: string, title: string) => {
    try {
      await renameTeamRoom(roomId, title, companyIdOverride);
      if (roomId === activeRoomId) setActiveRoomTitle(title);
      await refreshRooms();
      toast.success("تم تعديل عنوان الغرفة");
    } catch (err: any) {
      toast.error(err?.message || "تعذر تعديل العنوان");
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (running && roomId === runningRoomId) {
      toast.warning("أوقف الجولة الجارية قبل حذف هذه الغرفة");
      return;
    }
    try {
      await deleteTeamRoom(roomId, companyIdOverride);
      if (roomId === activeRoomId) {
        setActiveRoomId(null);
        setActiveRoomTitle("غرفة الفريق");
        setRuns([]);
        if (!companyIdOverride) {
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.delete("room");
              return next;
            },
            { replace: true },
          );
        }
      }
      await refreshRooms();
      toast.success("تم حذف الغرفة");
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف الغرفة");
    }
  };

  const setViewTab = (tab: "room" | "schedules" | "map") => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "room") next.delete("view");
        else next.set("view", tab);
        return next;
      },
      { replace: true },
    );
  };

  const sidebarElement = (
    <TeamRoomSidebar
      rooms={rooms}
      loading={roomsLoading}
      activeRoomId={activeRoomId}
      runningRoomId={runningRoomId}
      onSelectRoom={(id) => {
        setMobileDrawerOpen(false);
        void loadRoomDetail(id);
      }}
      onNewRoom={handleNewRoom}
      onRenameRoom={handleRenameRoom}
      onDeleteRoom={handleDeleteRoom}
    />
  );

  return (
    <div dir={dir} className="flex h-full min-h-0 w-full overflow-hidden bg-background text-foreground">
      {/* Mobile History Drawer */}
      <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <SheetContent side="right" className="w-[85vw] max-w-[320px] p-0">
          {sidebarElement}
        </SheetContent>
      </Sheet>

      {/* Desktop History Sidebar */}
      {sidebarOpen && (
        <div className="hidden lg:block w-72 shrink-0 h-full">
          {sidebarElement}
        </div>
      )}

      {/* Main Content */}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="سجل غرف الفريق"
              className="lg:hidden size-8"
            >
              <Menu className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? "إخفاء سجل الغرف" : "إظهار سجل الغرف"}
              className="hidden lg:inline-flex size-8"
            >
              {sidebarOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
            </Button>
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Users className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-foreground">
                {activeTab === "map"
                  ? t("mapTitle")
                  : activeTab === "schedules"
                    ? t("schedulesTitle")
                    : activeRoomTitle}
              </h1>
              <p className="hidden sm:block text-[11px] text-muted-foreground">
                المنسّق الجماعي الذكي — تخطيط موجات متوازية وتجميع قرارات واعتمادات موحّدة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-border/80 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewTab("room")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === "room"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users className="size-3.5" />
                <span>{t("tabRoom")}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab("schedules")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === "schedules"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CalendarClock className="size-3.5" />
                <span>{t("tabSchedules")}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab("map")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === "map"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <GitBranch className="size-3.5" />
                <span>{t("tabMap")}</span>
              </button>
            </div>

            {!companyIdOverride && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate("/admin/agent-profiles")}
                className="h-8 gap-1.5 text-xs hidden sm:inline-flex"
              >
                <Bot className="size-3.5" />
                <span>{t("agentProfiles")}</span>
              </Button>
            )}
          </div>
        </header>

        {activeTab === "map" ? (
          <TeamOrgMapPanel companyIdOverride={companyIdOverride} />
        ) : activeTab === "schedules" ? (
          <TeamRoomSchedulesPanel
            agents={agents}
            companyIdOverride={companyIdOverride}
            onOpenRoom={(roomId) => {
              setViewTab("room");
              void loadRoomDetail(roomId);
            }}
          />
        ) : (
          <>
            {/* Scrollable Runs Area */}
            <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-3 sm:px-4 sm:py-5 md:px-6">
              <div className="mx-auto max-w-4xl space-y-5">
                {pageError && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="size-4 shrink-0" />
                      {pageError}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPageError(null)}
                      className="text-xs font-semibold hover:underline cursor-pointer"
                    >
                      إغلاق
                    </button>
                  </div>
                )}

                {roomLoading ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                    <History className="size-4 animate-spin" />
                    <span>جاري تحميل سجل الجولات…</span>
                  </div>
                ) : runs.length === 0 ? (
                  <div className="space-y-5 py-6">
                    <div className="text-center space-y-2 max-w-xl mx-auto">
                      <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <Users className="size-6" />
                      </div>
                      <h2 className="text-lg font-bold text-foreground">
                        وجّه هدفًا واحدًا لفريق الوكلاء بالكامل
                      </h2>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        يحلّل المنسّق هدفك، يوزّع مهام فرعية دقيقة على الوكلاء الأنسب في موجات متوازية،
                        يمرّر نتائج كل مرحلة للتالية، ويقدّم لك ملخصًا تنفيذيًا موحّدًا مع حزمة اعتمادات جاهزة.
                      </p>
                      {!agentsLoading && agents.length === 0 && (
                        <p className="text-xs text-warning font-medium pt-1">
                          لا يوجد وكلاء نشطون حاليًا — سيتولى المنسّق العام تنفيذ هدفك مباشرة أو يمكنك تفعيل وكلاء من «ملفات الوكلاء».
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      {SAMPLE_GOALS.map((sample, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={running}
                          onClick={() => setGoal(sample.goal)}
                          className="rounded-xl border border-border/80 bg-card p-4 text-start space-y-2 transition-all hover:border-primary/50 hover:shadow-xs cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                            <Sparkles className="size-3.5 shrink-0" />
                            <span>{sample.title}</span>
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {sample.goal}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {runs.map((run) => (
                      <TeamRunView
                        key={run.id}
                        run={run}
                        allAgents={agents}
                        isLiveRun={running && run.id === activeRunId}
                        liveActivities={running && run.id === activeRunId ? liveActivities : {}}
                        liveSynthesis={running && run.id === activeRunId ? liveSynthesis : ""}
                        busy={running || Boolean(cancellingCheckpointIds[run.id])}
                        hideMerchantLinks={Boolean(companyIdOverride)}
                        onExecuteApprovedPlan={handleExecuteApprovedPlan}
                        onCancelPlan={handleCancelPlannedRun}
                        onResumeCheckpoint={handleResumeCheckpoint}
                        onCancelCheckpoint={handleCancelCheckpoint}
                        onRetryAgent={handleRetryAgent}
                        onDecideDraft={handleDecideDraft}
                        onBulkDecideComplete={() => void refreshRooms()}
                      />
                    ))}
                    <div ref={scrollEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Composer */}
            <div className="shrink-0 border-t border-border/70 bg-background/95 px-2 py-2 sm:px-4 sm:py-3 md:px-6 backdrop-blur-sm">
              <div className="mx-auto max-w-4xl">
                <TeamRoomComposer
                  agents={agents}
                  companyIdOverride={companyIdOverride}
                  selectedAgentIds={selectedAgentIds}
                  onToggleAgent={(id) =>
                    setSelectedAgentIds((prev) =>
                      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                    )
                  }
                  onClearAgents={() => setSelectedAgentIds([])}
                  goal={goal}
                  onGoalChange={setGoal}
                  reviewPlanFirst={reviewPlanFirst}
                  onReviewPlanFirstChange={setReviewPlanFirst}
                  peerReview={peerReview}
                  onPeerReviewChange={setPeerReview}
                  effort={effort}
                  onEffortChange={setEffort}
                  pauseForApprovals={pauseForApprovals}
                  onPauseForApprovalsChange={setPauseForApprovals}
                  attachments={attachments}
                  onAttachmentsChange={setAttachments}
                  running={running}
                  isFollowUp={runs.length > 0}
                  onSubmit={() => void handleSubmitGoal()}
                  onStop={() => void handleStop()}
                />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
