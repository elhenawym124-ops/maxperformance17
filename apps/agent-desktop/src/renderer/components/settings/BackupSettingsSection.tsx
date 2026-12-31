import React, { useEffect, useRef, useState } from 'react';
import { Archive, Copy, Download, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord } from '@shared/contract';
import { Button } from '@/components/ui/button';
import type { AppState } from '@/hooks/useAppState';
import { agentTitle } from '@/lib/agentPresentation';
import {
  buildPortableAgentPack,
  listDeletedSessionTrash,
  parsePortableAgentPack,
  purgeDeletedSessionTrash,
  removeDeletedSession,
  type DeletedSessionArchiveItem,
  type PortableAgentPack,
  type ClientSecurityScan,
} from '@/lib/skillsGuardClient';

const RETENTION_OPTIONS: Array<{ days: number; label: string }> = [
  { days: 0, label: 'الاحتفاظ بلا حد (افتراضي)' },
  { days: 30, label: '30 يومًا (المحادثات المثبّتة محمية دائمًا)' },
  { days: 90, label: '90 يومًا (المحادثات المثبّتة محمية دائمًا)' },
  { days: 180, label: '180 يومًا (المحادثات المثبّتة محمية دائمًا)' },
  { days: 365, label: 'سنة كاملة (المحادثات المثبّتة محمية دائمًا)' },
];

