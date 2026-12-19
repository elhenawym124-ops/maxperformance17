import React from "react";
import {
  ArrowPathIcon,
  PauseIcon,
  PencilSquareIcon,
  PlayIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import {
  EXHAUSTED_LABELS,
  RESET_LABELS,
  STRATEGY_LABELS,
  type DistributionGroup,
} from "./groupModel";

interface GroupCardProps {
  group: DistributionGroup;
  carrierNameById: Map<string, string>;
  busy: boolean;
  onToggle: (group: DistributionGroup) => void;
  onEdit: (group: DistributionGroup) => void;
  onDelete: (group: DistributionGroup) => void;
}

const SECONDARY_BUTTON =
  "inline-flex h-10 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-45 sm:h-8";

const GroupCard: React.FC<GroupCardProps> = ({
  group,
  carrierNameById,
  busy,
  onToggle,
  onEdit,
  onDelete,
}) => {
  const scopeGovs =
    Array.isArray(group.scope?.governorates) && group.scope.governorates.length > 0
      ? group.scope.governorates.join("، ")
      : "كل المحافظات";
  const fallbackNames = group.fallbackCarrierIds
    .map((id) => carrierNameById.get(id) || id)
    .join("، ");

  return (
    <article className="px-4 py-4 sm:px-5" data-testid={`distribution-group-${group.name}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <span
              className={`size-2 shrink-0 rounded-full ${group.isActive ? "bg-primary" : "bg-muted-foreground/40"}`}
              aria-hidden="true"
            />
            <h3 className="min-w-0 text-sm font-bold text-foreground">{group.name}</h3>
            <span
              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                group.isActive
                  ? "border-primary/15 bg-primary/10 text-primary"
                  : "border-border/70 bg-muted/40 text-muted-foreground"
              }`}
            >
              {group.isActive ? "نشطة" : "موقفة"}
            </span>
            <span className="rounded-md border border-border/70 bg-background px-2 py-0.5 text-[10px] font-medium text-foreground">
              {STRATEGY_LABELS[group.strategy] || group.strategy}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
            <span>
              الأولوية:{" "}
              <bdi dir="ltr" className="font-mono font-semibold tabular-nums text-foreground">
                {group.priority}
              </bdi>
            </span>
            <span>{RESET_LABELS[group.resetPeriod] || group.resetPeriod}</span>
            <span>عند النفاد: {EXHAUSTED_LABELS[group.onExhausted] || group.onExhausted}</span>
            <span>النطاق: {scopeGovs}</span>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
          <button
            type="button"
            onClick={() => onToggle(group)}
            disabled={busy}
            className={SECONDARY_BUTTON}
          >
            {busy ? (
              <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden="true" />
            ) : group.isActive ? (
              <PauseIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <PlayIcon className="size-3.5" aria-hidden="true" />
            )}
            {group.isActive ? "إيقاف" : "تفعيل"}
          </button>
          <button
            type="button"
            onClick={() => onEdit(group)}
            className={SECONDARY_BUTTON}
          >
            <PencilSquareIcon className="size-3.5" aria-hidden="true" />
            تعديل
          </button>
          <button
            type="button"
            onClick={() => onDelete(group)}
            disabled={busy}
            aria-label={`حذف مجموعة ${group.name}`}
            className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-destructive/60 active:scale-[0.97] disabled:opacity-45 sm:size-8"
          >
            <TrashIcon className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-x-5 gap-y-3 border-t border-border/50 pt-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="group-counters">
        {group.members.map((member) => {
          const name =
            member.carrierName ||
            carrierNameById.get(member.shippingCompanyId) ||
            member.shippingCompanyId;
          const used = Number(member.usedCount || 0);
          const quotaValue =
            member.quota === null || member.quota === undefined ? null : Number(member.quota);
          const percent =
            quotaValue !== null && quotaValue > 0
              ? Math.min(100, Math.round((used / quotaValue) * 100))
              : null;
          const eligible = member.isActive && member.carrierActive !== false;
          const remaining = quotaValue !== null ? Math.max(0, quotaValue - used) : null;
          return (
            <div
              key={`${group.id}-${member.shippingCompanyId}`}
              data-testid={`group-counter-${member.shippingCompanyId}`}
              className="min-w-0"
            >
              <div className="flex items-baseline justify-between gap-3 text-[11px]">
                <span
                  className={`min-w-0 truncate font-medium ${
                    eligible ? "text-foreground" : "text-muted-foreground line-through"
                  }`}
                >
                  {name}
                </span>
                <bdi
                  dir="ltr"
                  className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-foreground"
                >
                  {used}
                  {quotaValue !== null ? `/${quotaValue}` : ""}
                </bdi>
              </div>
              {percent !== null ? (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      quotaValue !== null && used >= quotaValue ? "bg-destructive" : "bg-primary"
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              ) : (
                <div className="mt-2 h-1.5" aria-hidden="true" />
              )}
              <div className="mt-1 text-[10px] text-muted-foreground">
                {quotaValue === null
                  ? "بلا حد"
                  : quotaValue <= 0
                    ? "الحصة 0"
                    : used >= quotaValue
                      ? "انتهت الحصة"
                      : `المتبقي ${remaining}`}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 text-[11px] text-muted-foreground" data-testid="group-fallback-summary">
        {group.allowCarrierFallback === true
          ? fallbackNames
            ? `التحويل التلقائي لشركة بديلة: مسموح — ${fallbackNames}`
            : "التحويل التلقائي لشركة بديلة: مسموح بدون شركات محددة"
          : "التحويل التلقائي لشركة بديلة: متوقف"}
      </div>
    </article>
  );
};

export default GroupCard;
