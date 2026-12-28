import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Circle, Loader2, Send, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, TeamAgentContribution, TeamPlanStep, TeamStreamEvent } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { getAgentToolLabel } from '@/lib/agentLabels';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

const SAMPLE_GOALS = [
  'جهّز عرض نهاية الأسبوع للأصناف الراكدة: افحص المخزون، اقترح كوبون خصم، وجهّز مسودة إعلان ورسالة متابعة.',
  'راجع الشحنات المتأخرة والمرتجعات خلال آخر 7 أيام وجهّز خطة تقليل المرتجعات.',
  'حلّل أداء الحملات الإعلانية مقابل أسعار المنافسين واقترح خطة تحسين للأسبوع القادم.',
];

interface BundleDraft {
  id: string;
  tool?: string;
  action_type?: string;
  agentId?: string;
  agentName?: string;
}

export const TeamRoomView: React.FC<{
  agents: AgentRecord[];
  onOpenApprovals: () => void;
}> = ({ agents, onOpenApprovals }) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [goal, setGoal] = useState('');
  const [running, setRunning] = useState(false);
  const [plan, setPlan] = useState<TeamPlanStep[]>([]);
  const [contributions, setContributions] = useState<TeamAgentContribution[]>([]);
  const [bundleDrafts, setBundleDrafts] = useState<BundleDraft[]>([]);
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([]);
  const [approvingBundle, setApprovingBundle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeReqRef = useRef<string | null>(null);

  useEffect(() => {
    const api = bridge();
    if (!api.team) return;
    const offEvent = api.team.onEvent(({ requestId, event }) => {
      if (requestId !== activeReqRef.current) return;
      handleEvent(event);
    });
    const offEnd = api.team.onEnd(({ requestId, error: endErr }) => {
      if (requestId !== activeReqRef.current) return;
      activeReqRef.current = null;
      setRunning(false);
      if (endErr) setError(endErr);
    });
    return () => {
      offEvent();
      offEnd();
    };
  }, []);

  const handleEvent = (event: TeamStreamEvent) => {
    if (event.type === 'plan_updated') {
      setPlan(event.plan);
    } else if (event.type === 'agent_step_result') {
      setContributions((prev) => [
        ...prev.filter((c) => c.agentId !== event.agentId),
        { agentId: event.agentId, agentName: event.agentName, summary: event.summary, failed: event.failed },
      ]);
    } else if (event.type === 'approval_bundle_created') {
      setBundleDrafts(event.drafts);
      setSelectedDrafts(event.drafts.map((d) => d.id));
    } else if (event.type === 'team_error') {
      setError(event.error);
    }
  };

  const toggleAgent = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const startRun = async (customGoal?: string) => {
    const text = (customGoal ?? goal).trim();
    if (!text || running) return;
    setGoal(text);
    setError(null);
    setPlan([]);
    setContributions([]);
    setBundleDrafts([]);
    setSelectedDrafts([]);
    setRunning(true);
    const res = await bridge().team.streamStart({
      goal: text,
      agentIds: selectedIds.length ? selectedIds : undefined,
    });
    if (!res.success) {
      setRunning(false);
      setError(res.error || 'تعذر تشغيل غرفة الفريق');
      return;
    }
    activeReqRef.current = res.requestId;
  };

  const approveBundle = async () => {
    const targets = bundleDrafts.filter((d) => selectedDrafts.includes(d.id));
    if (!targets.length) return;
    setApprovingBundle(true);
    let okCount = 0;
    const succeededIds: string[] = [];
    try {
      for (const draft of targets) {
        const res = await bridge().approvals.decide({
          id: draft.id,
          approved: true,
          tool: draft.tool || draft.action_type,
          agentId: draft.agentId,
          reason: 'اعتماد جماعي من غرفة الفريق (Bundle)',
        });
        if (res.success) {
          okCount += 1;
          succeededIds.push(draft.id);
        }
      }
      const failed = targets.length - okCount;
      setBundleDrafts((prev) => prev.filter((d) => !succeededIds.includes(d.id)));
      setSelectedDrafts((prev) => prev.filter((id) => !succeededIds.includes(id)));
      if (failed === 0) {
        toast.success(`تم اعتماد ${okCount} من أصل ${targets.length} إجراء ضمن الحزمة`);
      } else {
        toast.error(`تعذر اعتماد ${failed} من أصل ${targets.length} — ما زالت في القائمة`);
      }
    } finally {
      setApprovingBundle(false);
    }
  };

  return (
    <div dir="rtl" className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <Users className="size-5 text-petrol" />
        <h1 className="ms-2 flex-1 text-lg font-semibold text-foreground">غرفة الفريق (المنسّق الجماعي)</h1>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-12 pt-5">
        <div className="mx-auto max-w-[920px] space-y-6">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-medium text-muted-foreground">الفريق المشارك:</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                  selectedIds.length === 0 ? 'border-petrol bg-petrol-tint font-medium text-petrol' : 'border-border/70 text-muted-foreground hover:text-foreground',
                )}
              >
                الفريق كله تلقائيًا
              </button>
              {agents.map((agent) => {
                const active = selectedIds.includes(agent.id);
                return (
                  <button
                    key={agent.id}
                    type="button"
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

            <textarea
              rows={3}
              value={goal}
              disabled={running}
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void startRun();
              }}
              placeholder="اكتب هدفًا تجاريًا مركّبًا ليتعاون عليه الفريق (مثلًا: أطلق عرضًا للأصناف الراكدة من المخزون حتى الإعلان)…"
              className="w-full resize-none rounded-xl border border-border/70 bg-surface p-3 text-[15px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_GOALS.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={running}
                    onClick={() => setGoal(sample)}
                    className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-subtle px-2.5 py-1 text-[12px] text-muted-foreground hover:border-petrol/40 hover:text-foreground cursor-pointer"
                  >
                    <Sparkles className="size-3 text-petrol" />
                    <span className="max-w-[200px] truncate">{sample}</span>
                  </button>
                ))}
              </div>
              <Button size="md" disabled={running || !goal.trim()} onClick={() => void startRun()}>
                {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {running ? 'الفريق يعمل الآن…' : 'توجيه الفريق'}
              </Button>
            </div>
          </div>

          {error && (
            <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {plan.length > 0 && (
            <section aria-label="خطة عمل الفريق" className="rounded-xl border border-border/70 bg-card p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-foreground">خطة العمل والتفويض الحي</h2>
              <ul className="space-y-2">
                {plan.map((step) => (
                  <li key={step.id} className="flex items-center gap-2.5 text-sm">
                    {step.status === 'done' ? (
                      <CheckCircle2 className="size-4 shrink-0 text-petrol" />
                    ) : step.status === 'running' ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-petrol" />
                    ) : step.status === 'failed' ? (
                      <AlertTriangle className="size-4 shrink-0 text-destructive" />
                    ) : (
                      <Circle className="size-4 shrink-0 text-muted-foreground/50" />
                    )}
                    <span className={cn(step.status === 'done' ? 'text-foreground' : 'text-muted-foreground')}>{step.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {contributions.length > 0 && (
            <section aria-label="مساهمات الوكلاء" className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground">مخرجات الفريق</h2>
              {contributions.map((item) => {
                const matched = agents.find((a) => a.id === item.agentId);
                return (
                  <article key={item.agentId} className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                    <div className="flex items-center gap-2.5">
                      {matched && <AgentFace agent={matched} size={28} />}
                      <h3 className="text-sm font-semibold text-foreground">{item.agentName}</h3>
                      {item.failed && <span className="text-[12px] text-destructive">(لم تكتمل المساهمة)</span>}
                    </div>
                    <div className="text-sm leading-relaxed text-foreground">
                      <AgentChatMessageBody text={item.summary} />
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {bundleDrafts.length > 0 && (
            <section aria-label="حزمة اعتمادات الفريق" className="rounded-xl border border-petrol/40 bg-petrol-tint/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <ShieldCheck className="size-4 text-petrol" />
                  حزمة اعتمادات الخطة ({bundleDrafts.length})
                </h2>
                <Button size="sm" variant="ghost" onClick={onOpenApprovals}>
                  عرض في مركز الموافقات
                </Button>
              </div>
              <ul className="space-y-1.5">
                {bundleDrafts.map((d) => {
                  const checked = selectedDrafts.includes(d.id);
                  return (
                    <li key={d.id} className="flex items-center gap-2.5 rounded-lg border border-border/70 bg-card px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedDrafts((prev) => (checked ? prev.filter((id) => id !== d.id) : [...prev, d.id]))
                        }
                        className="size-4 accent-petrol cursor-pointer"
                      />
                      <span className="flex-1 font-medium text-foreground">{getAgentToolLabel(d.tool || d.action_type || 'إجراء')}</span>
                      {d.agentName && <span className="text-[12px] text-muted-foreground">{d.agentName}</span>}
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center justify-end gap-2">
                <Button size="md" disabled={approvingBundle || selectedDrafts.length === 0} onClick={() => void approveBundle()}>
                  {approvingBundle ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  اعتماد الحزمة المحددة ({selectedDrafts.length})
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
