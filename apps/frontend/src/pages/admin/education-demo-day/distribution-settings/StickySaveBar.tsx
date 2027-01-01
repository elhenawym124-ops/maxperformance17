import { STICKY_BAR } from "../stickyBar";

export function StickySaveBar({
  visible,
  saving,
  canSave,
  saveError,
  isEn,
  onSave,
  onReset,
}: {
  visible: boolean;
  saving: boolean;
  canSave: boolean;
  saveError?: string | null;
  isEn: boolean;
  onSave: () => void;
  onReset: () => void;
}) {
  if (!visible) return null;
  return (
    <div className={`${STICKY_BAR} flex flex-wrap items-center gap-3 px-4 py-3`}>
      <div className="flex flex-row-reverse items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onReset}
          className="inline-flex h-9 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isEn ? "Undo" : "تراجع"}
        </button>
        <button
          type="button"
          disabled={saving || !canSave}
          onClick={onSave}
          className="inline-flex h-9 items-center rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? (isEn ? "Saving..." : "جارٍ الحفظ...") : isEn ? "Save" : "حفظ"}
        </button>
      </div>
      {saveError ? (
        <p role="alert" className="text-[11px] text-destructive">
          {saveError}
        </p>
      ) : null}
    </div>
  );
}
