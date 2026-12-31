import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Brain, Check, Loader2, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, User, X } from 'lucide-react';
import { toast } from 'sonner';
import type { MemoryCapacitySummary, MemoryFactItem, MemoryFactScope } from '@shared/contract';
import { MemoryDiffBlock } from '@/components/approvals/MemoryDiffBlock';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

export interface MemoryContextSectionProps {
  /** When provided (Settings view), renders memory policy toggles alongside the live store. */
  app?: AppState;
  /** Optional agent filter when embedded inside AgentHubView. */
  agentId?: string | null;
  /** Optional initial search text (e.g. opened via `/forget`). */
  initialQuery?: string;
}

const SCOPE_LABELS: Record<string, string> = {
  ALL: 'الكل',
  AGENT_NOTE: 'ملاحظات الوكيل',
  USER_PROFILE: 'بروفايل التاجر',
  EPISODIC: 'ذاكرة المحادثات',
};

const CapacityBar: React.FC<{ label: string; used: number; limit: number }> = ({ label, used, limit }) => {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const nearFull = pct >= 85;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="font-medium text-foreground">{label}</span>
        <span className={cn('font-mono tabular-nums', nearFull ? 'text-persimmon-ink font-semibold' : 'text-muted-foreground')}>
          {used.toLocaleString('en-US')} / {limit.toLocaleString('en-US')} حرف ({pct}%)
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
        <div
          className={cn('h-full rounded-full transition-all', nearFull ? 'bg-persimmon-ink' : 'bg-petrol')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const MemoryContextSection: React.FC<MemoryContextSectionProps> = ({ app, agentId, initialQuery = '' }) => {
  const [facts, setFacts] = useState<MemoryFactItem[]>([]);
  const [capacity, setCapacity] = useState<MemoryCapacitySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<'ALL' | MemoryFactScope>('ALL');

  const [adding, setAdding] = useState(false);
  const [newScope, setNewScope] = useState<MemoryFactScope>('AGENT_NOTE');
  const [newContent, setNewContent] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  const load = useCallback(async () => {
    const api = bridge().memory;
    if (!api) {
      setLoading(false);
      setError('خدمة إدارة الذاكرة غير متاحة في هذا الوضع');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.list({ limit: 120 });
      if (!res.success) {
        setError(res.error || 'تعذر تحميل الذكريات المحفوظة');
      } else {
        setFacts(res.facts);
        setCapacity(res.capacity);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleFacts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return facts.filter((item) => {
      if (scope !== 'ALL' && item.type !== scope) return false;
      if (agentId) {
        const metaAgent = typeof item.metadata?.agentId === 'string' ? item.metadata.agentId : null;
        if (metaAgent && metaAgent !== agentId) return false;
      }
      if (!needle) return true;
      return item.content.toLowerCase().includes(needle);
    });
  }, [agentId, facts, query, scope]);

  const handleCreate = async () => {
    const clean = newContent.trim();
    const api = bridge().memory;
    if (!clean || !api) return;
    setSavingNew(true);
    try {
      const res = await api.create({ content: clean, scope: newScope, agentId: agentId ?? null });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ الذكرى');
        return;
      }
      toast.success('تم حفظ المعلومة في الذاكرة طويلة المدى');
      setNewContent('');
      setAdding(false);
      await load();
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveEdit = async (fact: MemoryFactItem) => {
    const clean = editDraft.trim();
    const api = bridge().memory;
    if (!clean || !api) return;
    setSavingEdit(true);
    try {
      const res = await api.update(fact.id, { content: clean });
      if (!res.success) {
        toast.error(res.error || 'تعذر تعديل الذكرى');
        return;
      }
      toast.success('تم تحديث الذكرى بنجاح');
      setEditingId(null);
      setEditDraft('');
      await load();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (fact: MemoryFactItem) => {
    const api = bridge().memory;
    if (!api) return;
    setDeletingId(fact.id);
    try {
      const res = await api.remove(fact.id);
      if (!res.success) {
        toast.error(res.error || 'تعذر حذف الذكرى');
        return;
      }
      setFacts((prev) => prev.filter((item) => item.id !== fact.id));
      toast.success('تم نسيان المعلومة من الذاكرة');
      void load();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Memory Layers & Frozen Snapshot Capacity */}
      <section className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Brain className="mt-0.5 size-4 shrink-0 text-petrol" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">طبقات الذاكرة المجمّدة للجلسة</h3>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                تُحقن الملاحظات وبروفايل التاجر كلقطة ثابتة بداية كل جلسة للحفاظ على كاش النموذج وتقليل الاستهلاك، وتُفحص تلقائيًا لإخفاء أي كلمات مرور أو مفاتيح سرية.
              </p>
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading} aria-label="تحديث الذاكرة">
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </Button>
        </div>

        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <CapacityBar
            label="ملاحظات الوكيل (قواعد العمل)"
            used={capacity?.agentNotesChars ?? 0}
            limit={capacity?.memoryCharLimit ?? 2200}
          />
          <CapacityBar
            label="بروفايل التاجر (أسلوب وتفضيلات)"
            used={capacity?.userProfileChars ?? 0}
            limit={capacity?.userCharLimit ?? 1375}
          />
        </div>
      </section>

      {/* Policy toggles (Settings view only) */}
      {app && (
        <section className="rounded-xl border border-border/70 bg-card px-4 py-1">
          <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
            <div className="min-w-0">
              <div className="text-sm text-foreground">تفعيل ذاكرة الوكيل طويلة المدى</div>
              <p className="text-[12px] text-muted-foreground">يحتفظ الوكيل بالقواعد التشغيلية وحقائق المتجر عبر الجلسات</p>
            </div>
            <Switch
              checked={app.settings.memoryEnabled !== false}
              onCheckedChange={(checked) => void app.updateSettings({ memoryEnabled: checked })}
              ariaLabel="تفعيل ذاكرة الوكيل طويلة المدى"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
            <div className="min-w-0">
              <div className="text-sm text-foreground">تفعيل بروفايل التاجر</div>
              <p className="text-[12px] text-muted-foreground">تذكّر أسلوبك المفضّل في الردود والتقارير والاختصارات</p>
            </div>
            <Switch
              checked={app.settings.userProfileEnabled !== false}
              onCheckedChange={(checked) => void app.updateSettings({ userProfileEnabled: checked })}
              ariaLabel="تفعيل بروفايل التاجر"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm text-foreground">
                <ShieldCheck className="size-3.5 text-petrol" />
                طلب الموافقة قبل حفظ التحديثات التلقائية
              </div>
              <p className="text-[12px] text-muted-foreground">عرض الفروقات (قبل / بعد) في شاشة الموافقات قبل اعتماد أي قاعدة متعلّمة</p>
            </div>
            <Switch
              checked={app.settings.memoryApprovalRequired !== false}
              onCheckedChange={(checked) => void app.updateSettings({ memoryApprovalRequired: checked })}
              ariaLabel="طلب الموافقة قبل حفظ التحديثات التلقائية"
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
            <div className="min-w-0">
              <div className="text-sm text-foreground">تخطي استرجاع الذاكرة في الردود السطحية</div>
              <p className="text-[12px] text-muted-foreground">تجاهل البحث المتجهي عند كتابة «تمام / شكراً / كمل» لسرعة أعلى ودقة أفضل</p>
            </div>
            <Switch
              checked={app.settings.memorySkipTrivial !== false}
              onCheckedChange={(checked) => void app.updateSettings({ memorySkipTrivial: checked })}
              ariaLabel="تخطي استرجاع الذاكرة في الردود السطحية"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <div className="text-sm text-foreground">معدل التذكير التلقائي بالحفظ</div>
              <p className="text-[12px] text-muted-foreground">تذكير الوكيل بمراجعة حفظ الحقائق المهمة كل عدد محدد من الرسائل (0 = إيقاف)</p>
            </div>
            <select
              aria-label="معدل التذكير التلقائي بالحفظ"
              value={app.settings.memoryNudgeInterval ?? 10}
              onChange={(e) => void app.updateSettings({ memoryNudgeInterval: Number(e.target.value) })}
              className="h-8 rounded-lg border border-border bg-surface px-2.5 font-mono text-[12px] tabular-nums text-foreground outline-none cursor-pointer"
            >
              <option value={0}>متوقف</option>
              <option value={5}>كل 5 رسائل</option>
              <option value={10}>كل 10 رسائل</option>
              <option value={20}>كل 20 رسالة</option>
            </select>
          </div>
        </section>
      )}

      {/* Search, Filter & Add */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(['ALL', 'AGENT_NOTE', 'USER_PROFILE', 'EPISODIC'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setScope(tab)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                  scope === tab
                    ? 'bg-petrol-tint font-medium text-petrol'
                    : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {SCOPE_LABELS[tab]}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={() => setAdding((v) => !v)}>
            <Plus className="size-3.5" />
            إضافة ذكرى
          </Button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في الذكريات المحفوظة لتعديلها أو نسيانها…"
            aria-label="بحث في الذكريات"
            className="h-9 w-full rounded-lg border border-border/70 bg-card ps-9 pe-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
          />
        </div>

        {adding && (
          <div className="rounded-xl border border-petrol/30 bg-card p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium text-muted-foreground">التصنيف:</span>
              <button
                type="button"
                onClick={() => setNewScope('AGENT_NOTE')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] cursor-pointer',
                  newScope === 'AGENT_NOTE' ? 'bg-petrol text-on-petrol font-medium' : 'bg-surface-subtle text-muted-foreground',
                )}
              >
                <Brain className="size-3" />
                ملاحظة للوكيل
              </button>
              <button
                type="button"
                onClick={() => setNewScope('USER_PROFILE')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] cursor-pointer',
                  newScope === 'USER_PROFILE' ? 'bg-petrol text-on-petrol font-medium' : 'bg-surface-subtle text-muted-foreground',
                )}
              >
                <User className="size-3" />
                بروفايل التاجر
              </button>
            </div>
            <textarea
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="مثال: الشحن المجاني يبدأ من 1500 جنيه داخل القاهرة والجيزة فقط عبر بوسطة…"
              aria-label="نص الذكرى الجديدة"
              className="w-full resize-none rounded-lg border border-border bg-surface p-2.5 text-sm text-foreground outline-none focus:border-petrol"
            />
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
                إلغاء
              </Button>
              <Button size="sm" disabled={savingNew || !newContent.trim()} onClick={() => void handleCreate()}>
                {savingNew ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                حفظ في الذاكرة
              </Button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
            {error}
          </p>
        )}

        {loading ? (
          <div role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            جارٍ تحميل الذاكرة المحفوظة…
          </div>
        ) : visibleFacts.length === 0 ? (
          <p role="status" className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
            {query.trim() ? 'لا توجد ذكريات مطابقة لبحثك.' : 'لا توجد ذكريات محفوظة بعد — اضغط «إضافة ذكرى» لحفظ أول قاعدة أو تفضيل.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {visibleFacts.map((fact) => {
              const isEditing = editingId === fact.id;
              const isDeleting = deletingId === fact.id;
              return (
                <li key={fact.id} className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {SCOPE_LABELS[fact.type] ?? fact.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="تعديل الذكرى"
                        onClick={() => {
                          setEditingId(isEditing ? null : fact.id);
                          setEditDraft(fact.content);
                        }}
                        className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                      >
                        {isEditing ? <X className="size-3.5" /> : <Pencil className="size-3.5" />}
                      </button>
                      <button
                        type="button"
                        aria-label="نسيان الذكرى"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(fact)}
                        className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer disabled:opacity-50"
                      >
                        {isDeleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2.5">
                      <textarea
                        rows={2}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        aria-label="تعديل نص الذكرى"
                        className="w-full resize-none rounded-lg border border-petrol/40 bg-surface p-2.5 text-sm text-foreground outline-none"
                      />
                      {editDraft.trim() && editDraft.trim() !== fact.content.trim() && (
                        <MemoryDiffBlock before={fact.content} after={editDraft} />
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          إلغاء
                        </Button>
                        <Button size="sm" disabled={savingEdit || !editDraft.trim()} onClick={() => void handleSaveEdit(fact)}>
                          {savingEdit ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                          حفظ التعديل
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{fact.content}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
