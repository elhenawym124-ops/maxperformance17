/**
 * مفتاح التبديل بين الحاسبة وتقرير الخطة — مكوّن واحد لكل الحاسبات.
 */

import { BarChart3, Calculator } from "lucide-react";

export type PlanTab = "calculator" | "plan";

export default function CalculatorPlanSwitch({
  tab,
  onChange,
}: {
  tab: PlanTab;
  onChange: (tab: PlanTab) => void;
}) {
  const base = "inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors";
  return (
    <div className="inline-flex items-center rounded-lg border border-border/70 p-0.5 bg-muted/20">
      <button
        type="button"
        onClick={() => onChange("calculator")}
        aria-pressed={tab === "calculator"}
        className={`${base} ${
          tab === "calculator" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <Calculator className="w-3.5 h-3.5" />
        الحاسبة
      </button>
      <button
        type="button"
        onClick={() => onChange("plan")}
        aria-pressed={tab === "plan"}
        className={`${base} ${
          tab === "plan" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <BarChart3 className="w-3.5 h-3.5" />
        الخطة والتقرير
      </button>
    </div>
  );
}
