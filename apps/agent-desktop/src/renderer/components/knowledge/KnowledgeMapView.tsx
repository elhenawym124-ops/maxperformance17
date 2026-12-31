import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  BookOpen,
  HelpCircle,
  Loader2,
  MessageSquare,
  Network,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  AgentConflictItem,
  AgentRecord,
  KnowledgeQuestionItem,
  LearnedRuleItem,
  StandingRuleItem,
  TrustPolicyItem,
} from '@shared/contract';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

export interface KnowledgeMapViewProps {
  companyName: string;
  agents: AgentRecord[];
  onOpenAgent: (agentId: string) => void;
  onOpenAgentHub: (agent: AgentRecord) => void;
}

type NodeKind = 'company' | 'agent' | 'rule' | 'question' | 'policy' | 'conflict';
type FilterKind = 'all' | Exclude<NodeKind, 'company'>;

interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  detail: string;
  status?: string;
  enabled?: boolean;
  x: number;
  y: number;
  parentId?: string;
  agent?: AgentRecord;
  learnedRule?: LearnedRuleItem;
}

const FILTERS: Array<{ id: FilterKind; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'agent', label: 'الوكلاء' },
  { id: 'rule', label: 'القواعد المكتسبة' },
  { id: 'question', label: 'أسئلة المعرفة' },
  { id: 'policy', label: 'صلاحيات تلقائية' },
  { id: 'conflict', label: 'تعارضات' },
];

const KIND_META: Record<NodeKind, { label: string; fillVar: string; icon: React.ElementType }> = {
  company: { label: 'الشركة', fillVar: 'var(--petrol)', icon: Network },
  agent: { label: 'وكيل', fillVar: 'var(--petrol)', icon: Bot },
  rule: { label: 'قاعدة', fillVar: 'var(--success)', icon: BookOpen },
  question: { label: 'سؤال معرفة', fillVar: 'var(--info)', icon: HelpCircle },
  policy: { label: 'صلاحية تلقائية', fillVar: 'var(--warning)', icon: ShieldCheck },
  conflict: { label: 'تعارض', fillVar: 'var(--persimmon)', icon: AlertTriangle },
};

const CX = 400;
const CY = 280;

function placeOrbit<T>(items: T[], radius: number, offsetAngle: number): Array<{ item: T; x: number; y: number }> {
  if (!items.length) return [];
  return items.map((item, i) => {
    const angle = offsetAngle + (i / items.length) * Math.PI * 2;
    return {
      item,
      x: CX + Math.cos(angle) * radius,
      y: CY + Math.sin(angle) * radius,
    };
  });
}

/**
 * Interactive radial Knowledge & Memory Map (Hermes Starmap-inspired for MaxP business intelligence):
 * visualizes the company's agents, learned rules, standing playbooks, answered knowledge questions,
 * trust policies, and conflicts with live filtering, search, zoom, and direct rule toggling.
 */
