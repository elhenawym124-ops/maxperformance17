import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, SkillCatalogItem } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Switch } from '@/components/ui/switch';
import { getAgentToolLabel } from '@/lib/agentLabels';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface SkillsHubDialogProps {
  open: boolean;
  onClose: () => void;
  agent: AgentRecord;
  agentName: string;
  onSkillsUpdated: (nextSkills: string[]) => void;
}

export const SkillsHubDialog: React.FC<SkillsHubDialogProps> = ({ open, onClose, agent, agentName, onSkillsUpdated }) => {
  const [skills, setSkills] = useState<SkillCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'platform' | 'company'>('platform');
  const [query, setQuery] = useState('');
  const [equipped, setEquipped] = useState<string[]>(agent.skills ?? []);

  useEffect(() => {
    setEquipped(agent.skills ?? []);
  }, [agent.id, agent.skills]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void bridge()
      .control.listSkills()
      .then((res) => {
        if (!alive) return;
        if (res.success) setSkills(res.skills);
        else toast.error(res.error || 'تعذر تحميل مكتبة المهارات');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((item) => {
      if (item.source !== tab) return false;
      if (!q) return true;
      return `${item.displayName || ''} ${item.name} ${item.description || ''} ${item.vertical || ''}`.toLowerCase().includes(q);
    });
  }, [query, skills, tab]);

  const toggleSkill = async (skill: SkillCatalogItem, enabled: boolean) => {
    const next = enabled ? [...new Set([...equipped, skill.id])] : equipped.filter((id) => id !== skill.id && id !== skill.name);
    setSavingId(skill.id);
    try {
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        allowedTools: agent.allowedTools ?? [],
        allowedSkills: next,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر تحديث مهارات الوكيل');
        return;
      }
      setEquipped(next);
      onSkillsUpdated(next);
      toast.success(enabled ? `تم تفعيل «${skill.displayName || skill.name}» لـ${agentName}` : `تم إيقاف «${skill.displayName || skill.name}»`);
    } finally {
      setSavingId(null);
    }
  };

  const platformCount = skills.filter((s) => s.source === 'platform').length;
  const companyCount = skills.filter((s) => s.source === 'company').length;

  return (
    <Dialog open={open} onClose={onClose} title={`مكتبة المهارات — ${agentName}`} className="max-w-2xl">
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="مصدر المهارات" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'platform'}
              onClick={() => setTab('platform')}
              className={cn(
                'rounded-md px-3 py-1 text-[13px] transition-colors cursor-pointer',
                tab === 'platform' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              مهارات MaxP ({platformCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'company'}
              onClick={() => setTab('company')}
              className={cn(
                'rounded-md px-3 py-1 text-[13px] transition-colors cursor-pointer',
                tab === 'company' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              مهارات شركتك ({companyCount})
            </button>
          </div>
          <div className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في المهارات…"
              aria-label="ابحث في المهارات"
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-border/60 rounded-xl border border-border/70 bg-card">
          {loading ? (
            <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ تحميل المهارات…
            </p>
          ) : visible.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {tab === 'company' ? 'لا توجد مهارات مخصصة لشركتك بعد.' : 'لا توجد مهارات مطابقة للبحث.'}
            </p>
          ) : (
            visible.map((skill) => {
              const active = equipped.includes(skill.id) || equipped.includes(skill.name);
              const tools = (skill.allowedTools ?? []).map(getAgentToolLabel).filter((t) => /[\u0600-\u06FF]/.test(t));
              return (
                <div key={`${skill.source}:${skill.id}`} className="flex items-start gap-3 px-4 py-3">
                  <Zap className={cn('mt-0.5 size-4 shrink-0', active ? 'text-petrol' : 'text-muted-foreground')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{skill.displayName || skill.name}</p>
                    {skill.description && <p className="mt-0.5 text-[13px] text-muted-foreground">{skill.description}</p>}
                    {tools.length > 0 && (
                      <p className="mt-1 text-[12px] text-muted-foreground">
                        الأدوات: {tools.slice(0, 4).join('، ')}
                        {tools.length > 4 ? ` (+${tools.length - 4})` : ''}
                      </p>
                    )}
                  </div>
                  <Switch
                    ariaLabel={`${active ? 'إيقاف' : 'تفعيل'} مهارة ${skill.displayName || skill.name}`}
                    checked={active}
                    disabled={savingId === skill.id}
                    onCheckedChange={(checked) => void toggleSkill(skill, checked)}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
};
