import { useEffect } from "react";
import { toast } from "sonner";
import { Skeleton } from "../../../../components/ui/skeleton";
import type { BranchOption } from "./types";
import { useDistributionSettings } from "./useDistributionSettings";
import { DistributionStrategySection } from "./DistributionStrategySection";
import { TeamSection } from "./TeamSection";
import { RulesSection } from "./RulesSection";
import { ReadinessSection } from "./ReadinessSection";
import { FollowUpSection } from "./FollowUpSection";
import { NotificationsSection } from "./NotificationsSection";
import { DistributionSimulator } from "./DistributionSimulator";
import { StickySaveBar } from "./StickySaveBar";

export default function DistributionSettingsView({
  isEn = false,
  branches = [],
  onDirtyChange,
}: {
  isEn?: boolean;
  branches?: BranchOption[];
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const settings = useDistributionSettings(isEn);
  const { data, draft, errors, isDirty, saving, loading, error, saveError, update, save, reset, reload } = settings;
  const canSave = Object.keys(errors).length === 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(
    () => () => {
      onDirtyChange?.(false);
    },
    [onDirtyChange]
  );

  if (loading && !draft) {
    return (
      <section className="w-full min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card p-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </section>
    );
  }

  if (error && !draft) {
    return (
      <section className="w-full min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card">
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-destructive">
          <span>{error}</span>
          <button
            type="button"
            onClick={reload}
            className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isEn ? "Retry" : "إعادة المحاولة"}
          </button>
        </div>
      </section>
    );
  }

  if (!draft || !data) return null;

  const staff = data.staff || [];

  return (
    <section className="w-full min-w-0 shrink-0 overflow-clip rounded-xl border border-border/70 bg-card sm:[&_input]:text-xs! sm:[&_select]:text-xs!">
      <DistributionStrategySection
        config={draft}
        staff={staff}
        branches={branches}
        isEn={isEn}
        onChange={update}
      />
      <TeamSection config={draft} staff={staff} isEn={isEn} onChange={update} errors={errors} />
      {draft.strategy === "RULE_BASED" ? (
        <RulesSection
          config={draft}
          staff={staff}
          branches={branches}
          isEn={isEn}
          onChange={update}
          errors={errors}
        />
      ) : null}
      <ReadinessSection config={draft} staff={staff} isEn={isEn} onChange={update} errors={errors} />
      <FollowUpSection config={draft} isEn={isEn} onChange={update} errors={errors} />
      <NotificationsSection config={draft} isEn={isEn} onChange={update} />
      <DistributionSimulator isEn={isEn} branches={branches} hasUnsavedChanges={isDirty} />
      <StickySaveBar
        visible={isDirty}
        saving={saving}
        canSave={canSave}
        saveError={saveError}
        isEn={isEn}
        onSave={() =>
          void save().then((ok) => {
            if (ok) toast.success(isEn ? "Settings saved" : "تم حفظ الإعدادات");
          })
        }
        onReset={reset}
      />
    </section>
  );
}

export { DistributionSettingsView };
