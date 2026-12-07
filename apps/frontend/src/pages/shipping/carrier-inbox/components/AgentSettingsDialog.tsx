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
  onSave: (patch: Partial<AgentSettings>) => Promise<boolean>;
}

const INTENT_LABELS: Array<{ key: string; label: string }> = [
  { key: 'ADDRESS', label: 'تأكيد العنوان' },
  { key: 'APPOINTMENT', label: 'تأكيد الموعد / الهاتف' },
];

export function AgentSettingsDialog({
  open,
  onOpenChange,
  settings,
  loading,
  saving,
  onSave,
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
      autoReply: draft.autoReply,
      autoReplyIntents: draft.autoReplyIntents,
      maxPerRun: draft.maxPerRun,
    });
    if (saved) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>إعدادات وكيل الشحن</DialogTitle>
          <DialogDescription className="sr-only">
            إعداد متابعة تذاكر شركات الشحن والردود التلقائية
          </DialogDescription>
        </DialogHeader>

        {loading || !draft ? (
          <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل…</p>
        ) : (
          <div className="space-y-4 py-1">
            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>متابعة المحادثات</span>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(event) =>
                  setDraft({ ...draft, enabled: event.target.checked })
                }
                className="size-4 accent-primary"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>ردود تلقائية</span>
              <input
                type="checkbox"
                checked={draft.autoReply}
                onChange={(event) =>
                  setDraft({ ...draft, autoReply: event.target.checked })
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

        <DialogFooter>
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
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