export const KnowledgeMapView: React.FC<KnowledgeMapViewProps> = ({
  companyName,
  agents,
  onOpenAgent,
  onOpenAgentHub,
}) => {
  const [loading, setLoading] = useState(true);
  const [learned, setLearned] = useState<LearnedRuleItem[]>([]);
  const [standing, setStanding] = useState<StandingRuleItem[]>([]);
  const [policies, setPolicies] = useState<TrustPolicyItem[]>([]);
  const [questions, setQuestions] = useState<KnowledgeQuestionItem[]>([]);
  const [conflicts, setConflicts] = useState<AgentConflictItem[]>([]);

  const [filter, setFilter] = useState<FilterKind>('all');
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string>('company');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const api = bridge();
    void Promise.allSettled([
      api.knowledge?.listLearned?.() ?? Promise.resolve({ success: true as const, rules: [] }),
      api.knowledge?.listAll?.() ?? Promise.resolve({ success: true as const, questions: [], missing: [] }),
      api.knowledge?.listConflicts?.() ?? Promise.resolve({ success: true as const, conflicts: [] }),
      api.control?.listAutomatic?.() ?? Promise.resolve({ success: true as const, policies: [], rules: [], missing: [] }),
    ]).then(([lRes, qRes, cRes, aRes]) => {
      if (!alive) return;
      if (lRes.status === 'fulfilled' && lRes.value.success) setLearned(lRes.value.rules ?? []);
      if (qRes.status === 'fulfilled' && qRes.value.success) setQuestions(qRes.value.questions ?? []);
      if (cRes.status === 'fulfilled' && cRes.value.success) setConflicts(cRes.value.conflicts ?? []);
      if (aRes.status === 'fulfilled' && aRes.value.success) {
        setPolicies(aRes.value.policies ?? []);
        setStanding(aRes.value.rules ?? []);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const nodes = useMemo<GraphNode[]>(() => {
    const out: GraphNode[] = [
      {
        id: 'company',
        kind: 'company',
        label: companyName,
        detail: `${agents.length} وكلاء · ${learned.length + standing.length} قاعدة معرفة · ${questions.length} سؤال`,
        x: CX,
        y: CY,
      },
    ];

    for (const { item: agent, x, y } of placeOrbit(agents.slice(0, 12), 108, -Math.PI / 2)) {
      const { name, job } = agentTitle(agent);
      out.push({
        id: `agent:${agent.id}`,
        kind: 'agent',
        label: name,
        detail: agent.description || job,
        status: agent.status ?? 'ACTIVE',
        x,
        y,
        parentId: 'company',
        agent,
      });
    }

    const ruleItems: Array<{ id: string; label: string; detail: string; enabled: boolean; learnedRule?: LearnedRuleItem }> = [
      ...learned.slice(0, 14).map((r) => ({
        id: `learned:${r.id}`,
        label: r.ruleTitle || r.category || 'قاعدة مكتسبة',
        detail: r.ruleInstructions,
        enabled: r.enabled,
        learnedRule: r,
      })),
      ...standing.slice(0, 10).map((s) => ({
        id: `standing:${s.id}`,
        label: s.name,
        detail: s.instructions,
        enabled: s.enabled,
      })),
    ];

    for (const { item, x, y } of placeOrbit(ruleItems, 185, -Math.PI / 3)) {
      out.push({
        id: item.id,
        kind: 'rule',
        label: item.label,
        detail: item.detail,
        enabled: item.enabled,
        x,
        y,
        parentId: 'company',
        learnedRule: item.learnedRule,
      });
    }

    const outerItems: Array<{ id: string; kind: Exclude<NodeKind, 'company' | 'agent' | 'rule'>; label: string; detail: string; status?: string }> = [
      ...questions.slice(0, 12).map((q) => ({
        id: `q:${q.id}`,
        kind: 'question' as const,
        label: q.customer_question.slice(0, 34),
        detail: q.merchant_answer ? `الإجابة المعتمدة: ${q.merchant_answer}` : 'بانتظار إجابة التاجر',
        status: q.status,
      })),
      ...policies.slice(0, 10).map((p) => ({
        id: `pol:${p.id}`,
        kind: 'policy' as const,
        label: p.allowAllTools ? 'صلاحية شاملة' : p.tool,
        detail: p.dailyLimit ? `حد يومي: ${p.dailyLimit}` : 'مفعّلة تلقائيًا',
        status: p.enabled ? 'active' : 'paused',
      })),
      ...conflicts.slice(0, 8).map((c) => ({
        id: `conf:${c.id}`,
        kind: 'conflict' as const,
        label: c.title || 'تعارض قواعد',
        detail: c.description || 'تعارض يحتاج مراجعة',
        status: c.severity || c.status,
      })),
    ];

    for (const { item, x, y } of placeOrbit(outerItems, 248, 0.25)) {
      out.push({
        id: item.id,
        kind: item.kind,
        label: item.label,
        detail: item.detail,
        status: item.status,
        x,
        y,
        parentId: 'company',
      });
    }

    return out;
  }, [agents, companyName, conflicts, learned, policies, questions, standing]);

  const query = search.trim().toLowerCase();
  const visibleNodes = useMemo(
    () =>
      nodes.filter((n) => {
        if (n.kind === 'company') return true;
        if (filter !== 'all' && n.kind !== filter) return false;
        return true;
      }),
    [filter, nodes],
  );

  const selected = useMemo(
    () => visibleNodes.find((n) => n.id === selectedId) ?? visibleNodes[0],
    [selectedId, visibleNodes],
  );

  const toggleLearned = async (rule: LearnedRuleItem, enabled: boolean) => {
    const res = await bridge().knowledge.toggleLearned(rule.id, enabled);
    if (!res.success) {
      toast.error(res.error || 'تعذر تحديث حالة القاعدة');
      return;
    }
    setLearned((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled } : r)));
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame-stage">
      <PageHeader>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Network className="size-5 shrink-0 text-petrol" />
          <h1 className="truncate text-base font-semibold text-foreground">خريطة المعرفة والذاكرة</h1>
          <span className="rounded-full bg-petrol-tint px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-petrol">
            {nodes.length - 1}
          </span>
        </div>
        <div className="app-no-drag flex items-center gap-1.5">
          <div className="flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-frame-sidebar px-2.5">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث في الذاكرة…"
              aria-label="البحث في خريطة المعرفة"
              className="w-40 bg-transparent text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Button size="sm" variant="outline" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            تحديث
          </Button>
        </div>
      </PageHeader>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-6 py-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تصفية العقد">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'instant-hover rounded-lg border px-2.5 py-1 text-[12px] cursor-pointer',
                filter === f.id
                  ? 'border-petrol bg-petrol-tint font-semibold text-petrol'
                  : 'border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
            aria-label="تصغير الخريطة"
            className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <ZoomOut className="size-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
            aria-label="تكبير الخريطة"
            className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <ZoomIn className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Interactive Radial Map Canvas */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-frame-sidebar/40">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-petrol" />
              <span>جارٍ رسم خريطة الذاكرة…</span>
            </div>
          ) : (
            <svg
              viewBox="0 0 800 560"
              role="img"
              aria-label="خريطة تفاعلية لوكلاء وقواعد وذاكرة الشركة"
              className="h-full w-full max-w-[920px] select-none transition-transform duration-150"
              style={{ transform: `scale(${zoom})` }}
            >
              {/* Orbit guides */}
              <circle cx={CX} cy={CY} r={108} fill="none" stroke="var(--border)" strokeDasharray="3 5" opacity={0.65} />
              <circle cx={CX} cy={CY} r={185} fill="none" stroke="var(--border)" strokeDasharray="3 5" opacity={0.5} />
              <circle cx={CX} cy={CY} r={248} fill="none" stroke="var(--border)" strokeDasharray="3 5" opacity={0.35} />

              {/* Connections */}
              {visibleNodes
                .filter((n) => n.parentId)
                .map((n) => {
                  const isSel = selected?.id === n.id;
                  const dimmed = Boolean(query) && !n.label.toLowerCase().includes(query) && !n.detail.toLowerCase().includes(query);
                  return (
                    <line
                      key={`edge-${n.id}`}
                      x1={CX}
                      y1={CY}
                      x2={n.x}
                      y2={n.y}
                      stroke={isSel ? 'var(--petrol)' : 'var(--border)'}
                      strokeWidth={isSel ? 1.8 : 1}
                      opacity={dimmed ? 0.15 : isSel ? 0.9 : 0.55}
                    />
                  );
                })}

              {/* Nodes */}
              {visibleNodes.map((n) => {
                const isSel = selected?.id === n.id;
                const dimmed =
                  n.kind !== 'company' &&
                  Boolean(query) &&
                  !n.label.toLowerCase().includes(query) &&
                  !n.detail.toLowerCase().includes(query);
                const r = n.kind === 'company' ? 28 : n.kind === 'agent' ? 16 : 10;
                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    onClick={() => setSelectedId(n.id)}
                    className="cursor-pointer"
                    opacity={dimmed ? 0.22 : 1}
                  >
                    {isSel && (
                      <circle r={r + 6} fill="none" stroke="var(--petrol)" strokeWidth={1.6} opacity={0.75} />
                    )}
                    <circle
                      r={r}
                      fill={KIND_META[n.kind].fillVar}
                      stroke="var(--frame-stage)"
                      strokeWidth={2}
                      opacity={n.enabled === false ? 0.45 : 0.92}
                    />
                    <text
                      y={r + 14}
                      textAnchor="middle"
                      fill="var(--foreground)"
                      fontSize={n.kind === 'company' ? 13 : n.kind === 'agent' ? 11.5 : 10}
                      fontWeight={n.kind === 'company' || isSel ? 600 : 400}
                    >
                      {n.label.length > 20 ? `${n.label.slice(0, 19)}…` : n.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Side Inspector Drawer */}
        {selected && (
          <aside
            aria-label="تفاصيل العنصر المحدد"
            className="flex w-[300px] shrink-0 flex-col border-s border-border/70 bg-frame-stage p-4"
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: KIND_META[selected.kind].fillVar }}
              />
              <span className="text-[11.5px] font-medium text-muted-foreground">{KIND_META[selected.kind].label}</span>
            </div>
            <h2 className="mt-1.5 text-[15px] font-semibold leading-snug text-foreground">{selected.label}</h2>
            <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground">{selected.detail}</p>

            {selected.learnedRule && (
              <div className="mt-4 flex items-center justify-between rounded-xl border border-border/70 bg-frame-sidebar px-3 py-2.5 text-[12.5px]">
                <span className="font-medium text-foreground">تفعيل القاعدة</span>
                <Switch
                  ariaLabel={`تفعيل قاعدة ${selected.label}`}
                  checked={selected.learnedRule.enabled}
                  onCheckedChange={(checked) => void toggleLearned(selected.learnedRule as LearnedRuleItem, checked)}
                />
              </div>
            )}

            {selected.agent && (
              <div className="mt-4 flex flex-col gap-2">
                <Button size="sm" onClick={() => onOpenAgent(selected.agent!.id)}>
                  <MessageSquare className="size-3.5" />
                  فتح محادثة مع الوكيل
                </Button>
                <Button size="sm" variant="outline" onClick={() => onOpenAgentHub(selected.agent!)}>
                  <SlidersHorizontal className="size-3.5" />
                  فتح مركز الوكيل والتعليمات
                </Button>
              </div>
            )}

            <div className="mt-auto border-t border-border/60 pt-3">
              <p className="mb-2 text-[11px] font-semibold text-muted-foreground">ملخص الذاكرة</p>
              <dl className="grid grid-cols-2 gap-2 text-[12px]">
                <div className="rounded-lg bg-frame-sidebar px-2.5 py-1.5">
                  <dt className="text-muted-foreground">الوكلاء</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">{agents.length}</dd>
                </div>
                <div className="rounded-lg bg-frame-sidebar px-2.5 py-1.5">
                  <dt className="text-muted-foreground">القواعد</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">{learned.length + standing.length}</dd>
                </div>
                <div className="rounded-lg bg-frame-sidebar px-2.5 py-1.5">
                  <dt className="text-muted-foreground">أسئلة المعرفة</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">{questions.length}</dd>
                </div>
                <div className="rounded-lg bg-frame-sidebar px-2.5 py-1.5">
                  <dt className="text-muted-foreground">الصلاحيات</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">{policies.length}</dd>
                </div>
              </dl>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
