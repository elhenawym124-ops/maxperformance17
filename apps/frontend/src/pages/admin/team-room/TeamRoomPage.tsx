import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bot,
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

export default function TeamRoomPage({ companyIdOverride = null }: TeamRoomPageProps = {}) {
  const navigate = useNavigate();
  const { dir, t } = useTeamRoomI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("view") === "map" ? "map" : "room";
  const initialRoomParam = searchParams.get("room");

  const [agents, setAgents] = useState<TeamAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [rooms, setRooms] = useState<TeamRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomParam);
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

  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const activeRunIdRef = useRef<string | null>(null);
  const lastEventIdRef = useRef<number>(0);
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
    setRoomsLoading(true);
    try {
      const list = await listTeamRooms(40, companyIdOverride);
      setRooms(list);
    } catch {
      // non-blocking
    } finally {
      setRoomsLoading(false);
    }
  }, [companyIdOverride]);

  const attachToRunningStream = useCallback(
    async (runId: string, roomId: string) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setRunning(true);
      setRunningRoomId(roomId);
      setActiveRunId(runId);
      activeRunIdRef.current = runId;
      setLiveActivities({});
      setLiveSynthesis("");
      const controller = new AbortController();
      abortRef.current = controller;

      const handleReconnectEvent = (evt: TeamStreamEvent) => {
        if (evt.eventId && evt.eventId > lastEventIdRef.current) {
          lastEventIdRef.current = evt.eventId;
        }
        const targetId = evt.runId || runId;
        if (evt.type === "plan_updated") {
          upsertRun(targetId, (r) => ({
            ...r,
            status: r.status === "planning" ? "running" : r.status,
            plan: evt.plan,
            rationale: evt.rationale ?? r.rationale,
          }));
        } else if (evt.type === "plan_ready") {
          upsertRun(targetId, (r) => ({
            ...r,
            status: "awaiting_plan",
            mode: "plan",
            plan: evt.plan,
            rationale: evt.rationale ?? r.rationale,
            telemetry: evt.telemetry ?? r.telemetry,
          }));
        } else if (evt.type === "wave_decision") {
          upsertRun(targetId, (r) => ({
            ...r,
            waveDecisions: [
              ...(r.waveDecisions || []),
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
          }));
        } else if (evt.type === "blackboard_updated") {
          upsertRun(targetId, (r) => ({ ...r, blackboard: evt.blackboard }));
        } else if (evt.type === "budget_updated") {
          upsertRun(targetId, (r) => ({
            ...r,
            telemetry: evt.telemetry,
            traceId: evt.telemetry?.traceId ?? r.traceId,
          }));
        } else if (evt.type === "checkpoint_paused") {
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
              if (!next.toolsUsed.includes(evt.tool)) next.toolsUsed = [...next.toolsUsed, evt.tool];
            } else if (evt.kind === "tool_end") {
              next.activeTool = null;
            } else if (evt.kind === "text_delta" && typeof evt.delta === "string") {
              next.streamText = evt.replace ? evt.delta : `${next.streamText}${evt.delta}`;
            }
            return { ...prev, [evt.agentId]: next };
          });
        } else if (evt.type === "agent_step_result") {
          upsertRun(targetId, (r) => ({
            ...r,
            contributions: [
              ...r.contributions.filter((c) => c.agentId !== evt.agentId || Boolean(evt.isVerification)),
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
          upsertRun(targetId, (r) => ({
            ...r,
            synthesis: evt.summary,
            conflicts: evt.conflicts || [],
            nextSteps: evt.nextSteps || [],
          }));
        } else if (evt.type === "approval_bundle_created") {
          upsertRun(targetId, (r) => ({ ...r, drafts: evt.drafts || [] }));
        } else if (evt.type === "team_finished") {
          setLiveSynthesis("");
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
          upsertRun(targetId, (r) => ({ ...r, status: "failed", error: evt.error }));
          setPageError(evt.error);
        }
      };

      try {
        await reconnectTeamRunStream(runId, handleReconnectEvent, controller.signal, companyIdOverride, lastEventIdRef.current);
      } catch {
        // non-blocking on disconnect
      } finally {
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
    },
    [companyIdOverride, refreshRooms, upsertRun],
  );

  const loadRoomDetail = useCallback(
    async (roomId: string) => {
      if (running) {
        toast.warning("أوقف الجولة الجارية أو انتظر انتهاءها قبل التبديل لغرفة أخرى");
        return;
      }
      setRoomLoading(true);
      setPageError(null);
      try {
        const detail = await getTeamRoom(roomId, companyIdOverride);
        setActiveRoomId(detail.id);
        setActiveRoomTitle(detail.title);
        setRuns(detail.runs || []);
        setSelectedAgentIds(detail.selectedAgentIds || []);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set("room", detail.id);
            next.delete("view");
            return next;
          },
          { replace: true },
        );
        const liveRun = [...(detail.runs || [])].reverse().find(
          (r) => r.status === "running" || r.status === "planning",
        );
        if (liveRun) {
          void attachToRunningStream(liveRun.id, detail.id);
        }
      } catch (err: any) {
        setActiveRoomId(null);
        setActiveRoomTitle("غرفة الفريق");
        setRuns([]);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete("room");
            return next;
          },
          { replace: true },
        );
        setPageError(err?.message || "تعذر تحميل غرفة الفريق");
      } finally {
        setRoomLoading(false);
      }
    },
    [running, companyIdOverride, setSearchParams, attachToRunningStream],
  );

  useEffect(() => {
    let mounted = true;
    setActiveRoomId(companyIdOverride ? null : initialRoomParam);
    setActiveRoomTitle("غرفة الفريق");
    setRuns([]);
    setSelectedAgentIds([]);
    (async () => {
      setAgentsLoading(true);
      try {
        const list = await fetchActiveTeamAgents(companyIdOverride);
        if (mounted) setAgents(list);
      } catch (err: any) {
        if (mounted) setPageError(err?.message || "تعذر تحميل قائمة الوكلاء");
      } finally {
        if (mounted) setAgentsLoading(false);
      }
    })();
    void refreshRooms();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshRooms, companyIdOverride]);

  useEffect(() => {
    if (initialRoomParam) {
      void loadRoomDetail(initialRoomParam);
    }
    // only on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runStream = useCallback(
    async (
      payload: StreamTeamPayload,
      meta: { goalLabel: string; mode: "execute" | "plan"; existingRunId?: string | null },
    ) => {
      if (runningRef.current) return;
      runningRef.current = true;
      setPageError(null);
      setRunning(true);
      setLiveActivities({});
      setLiveSynthesis("");

      const tempRunId = meta.existingRunId || `pending_${Date.now()}`;
      let resolvedRunId = tempRunId;
      let resolvedRoomId = payload.roomId || activeRoomId || "";
      let receivedTerminal = false;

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
      activeRunIdRef.current = meta.existingRunId || null;
      setActiveRunId(meta.existingRunId || null);
      if (resolvedRoomId) setRunningRoomId(resolvedRoomId);

      const handleEvent = (evt: TeamStreamEvent) => {
        if (evt.eventId && evt.eventId > lastEventIdRef.current) {
          lastEventIdRef.current = evt.eventId;
        }
        if (evt.type === "room_created") {
          const oldId = resolvedRunId;
          resolvedRunId = evt.runId;
          resolvedRoomId = evt.roomId;
          activeRunIdRef.current = evt.runId;
          setActiveRunId(evt.runId);
          setActiveRoomId(evt.roomId);
          setRunningRoomId(evt.roomId);
          setActiveRoomTitle(evt.title);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set("room", evt.roomId);
              next.delete("view");
              return next;
            },
            { replace: true },
          );
          if (oldId !== evt.runId) {
            setRuns((prev) =>
              prev.map((r) =>
                r.id === oldId ? { ...r, id: evt.runId, roomId: evt.roomId, traceId: evt.traceId ?? r.traceId } : r,
              ),
            );
          } else if (evt.traceId) {
            upsertRun(evt.runId, (r) => ({ ...r, traceId: evt.traceId }));
          }
        } else if (evt.type === "plan_updated") {
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            status: r.status === "planning" ? "running" : r.status,
            plan: evt.plan,
            rationale: evt.rationale ?? r.rationale,
          }));
        } else if (evt.type === "plan_ready") {
          receivedTerminal = true;
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            status: "awaiting_plan",
            mode: "plan",
            plan: evt.plan,
            rationale: evt.rationale ?? r.rationale,
            telemetry: evt.telemetry ?? r.telemetry,
          }));
        } else if (evt.type === "wave_decision") {
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            waveDecisions: [
              ...(r.waveDecisions || []),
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
          }));
        } else if (evt.type === "blackboard_updated") {
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({ ...r, blackboard: evt.blackboard }));
        } else if (evt.type === "budget_updated") {
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            telemetry: evt.telemetry,
            traceId: evt.telemetry?.traceId ?? r.traceId,
          }));
        } else if (evt.type === "checkpoint_paused") {
          receivedTerminal = true;
          const targetId = evt.runId || resolvedRunId;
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
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            contributions: [
              ...r.contributions.filter((c) => c.agentId !== evt.agentId || Boolean(evt.isVerification)),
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
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            synthesis: evt.summary,
            conflicts: evt.conflicts || [],
            nextSteps: evt.nextSteps || [],
          }));
        } else if (evt.type === "approval_bundle_created") {
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            drafts: evt.drafts || [],
          }));
        } else if (evt.type === "team_finished") {
          receivedTerminal = true;
          const targetId = evt.runId || resolvedRunId;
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
          receivedTerminal = true;
          const targetId = evt.runId || resolvedRunId;
          upsertRun(targetId, (r) => ({
            ...r,
            status: "failed",
            error: evt.error,
          }));
          setPageError(evt.error);
        }
      };

      try {
        await streamTeamOrchestration(payload, handleEvent, controller.signal, companyIdOverride);
        if (!receivedTerminal && !controller.signal.aborted) {
          const msg = "انقطع الاتصال قبل اكتمال الجولة — أعد المحاولة أو حدّث الغرفة.";
          upsertRun(resolvedRunId, (r) => ({ ...r, status: "failed", error: msg }));
          setPageError(msg);
        }
      } catch (err: any) {
        if (controller.signal.aborted) {
          upsertRun(resolvedRunId, (r) => ({
            ...r,
            status: r.status === "completed" ? "completed" : "stopped",
          }));
        } else {
          const msg = err?.message || "تعذر تشغيل غرفة الفريق";
          upsertRun(resolvedRunId, (r) => ({ ...r, status: "failed", error: msg }));
          setPageError(msg);
        }
      } finally {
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
    },
    [activeRoomId, companyIdOverride, upsertRun, setSearchParams, refreshRooms],
  );

  const handleSubmitGoal = async () => {
    const trimmed = goal.trim();
    if (!trimmed || running) return;
    const pickedAttachments = [...attachments];
    setGoal("");
    setAttachments([]);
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
      { goalLabel: trimmed, mode: reviewPlanFirst ? "plan" : "execute" },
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
        effort,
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
        peerReview,
        effort,
        pauseForApprovals,
      },
      { goalLabel: targetRun.goal, mode: "execute", existingRunId: runId },
    );
  };

  const handleCancelPlannedRun = async (runId: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== runId));
    if (runId && !runId.startsWith("pending_")) {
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
      },
      { goalLabel: targetRun.goal, mode: "execute", existingRunId: runId },
    );
  };

  const handleStop = async () => {
    const rid = activeRunIdRef.current;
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
  ) => {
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
                  d.id === draft.id
                    ? { ...d, status: outcome.status, decisionNote: outcome.note || d.decisionNote }
                    : d,
                ),
              },
        ),
      );
      if (outcome.status === "approved") {
        toast.success("تم اعتماد الإجراء وتنفيذه بنجاح");
      } else if (outcome.status === "rejected") {
        toast.info("تم رفض الإجراء");
      } else {
        toast.error(outcome.note || "تم الاعتماد لكن تعذر التنفيذ");
      }
      void refreshRooms();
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
    setActiveRoomId(null);
    setActiveRoomTitle("غرفة الفريق");
    setRuns([]);
    setPageError(null);
    setMobileDrawerOpen(false);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("room");
        next.delete("view");
        return next;
      },
      { replace: true },
    );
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
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete("room");
            return next;
          },
          { replace: true },
        );
      }
      await refreshRooms();
      toast.success("تم حذف الغرفة");
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف الغرفة");
    }
  };

  const setViewTab = (tab: "room" | "map") => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "map") next.set("view", "map");
        else next.delete("view");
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
                {activeTab === "map" ? t("mapTitle") : activeRoomTitle}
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
          </div>
        </header>

        {activeTab === "map" ? (
          <TeamOrgMapPanel companyIdOverride={companyIdOverride} />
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
                        busy={running}
                        onExecuteApprovedPlan={handleExecuteApprovedPlan}
                        onCancelPlan={handleCancelPlannedRun}
                        onResumeCheckpoint={handleResumeCheckpoint}
                        onRetryAgent={handleRetryAgent}
                        onDecideDraft={handleDecideDraft}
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
