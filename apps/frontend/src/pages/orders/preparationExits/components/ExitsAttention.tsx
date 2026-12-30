import React from "react";
import type { TFunction } from "i18next";
import { ChevronLeft } from "lucide-react";
import {
  getAttentionLabel,
  type ExitAttentionSummary,
  type FlagKey,
} from "../preparationExitsApi";

interface ExitsAttentionProps {
  t: TFunction;
  items: ExitAttentionSummary[];
  selectedFlag: FlagKey | "";
  onSelectFlag: (flag: FlagKey) => void;
}

export const ExitsAttention: React.FC<ExitsAttentionProps> = ({
  t,
  items,
  selectedFlag,
  onSelectFlag,
}) => {
  const visible = items.filter((item) => item.count > 0);
  if (visible.length === 0) return null;

  return (
    <section
      aria-label={t("preparationExits.attention.title")}
      className="border-b border-border/70"
    >
      <div className="border-b border-border/70 bg-muted/30 px-3 py-1.5 text-xs font-medium text-muted-foreground sm:px-5">
        {t("preparationExits.attention.title")}
      </div>
      <div className="flex flex-col @4xl:flex-row">
        {visible.map((item) => {
          const active = selectedFlag === item.key;
          const isCritical = item.key === "cancelled_shipped";
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectFlag(item.key)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 border-b border-border/70 px-3 py-2 text-start transition-colors last:border-b-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petrol/40 @4xl:flex-1 @4xl:flex-col-reverse @4xl:items-start @4xl:justify-center @4xl:gap-1 @4xl:border-b-0 @4xl:border-e @4xl:px-5 @4xl:py-3 @4xl:last:border-e-0 ${
                active ? "bg-muted" : "hover:bg-muted/40"
              }`}
            >
              <span className="text-sm font-medium text-foreground">
                {getAttentionLabel(item.key, t)}
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span
                  className={`font-mono tabular-nums text-sm @4xl:text-lg font-semibold ${
                    isCritical ? "text-destructive" : "text-foreground"
                  }`}
                >
                  {item.count}
                </span>
                <ChevronLeft
                  className="size-4 text-muted-foreground ltr:rotate-180 @4xl:hidden"
                  aria-hidden="true"
                />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
