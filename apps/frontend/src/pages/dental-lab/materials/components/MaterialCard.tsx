import { AlertTriangle, Plus } from "lucide-react";
import { fmtMoney } from "../../shared";
import { CATEGORY_LABELS, type MaterialCardProps } from "../types/materialsTypes";

export function MaterialCard({ material, onStockIn }: MaterialCardProps) {
  const activeStocks = material.stocks || [];
  const totalUnits = material.totalAvailableUnits ?? 0;
  const isLow = material.isLowStock;

  return (
    <div className="bg-card border border-border dark:border-border rounded-xl p-4 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
              {CATEGORY_LABELS[material.category] || material.category}
            </span>
            <h4 className="text-base font-black text-foreground mt-1 truncate">
              {material.name}
            </h4>
            {material.brand && (
              <span className="text-xs text-muted-foreground">
                ماركة: {material.brand}
              </span>
            )}
          </div>
          {isLow && (
            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-warning/15 dark:bg-warning/15 text-warning-foreground dark:text-warning border border-warning/40 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              رصيد منخفض
            </span>
          )}
        </div>

        {/* Stock Gauge */}
        <div className="my-3 p-3 rounded-xl bg-muted dark:bg-muted border border-border dark:border-border">
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span className="text-muted-foreground">الرصيد المتاح:</span>
            <span className="text-primary dark:text-primary font-bold font-mono tabular-nums">
              {totalUnits} وحدة ({activeStocks.length} قرص/لوت)
            </span>
          </div>
          <div className="w-full bg-muted dark:bg-muted h-2 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                isLow ? "bg-warning" : "bg-primary"
              }`}
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    8,
                    (totalUnits / ((material.standardCapacity || 20) * 3)) * 100
                  )
                )}%`,
              }}
            />
          </div>
        </div>

        {/* Active Lots Details */}
        {activeStocks.length > 0 && (
          <div className="space-y-1.5 mb-3">
            <span className="text-[11px] font-bold text-muted-foreground">
              التشغيلات النشطة (Active Lots):
            </span>
            <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
              {activeStocks.map((stk) => (
                <div
                  key={stk.id}
                  className="flex items-center justify-between p-1.5 bg-muted dark:bg-muted rounded-lg text-[11px]"
                >
                  <span className="font-mono font-bold text-foreground dark:text-muted-foreground">
                    Lot# {stk.lotNumber}
                    {stk.shade ? ` (${stk.shade})` : ""}
                  </span>
                  <span className="text-primary dark:text-primary font-semibold font-mono tabular-nums">
                    {stk.remainingUnits}/{stk.initialUnits} وحدة
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-border dark:border-border flex items-center justify-between gap-2">
        <div className="text-[11px] text-muted-foreground">
          <span>تكلفة الوحدة: </span>
          <strong className="text-foreground font-mono tabular-nums">
            {fmtMoney(material.costPerUnit)} ج.م
          </strong>
        </div>
        <button
          type="button"
          onClick={() => onStockIn(material)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 dark:bg-primary/15 text-primary dark:text-primary text-xs font-bold hover:bg-primary/20 dark:hover:bg-primary/25 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>توريد قرص جديد</span>
        </button>
      </div>
    </div>
  );
}

export default MaterialCard;
