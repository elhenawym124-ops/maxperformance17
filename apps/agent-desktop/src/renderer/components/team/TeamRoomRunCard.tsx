import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  FileDown,
  GitBranch,
  Loader2,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  AgentRecord,
  TeamApprovalDraft,
  TeamPlanStep,
  TeamRunRecord,
} from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { approvalDetails, approvalToolLabel, describeApproval } from '@/components/chat';
import { exportAgentReply } from '@/components/chat/exportAgentReply';
import { Button } from '@/components/ui/button';
import { getAgentToolLabel } from '@/lib/agentLabels';
import { formatRoleLabel } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import {
  DesktopBlackboardPanel,
  DesktopCheckpointBanner,
  DesktopTelemetryStrip,
  DesktopWaveDecisionsList,
} from './TeamRoomRunV4Widgets';

export interface DesktopLiveActivity {
  agentId: string;
  agentName: string;
  activeTool?: string | null;
  toolsUsed: string[];
  streamText: string;
}

interface TeamRoomRunCardProps {
  run: TeamRunRecord;
  agents: AgentRecord[];
  isLive?: boolean;
  liveActivities?: Record<string, DesktopLiveActivity>;
  liveSynthesis?: string;
  busy?: boolean;
  onExecutePlan?: (runId: string, editedSteps: TeamPlanStep[]) => void;
  onCancelPlan?: (runId: string) => void;
  onResumeCheckpoint?: (runId: string) => void;
  onCancelCheckpoint?: (runId: string) => void;
  onRetryAgent?: (runId: string, agentId: string) => void;
  onOpenAgent?: (agentId: string) => void;
  onOpenApprovals: () => void;
  onDecideDraft: (runId: string, draft: TeamApprovalDraft, approved: boolean, silent?: boolean) => Promise<void>;
  onBulkDecideComplete?: () => void;
}

const getDraftId = (draft: TeamApprovalDraft): string => String(draft.id || draft.draftId || '');

function wouldCreateCycle(steps: TeamPlanStep[], agentId: string, candidateDepId: string): boolean {
  if (agentId === candidateDepId) return true;
  const enabledIds = new Set(steps.filter((s) => s.agentId && s.enabled !== false).map((s) => s.agentId!));
  const depMap = new Map<string, string[]>();
  for (const s of steps) {
    if (s.agentId && s.enabled !== false) {
      depMap.set(
        s.agentId,
        (s.dependsOn || []).filter((d) => enabledIds.has(d)),
      );
    }
  }
  const visited = new Set<string>();
  const stack = [candidateDepId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === agentId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of depMap.get(cur) || []) stack.push(next);
  }
  return false;
}

function computeDynamicWaves(steps: TeamPlanStep[]): TeamPlanStep[] {
  const validIds = new Set(steps.filter((s) => s.agentId && s.enabled !== false).map((s) => s.agentId!));
  const waveOf = new Map<string, number>();
  const visiting = new Set<string>();

  const resolveWave = (id: string): number => {
    if (waveOf.has(id)) return waveOf.get(id)!;
    if (visiting.has(id)) return 1;
    visiting.add(id);
    const step = steps.find((s) => s.agentId === id);
    const deps = (step?.dependsOn || []).filter((d) => validIds.has(d) && d !== id);
    const w = deps.length === 0 ? 1 : Math.max(...deps.map(resolveWave)) + 1;
    visiting.delete(id);
    waveOf.set(id, w);
    return w;
  };

  return steps.map((s) => {
    if (!s.agentId || s.enabled === false) return { ...s, wave: s.wave || 1 };
    return {
      ...s,
      dependsOn: (s.dependsOn || []).filter((d) => validIds.has(d) && d !== s.agentId),
      wave: resolveWave(s.agentId),
    };
  });
}

const STATUS_LABELS: Record<TeamRunRecord['status'], string> = {
  planning: 'جاري التخطيط',
  awaiting_plan: 'بانتظار اعتماد الخطة',
  awaiting_approval: 'بانتظار اعتماد منتصف الجولة',
  running: 'الفريق يعمل الآن',
  completed: 'مكتمل',
  stopped: 'تم الإيقاف',
  failed: 'تعذر التنفيذ',
};

