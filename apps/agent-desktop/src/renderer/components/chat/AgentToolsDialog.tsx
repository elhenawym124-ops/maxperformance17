import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Loader2, Search, SlidersHorizontal, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, AgentToolCatalogItem } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getAgentToolDescription, getAgentToolLabel } from '@/lib/agentLabels';
import { CAPABILITY_BUNDLES, normalizeToolKey } from '@/lib/capabilityBundles';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

type ViewMode = 'bundles' | 'advanced';
type FilterTab = 'all' | 'enabled' | 'desktop' | 'orchestration';

const DESKTOP_TOOL_PREFIXES = ['desktop_', 'remote_mcp_', 'browser_', 'company_connections_'];
const ORCHESTRATION_TOOLS = new Set([
  'delegate_task',
  'handoff_to_agent',
  'agent_spawn',
  'scheduler_create_job',
  'session_search',
  'record_learned_rule',
  'manage_agent_skill',
  'update_agent_identity',
  'read_agent_instructions',
  'update_agent_instructions',
  'update_agent_capabilities',
  'unlock_advanced_tools',
  'store_capability',
  'search_tools',
  'platform_tools_catalog',
  'my_companies_read',
  'agency_partner_agents_list',
  'agency_partner_agent_ask',
]);

export interface AgentToolsDialogProps {
  open: boolean;
  onClose: () => void;
  agent: AgentRecord;
  agentName: string;
  onToolsUpdated: (nextTools: string[]) => void;
}

