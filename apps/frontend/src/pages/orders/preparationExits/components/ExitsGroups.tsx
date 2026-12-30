import React from "react";
import type { TFunction } from "i18next";
import {
  getGroupLabel,
  sortGroups,
  type ExitGroupSummary,
  type GroupKey,
} from "../preparationExitsApi";

interface ExitsGroupsProps {
  t: TFunction;
  groups: ExitGroupSummary[];
  total: number;
  selectedGroup: GroupKey | "";
  onSelectGroup: (group: GroupKey | "") => void;
}

export const ExitsGroups: React.FC<ExitsGroupsProps> = ({
  t,
  groups,
  total,
  selectedGroup,
  onSelectGroup,
}) => {
  const ordered = sortGroups(groups);
  const safeTotal = total > 0 ? total : 1;

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none no-scrollbar border-b border-border/70 px-3 py-2.5 @6xl:hidden">
        <button
          type="button"
          aria-pressed={selectedGroup === ""}
          onClick={() => onSelectGroup("")}
          className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 ${
            selectedGroup === ""
              ? "border-petrol bg-petrol text-on-petrol"
              : "border-border/70 bg-background text-foreground hover:bg-muted"
          }`}
        >
          <span>{t("preparationExits.all")}</span>
          <span className="font-mono tabular-nums font-semibold">{total}</span>
        </button>

        {ordered.map((group) => {
          const active = selectedGroup === group.key;
          return (
            <button
              key={group.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectGroup(group.key)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 ${
                active
                  ? "border-petrol bg-petrol text-on-petrol"
                  : "border-border/70 bg-background text-foreground hover:bg-muted"
              }`}
            >
              <span>{getGroupLabel(group.key, t)}</span>
              <span className="font-mono tabular-nums font-semibold">
                {group.count}
              </span>
            </button>
          );
        })}
      </div>

      <aside className="hidden @6xl:block w-[260px] shrink-0 border-e border-border/70">
        <div className="divide-y divide-border/70">
          <button
            type="button"
            aria-pressed={selectedGroup === ""}
            onClick={() => onSelectGroup("")}
            className={`w-full px-4 py-3 text-start transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40 ${
              selectedGroup === ""
                ? "bg-muted border-s-2 border-s-petrol"
                : "hover:bg-muted/50 border-s-2 border-s-transparent"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                {t("preparationExits.all")}
              </span>
              <span className="font-mono tabular-nums text-sm font-semibold text-foreground">
                {total}
              </span>
            </div>
            <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-petrol"
                style={{ width: total > 0 ? "100%" : "0%" }}
              />
            </div>
          </button>

          {ordered.map((group) => {
            const active = selectedGroup === group.key;
            const share = Math.min(
              100,
              Math.max(0, Math.round((group.count / safeTotal) * 100)),
            );
            return (
              <button
                key={group.key}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectGroup(group.key)}
                className={`w-full px-4 py-3 text-start transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40 ${
                  active
                    ? "bg-muted border-s-2 border-s-petrol"
                    : "hover:bg-muted/50 border-s-2 border-s-transparent"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground truncate">
                    {getGroupLabel(group.key, t)}
                  </span>
                  <span className="font-mono tabular-nums text-sm font-semibold text-foreground shrink-0">
                    {group.count}
                  </span>
                </div>
                <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-petrol"
                    style={{ width: `${share}%` }}
                  />
                </div>
                {group.auto > 0 && (
                  <div className="mt-1.5 text-xs text-muted-foreground">
                    <span>{t("preparationExits.autoTag")}</span>{" "}
                    <span className="font-mono tabular-nums">{group.auto}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
};
