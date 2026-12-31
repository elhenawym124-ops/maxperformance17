import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, Plus } from 'lucide-react';
import type { AgentModelOption, AgentRecord, AgentTemplate, CreateAgentInput } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';

export interface CreateAgentDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (agent: AgentRecord) => void;
}

const WALLET_ERROR = 'رصيد المحفظة لا يكفي لإضافة هذا الوكيل';

/** Adds an agent from a platform template, or as a custom agent. */
export const CreateAgentDialog: React.FC<CreateAgentDialogProps> = ({ open, onClose, onCreated }) => {
  const [templates, setTemplates] = useState<AgentTemplate[]>([]);
  const [models, setModels] = useState<AgentModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templateSlug, setTemplateSlug] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [model, setModel] = useState('');
  const [reasoningEffort, setReasoningEffort] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setTemplates([]);
    setModels([]);
    setTemplatesError(null);
    setTemplateSlug(null);
    setName('');
    setDescription('');
    setModel('');
    setReasoningEffort('');
    setError(null);
    setSubmitting(false);
    setLoading(true);
    void (async () => {
      try {
        const [res, modelsRes] = await Promise.all([
          bridge().agents.templates(),
          bridge().agents.listModels?.().catch(() => null) ?? Promise.resolve(null),
        ]);
        if (!alive) return;
        if (res.success) setTemplates(res.templates);
        else setTemplatesError(res.error || 'تعذر تحميل القوالب');
        if (modelsRes && modelsRes.success) setModels(modelsRes.models);
      } catch {
        if (alive) setTemplatesError('تعذر تحميل القوالب');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  const selected = useMemo(() => templates.find((tpl) => tpl.slug === templateSlug) ?? null, [templates, templateSlug]);

  const pickTemplate = (value: string) => {
    const slug = value || null;
    setTemplateSlug(slug);
    const picked = templates.find((tpl) => tpl.slug === slug);
    if (picked && !name.trim()) setName(picked.name);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: CreateAgentInput = {
        name: trimmed,
        templateSlug: templateSlug || null,
        role: selected?.role || 'CUSTOM',
        description: description.trim() || null,
      };
      if (model.trim()) payload.model = model.trim();
      if (reasoningEffort.trim()) payload.config = { reasoning_effort: reasoningEffort.trim() };
      const res = await bridge().agents.create(payload);
      if (!res.success) {
        setError(res.code === 'INSUFFICIENT_WALLET_BALANCE' ? WALLET_ERROR : res.error || 'تعذر إضافة الوكيل');
        return;
      }
      onCreated(res.agent);
      onClose();
    } catch {
      setError('تعذر إضافة الوكيل');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="إضافة وكيل">
      <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
        <div className="space-y-1">
          <label htmlFor="create-agent-template" className="block text-[12px] font-medium text-muted-foreground">
            قالب الوكيل
          </label>
          <select
            id="create-agent-template"
            value={templateSlug ?? ''}
            disabled={loading || submitting}
            onChange={(event) => pickTemplate(event.target.value)}
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground focus:border-petrol focus:outline-none disabled:opacity-50"
          >
            <option value="">مخصص</option>
            {templates.map((tpl) => (
              <option key={tpl.slug} value={tpl.slug}>
                {tpl.name}
              </option>
            ))}
          </select>
          {loading && (
            <p role="status" className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              جارٍ تحميل القوالب…
            </p>
          )}
          {!loading && templatesError && (
            <p role="alert" className="text-[12px] text-destructive">
              {templatesError}
            </p>
          )}
          {!loading && !templatesError && templates.length === 0 && (
            <p className="text-[12px] text-muted-foreground">لا توجد قوالب متاحة.</p>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor="create-agent-name" className="block text-[12px] font-medium text-muted-foreground">
            الاسم
          </label>
          <input
            id="create-agent-name"
            type="text"
            required
            maxLength={80}
            autoFocus
            value={name}
            disabled={submitting}
            onChange={(event) => setName(event.target.value)}
            placeholder="اسم الوكيل"
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none disabled:opacity-50"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="create-agent-description" className="block text-[12px] font-medium text-muted-foreground">
            الوصف (اختياري)
          </label>
          <input
            id="create-agent-description"
            type="text"
            value={description}
            disabled={submitting}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="وصف مختصر لدور الوكيل"
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none disabled:opacity-50"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="create-agent-model" className="block text-[12px] font-medium text-muted-foreground">
              النموذج الذكي (اختياري)
            </label>
            <select
              id="create-agent-model"
              value={model}
              disabled={submitting}
              onChange={(event) => setModel(event.target.value)}
              dir="auto"
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none disabled:opacity-50"
            >
              <option value="">الافتراضي للقالب</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.providerLabel})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="create-agent-reasoning" className="block text-[12px] font-medium text-muted-foreground">
              مستوى التفكير
            </label>
            <select
              id="create-agent-reasoning"
              value={reasoningEffort}
              disabled={submitting}
              onChange={(event) => setReasoningEffort(event.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none disabled:opacity-50"
            >
              <option value="">الافتراضي للقالب</option>
              <option value="none">فوري</option>
              <option value="low">تفكير سريع</option>
              <option value="medium">متزن</option>
              <option value="high">استدلال عميق</option>
              <option value="max">أقصى استدلال</option>
            </select>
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
          <Button type="submit" size="md" disabled={submitting || !name.trim()} aria-busy={submitting}>
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            إضافة الوكيل
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
