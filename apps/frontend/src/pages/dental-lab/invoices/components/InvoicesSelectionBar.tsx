import { Banknote } from "lucide-react";
import { fmtMoney, type DentalInvoice } from "../../shared";

interface InvoicesSelectionBarProps {
  selected: DentalInvoice[];
  onPay: () => void;
  onClear: () => void;
}

export function InvoicesSelectionBar({ selected, onPay, onClear }: InvoicesSelectionBarProps) {
  if (!selected.length) return null;
  return (
    <div
      role="region"
      aria-label="الفواتير المحددة"
      className="fixed bottom-[calc(5rem+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))] lg:bottom-6 inset-x-0 mx-auto w-fit max-w-[95vw] z-40 flex flex-wrap items-center justify-center gap-3 rounded-xl border border-border bg-card text-foreground px-4 py-3 shadow-2xl"
    >
      <span className="text-xs font-bold whitespace-nowrap tabular-nums">الفواتير المحددة: {selected.length}</span>
      <span className="text-sm font-bold text-destructive whitespace-nowrap tabular-nums">
        {fmtMoney(selected.reduce((sum, inv) => sum + inv.remaining, 0))} ج.م
      </span>
      <button
        type="button"
        onClick={onPay}
        className="flex items-center gap-1.5 px-4 py-2 bg-success text-white rounded-lg text-sm font-semibold"
      >
        <Banknote className="w-4 h-4" />
        سداد المحدد
      </button>
      <button
        type="button"
        onClick={onClear}
        className="px-2 py-2 text-xs text-muted-foreground hover:text-foreground underline whitespace-nowrap"
      >
        إلغاء التحديد
      </button>
    </div>
  );
}
