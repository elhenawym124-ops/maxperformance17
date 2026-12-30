import React from "react";
import type { TFunction } from "i18next";
import { SlidersHorizontal } from "lucide-react";
import {
  getGroupLabel, sortGroups,
  type ExitGroupSummary, type FlagKey, type GroupParam,
} from "../preparationExitsApi";

interface ExitsGroupsProps {
  t: TFunction;
  groups: ExitGroupSummary[];
  notShipped: number;
  shippedEarly: number;
  inside: number;
  selectedGroup: GroupParam;
  selectedFlag: FlagKey | "";
  early: boolean;
  filtersOpen: boolean;
  hasActiveFilter: boolean;
  onSelectGroup: (group: GroupParam, early?: boolean) => void;
  onToggleFilters: () => void;
}

const chipClass = (active: boolean) =>
  `inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 ${
    active
      ? "border-petrol bg-petrol text-on-petrol"
      : "border-border/70 bg-background text-foreground hover:bg-muted"
  }`;

const sideClass = (active: boolean) =>
  `w-full px-4 py-2.5 text-start transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40 ${
    active
      ? "bg-muted border-s-2 border-s-petrol"
      : "hover:bg-muted/50 border-s-2 border-s-transparent"
  }`;

const GroupBreakdown: React.FC<{ group?: ExitGroupSummary; t: TFunction }> = ({ group, t }) => {
  if (!group || (group.byCustomer <= 0 && group.auto <= 0)) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {group.byCustomer > 0 && (
        <span>
          {t("preparationExits.byCustomerTag")}{" "}
          <span className="font-mono tabular-nums">{group.byCustomer}</span>
        </span>
      )}
      {group.auto > 0 && (
        <span>
          {t("preparationExits.autoTag")}{" "}
          <span className="font-mono tabular-nums">{group.auto}</span>
        </span>
      )}
    </div>
  );
};

export const ExitsGroups: React.FC<ExitsGroupsProps> = ({
  t, groups, notShipped, shippedEarly, inside,
  selectedGroup, selectedFlag, early, filtersOpen, hasActiveFilter,
  onSelectGroup, onToggleFilters,
}) => {
  const nonShippedGroups = sortGroups(groups.filter((item) => item.key !== "shipped"));
  const shippedGroup = groups.find((item) => item.key === "shipped");
  const shippedCount = shippedGroup?.count ?? 0;
  const safeBase = notShipped > 0 ? notShipped : 1;

  const isActive = (target: GroupParam, onlyNotEarly = false) =>
    selectedFlag === "" && selectedGroup === target && (!onlyNotEarly || !early);
  const earlyActive = selectedFlag === "" && selectedGroup === "shipped" && early;
  const earlyLabel = t("preparationExits.groups.shippedEarlyChip", { count: shippedEarly });

  return (
    <>
      <div className="flex items-center gap-1.5 border-b border-border/70 px-3 py-2 @6xl:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto scrollbar-none no-scrollbar">
          <button type="button" aria-pressed={isActive("not_shipped")} onClick={() => onSelectGroup("not_shipped", false)} className={chipClass(isActive("not_shipped"))}>
            <span>{getGroupLabel("not_shipped", t)}</span>
            <span className="font-mono tabular-nums font-semibold">{notShipped}</span>
          </button>

          {nonShippedGroups.map((group) => (
            <button key={group.key} type="button" aria-pressed={isActive(group.key)} onClick={() => onSelectGroup(group.key, false)} className={chipClass(isActive(group.key))}>
              <span>{getGroupLabel(group.key, t)}</span>
              <span className="font-mono tabular-nums font-semibold">{group.count}</span>
            </button>
          ))}

          <span className="h-5 w-px shrink-0 bg-border/70" aria-hidden="true" />

          <button type="button" aria-pressed={isActive("shipped", true)} onClick={() => onSelectGroup("shipped", false)} className={chipClass(isActive("shipped", true))}>
            <span>{getGroupLabel("shipped", t)}</span>
            <span className="font-mono tabular-nums font-semibold">{shippedCount}</span>
          </button>

          {shippedEarly > 0 && (
            <button type="button" aria-pressed={earlyActive} onClick={() => onSelectGroup("shipped", true)} className={chipClass(earlyActive)}>
              <span>{earlyLabel}</span>
            </button>
          )}

          <span className="h-5 w-px shrink-0 bg-border/70" aria-hidden="true" />

          <button type="button" aria-pressed={isActive("inside")} onClick={() => onSelectGroup("inside", false)} className={chipClass(isActive("inside"))}>
            <span>{getGroupLabel("inside", t)}</span>
            <span className="font-mono tabular-nums font-semibold">{inside}</span>
          </button>
        </div>

        <button
          type="button"
          aria-expanded={filtersOpen}
          onClick={onToggleFilters}
          className={`relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all active:scale-[0.97] @4xl:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 ${
            filtersOpen
              ? "border-petrol bg-petrol text-on-petrol"
              : "border-border/70 bg-background text-foreground hover:bg-muted"
          }`}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          <span>{t("preparationExits.filters.button")}</span>
          {hasActiveFilter && (
            <span data-testid="filters-active-dot" className="absolute -top-1 -end-1 size-2 rounded-full bg-accent" aria-hidden="true" />
          )}
        </button>
      </div>

      <aside className="hidden @6xl:block w-[260px] shrink-0 border-e border-border/70">
        <div className="divide-y divide-border/70">
          <button type="button" aria-pressed={isActive("not_shipped")} onClick={() => onSelectGroup("not_shipped", false)} className={sideClass(isActive("not_shipped"))}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{getGroupLabel("not_shipped", t)}</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-foreground">{notShipped}</span>
            </div>
            <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-petrol" style={{ width: notShipped > 0 ? "100%" : "0%" }} />
            </div>
          </button>

          {nonShippedGroups.map((group) => {
            const share = Math.min(100, Math.max(0, Math.round((group.count / safeBase) * 100)));
            return (
              <button key={group.key} type="button" aria-pressed={isActive(group.key)} onClick={() => onSelectGroup(group.key, false)} className={sideClass(isActive(group.key))}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground truncate">{getGroupLabel(group.key, t)}</span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-foreground shrink-0">{group.count}</span>
                </div>
                <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-petrol" style={{ width: `${share}%` }} />
                </div>
                <GroupBreakdown group={group} t={t} />
              </button>
            );
          })}
        </div>

        <div className="border-t border-border">
          <button type="button" aria-pressed={isActive("shipped", true)} onClick={() => onSelectGroup("shipped", false)} className={sideClass(isActive("shipped", true))}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground truncate">{getGroupLabel("shipped", t)}</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-foreground shrink-0">{shippedCount}</span>
            </div>
            <GroupBreakdown group={shippedGroup} t={t} />
          </button>

          {shippedEarly > 0 && (
            <button
              type="button"
              aria-pressed={earlyActive}
              onClick={() => onSelectGroup("shipped", true)}
              className={`w-full px-4 ps-7 py-2 text-start text-xs font-medium transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40 ${
                earlyActive
                  ? "bg-muted text-warning border-s-2 border-s-petrol"
                  : "text-warning hover:bg-muted/50 border-s-2 border-s-transparent"
              }`}
            >
              {earlyLabel}
            </button>
          )}
        </div>

        <div className="border-t border-border">
          <button type="button" aria-pressed={isActive("inside")} onClick={() => onSelectGroup("inside", false)} className={sideClass(isActive("inside"))}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{getGroupLabel("inside", t)}</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-foreground shrink-0">{inside}</span>
            </div>
          </button>
        </div>
      </aside>
    </>
  );
};
