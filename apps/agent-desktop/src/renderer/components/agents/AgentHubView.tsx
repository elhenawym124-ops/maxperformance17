import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Brain, Code2, Columns2, FileText, History, MessageSquare, Plus, Shield, SlidersHorizontal, Sparkles, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentChatSession, AgentGuardrailRule, AgentInstructions, AgentRecord } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { relativeAr } from '@/components/chat';
import {
  ADVANCED_INSTRUCTION_TABS,
  GUIDED_INSTRUCTION_SECTIONS,
  type AdvancedFileKey,
  type GuidedSectionKey,
} from '@/components/chat/AgentInstructionsDialog';
import { AgentPowerDialog } from '@/components/chat/AgentPowerDialog';
import { AgentToolsDialog } from '@/components/chat/AgentToolsDialog';
import { getStartersForAgent } from '@/components/chat/roleStarters';
import { MemoryContextSection } from '@/components/settings/MemoryContextSection';
import { PageHeader } from '@/components/shell/ShellHeader';
import { ExecutivePlaybooks } from '@/components/today/ExecutivePlaybooks';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface AgentHubViewProps {
  agent: AgentRecord;
  onStartChat: (agentId: string, prompt?: string) => void;
  onOpenSession: (agentId: string, sessionId: string) => void;
  onOpenSplit?: () => void;
  onOpenApprovals?: () => void;
  onOpenSchedules?: () => void;
  onAgentUpdated?: (agentId: string, patch: Partial<AgentRecord>) => void;
}

type HubTab = 'overview' | 'memory' | 'history' | 'instructions' | 'guardrails';

interface AttentionItem {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
}