export const BackupSettingsSection: React.FC<{ app: AppState }> = ({ app }) => {
  const scopeKey = app.user ? `${app.user.id}:${app.user.companyId}` : 'default';
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pendingPack, setPendingPack] = useState<{ pack: PortableAgentPack; scan: ClientSecurityScan } | null>(null);
  const [trash, setTrash] = useState<DeletedSessionArchiveItem[]>(() => listDeletedSessionTrash(scopeKey));
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTrash(listDeletedSessionTrash(scopeKey));
  }, [scopeKey]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    let alive = true;
    void api.agents
      .list()
      .then((res) => {
        if (!alive || !res.success) return;
        setAgents(res.agents);
        if (res.agents[0]) setSelectedAgentId((prev) => prev || res.agents[0].id);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const exportAgentPack = async () => {
    const api = window.electronAPI;
    const agent = agents.find((a) => a.id === selectedAgentId);
    if (!api || !agent) return;
    setExporting(true);
    try {
      const instrRes = await api.agents.instructions(agent.id);
      const pack = buildPortableAgentPack({
        agent,
        instructions: instrRes.success ? instrRes.files : {},
        settings: app.settings,
      });
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = agent.name.replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 32) || 'agent';
      a.href = url;
      a.download = `maxp-agent-${slug}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`تم تصدير حزمة الوكيل «${agentTitle(agent).name}» بدون أي أسرار أو كلمات مرور`);
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = parsePortableAgentPack(text);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setPendingPack({ pack: res.pack, scan: res.scan });
  };

  const applyImportedPack = async () => {
    const api = window.electronAPI;
    const target = agents.find((a) => a.id === selectedAgentId);
    if (!api || !target || !pendingPack) return;
    if (pendingPack.scan.verdict === 'dangerous') {
      toast.error('محظور استيراد هذه الحزمة لوجود مخالفات أمنية حرجة داخل التعليمات');
      return;
    }
    setImporting(true);
    try {
      const res = await api.agents.saveFiles(target.id, {
        files: pendingPack.pack.files,
        allowedSkills: pendingPack.pack.agent.skills,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر تطبيق الحزمة على الوكيل');
        return;
      }
      if (pendingPack.pack.safePreferences.voiceCustomVocabulary) {
        await app.updateSettings({
          voiceCustomVocabulary: pendingPack.pack.safePreferences.voiceCustomVocabulary,
        });
      }
      toast.success(`تم استيراد إعدادات وتعليمات الحزمة إلى «${agentTitle(target).name}»`);
      setPendingPack(null);
    } finally {
      setImporting(false);
    }
  };

  const retentionDays = app.settings.sessionRetentionDays ?? 0;

  return (
    <div className="space-y-4" data-testid="backup-settings-section">
      {/* Portable Agency Agent Pack */}
      <div className="rounded-xl border border-border/70 bg-surface-subtle/50 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Archive className="size-4 text-petrol" />
            تصدير واستيراد حزمة الوكيل (للوكالات والشركات المتعددة)
          </h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
            صدّر تعليمات الوكيل ومهاراته وقاموس الإملاء في ملف JSON نظيف لاستنساخه على شركة أو متجر آخر بضغطة زر — مع استبعاد كلمات المرور ورموز الدخول تلقائيًا.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="اختيار الوكيل للتصدير أو الاستيراد"
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="h-9 min-w-[200px] flex-1 rounded-lg border border-border bg-surface px-2.5 text-sm text-foreground outline-none"
          >
            {agents.length === 0 ? (
              <option value="">لا يوجد وكلاء متاحون</option>
            ) : (
              agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {agentTitle(a).name} — {agentTitle(a).job}
                </option>
              ))
            )}
          </select>

          <Button size="sm" variant="outline" disabled={!selectedAgentId || exporting} onClick={() => void exportAgentPack()}>
            <Download className="size-3.5" />
            تصدير الحزمة (.json)
          </Button>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportFile(e)}
          />
          <Button size="sm" disabled={!selectedAgentId} onClick={() => fileRef.current?.click()}>
            <Upload className="size-3.5" />
            استيراد حزمة
          </Button>
        </div>

        {pendingPack && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2.5" data-testid="pending-pack-preview">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[13px] font-semibold text-foreground">
                  جاهز للاستيراد: {pendingPack.pack.agent.name} ({Object.keys(pendingPack.pack.files).length} ملف تعليمات ·{' '}
                  {pendingPack.pack.agent.skills.length} مهارة)
                </div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">{pendingPack.scan.summaryAr}</div>
              </div>
              {pendingPack.scan.verdict === 'dangerous' && <ShieldAlert className="size-5 text-destructive shrink-0" />}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setPendingPack(null)}>
                إلغاء
              </Button>
              <Button
                size="sm"
                disabled={importing || pendingPack.scan.verdict === 'dangerous'}
                onClick={() => void applyImportedPack()}
              >
                تطبيق على الوكيل المحدد
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Session Auto-Retention */}
      <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-foreground">مدة الاحتفاظ بالمحادثات المحلية</div>
            <p className="text-[12px] text-muted-foreground">
              تُستثنى المحادثات المثبّتة (Pinned) تلقائيًا من أي تنظيف دوري.
            </p>
          </div>
          <select
            aria-label="مدة الاحتفاظ بالمحادثات"
            value={String(retentionDays)}
            onChange={(e) => void app.updateSettings({ sessionRetentionDays: Number(e.target.value) })}
            className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-foreground outline-none"
          >
            {RETENTION_OPTIONS.map((opt) => (
              <option key={opt.days} value={String(opt.days)}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Local Deleted Sessions Trash */}
      <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-medium text-foreground">
              سجل المحادثات المحذوفة مؤخرًا (<span className="font-mono tabular-nums">{trash.length}</span>)
            </div>
            <p className="text-[12px] text-muted-foreground">
              يحتفظ الجهاز بآخر 40 عنوانًا وملخصًا للمحادثات المحذوفة للرجوع إليها أو نسخها بسرعة.
            </p>
          </div>
          {trash.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                purgeDeletedSessionTrash(scopeKey);
                setTrash([]);
                toast.success('تم تفريغ سجل المحادثات المحذوفة');
              }}
            >
              <Trash2 className="size-3.5" />
              تفريغ الكل
            </Button>
          )}
        </div>

        {trash.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/60 py-4 text-center text-[12.5px] text-muted-foreground">
            لا توجد محادثات محذوفة محفوظة في الأرشيف المحلي.
          </p>
        ) : (
          <ul className="space-y-1.5 max-h-[220px] overflow-y-auto">
            {trash.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-surface-subtle/40 px-3 py-2 text-[12.5px]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">{item.title}</div>
                  {item.preview && <div className="truncate text-[11.5px] text-muted-foreground">{item.preview}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${item.title}\n${item.preview || ''}`.trim());
                      toast.success('تم نسخ ملخص المحادثة');
                    }}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setTrash(removeDeletedSession(scopeKey, item.id))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
