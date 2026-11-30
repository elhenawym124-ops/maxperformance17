import { fmtMoney, PRIORITY_CONFIG, type DentalTechnician, type DentalWorkType } from "../../../../shared";
import type { DentalDoctor } from "../../../types/quickOrderTypes";

interface QuickOrderSummaryPricingCardProps {
  selectedDoctor: DentalDoctor | null;
  primaryWorkType: DentalWorkType | null;
  selectedTeeth: string[];
  unitsCount: number;
  shade: string;
  customShade: string;
  priceSnapshot: number;
  discount: number;
  priority: "NORMAL" | "URGENT" | "STAT";
  dueDate: string;
  technicians: DentalTechnician[];
  selectedTechnicianId: string;
}

export function QuickOrderSummaryPricingCard({
  selectedDoctor,
  primaryWorkType,
  selectedTeeth,
  unitsCount,
  shade,
  customShade,
  priceSnapshot,
  discount,
  priority,
  dueDate,
  technicians,
  selectedTechnicianId,
}: QuickOrderSummaryPricingCardProps) {
  const netTotal = Math.max(0, (Number(priceSnapshot) || 0) - (Number(discount) || 0));

  return (
    <div className="rounded-xl border border-primary dark:border-primary bg-primary/50 dark:bg-primary/30 p-3.5 space-y-2 text-xs">
      <div className="font-bold text-primary dark:text-primary flex items-center justify-between border-b border-primary/60 dark:border-primary/60 pb-1.5">
        <span>ملخص أمر الشغل النهائي</span>
        <span className="font-mono text-success dark:text-success font-bold text-sm tabular-nums">
          صافي الإجمالي: {fmtMoney(netTotal)} ج.م
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-foreground">
        <div>
          <span className="text-muted-foreground">الطبيب: </span>
          {selectedDoctor?.name || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">الخدمة: </span>
          {primaryWorkType?.name || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">الأسنان: </span>
          {selectedTeeth.length > 0 ? selectedTeeth.join(", ") : "—"}
        </div>
        <div>
          <span className="text-muted-foreground">عدد الوحدات: </span>
          <span className="font-mono tabular-nums">{unitsCount}</span>
        </div>
        <div>
          <span className="text-muted-foreground">اللون: </span>
          {customShade || shade || "غير محدد"}
        </div>
        <div>
          <span className="text-muted-foreground">الخصم: </span>
          <span className="font-mono tabular-nums">{fmtMoney(discount)} ج.م</span>
        </div>
        <div>
          <span className="text-muted-foreground">الأولوية: </span>
          {PRIORITY_CONFIG[priority]?.label || priority}
        </div>
        <div>
          <span className="text-muted-foreground">تاريخ التسليم: </span>
          <span className="font-mono tabular-nums">{dueDate || "غير محدد"}</span>
        </div>
        <div>
          <span className="text-muted-foreground">الفني المسند: </span>
          {technicians.find((t) => t.id === selectedTechnicianId)?.name || "غير مسند"}
        </div>
      </div>
    </div>
  );
}