/** Dedicated hub page for a single agent: needs-attention strip, overview, memory, history, instructions, and guardrails. */
export const AgentHubView: React.FC<AgentHubViewProps> = ({
  agent,
  onStartChat,
  onOpenSession,
  onOpenSplit,
  onOpenApprovals,
  onOpenSchedules,
  onAgentUpdated,
}) => {
  const { name, job } = agentTitle(agent);
  const [tab, setTab] = useState<HubTab>('overview');
  const [sessions, setSessions] = useState<AgentChatSession[]>([]);
  const [instructions, setInstructions] = useState<AgentInstructions | null>(null);
  const [instructionsMode, setInstructionsMode] = useState<'guided' | 'advanced'>('guided');
  const [guidedTab, setGuidedTab] = useState<GuidedSectionKey>('SOUL');
  const [advancedTab, setAdvancedTab] = useState<AdvancedFileKey>('SOUL');
  const [savingFile, setSavingFile] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [guardrails, setGuardrails] = useState<AgentGuardrailRule[]>([]);
  const [pausedSchedules, setPausedSchedules] = useState(0);
  const [pendingLearnedCount, setPendingLearnedCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const api = bridge();
    void Promise.allSettled([
      api.agents.sessions(agent.id),
      api.agents.instructions(agent.id),
      api.agents.listGuardrails?.(agent.id) ?? Promise.resolve({ success: true as const, rules: [] }),
      api.schedules?.list?.() ?? Promise.resolve({ success: true as const, schedules: [] }),
      api.knowledge?.listLearned?.() ?? Promise.resolve({ success: true as const, rules: [] }),
    ]).then(([sRes, iRes, gRes, schRes, lRes]) => {
      if (!alive) return;
      if (sRes.status === 'fulfilled' && sRes.value.success) setSessions(sRes.value.sessions);
      if (iRes.status === 'fulfilled' && iRes.value.success) {
        setInstructions({
          SOUL: iRes.value.files.SOUL ?? '',
          AGENTS: iRes.value.files.AGENTS ?? '',
          TOOLS: iRes.value.files.TOOLS ?? '',
          PERSONA: iRes.value.files.PERSONA ?? '',
          MERCHANT_RULES: iRes.value.files.MERCHANT_RULES ?? '',
        });
      }
      if (gRes.status === 'fulfilled' && gRes.value.success) setGuardrails(gRes.value.rules);
      if (schRes.status === 'fulfilled' && schRes.value.success) {
        const ownPaused = schRes.value.schedules.filter((s) => s.agentId === agent.id && !s.enabled).length;
        setPausedSchedules(ownPaused);
      }
      if (lRes.status === 'fulfilled' && lRes.value.success) {
        const pending = lRes.value.rules.filter(
          (r) => !r.status || r.status.toLowerCase() === 'pending' || r.status.toLowerCase() === 'proposed',
        ).length;
        setPendingLearnedCount(pending);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [agent.id]);

  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    if (agent.status && agent.status.toUpperCase() === 'PAUSED') {
      items.push({
        id: 'paused-agent',
        title: 'هذا الوكيل متوقف مؤقتًا',
        detail: 'لن يرد تلقائيًا على المهام حتى تعيد تشغيله من لوحة الوكيل.',
        actionLabel: 'فتح المحادثة',
        onAction: () => onStartChat(agent.id),
      });
    }
    if (pendingLearnedCount > 0 && onOpenApprovals) {
      items.push({
        id: 'pending-learned',
        title: `${pendingLearnedCount} قاعدة متعلّمة تنتظر المراجعة`,
        detail: 'راجع الفروقات (قبل / بعد) لاعتمادها أو رفضها من شاشة الموافقات.',
        actionLabel: 'مراجعة الآن',
        onAction: onOpenApprovals,
      });
    }
    if (pausedSchedules > 0 && onOpenSchedules) {
      items.push({
        id: 'paused-schedules',
        title: `${pausedSchedules} مهمة مجدولة متوقفة لهذا الوكيل`,
        detail: 'يمكنك مراجعة الجداول وإعادة تفعيلها متى أردت.',
        actionLabel: 'عرض الجداول',
        onAction: onOpenSchedules,
      });
    }
    return items;
  }, [agent.id, agent.status, onOpenApprovals, onOpenSchedules, onStartChat, pausedSchedules, pendingLearnedCount]);

  const activeGuided = GUIDED_INSTRUCTION_SECTIONS.find((s) => s.key === guidedTab) ?? GUIDED_INSTRUCTION_SECTIONS[0];

  const appendChip = (key: GuidedSectionKey, text: string) => {
    if (!instructions) return;
    const current = (instructions[key] ?? '').trim();
    if (current.includes(text)) return;
    const prefix = key === 'MERCHANT_RULES' ? '- ' : '';
    const nextValue = current ? `${current}\n${prefix}${text}` : `${prefix}${text}`;
    setInstructions({ ...instructions, [key]: nextValue });
  };

  const saveInstruction = async () => {
    if (!instructions) return;
    setSavingFile(true);
    try {
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        allowedTools: agent.allowedTools ?? [],
        allowedSkills: agent.skills ?? [],
        files: {
          'SOUL.md': instructions.SOUL,
          'AGENTS.md': instructions.AGENTS,
          'TOOLS.md': instructions.TOOLS,
          'PERSONA.md': instructions.PERSONA,
          ...(instructions.MERCHANT_RULES !== undefined ? { 'MERCHANT_RULES.md': instructions.MERCHANT_RULES } : {}),
        },
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ التعليمات');
        return;
      }
      toast.success('تم حفظ تعليمات الوكيل بنجاح');
    } finally {
      setSavingFile(false);
    }
  };

  const toggleRule = async (rule: AgentGuardrailRule, enabled: boolean) => {
    const res = await bridge().agents.toggleGuardrail(agent.id, rule.id, enabled);
    if (!res.success) {
      toast.error(res.error || 'تعذر تحديث القاعدة');
      return;
    }
    setGuardrails((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled } : r)));
  };

  const starters = useMemo(() => getStartersForAgent(agent.role, 'manager'), [agent.role]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <AgentFace agent={agent} size={36} />
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground">{name}</h1>
            <p className="truncate text-[12px] text-muted-foreground">{job}</p>
          </div>
        </div>
        <div className="app-no-drag flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setPowerOpen(true)}>
            <SlidersHorizontal className="size-3.5" />
            الذكاء والتفكير
          </Button>
          <Button size="sm" variant="outline" onClick={() => setToolsOpen(true)}>
            <Wrench className="size-3.5" />
            حزم القدرات
          </Button>
          {onOpenSplit && (
            <Button size="sm" variant="outline" onClick={onOpenSplit}>
              <Columns2 className="size-3.5" />
              عرض مقسّم
            </Button>
          )}
          <Button size="sm" onClick={() => onStartChat(agent.id)}>
            <MessageSquare className="size-3.5" />
            فتح المحادثة
          </Button>
        </div>
      </PageHeader>

      <div role="tablist" aria-label="أقسام مركز الوكيل" className="flex shrink-0 gap-4 border-b border-border/70 px-6">
        {(
          [
            { id: 'overview', label: 'نظرة عامة', icon: Sparkles },
            { id: 'memory', label: 'الذاكرة', icon: Brain },
            { id: 'history', label: `السجل (${sessions.length})`, icon: History },
            { id: 'instructions', label: 'التعليمات', icon: FileText },
            { id: 'guardrails', label: `القواعد (${guardrails.length})`, icon: Shield },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              '-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-[13px] transition-colors cursor-pointer',
              tab === id ? 'border-petrol font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[760px] space-y-6">
          {tab === 'overview' && (
            <>
              {attentionItems.length > 0 && (
                <section
                  aria-label="يحتاج انتباهك الآن"
                  data-testid="agent-hub-attention"
                  className="rounded-xl border border-persimmon-ink/30 bg-persimmon-tint/40 p-3.5 space-y-2.5"
                >
                  <h2 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-persimmon-ink">
                    <AlertTriangle className="size-3.5" />
                    يحتاج انتباهك الآن ({attentionItems.length})
                  </h2>
                  <ul className="space-y-2">
                    {attentionItems.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-card/90 px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-foreground">{item.title}</p>
                          <p className="text-[11.5px] text-muted-foreground">{item.detail}</p>
                        </div>
                        <Button size="sm" variant="outline" onClick={item.onAction}>
                          {item.actionLabel}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {agent.description && (
                <section className="space-y-1.5">
                  <h2 className="text-[13px] font-medium text-muted-foreground">الدور والمهام</h2>
                  <p className="text-sm leading-relaxed text-foreground">{agent.description}</p>
                </section>
              )}

              {agent.skills && agent.skills.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-[13px] font-medium text-muted-foreground">المهارات المفعّلة ({agent.skills.length})</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {agent.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-lg border border-border/70 bg-surface-subtle px-2.5 py-1 text-[12px] text-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {String(agent.role || '').toUpperCase() === 'SUPER_ORCHESTRATOR' && (
                <ExecutivePlaybooks agent={agent} onRun={(id, prompt) => onStartChat(id, prompt)} />
              )}

              <section className="space-y-2">
                <h2 className="text-[13px] font-medium text-muted-foreground">ابدأ مهمة سريعة</h2>
                <div className="flex flex-wrap gap-2">
                  {starters.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onStartChat(agent.id, s)}
                      className="rounded-xl border border-border/70 px-3.5 py-2 text-start text-[13px] text-foreground transition-colors cursor-pointer hover:border-petrol/40 hover:bg-petrol-tint active:scale-[0.98]"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>

              {sessions.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-[13px] font-medium text-muted-foreground">أحدث المحادثات</h2>
                  <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                    {sessions.slice(0, 5).map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => onOpenSession(agent.id, s.id)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors cursor-pointer hover:bg-surface-hover"
                        >
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{s.title}</span>
                          <span className="shrink-0 text-[12px] text-muted-foreground">{relativeAr(s.updatedAt)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {tab === 'memory' && <MemoryContextSection agentId={agent.id} />}

          {tab === 'history' && (
            <section>
              {loading ? (
                <p className="text-sm text-muted-foreground">جارٍ تحميل السجل…</p>
              ) : sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد محادثات محفوظة لهذا الوكيل بعد.</p>
              ) : (
                <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                  {sessions.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onOpenSession(agent.id, s.id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors cursor-pointer hover:bg-surface-hover"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{s.title}</span>
                          {s.preview && <span className="block truncate text-[12px] text-muted-foreground">{s.preview}</span>}
                        </span>
                        <span className="shrink-0 font-mono text-[12px] tabular-nums text-muted-foreground">
                          {relativeAr(s.updatedAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {tab === 'instructions' && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <div role="tablist" aria-label="وضع تحرير التعليمات" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={instructionsMode === 'guided'}
                    onClick={() => setInstructionsMode('guided')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer',
                      instructionsMode === 'guided' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Sparkles className="size-3.5" />
                    تعديل مبسّط
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={instructionsMode === 'advanced'}
                    onClick={() => setInstructionsMode('advanced')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer',
                      instructionsMode === 'advanced' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Code2 className="size-3.5" />
                    وضع متقدم (Markdown)
                  </button>
                </div>
                {instructionsMode === 'guided' && activeGuided.badge && (
                  <span className="rounded-full bg-petrol-tint px-2.5 py-0.5 text-[11px] font-medium text-petrol">
                    {activeGuided.badge}
                  </span>
                )}
              </div>

              {instructionsMode === 'guided' ? (
                <div className="space-y-3">
                  <div role="tablist" aria-label="أقسام التعليمات" className="flex flex-wrap gap-1.5">
                    {GUIDED_INSTRUCTION_SECTIONS.map((sec) => (
                      <button
                        key={sec.key}
                        type="button"
                        role="tab"
                        aria-selected={guidedTab === sec.key}
                        onClick={() => setGuidedTab(sec.key)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer',
                          guidedTab === sec.key
                            ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                            : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {sec.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={instructions?.[activeGuided.key] ?? ''}
                    onChange={(e) => instructions && setInstructions({ ...instructions, [activeGuided.key]: e.target.value })}
                    placeholder={activeGuided.placeholder}
                    rows={12}
                    dir="auto"
                    disabled={!instructions}
                    aria-label={activeGuided.label}
                    className="w-full rounded-xl border border-border/70 bg-surface-subtle p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11.5px] text-muted-foreground">إضافة سريعة:</span>
                    {activeGuided.chips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={!instructions}
                        onClick={() => appendChip(activeGuided.key, chip)}
                        className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-subtle px-2.5 py-1 text-[11.5px] text-foreground/90 transition-colors cursor-pointer hover:border-petrol/40 hover:bg-petrol-tint/50 hover:text-petrol disabled:opacity-50"
                      >
                        <Plus className="size-3" />
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div role="tablist" aria-label="ملفات التعليمات" className="flex flex-wrap gap-1.5">
                    {ADVANCED_INSTRUCTION_TABS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={advancedTab === t.key}
                        onClick={() => setAdvancedTab(t.key)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                          advancedTab === t.key
                            ? 'border-petrol bg-petrol-tint font-semibold text-petrol'
                            : 'border-border/70 text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={instructions?.[advancedTab] ?? ''}
                    onChange={(e) => instructions && setInstructions({ ...instructions, [advancedTab]: e.target.value })}
                    rows={14}
                    dir="auto"
                    disabled={!instructions}
                    aria-label={ADVANCED_INSTRUCTION_TABS.find((t) => t.key === advancedTab)?.label}
                    className="w-full rounded-xl border border-border/70 bg-surface-subtle p-3.5 text-sm leading-relaxed text-foreground focus:border-petrol focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <Button size="md" disabled={!instructions || savingFile} onClick={() => void saveInstruction()}>
                  {savingFile ? 'جارٍ الحفظ…' : 'حفظ التعليمات'}
                </Button>
              </div>
            </section>
          )}

          {tab === 'guardrails' && (
            <section>
              {guardrails.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد قواعد مخصصة لهذا الوكيل بعد.</p>
              ) : (
                <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                  {guardrails.map((rule) => (
                    <li key={rule.id} className="flex items-start justify-between gap-4 px-4 py-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-foreground">{rule.title || rule.category || 'قاعدة عمل'}</p>
                        <p className="text-[13px] text-muted-foreground">{rule.instruction || rule.rule}</p>
                      </div>
                      <Switch
                        ariaLabel={`تفعيل قاعدة ${rule.title || rule.id}`}
                        checked={rule.enabled}
                        onCheckedChange={(checked) => void toggleRule(rule, checked)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>

      <AgentPowerDialog
        open={powerOpen}
        onClose={() => setPowerOpen(false)}
        agent={agent}
        agentName={name}
        onSaved={(patch) => onAgentUpdated?.(agent.id, patch)}
      />
      <AgentToolsDialog
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        agent={agent}
        agentName={name}
        onToolsUpdated={(nextTools) => onAgentUpdated?.(agent.id, { allowedTools: nextTools })}
      />
    </div>
  );
};
