import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../../components/ui/dialog';
import type { AgentSettings } from '../types';

interface AgentSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: AgentSettings | null;
  loading: boolean;
  saving: boolean;
  runningNow?: boolean;
  onSave: (patch: Partial<AgentSettings>) => Promise<boolean>;
  onRunNow?: () => Promise<void>;
}

const INTENT_LABELS: Array<{ key: string; label: string }> = [
  { key: 'ADDRESS', label: 'تأكيد العنوان' },
  { key: 'APPOINTMENT', label: 'تأكيد الموعد / الهاتف' },
  { key: 'POSTPONE_CONFIRM', label: 'تأكيد وتدقيق التأجيلات' },
  { key: 'RETURN_CHECK', label: 'فحص أسباب المرتجعات' },
];

export function AgentSettingsDialog({
  open,
  onOpenChange,
  settings,
  loading,
  saving,
  runningNow = false,
  onSave,
  onRunNow,
}: AgentSettingsDialogProps) {
  const [draft, setDraft] = useState<AgentSettings | null>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const toggleIntent = (key: string) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const has = previous.autoReplyIntents.includes(key);
      return {
        ...previous,
        autoReplyIntents: has
          ? previous.autoReplyIntents.filter((intent) => intent !== key)
          : [...previous.autoReplyIntents, key],
      };
    });
  };

  const save = async () => {
    if (!draft) return;
    const saved = await onSave({
      enabled: draft.enabled,
      autoDiscover: Boolean(draft.autoDiscover),
      autoReply: draft.autoReply,
      autoShipmentConversations: Boolean(draft.autoShipmentConversations),
      autoReturns: Boolean(draft.autoReturns),
      autoReplyIntents: draft.autoReplyIntents,
      maxPerRun: draft.maxPerRun,
    });
    if (saved) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>إعدادات وكيل الشحن والمرتجعات</DialogTitle>
          <DialogDescription className="sr-only">
            إعداد التشغيل التلقائي لمتابعة التذاكر ومحادثات الشحنات والمرتجعات
          </DialogDescription>
        </DialogHeader>

        {loading || !draft ? (
          <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل…</p>
        ) : (
          <div className="space-y-3.5 py-1">
            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>تشغيل الوكيل تلقائياً في الخلفية (كل 10 دقائق)</span>
              <input
                type="checkbox"
                data-testid="settings-enabled"
                checked={draft.enabled}
                onChange={(event) =>
                  setDraft({ ...draft, enabled: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>جلب تذاكر شركة الشحن تلقائياً</span>
              <input
                type="checkbox"
                data-testid="settings-autodiscover"
                checked={Boolean(draft.autoDiscover)}
                onChange={(event) =>
                  setDraft({ ...draft, autoDiscover: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>ردود ياسمين التلقائية على تذاكر الشحن</span>
              <input
                type="checkbox"
                data-testid="settings-autoreply"
                checked={draft.autoReply}
                onChange={(event) =>
                  setDraft({ ...draft, autoReply: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>ردود ياسمين التلقائية على محادثات الشحنات</span>
              <input
                type="checkbox"
                data-testid="settings-autoshipconv"
                checked={Boolean(draft.autoShipmentConversations)}
                onChange={(event) =>
                  setDraft({ ...draft, autoShipmentConversations: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>مراجعة وتحديث المرتجعات تلقائياً (/returns)</span>
              <input
                type="checkbox"
                data-testid="settings-autoreturns"
                checked={Boolean(draft.autoReturns)}
                onChange={(event) =>
                  setDraft({ ...draft, autoReturns: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <fieldset
              disabled={!draft.autoReply}
              className="space-y-2 rounded-lg border border-border/70 p-3 disabled:opacity-50"
            >
              <legend className="px-1 text-[11px] text-muted-foreground">النيّات المسموح بالرد عليها</legend>
              {INTENT_LABELS.map((intent) => (
                <label key={intent.key} className="flex items-center gap-2 text-[13px] text-foreground">
                  <input
                    type="checkbox"
                    checked={draft.autoReplyIntents.includes(intent.key)}
                    onChange={() => toggleIntent(intent.key)}
                    className="size-4 accent-primary"
                  />
                  {intent.label}
                </label>
              ))}
            </fieldset>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>حد المزامنة لكل تشغيل</span>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.maxPerRun}
                onChange={(event) =>
                  setDraft({ ...draft, maxPerRun: Number(event.target.value) || 1 })
                }
                className="h-9 w-24 rounded-lg border border-border/70 bg-background px-2 text-sm tabular-nums text-foreground outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
              />
            </label>
          </div>
        )}

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
          {onRunNow ? (
            <button
              type="button"
              data-testid="run-autonomous-now"
              onClick={() => void onRunNow()}
              disabled={runningNow || saving || loading || !draft}
              className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
            >
              {runningNow ? 'جاري تشغيل ياسمين…' : 'تشغيل ياسمين الآن'}
            </button>
          ) : <span />}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg border border-border/70 px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
            >
              إلغاء
            </button>
            <button
              type="button"
              data-testid="settings-save"
              onClick={() => void save()}
              disabled={saving || loading || !draft}
              className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
            >
              {saving ? 'جاري الحفظ…' : 'حفظ'}
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
