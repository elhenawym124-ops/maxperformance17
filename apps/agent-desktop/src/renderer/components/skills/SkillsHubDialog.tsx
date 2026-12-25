import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Loader2, Search, ShieldCheck, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, SkillCatalogItem, SkillImportReport } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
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
  const [tab, setTab] = useState<'platform' | 'company' | 'import'>('platform');
  const [query, setQuery] = useState('');
  const [equipped, setEquipped] = useState<string[]>(agent.skills ?? []);
  const [importUrl, setImportUrl] = useState('');
  const [importMarkdown, setImportMarkdown] = useState('');
  const [importReport, setImportReport] = useState<SkillImportReport | null>(null);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);

  const runPreview = async () => {
    setScanning(true);
    setImportReport(null);
    try {
      const res = await bridge().control.previewSkillImport({
        url: importUrl.trim() || undefined,
        markdown: importMarkdown.trim() || undefined,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر فحص المهارة');
        return;
      }
      setImportReport(res.report);
    } finally {
      setScanning(false);
    }
  };

  const runCommit = async () => {
    setImporting(true);
    try {
      const res = await bridge().control.commitSkillImport({
        url: importUrl.trim() || undefined,
        markdown: importMarkdown.trim() || undefined,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر استيراد المهارة');
        return;
      }
      toast.success(`تم استيراد مهارة «${res.report.name}» لشركتك بأمان`);
      setImportUrl('');
      setImportMarkdown('');
      setImportReport(null);
      setTab('company');
      const listRes = await bridge().control.listSkills();
      if (listRes.success) setSkills(listRes.skills);
    } finally {
      setImporting(false);
    }
  };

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
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'import'}
              onClick={() => setTab('import')}
              className={cn(
                'rounded-md px-3 py-1 text-[13px] transition-colors cursor-pointer',
                tab === 'import' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              استيراد SKILL.md
            </button>
          </div>
          {tab !== 'import' && (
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
          )}
        </div>

        {tab === 'import' ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
            <p className="text-[13px] text-muted-foreground">
              استورد مهارة قياسية (<code dir="ltr">SKILL.md</code>) من هاب المهارات أو GitHub. تمر كل مهارة بفحص أمان إلزامي (نصي فقط بلا سكربتات تنفيذية) مع الحفاظ على بوابة الموافقات.
            </p>
            <input
              type="url"
              dir="ltr"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://github.com/.../SKILL.md (اختياري)"
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />
            <textarea
              rows={5}
              dir="auto"
              value={importMarkdown}
              onChange={(e) => setImportMarkdown(e.target.value)}
              placeholder="أو الصق محتوى ملف SKILL.md هنا…"
              className="w-full rounded-lg border border-border/70 bg-surface p-3 font-mono text-[12px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <Button size="md" variant="outline" disabled={scanning || (!importUrl.trim() && !importMarkdown.trim())} onClick={() => void runPreview()}>
                {scanning ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                فحص الأمان ومعاينة
              </Button>
              {importReport && !importReport.blocked && (
                <Button size="md" disabled={importing} onClick={() => void runCommit()}>
                  {importing ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  اعتماد واستيراد للشركة
                </Button>
              )}
            </div>
            {importReport && (
              <div className={cn('space-y-2 rounded-lg border p-3 text-[13px]', importReport.blocked ? 'border-destructive/40 bg-destructive/5' : 'border-petrol/30 bg-petrol-tint/40')}>
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  {importReport.blocked ? <AlertTriangle className="size-4 text-destructive" /> : <ShieldCheck className="size-4 text-petrol" />}
                  <span>{importReport.name}</span>
                  <span className="ms-auto text-[12px]">
                    المخاطرة: {importReport.riskLevel === 'high' ? 'عالية (محظورة)' : importReport.riskLevel === 'medium' ? 'متوسطة' : 'منخفضة'}
                  </span>
                </div>
                {importReport.description && <p className="text-muted-foreground">{importReport.description}</p>}
                {importReport.mappedTools.length > 0 && (
                  <p className="text-[12px] text-foreground">الأدوات المطابقة في MaxP: {importReport.mappedTools.map(getAgentToolLabel).join('، ')}</p>
                )}
                {importReport.unmappedTools.length > 0 && (
                  <p className="text-[12px] text-persimmon-ink">أدوات غير متاحة في متجرك: {importReport.unmappedTools.join('، ')}</p>
                )}
                {importReport.findings.map((f) => (
                  <p key={f.id} className="text-[12px] text-destructive">• {f.message}</p>
                ))}
              </div>
            )}
          </div>
        ) : (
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
        )}
      </div>
    </Dialog>
  );
};
