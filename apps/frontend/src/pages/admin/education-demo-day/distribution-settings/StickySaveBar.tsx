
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
  // 2.625rem, app shell only: the phone bottom nav (66px) minus the shell padding (24px).
  return (
    <div className="sticky bottom-0 z-20 sm:-bottom-12 lg:-bottom-6 max-lg:[.app-shell-content_&]:bottom-[calc(2.625rem+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))] flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-card px-4 py-3">
      {saveError ? (
        <p role="alert" className="text-[11px] text-destructive">
          {saveError}
        </p>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2">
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
    </div>
  );
}
