import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Layers, Loader2, Plus, Search, Sparkles, Wallet, Wrench } from 'lucide-react';
import type { AgentCatalogCategory, AgentCatalogEntry, AgentRecord, CreateAgentInput } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '@/lib/agentPresentation';
import { CAPABILITY_BUNDLES, toolsForBundles } from '@/lib/capabilityBundles';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface CreateAgentDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (agent: AgentRecord) => void;
}

const WALLET_ERROR = 'رصيد المحفظة لا يكفي لإضافة هذا الوكيل';

const THINKING_LEVELS: Array<{ value: string; label: string }> = [
  { value: '', label: 'الافتراضي للقالب' },
  { value: 'none', label: 'فوري' },
  { value: 'low', label: 'تفكير سريع' },
  { value: 'medium', label: 'متزن' },
  { value: 'high', label: 'استدلال عميق' },
  { value: 'max', label: 'أقصى استدلال' },
];

const DEFAULT_CUSTOM_BUNDLES = CAPABILITY_BUNDLES.filter((b) => b.defaultForCustom).map((b) => b.id);

/** Visual 2-tab Agent Hire Gallery & Guided Custom Agent Builder (platform manages model routing). */
export const CreateAgentDialog: React.FC<CreateAgentDialogProps> = ({ open, onClose, onCreated }) => {
  const [mode, setMode] = useState<'gallery' | 'custom'>('gallery');
  const [catalog, setCatalog] = useState<AgentCatalogEntry[]>([]);
  const [categories, setCategories] = useState<AgentCatalogCategory[]>([]);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Gallery state
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [hireName, setHireName] = useState('');
  const [hireThinking, setHireThinking] = useState('');

  // Custom builder state
  const [customName, setCustomName] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [customBundles, setCustomBundles] = useState<string[]>(DEFAULT_CUSTOM_BUNDLES);
  const [customThinking, setCustomThinking] = useState('medium');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setMode('gallery');
    setCatalog([]);
    setCategories([]);
    setWalletBalance(null);
    setLoadError(null);
    setQuery('');
    setCategory('all');
    setSelectedSlug(null);
    setHireName('');
    setHireThinking('');
    setCustomName('');
    setCustomDescription('');
    setCustomBundles(DEFAULT_CUSTOM_BUNDLES);
    setCustomThinking('medium');
    setError(null);
    setSubmitting(false);
    setLoading(true);

    void (async () => {
      try {
        const api = bridge().agents;
        if (api.catalog) {
          const res = await api.catalog();
          if (!alive) return;
          if (res.success && res.agents.length > 0) {
            setCatalog(res.agents);
            setCategories(res.categories);
            setWalletBalance(res.walletBalance);
            return;
          }
        }
        const fallback = await api.templates();
        if (!alive) return;
        if (fallback.success) {
          setCatalog(
            fallback.templates.map((tpl) => ({
              slug: tpl.slug,
              name: tpl.name,
              role: tpl.role,
              category: 'executive',
              position: ROLE_LABELS[tpl.role.toUpperCase()] || null,
              summary: tpl.description || null,
              description: tpl.description || null,
              capabilities: [],
              tier: 'free',
              priceMonthly: 0,
              isHired: false,
            })),
          );
        } else {
          setLoadError(fallback.error || 'تعذر تحميل القوالب');
        }
      } catch {
        if (alive) setLoadError('تعذر تحميل القوالب');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [open]);

  const selectedEntry = useMemo(
    () => catalog.find((item) => item.slug === selectedSlug) ?? null,
    [catalog, selectedSlug],
  );

  const activeCategories = useMemo(() => {
    const present = new Set(catalog.map((a) => a.category));
    const list = categories.filter((c) => c.id === 'all' || present.has(c.id));
    if (list.length <= 1) return [];
    return list.some((c) => c.id === 'all') ? list : [{ id: 'all', label: 'الكل' }, ...list];
  }, [catalog, categories]);

  const visibleCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return `${item.name} ${item.position || ''} ${item.summary || ''} ${item.description || ''} ${item.capabilities.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [catalog, category, query]);

  const pickCard = (entry: AgentCatalogEntry) => {
    setSelectedSlug(entry.slug);
    setHireName(entry.name);
    setError(null);
  };

  const toggleCustomBundle = (id: string) => {
    setCustomBundles((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const insufficientBalance = Boolean(
    selectedEntry &&
      selectedEntry.tier === 'pro' &&
      selectedEntry.priceMonthly > 0 &&
      walletBalance !== null &&
      walletBalance < selectedEntry.priceMonthly,
  );

  const submitGalleryHire = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = hireName.trim();
    if (!selectedEntry || !trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: CreateAgentInput = {
        name: trimmed,
        templateSlug: selectedEntry.slug,
        role: selectedEntry.role || 'CUSTOM',
        description: selectedEntry.summary || selectedEntry.description || null,
      };
      if (hireThinking.trim()) payload.config = { reasoning_effort: hireThinking.trim() };
      const res = await bridge().agents.create(payload);
      if (!res.success) {
        setError(res.code === 'INSUFFICIENT_WALLET_BALANCE' ? WALLET_ERROR : res.error || 'تعذر توظيف الوكيل');
        return;
      }
      onCreated(res.agent);
      onClose();
    } catch {
      setError('تعذر توظيف الوكيل');
    } finally {
      setSubmitting(false);
    }
  };

  const submitCustomAgent = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const allowedTools = toolsForBundles(customBundles);
      const payload: CreateAgentInput = {
        name: trimmed,
        templateSlug: null,
        role: 'CUSTOM',
        description: customDescription.trim() || null,
        ...(allowedTools.length > 0 ? { allowedTools } : {}),
        ...(customThinking.trim() ? { config: { reasoning_effort: customThinking.trim() } } : {}),
      };
      const res = await bridge().agents.create(payload);
      if (!res.success) {
        setError(res.code === 'INSUFFICIENT_WALLET_BALANCE' ? WALLET_ERROR : res.error || 'تعذر إنشاء الوكيل');
        return;
      }
      onCreated(res.agent);
      onClose();
    } catch {
      setError('تعذر إنشاء الوكيل');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="إضافة وكيل جديد" className="max-w-2xl">
      <div className="space-y-3 p-4">
        {/* Top bar: 2 clear tabs + Wallet balance */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="طريقة إضافة الوكيل" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'gallery'}
              onClick={() => {
                setMode('gallery');
                setError(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] transition-colors cursor-pointer',
                mode === 'gallery' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Sparkles className="size-3.5" />
              توظيف وكيل جاهز
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'custom'}
              onClick={() => {
                setMode('custom');
                setError(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] transition-colors cursor-pointer',
                mode === 'custom' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Wrench className="size-3.5" />
              بناء وكيل مخصص
            </button>
          </div>

          {walletBalance !== null && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-surface-subtle px-2.5 py-1 text-[12px] text-muted-foreground">
              <Wallet className="size-3.5 text-petrol" />
              <span>المحفظة:</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {walletBalance.toLocaleString('en-US')}
              </span>
              <span className="font-medium text-foreground">ج.م</span>
            </span>
          )}
        </div>

        {mode === 'gallery' ? (
          <form onSubmit={(event) => void submitGalleryHire(event)} className="space-y-3">
            {/* Search + Category filter pills */}
            <div className="space-y-2">
              <div className="flex h-9 items-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث عن وكيل بالاسم أو التخصص…"
                  aria-label="ابحث عن وكيل"
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
              </div>

              {activeCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                  {activeCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={cn(
                        'shrink-0 rounded-full border px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                        category === cat.id
                          ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                          : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Marketplace Cards Grid */}
            <div className="max-h-[300px] overflow-y-auto rounded-xl border border-border/70 bg-surface-subtle/50 p-2">
              {loading ? (
                <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  جارٍ تحميل الوكلاء المتاحين…
                </p>
              ) : loadError ? (
                <p role="alert" className="py-10 text-center text-sm text-destructive">
                  {loadError}
                </p>
              ) : visibleCatalog.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">لا توجد قوالب مطابقة للبحث.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {visibleCatalog.map((item) => {
                    const picked = item.slug === selectedSlug;
                    return (
                      <button
                        key={item.slug}
                        type="button"
                        onClick={() => pickCard(item)}
                        aria-pressed={picked}
                        className={cn(
                          'flex flex-col gap-1.5 rounded-xl border p-3 text-start transition-colors cursor-pointer active:scale-[0.99]',
                          picked
                            ? 'border-petrol bg-petrol-tint/50 ring-1 ring-petrol/30'
                            : 'border-border/70 bg-card hover:border-petrol/40 hover:bg-surface-hover/50',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-semibold text-foreground">{item.name}</p>
                            {item.position && <p className="truncate text-[11.5px] text-muted-foreground">{item.position}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {item.isHired && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-petrol-tint px-2 py-0.5 text-[10.5px] font-medium text-petrol">
                                <Check className="size-3" />
                                موظّف
                              </span>
                            )}
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[10.5px]',
                                item.tier === 'free' || item.priceMonthly === 0
                                  ? 'bg-emerald-500/10 font-medium text-emerald-700 dark:text-emerald-300'
                                  : 'bg-surface-subtle text-muted-foreground',
                              )}
                            >
                              {item.tier === 'free' || item.priceMonthly === 0 ? (
                                'مجاني'
                              ) : (
                                <>
                                  <span className="font-mono tabular-nums">{item.priceMonthly.toLocaleString('en-US')}</span>{' '}
                                  ج.م/شهر
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                        {(item.summary || item.description) && (
                          <p className="line-clamp-2 text-[12px] leading-snug text-muted-foreground">
                            {item.summary || item.description}
                          </p>
                        )}
                        {item.capabilities.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {item.capabilities.slice(0, 2).map((cap) => (
                              <span
                                key={cap}
                                className="max-w-full truncate rounded-md border border-border/60 bg-surface px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
                              >
                                {cap}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected agent quick configuration strip */}
            {selectedEntry && (
              <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-petrol/30 bg-petrol-tint/25 p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="hire-agent-name" className="block text-[12px] font-medium text-foreground">
                    اسم الوكيل
                  </label>
                  <input
                    id="hire-agent-name"
                    type="text"
                    required
                    maxLength={80}
                    value={hireName}
                    disabled={submitting}
                    onChange={(e) => setHireName(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground focus:border-petrol focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="hire-agent-thinking" className="block text-[12px] font-medium text-foreground">
                    مستوى التفكير
                  </label>
                  <select
                    id="hire-agent-thinking"
                    value={hireThinking}
                    disabled={submitting}
                    onChange={(e) => setHireThinking(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                  >
                    {THINKING_LEVELS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {insufficientBalance && !error && (
              <p role="status" className="flex items-start gap-1.5 rounded-lg border border-persimmon/30 bg-persimmon-tint p-2.5 text-[12.5px] text-persimmon-ink">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  رصيد المحفظة الحالي ({walletBalance?.toLocaleString('en-US')} ج.م) أقل من التكلفة الشهرية لهذا الوكيل ({selectedEntry?.priceMonthly} ج.م).
                </span>
              </p>
            )}

            {error && (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-[13px] text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
              <Button type="button" variant="outline" size="md" onClick={onClose} disabled={submitting}>
                إلغاء
              </Button>
              <Button type="submit" size="md" disabled={submitting || !selectedEntry || !hireName.trim()} aria-busy={submitting}>
                {submitting ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                توظيف الوكيل
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={(event) => void submitCustomAgent(event)} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="custom-agent-name" className="block text-[12px] font-medium text-foreground">
                  اسم الوكيل
                </label>
                <input
                  id="custom-agent-name"
                  type="text"
                  required
                  maxLength={80}
                  autoFocus
                  value={customName}
                  disabled={submitting}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="مثال: سارة — مراجعة المرتجعات"
                  className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="custom-agent-thinking" className="block text-[12px] font-medium text-foreground">
                  مستوى التفكير
                </label>
                <select
                  id="custom-agent-thinking"
                  value={customThinking}
                  disabled={submitting}
                  onChange={(e) => setCustomThinking(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                >
                  {THINKING_LEVELS.filter((o) => o.value !== '').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="custom-agent-description" className="block text-[12px] font-medium text-foreground">
                مهمة الوكيل (اختياري)
              </label>
              <textarea
                id="custom-agent-description"
                rows={2}
                value={customDescription}
                disabled={submitting}
                onChange={(e) => setCustomDescription(e.target.value)}
                placeholder="اشرح باختصار ماذا يفعل هذا الوكيل وكيف يساعدك يوميًا…"
                className="w-full rounded-lg border border-border/70 bg-surface p-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12px] font-medium text-foreground">
                  <Layers className="size-3.5 text-petrol" />
                  حزم القدرات
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {toolsForBundles(customBundles).length} أداة
                </span>
              </div>
              <div className="grid max-h-[210px] grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {CAPABILITY_BUNDLES.map((bundle) => {
                  const checked = customBundles.includes(bundle.id);
                  return (
                    <button
                      key={bundle.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleCustomBundle(bundle.id)}
                      className={cn(
                        'flex items-start gap-2 rounded-lg border p-2.5 text-start transition-colors cursor-pointer',
                        checked
                          ? 'border-petrol bg-petrol-tint/50 text-foreground'
                          : 'border-border/70 bg-card text-foreground hover:bg-surface-hover',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                          checked ? 'border-petrol bg-petrol text-on-petrol' : 'border-border bg-surface',
                        )}
                      >
                        {checked && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium leading-snug">{bundle.label}</span>
                        <span className="line-clamp-1 block text-[11px] text-muted-foreground">{bundle.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-[13px] text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
              <Button type="button" variant="outline" size="md" onClick={onClose} disabled={submitting}>
                إلغاء
              </Button>
              <Button type="submit" size="md" disabled={submitting || !customName.trim()} aria-busy={submitting}>
                {submitting ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                إنشاء الوكيل
              </Button>
            </div>
          </form>
        )}
      </div>
    </Dialog>
  );
};
