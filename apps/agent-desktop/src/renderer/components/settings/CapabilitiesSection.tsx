import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Search, ShieldAlert, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, SkillCatalogItem } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import { scanSkillSecurity, type ClientSecurityScan } from '@/lib/skillsGuardClient';

interface AgentAuditRow {
  agentId: string;
  agentName: string;
  scan: ClientSecurityScan;
}

export const CapabilitiesSection: React.FC = () => {
  const [skills, setSkills] = useState<SkillCatalogItem[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [toolsCount, setToolsCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'company' | 'platform'>('all');
  const [auditing, setAuditing] = useState(false);
  const [auditRows, setAuditRows] = useState<AgentAuditRow[] | null>(null);

  const load = useCallback(async () => {
    const api = window.electronAPI;
    if (!api) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [skillsRes, agentsRes, toolsRes] = await Promise.allSettled([
        api.control.listSkills(),
        api.agents.list(),
        api.agents.listToolsCatalog?.() ?? Promise.resolve({ success: false as const, error: '' }),
      ]);
      if (skillsRes.status === 'fulfilled' && skillsRes.value.success) {
        setSkills(skillsRes.value.skills);
      }
      if (agentsRes.status === 'fulfilled' && agentsRes.value.success) {
        setAgents(agentsRes.value.agents);
      }
      if (toolsRes.status === 'fulfilled' && toolsRes.value.success) {
        setToolsCount(toolsRes.value.tools.length);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const usageBySkill = useMemo(() => {
    const map = new Map<string, number>();
    for (const agent of agents) {
      for (const s of agent.skills ?? []) {
        map.set(s, (map.get(s) ?? 0) + 1);
      }
    }
    return map;
  }, [agents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (sourceFilter !== 'all' && s.source !== sourceFilter) return false;
      if (!q) return true;
      return `${s.name} ${s.displayName ?? ''} ${s.description ?? ''} ${s.vertical ?? ''}`.toLowerCase().includes(q);
    });
  }, [query, skills, sourceFilter]);

  const runSecurityAudit = async () => {
    const api = window.electronAPI;
    if (!api || agents.length === 0) return;
    setAuditing(true);
    try {
      const rows: AgentAuditRow[] = [];
      for (const agent of agents) {
        const res = await api.agents.instructions(agent.id).catch(() => ({ success: false as const, error: '' }));
        const combined = res.success
          ? [res.files.SOUL, res.files.AGENTS, res.files.TOOLS, res.files.PERSONA, res.files.MERCHANT_RULES || ''].join('\n')
          : agent.description || '';
        rows.push({
          agentId: agent.id,
          agentName: agentTitle(agent).name,
          scan: scanSkillSecurity(combined),
        });
      }
      setAuditRows(rows);
      const flagged = rows.filter((r) => r.scan.verdict !== 'safe').length;
      if (flagged === 0) toast.success(`فحص أمان ${rows.length} وكيل سليم بالكامل`);
      else toast.warning(`تم رصد تنبيهات في تعليمات ${flagged} وكيل — راجع التقرير أدناه`);
    } finally {
      setAuditing(false);
    }
  };

  const companyCount = skills.filter((s) => s.source === 'company').length;
  const platformCount = skills.filter((s) => s.source === 'platform').length;

  return (
    <div className="space-y-4" data-testid="capabilities-settings-section">
      <div className="rounded-xl border border-border/70 bg-surface-subtle/50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Sparkles className="size-4 text-petrol" />
              القدرات والمهارات وفحص الأمان (Skills Guard)
            </h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              عرض موحّد لكل مهارات وأدوات وكلاء شركتك بشكل مستقل عن «الاتصالات»، مع عدّاد استخدام فعلي وفحص أمان ضد حقن التعليمات وتسريب البيانات.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              تحديث
            </Button>
            <Button size="sm" onClick={() => void runSecurityAudit()} disabled={auditing || agents.length === 0}>
              {auditing ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
              فحص أمان تعليمات الوكلاء
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-lg border border-border/60 bg-card p-2.5">
            <div className="font-mono text-lg font-semibold tabular-nums text-foreground">{companyCount}</div>
            <div className="text-[11.5px] text-muted-foreground">مهارات مخصصة للشركة</div>
          </div>
          <div className="rounded-lg border border-border/60 bg-card p-2.5">
            <div className="font-mono text-lg font-semibold tabular-nums text-foreground">{platformCount}</div>
            <div className="text-[11.5px] text-muted-foreground">مهارات المنصة الجاهزة</div>
          </div>
          <div className="rounded-lg border border-border/60 bg-card p-2.5">
            <div className="font-mono text-lg font-semibold tabular-nums text-foreground">{toolsCount}</div>
            <div className="text-[11.5px] text-muted-foreground">أداة متاحة في الكتالوج</div>
          </div>
        </div>
      </div>

      {auditRows && (
        <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2" data-testid="skills-security-audit-report">
          <div className="text-[12.5px] font-semibold text-foreground">نتيجة فحص الأمان الفوري ({auditRows.length} وكيل)</div>
          <ul className="space-y-1.5">
            {auditRows.map((row) => (
              <li
                key={row.agentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-surface-subtle/40 px-3 py-2 text-[12.5px]"
              >
                <div className="flex items-center gap-2">
                  {row.scan.verdict === 'safe' ? (
                    <CheckCircle2 className="size-4 text-petrol shrink-0" />
                  ) : row.scan.verdict === 'caution' ? (
                    <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                  ) : (
                    <ShieldAlert className="size-4 text-destructive shrink-0" />
                  )}
                  <span className="font-medium text-foreground">{row.agentName}</span>
                </div>
                <span className="text-[12px] text-muted-foreground">{row.scan.summaryAr}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن مهارة بالاسم أو الوصف…"
            aria-label="بحث في القدرات والمهارات"
            className="h-8 w-full rounded-lg border border-border bg-surface ps-8 pe-3 text-[12.5px] text-foreground outline-none focus:border-petrol"
          />
        </div>
        <div className="flex rounded-lg border border-border/70 bg-surface-subtle p-0.5 text-[12px]">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'company', label: 'الشركة' },
              { id: 'platform', label: 'المنصة' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSourceFilter(tab.id)}
              className={cn(
                'rounded-md px-2.5 py-1 transition-colors cursor-pointer',
                sourceFilter === tab.id ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل كتالوج القدرات…</p>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">
          لا توجد مهارات مطابقة للفلتر الحالي.
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {filtered.map((skill) => {
            const scan = scanSkillSecurity(`${skill.name}\n${skill.description || ''}`);
            const agentCount = usageBySkill.get(skill.id) ?? usageBySkill.get(skill.name) ?? 0;
            return (
              <div
                key={skill.id}
                className="rounded-xl border border-border/70 bg-card p-3 space-y-2 transition-colors hover:border-petrol/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-foreground">{skill.displayName || skill.name}</div>
                    {skill.description && (
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground">{skill.description}</p>
                    )}
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                      scan.verdict === 'safe'
                        ? 'bg-petrol-tint text-petrol'
                        : scan.verdict === 'caution'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-destructive/15 text-destructive',
                    )}
                  >
                    {scan.verdict === 'safe' ? 'آمن' : scan.verdict === 'caution' ? 'تنبيه' : 'خطر'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11.5px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Wrench className="size-3" />
                    <span className="font-mono tabular-nums">{skill.allowedTools?.length ?? 0}</span> أداة
                  </span>
                  <span>
                    مفعّلة لدى <strong className="font-mono tabular-nums text-foreground">{agentCount}</strong> وكيل
                  </span>
                  <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10.5px]">
                    {skill.source === 'company' ? 'مخصصة' : 'منصة'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