function formatDuration(ms?: number): string | null {
  if (!ms || ms < 500) return null;
  const sec = ms / 1000;
  return sec < 60 ? `${sec.toFixed(1)} ث` : `${Math.floor(sec / 60)} د ${Math.round(sec % 60)} ث`;
}

function buildMarkdownReport(run: TeamRunRecord): string {
  const parts: string[] = [`# خطة غرفة الفريق`, `**الهدف:** ${run.goal}`, ''];
  if (run.synthesis) parts.push('## الملخص التنفيذي الموحّد', run.synthesis, '');
  if (run.conflicts?.length) parts.push('## تنبيهات وتعارضات', ...run.conflicts.map((c) => `- ${c}`), '');
  if (run.nextSteps?.length) parts.push('## الخطوات التنفيذية', ...run.nextSteps.map((s) => `- ${s}`), '');
  if (run.contributions?.length) {
    parts.push('## مساهمات الوكلاء');
    for (const c of run.contributions) {
      parts.push(`### ${c.agentName}${c.role ? ` (${formatRoleLabel(c.role)})` : ''}`, c.summary, '');
    }
  }
  return parts.join('\n').trim();
}

export const TeamRoomRunCard: React.FC<TeamRoomRunCardProps> = ({
  run,
  agents,
  isLive = false,
  liveActivities = {},
  liveSynthesis = '',
  busy = false,
  onExecutePlan,
  onCancelPlan,
  onResumeCheckpoint,
  onCancelCheckpoint,
  onRetryAgent,
  onOpenAgent,
  onOpenApprovals,
  onDecideDraft,
  onBulkDecideComplete,
}) => {
  const editable = run.status === 'awaiting_plan';
  const agentSteps = useMemo(() => (run.plan || []).filter((s) => Boolean(s.agentId)), [run.plan]);
  const [editedSteps, setEditedSteps] = useState<TeamPlanStep[]>([]);
  const [addAgentId, setAddAgentId] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[] | null>(null);
  const [rowBusy, setRowBusy] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const initPlanKeyRef = useRef('');

  const planInitKey = useMemo(
    () =>
      editable
        ? `${run.id}:${agentSteps.map((s) => `${s.id}:${s.agentId || ''}:${s.subtask || ''}`).join('|')}`
        : '',
    [editable, run.id, agentSteps],
  );

  useEffect(() => {
    if (!editable) {
      initPlanKeyRef.current = '';
      return;
    }
    if (initPlanKeyRef.current === planInitKey) return;
    initPlanKeyRef.current = planInitKey;
    setEditedSteps(
      agentSteps.map((s) => ({
        ...s,
        enabled: s.enabled !== false,
        dependsOn: [...(s.dependsOn || [])],
      })),
    );
  }, [editable, planInitKey, agentSteps]);

  const computedSteps = useMemo(
    () => (editable ? computeDynamicWaves(editedSteps) : agentSteps),
    [editable, editedSteps, agentSteps],
  );

  const waves = useMemo(() => {
    const byWave = new Map<number, TeamPlanStep[]>();
    for (const s of computedSteps) {
      const w = s.wave || 1;
      const list = byWave.get(w) || [];
      list.push(s);
      byWave.set(w, list);
    }
    return [...byWave.entries()].sort((a, b) => a[0] - b[0]);
  }, [computedSteps]);

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of computedSteps) {
      if (s.agentId) map.set(s.agentId, s.agentName || s.title);
    }
    return map;
  }, [computedSteps]);

  const addableAgents = useMemo(() => {
    const existing = new Set(editedSteps.map((s) => s.agentId).filter(Boolean));
    return agents.filter(
      (a) => String(a.status || 'ACTIVE').toUpperCase() === 'ACTIVE' && !existing.has(a.id),
    );
  }, [agents, editedSteps]);

  const toggleDependency = (agentId: string, depId: string) => {
    setEditedSteps((prev) => {
      const target = prev.find((s) => s.agentId === agentId);
      if (!target) return prev;
      const current = target.dependsOn || [];
      if (current.includes(depId)) {
        return prev.map((s) => (s.agentId === agentId ? { ...s, dependsOn: current.filter((d) => d !== depId) } : s));
      }
      if (wouldCreateCycle(prev, agentId, depId)) return prev;
      return prev.map((s) => (s.agentId === agentId ? { ...s, dependsOn: [...current, depId] } : s));
    });
  };

  const handleAddAgentStep = () => {
    const picked = addableAgents.find((a) => a.id === addAgentId);
    if (!picked) return;
    setEditedSteps((prev) => [
      ...prev,
      {
        id: `agent_${picked.id}`,
        agentId: picked.id,
        agentName: picked.name,
        role: picked.role,
        title: `مهمة ${picked.name}`,
        subtask: `قدّم مساهمتك ضمن تخصصك (${picked.name}) لتحقيق الهدف: ${run.goal}`,
        dependsOn: [],
        wave: 1,
        status: 'pending',
        enabled: true,
      },
    ]);
    setAddAgentId('');
  };

  const pendingDrafts = useMemo(
    () => (run.drafts || []).filter((d) => !d.status || d.status === 'pending'),
    [run.drafts],
  );

  const conflictGroupNumbers = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of run.drafts || []) {
      if (d.conflictGroupId && !map.has(d.conflictGroupId)) {
        map.set(d.conflictGroupId, map.size + 1);
      }
    }
    return map;
  }, [run.drafts]);

  const hasApprovedConflictSibling = useCallback(
    (draft: TeamApprovalDraft): boolean => {
      if (!draft.conflictGroupId) return false;
      const targetId = getDraftId(draft);
      return (run.drafts || []).some(
        (other) =>
          getDraftId(other) !== targetId &&
          other.conflictGroupId === draft.conflictGroupId &&
          other.status === 'approved',
      );
    },
    [run.drafts],
  );

  // Mutually exclusive default & toggle per conflictGroupId
  const activeSelectedIds = useMemo(() => {
    const pendingById = new Map(pendingDrafts.map((d) => [getDraftId(d), d]));
    if (selectedDraftIds === null) {
      const seenGroups = new Set<string>();
      const out: string[] = [];
      for (const d of pendingDrafts) {
        if (hasApprovedConflictSibling(d)) continue;
        if (d.conflictGroupId) {
          if (seenGroups.has(d.conflictGroupId)) continue;
          seenGroups.add(d.conflictGroupId);
        }
        out.push(getDraftId(d));
      }
      return out;
    }
    return selectedDraftIds.filter((id) => {
      const d = pendingById.get(id);
      return Boolean(d && !hasApprovedConflictSibling(d));
    });
  }, [pendingDrafts, selectedDraftIds, hasApprovedConflictSibling]);

  const approvableSelectedIds = useMemo(
    () =>
      activeSelectedIds.filter((id) => {
        const d = pendingDrafts.find((item) => getDraftId(item) === id);
        return Boolean(d && !hasApprovedConflictSibling(d));
      }),
    [activeSelectedIds, pendingDrafts, hasApprovedConflictSibling],
  );

  const toggleDraft = (draft: TeamApprovalDraft) => {
    const id = getDraftId(draft);
    const cur = new Set(activeSelectedIds);
    if (cur.has(id)) {
      cur.delete(id);
    } else {
      if (hasApprovedConflictSibling(draft)) return;
      if (draft.conflictGroupId) {
        for (const sibling of pendingDrafts) {
          if (sibling.conflictGroupId === draft.conflictGroupId) cur.delete(getDraftId(sibling));
        }
      }
      cur.add(id);
    }
    setSelectedDraftIds([...cur]);
  };

  const handleSingle = async (draft: TeamApprovalDraft, approved: boolean) => {
    if (approved && hasApprovedConflictSibling(draft)) {
      toast.warning('تم اعتماد إجراء بديل في نفس مجموعة التعارض بالفعل — ارفض هذا الإجراء أو راجع البديل المعتمد');
      return;
    }
    const id = getDraftId(draft);
    setRowBusy((prev) => ({ ...prev, [id]: true }));
    try {
      await onDecideDraft(run.id, draft, approved);
    } finally {
      setRowBusy((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleBulk = async (approved: boolean) => {
    const seenGroups = new Set<string>();
    const targets = pendingDrafts.filter((d) => {
      if (!activeSelectedIds.includes(getDraftId(d))) return false;
      if (approved && hasApprovedConflictSibling(d)) return false;
      if (approved && d.conflictGroupId) {
        if (seenGroups.has(d.conflictGroupId)) return false;
        seenGroups.add(d.conflictGroupId);
      }
      return true;
    });
    if (!targets.length) return;
    setBulkBusy(true);
    let ok = 0;
    try {
      for (const d of targets) {
        try {
          await onDecideDraft(run.id, d, approved, true);
          ok += 1;
        } catch {
          // already toasted
        }
      }
      if (ok > 0) {
        toast.success(approved ? `تم اعتماد ${ok} من أصل ${targets.length} إجراء` : `تم رفض ${ok} من أصل ${targets.length} إجراء`);
        onBulkDecideComplete?.();
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(run));
      toast.success('تم نسخ الخطة الكاملة');
    } catch {
      toast.error('تعذر النسخ');
    }
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      const outcome = await exportAgentReply(
        { agentName: 'غرفة الفريق — الخطة التنفيذية', text: buildMarkdownReport(run), at: run.createdAt },
        'pdf',
      );
      if (outcome === 'saved') toast.success('تم حفظ تقرير الفريق بصيغة PDF');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'تعذر تصدير التقرير');
    } finally {
      setExporting(false);
    }
  };

  const isExpanded = (agentId: string, failed?: boolean) =>
    agentId in expanded ? expanded[agentId] : Boolean(failed) || !run.synthesis;

  const liveList = Object.values(liveActivities).filter((act) => Boolean(act.activeTool || act.streamText));
  const checkpointBusy = busy || bulkBusy || Object.values(rowBusy).some(Boolean);

  const enabledPlanCount = editable ? computedSteps.filter((s) => s.enabled !== false).length : agentSteps.length;

  return (
    <article className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium',
                run.status === 'failed'
                  ? 'bg-destructive/10 text-destructive'
                  : run.status === 'running' || run.status === 'planning'
                    ? 'bg-petrol-tint text-petrol'
                    : 'bg-surface-subtle text-muted-foreground',
              )}
            >
              {(run.status === 'running' || run.status === 'planning') && <Loader2 className="size-3 animate-spin" />}
              {STATUS_LABELS[run.status] || run.status}
            </span>
            <span className="text-muted-foreground">
              {new Date(run.createdAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
          </div>
          <p className="text-[15px] font-semibold leading-relaxed text-foreground whitespace-pre-wrap">{run.goal}</p>
        </div>

        {(run.synthesis || run.contributions.length > 0) && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Button size="sm" variant="outline" onClick={() => void copyAll()}>
              <Copy className="size-3.5" />
              نسخ
            </Button>
            <Button size="sm" variant="outline" disabled={exporting} onClick={() => void exportPdf()}>
              {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <FileDown className="size-3.5" />}
              PDF
            </Button>
          </div>
        )}
      </header>

      <DesktopTelemetryStrip telemetry={run.telemetry} traceId={run.traceId} />

      {run.error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive">
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>{run.error}</span>
        </div>
      )}

      {run.status === 'awaiting_approval' && (
        <DesktopCheckpointBanner
          runId={run.id}
          pendingDraftCount={pendingDrafts.length}
          remainingTasksCount={(run.plan || []).filter((s) => Boolean(s.agentId) && s.status === 'pending').length}
          busy={checkpointBusy}
          onResume={onResumeCheckpoint}
          onCancelCheckpoint={onCancelCheckpoint}
        />
      )}

      <DesktopWaveDecisionsList decisions={run.waveDecisions} />

      {/* Plan & Waves */}
      {run.plan.length > 0 && (
        <section
          aria-label="خطة عمل الفريق"
          className={cn(
            'rounded-xl border p-3.5 space-y-3',
            editable ? 'border-petrol/40 bg-petrol-tint/20' : 'border-border/70 bg-surface',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="size-4 text-petrol" />
              <h2 className="text-sm font-semibold text-foreground">
                {editable ? 'راجع وعدّل خطة الفريق قبل التنفيذ' : 'خطة العمل والموجات الحية'}
              </h2>
            </div>
            {run.plan.find((s) => s.id === 'synthesize')?.status === 'running' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-petrol">
                <Loader2 className="size-3.5 animate-spin" />
                جاري تجميع الملخص التنفيذي…
              </span>
            )}
          </div>

          {run.rationale && <p className="text-xs leading-relaxed text-muted-foreground">{run.rationale}</p>}

          {agentSteps.length === 0 ? (
            <ul className="space-y-1.5">
              {run.plan.map((step) => (
                <li key={step.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                  {step.status === 'running' ? (
                    <Loader2 className="size-3.5 animate-spin text-petrol" />
                  ) : step.status === 'done' ? (
                    <CheckCircle2 className="size-3.5 text-petrol" />
                  ) : (
                    <Circle className="size-3.5 text-muted-foreground/50" />
                  )}
                  <span>{step.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-3">
              {waves.map(([waveNum, steps]) => (
                <div key={waveNum} className="space-y-2">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-medium text-foreground">
                      الموجة {waveNum}
                    </span>
                    <span>
                      {steps.length > 1
                        ? 'تعمل بالتوازي'
                        : waveNum > 1
                          ? 'تبني على مخرجات الموجة السابقة'
                          : 'تنفيذ مباشر'}
                    </span>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {steps.map((step) => {
                      const matched = agents.find((a) => a.id === step.agentId);
                      const disabled = editable && step.enabled === false;
                      const duration = formatDuration(step.durationMs);
                      const deps = (step.dependsOn || []).map((id) => nameById.get(id)).filter(Boolean);
                      const otherPeers = editable
                        ? computedSteps.filter(
                            (other) => other.agentId && other.agentId !== step.agentId && other.enabled !== false,
                          )
                        : [];
                      return (
                        <div
                          key={step.id}
                          className={cn(
                            'rounded-lg border p-3 space-y-1.5',
                            disabled
                              ? 'border-border/50 opacity-60 bg-surface-subtle'
                              : step.status === 'running'
                                ? 'border-petrol/50 bg-petrol-tint/20'
                                : step.status === 'failed'
                                  ? 'border-destructive/40 bg-destructive/5'
                                  : 'border-border/70 bg-card',
                          )}
                        >
                          <div className="flex items-start gap-2">
                            {editable ? (
                              <input
                                type="checkbox"
                                checked={step.enabled !== false}
                                disabled={busy}
                                aria-label={`تضمين ${step.agentName || step.title}`}
                                onChange={(e) =>
                                  setEditedSteps((prev) =>
                                    prev.map((item) =>
                                      item.agentId === step.agentId ? { ...item, enabled: e.target.checked } : item,
                                    ),
                                  )
                                }
                                className="mt-0.5 size-4 accent-petrol cursor-pointer"
                              />
                            ) : step.status === 'done' ? (
                              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-petrol" />
                            ) : step.status === 'running' ? (
                              <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-petrol" />
                            ) : step.status === 'failed' ? (
                              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                            ) : step.status === 'stopped' ? (
                              <Square className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                            ) : step.status === 'skipped' ? (
                              <X className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" />
                            )}

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {matched && <AgentFace agent={matched} size={18} />}
                                <span
                                  className={cn(
                                    'text-xs font-semibold',
                                    step.status === 'skipped' ? 'line-through text-muted-foreground' : 'text-foreground',
                                  )}
                                >
                                  {step.agentName || step.title}
                                </span>
                                {step.status === 'skipped' && (
                                  <span className="rounded border border-border/70 px-1.5 py-0 text-[10px] text-muted-foreground">
                                    متخطى
                                  </span>
                                )}
                                {duration && (
                                  <span className="ms-auto inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                                    <Clock className="size-3" />
                                    {duration}
                                  </span>
                                )}
                              </div>

                              {editable ? (
                                <>
                                  <textarea
                                    rows={2}
                                    value={step.subtask || ''}
                                    disabled={busy || disabled}
                                    aria-label={`المهمة الفرعية لـ ${step.agentName || step.title}`}
                                    onChange={(e) =>
                                      setEditedSteps((prev) =>
                                        prev.map((item) =>
                                          item.agentId === step.agentId ? { ...item, subtask: e.target.value } : item,
                                        ),
                                      )
                                    }
                                    className="w-full resize-none rounded-md border border-border bg-surface px-2 py-1 text-xs text-foreground focus:border-petrol focus:outline-none"
                                  />
                                  {!disabled && otherPeers.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                      <span className="text-[10px] text-muted-foreground">ينتظر:</span>
                                      {otherPeers.map((peer) => {
                                        const depActive = (step.dependsOn || []).includes(peer.agentId!);
                                        const blocked = !depActive && wouldCreateCycle(computedSteps, step.agentId!, peer.agentId!);
                                        return (
                                          <button
                                            key={peer.agentId}
                                            type="button"
                                            disabled={busy || blocked}
                                            onClick={() => step.agentId && toggleDependency(step.agentId, peer.agentId!)}
                                            className={cn(
                                              'rounded-full border px-2 py-0.5 text-[10px] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
                                              depActive
                                                ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                                                : 'border-border/70 text-muted-foreground hover:text-foreground',
                                            )}
                                          >
                                            {peer.agentName || peer.title}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </>
                              ) : (
                                step.subtask && (
                                  <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">{step.subtask}</p>
                                )
                              )}

                              {step.activeTool && step.status === 'running' && (
                                <div className="inline-flex items-center gap-1 rounded-full bg-petrol-tint px-2 py-0.5 text-[11px] text-petrol">
                                  <Wrench className="size-3 animate-pulse" />
                                  <span>{getAgentToolLabel(step.activeTool)}</span>
                                </div>
                              )}

                              {!editable && deps.length > 0 && (
                                <p className="text-[11px] text-muted-foreground">يعتمد على: {deps.join('، ')}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {editable && addableAgents.length > 0 && computedSteps.length < 8 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-2.5">
              <select
                value={addAgentId}
                disabled={busy}
                onChange={(e) => setAddAgentId(e.target.value)}
                aria-label="إضافة وكيل للخطة"
                className="h-8 rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground focus:border-petrol focus:outline-none"
              >
                <option value="">+ إضافة وكيل آخر للخطة…</option>
                {addableAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatRoleLabel(a.role)})
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" disabled={busy || !addAgentId} onClick={handleAddAgentStep}>
                <Plus className="size-3.5" />
                إضافة للخطة
              </Button>
            </div>
          )}

          {editable && onExecutePlan && (
            <div className="flex items-center justify-end gap-2 border-t border-border/60 pt-2.5">
              {onCancelPlan && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCancelPlan(run.id)}>
                  <X className="size-3.5" />
                  إلغاء
                </Button>
              )}
              <Button size="md" disabled={busy || enabledPlanCount === 0} onClick={() => onExecutePlan(run.id, computedSteps)}>
                <Play className="size-3.5" />
                اعتماد الخطة وبدء التنفيذ ({enabledPlanCount})
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Live Streaming Activity */}
      {isLive && liveList.length > 0 && (
        <section aria-label="النشاط الحي للوكلاء" className="space-y-2">
          {liveList.map((act) => (
            <div key={act.agentId} className="rounded-xl border border-petrol/40 bg-petrol-tint/20 p-3 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Loader2 className="size-3.5 animate-spin text-petrol" />
                <span className="font-semibold text-foreground">{act.agentName}</span>
                {act.activeTool && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-petrol/30 bg-card px-2 py-0.5 text-[11px] text-petrol">
                    <Wrench className="size-3" />
                    {getAgentToolLabel(act.activeTool)}
                  </span>
                )}
              </div>
              {act.streamText && (
                <div className="max-h-44 overflow-y-auto text-xs leading-relaxed text-foreground">
                  <AgentChatMessageBody text={act.streamText} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Live Streaming Synthesis (takes precedence over stale run.synthesis during single-agent retry) */}
      {isLive && Boolean(liveSynthesis) ? (
        <section aria-label="جاري صياغة الملخص التنفيذي" className="rounded-xl border border-petrol/40 bg-petrol-tint/20 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin text-petrol" />
            <h3 className="text-sm font-bold text-foreground">جاري صياغة الملخص التنفيذي…</h3>
          </div>
          <div className="text-sm leading-relaxed text-foreground">
            <AgentChatMessageBody text={liveSynthesis} />
          </div>
        </section>
      ) : (
        /* Executive Summary */
        run.synthesis && (
          <section aria-label="الملخص التنفيذي الموحّد" className="rounded-xl border border-petrol/40 bg-petrol-tint/20 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-petrol" />
              <h3 className="text-sm font-bold text-foreground">الملخص التنفيذي وخطة القرار</h3>
            </div>
            <div className="text-sm leading-relaxed text-foreground">
              <AgentChatMessageBody text={run.synthesis} />
            </div>
            {run.conflicts?.length > 0 && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <AlertTriangle className="size-3.5" />
                  تعارضات أو ملاحظات تحتاج انتباهك:
                </p>
                <ul className="list-disc ps-5 space-y-1 text-xs text-foreground">
                  {run.conflicts.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            {run.nextSteps?.length > 0 && (
              <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1">
                <p className="text-xs font-semibold text-foreground">الخطوات التنفيذية المقترحة:</p>
                <ol className="list-decimal ps-5 space-y-1 text-xs text-foreground">
                  {run.nextSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        )
      )}

      {/* Approval Bundle */}
      {run.drafts?.length > 0 && (
        <section aria-label="حزمة اعتمادات الفريق" className="rounded-xl border border-petrol/40 bg-petrol-tint/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck className="size-4 text-petrol" />
              حزمة اعتمادات الخطة ({run.drafts.length})
            </h2>
            <Button size="sm" variant="ghost" onClick={onOpenApprovals}>
              عرض في مركز الموافقات
            </Button>
          </div>

          <ul className="space-y-2">
            {run.drafts.map((d) => {
              const draftId = getDraftId(d);
              const toolKey = d.tool || d.action_type || 'إجراء';
              const args = (d.action_args || d.args || {}) as Record<string, unknown>;
              const titleText = describeApproval(toolKey, args);
              const details = approvalDetails(toolKey, args, []).slice(0, 6);
              const isPending = !d.status || d.status === 'pending';
              const checked = activeSelectedIds.includes(draftId);
              const isRowBusy = Boolean(rowBusy[draftId]) || bulkBusy;
              const siblingApproved = isPending && hasApprovedConflictSibling(d);
              const groupNum = d.conflictGroupId ? conflictGroupNumbers.get(d.conflictGroupId) : undefined;

              return (
                <li
                  key={draftId}
                  className={cn(
                    'rounded-lg border bg-card p-3 space-y-2',
                    d.conflictGroupId && isPending ? 'border-amber-500/60' : 'border-border/70',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    {isPending ? (
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isRowBusy || siblingApproved}
                        title={siblingApproved ? 'تم اعتماد بديل متعارض بالفعل' : undefined}
                        aria-label={`تحديد ${titleText}`}
                        onChange={() => toggleDraft(d)}
                        className="mt-1 size-4 accent-petrol cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    ) : d.status === 'approved' ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-petrol" />
                    ) : d.status === 'rejected' ? (
                      <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="font-medium text-foreground whitespace-pre-line">{titleText}</span>
                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          {approvalToolLabel(toolKey, args)}
                        </span>
                        {d.conflictGroupId && isPending && (
                          <span className="rounded border border-amber-500/60 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            تعارض — اختر واحدًا فقط
                          </span>
                        )}
                        {groupNum && conflictGroupNumbers.size > 1 && isPending && (
                          <span className="rounded border border-amber-500/50 bg-amber-500/5 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            مجموعة تعارض #{groupNum}
                          </span>
                        )}
                        {d.agentName && <span className="text-[12px] text-muted-foreground">· {d.agentName}</span>}
                      </div>

                      {d.conflictWarning && isPending && (
                        <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                          <span>{d.conflictWarning}</span>
                        </p>
                      )}

                      {siblingApproved && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          تم اعتماد بديل آخر ضمن نفس مجموعة التعارض — لا يمكن اعتماد هذا الإجراء بالتوازي.
                        </p>
                      )}

                      {details.length > 0 && (
                        <dl className="grid gap-x-4 gap-y-1 text-[12px] sm:grid-cols-2">
                          {details.map((row, idx) => (
                            <div key={idx} className="flex gap-1.5 min-w-0">
                              <dt className="shrink-0 text-muted-foreground">{row.label}:</dt>
                              <dd className="truncate font-medium text-foreground">{row.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {d.decisionNote && <p className="text-[12px] text-muted-foreground">{d.decisionNote}</p>}
                    </div>

                    {isPending ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          disabled={isRowBusy || siblingApproved}
                          title={siblingApproved ? 'تم اعتماد بديل متعارض بالفعل' : undefined}
                          onClick={() => void handleSingle(d, true)}
                        >
                          {isRowBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                          اعتماد
                        </Button>
                        <Button size="sm" variant="outline" disabled={isRowBusy} onClick={() => void handleSingle(d, false)}>
                          <X className="size-3.5" />
                          رفض
                        </Button>
                      </div>
                    ) : (
                      <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                        {d.status === 'approved' ? 'تم الاعتماد' : d.status === 'rejected' ? 'مرفوض' : 'فشل التنفيذ'}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {pendingDrafts.length > 1 && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button size="md" variant="outline" disabled={bulkBusy || activeSelectedIds.length === 0} onClick={() => void handleBulk(false)}>
                <X className="size-4" />
                رفض المحدد ({activeSelectedIds.length})
              </Button>
              <Button size="md" disabled={bulkBusy || approvableSelectedIds.length === 0} onClick={() => void handleBulk(true)}>
                {bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                اعتماد الحزمة المحددة ({approvableSelectedIds.length})
              </Button>
            </div>
          )}
        </section>
      )}

      <DesktopBlackboardPanel blackboard={run.blackboard} />

      {/* Detailed Agent Contributions */}
      {run.contributions?.length > 0 && (
        <section aria-label="مساهمات الوكلاء" className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground">
            مساهمات الوكلاء التفصيلية ({run.contributions.length})
          </h2>
          {run.contributions.map((item, cIdx) => {
            const matched = agents.find((a) => a.id === item.agentId);
            const rowKey = item.isVerification ? `${item.agentId}_verify_${cIdx}` : `${item.agentId}_${cIdx}`;
            const open = isExpanded(rowKey, item.failed);
            return (
              <div
                key={rowKey}
                className={cn(
                  'rounded-xl border bg-surface overflow-hidden',
                  item.failed ? 'border-destructive/40' : item.isVerification ? 'border-petrol/40' : 'border-border/70',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [rowKey]: !open }))}
                    className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
                  >
                    {open ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
                    {matched && <AgentFace agent={matched} size={24} />}
                    <span className="truncate text-sm font-semibold text-foreground">{item.agentName}</span>
                    {item.isVerification && (
                      <span className="rounded bg-petrol-tint px-1.5 py-0.5 text-[10px] font-medium text-petrol">
                        تحقق من تعارض
                      </span>
                    )}
                    {item.failed && <span className="text-xs text-destructive">(لم تكتمل المساهمة)</span>}
                    {item.toolsUsed && item.toolsUsed.length > 0 && (
                      <span className="text-[11px] text-muted-foreground">· {item.toolsUsed.length} أداة</span>
                    )}
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {onRetryAgent && !busy && (
                      <Button size="sm" variant={item.failed ? 'default' : 'ghost'} onClick={() => onRetryAgent(run.id, item.agentId)}>
                        <RotateCw className="size-3.5" />
                        {item.failed ? 'إعادة التشغيل' : 'تحديث'}
                      </Button>
                    )}
                    {onOpenAgent && item.agentId !== 'manager-ceo' && (
                      <Button size="sm" variant="ghost" onClick={() => onOpenAgent(item.agentId)}>
                        <ExternalLink className="size-3.5" />
                        شات الوكيل
                      </Button>
                    )}
                  </div>
                </div>

                {open && (
                  <div className="border-t border-border/60 px-4 py-3 space-y-2">
                    {item.subtask && (
                      <p className="rounded-lg bg-surface-subtle px-2.5 py-1.5 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">المهمة الفرعية: </span>
                        {item.subtask}
                      </p>
                    )}
                    {item.toolsUsed && item.toolsUsed.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.toolsUsed.map((tool) => (
                          <span key={tool} className="rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
                            {getAgentToolLabel(tool)}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="text-sm leading-relaxed text-foreground">
                      <AgentChatMessageBody text={item.summary} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </article>
  );
};