export const AgentToolsDialog: React.FC<AgentToolsDialogProps> = ({ open, onClose, agent, agentName, onToolsUpdated }) => {
  const [catalog, setCatalog] = useState<AgentToolCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<ViewMode>('bundles');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set((agent.allowedTools ?? []).map(normalizeToolKey)));

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setMode('bundles');
    setQuery('');
    setTab('all');
    const initial = new Set((agent.allowedTools ?? []).map(normalizeToolKey));
    setSelected(initial);

    const api = bridge().agents;
    void Promise.allSettled([
      api.listToolsCatalog?.(),
      api.profile?.(agent.id),
    ]).then(([toolsRes, profileRes]) => {
      if (!alive) return;
      if (toolsRes.status === 'fulfilled' && toolsRes.value?.success) {
        setCatalog(toolsRes.value.tools);
      } else {
        toast.error('تعذر تحميل سجل الأدوات');
      }
      if (profileRes.status === 'fulfilled' && profileRes.value?.success) {
        const current = profileRes.value.profile.allowedTools;
        if (current.length > 0) setSelected(new Set(current.map(normalizeToolKey)));
      }
    }).finally(() => {
      if (alive) setLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [agent.allowedTools, agent.id, open]);

  const catalogKeys = useMemo(() => new Set(catalog.map((t) => normalizeToolKey(t.name))), [catalog]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((tool) => {
      const key = normalizeToolKey(tool.name);
      if (tab === 'enabled' && !selected.has(key)) return false;
      if (tab === 'desktop' && !DESKTOP_TOOL_PREFIXES.some((p) => key.startsWith(p))) return false;
      if (tab === 'orchestration' && !ORCHESTRATION_TOOLS.has(key)) return false;
      if (!q) return true;
      const arLabel = getAgentToolLabel(tool.name).toLowerCase();
      const arDesc = (getAgentToolDescription(tool.name) || '').toLowerCase();
      return `${tool.name} ${tool.description} ${tool.group} ${arLabel} ${arDesc}`.toLowerCase().includes(q);
    });
  }, [catalog, query, selected, tab]);

  const toggleTool = (toolName: string, enabled: boolean) => {
    const key = normalizeToolKey(toolName);
    setSelected((prev) => {
      const next = new Set(prev);
      if (enabled) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const toggleBundle = (bundleTools: string[], enabled: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const raw of bundleTools) {
        const key = normalizeToolKey(raw);
        if (catalogKeys.size > 0 && !catalogKeys.has(key)) continue;
        if (enabled) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  const enableDesktopBundle = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const tool of catalog) {
        const key = normalizeToolKey(tool.name);
        if (DESKTOP_TOOL_PREFIXES.some((p) => key.startsWith(p))) next.add(key);
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const nextTools = [...selected];
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        allowedTools: nextTools,
        allowedSkills: agent.skills ?? [],
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ قدرات الوكيل');
        return;
      }
      onToolsUpdated(nextTools);
      toast.success(`تم تحديث قدرات «${agentName}» (${nextTools.length} أداة)`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: `الكل (${catalog.length})` },
    { id: 'enabled', label: `المفعّلة (${selected.size})` },
    { id: 'desktop', label: 'الديسكتوب و MCP' },
    { id: 'orchestration', label: 'القيادة والوعي' },
  ];

  return (
    <Dialog open={open} onClose={onClose} title={`قدرات وأدوات — ${agentName}`} className="max-w-2xl">
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="طريقة العرض" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'bundles'}
              onClick={() => setMode('bundles')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12.5px] transition-colors cursor-pointer',
                mode === 'bundles' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Layers className="size-3.5" />
              حزم القدرات
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'advanced'}
              onClick={() => setMode('advanced')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[12.5px] transition-colors cursor-pointer',
                mode === 'advanced' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <SlidersHorizontal className="size-3.5" />
              وضع متقدم ({catalog.length})
            </button>
          </div>
          <span className="font-mono text-[12px] tabular-nums text-muted-foreground">
            المفعّل حاليًا: {selected.size} أداة
          </span>
        </div>

        {loading ? (
          <div className="rounded-xl border border-border/70 bg-card py-12">
            <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ تحميل القدرات…
            </p>
          </div>
        ) : mode === 'bundles' ? (
          <div className="max-h-[410px] divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 bg-card">
            {CAPABILITY_BUNDLES.map((bundle) => {
              const availableTools =
                catalogKeys.size > 0
                  ? bundle.tools.filter((t) => catalogKeys.has(normalizeToolKey(t)))
                  : bundle.tools;
              if (availableTools.length === 0) return null;
              const activeCount = availableTools.filter((t) => selected.has(normalizeToolKey(t))).length;
              const checked = activeCount === availableTools.length;
              return (
                <div key={bundle.id} className="flex items-start gap-3 px-4 py-3">
                  <Layers className={cn('mt-0.5 size-4 shrink-0', activeCount > 0 ? 'text-petrol' : 'text-muted-foreground')} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{bundle.label}</p>
                      <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {activeCount}/{availableTools.length}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">{bundle.description}</p>
                  </div>
                  <Switch
                    ariaLabel={`${checked ? 'إيقاف' : 'تفعيل'} حزمة ${bundle.label}`}
                    checked={checked}
                    disabled={saving}
                    onCheckedChange={(next) => toggleBundle(availableTools, next)}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div role="tablist" aria-label="تصفية الأدوات" className="inline-flex flex-wrap rounded-lg border border-border/70 bg-surface-subtle p-0.5">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                      tab === t.id ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن أداة…"
                  aria-label="ابحث عن أداة"
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
              </div>
            </div>

            {tab === 'desktop' && catalog.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface-subtle px-3 py-2 text-[12px]">
                <span className="text-muted-foreground">تفعيل كل أدوات المتصفح المعزول، MCP المحلي والسحابي، ومجلد العمل</span>
                <Button type="button" size="sm" variant="outline" onClick={enableDesktopBundle}>
                  تفعيل الكل
                </Button>
              </div>
            )}

            <div className="max-h-[340px] divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70 bg-card">
              {visible.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">لا توجد أدوات مطابقة.</p>
              ) : (
                visible.map((tool) => {
                  const key = normalizeToolKey(tool.name);
                  const active = selected.has(key);
                  const label = getAgentToolLabel(tool.name);
                  const desc = getAgentToolDescription(tool.name) || tool.description;
                  return (
                    <div key={tool.name} className="flex items-start gap-3 px-4 py-2.5">
                      <Wrench className={cn('mt-0.5 size-4 shrink-0', active ? 'text-petrol' : 'text-muted-foreground')} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-foreground">{label}</p>
                          <span className="truncate font-mono text-[11px] text-muted-foreground" dir="ltr">
                            {tool.name}
                          </span>
                        </div>
                        {desc && <p className="mt-0.5 line-clamp-1 text-[12px] text-muted-foreground">{desc}</p>}
                      </div>
                      <Switch
                        ariaLabel={`${active ? 'إيقاف' : 'تفعيل'} أداة ${label}`}
                        checked={active}
                        disabled={saving}
                        onCheckedChange={(checked) => toggleTool(tool.name, checked)}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
          <Button type="button" size="md" variant="ghost" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button type="button" size="md" disabled={loading || saving} onClick={() => void handleSave()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? 'جارٍ الحفظ…' : 'حفظ القدرات'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
