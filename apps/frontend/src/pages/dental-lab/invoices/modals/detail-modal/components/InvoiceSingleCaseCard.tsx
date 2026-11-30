import type { DentalInvoice } from "../../../../shared";
import { fmtMoney } from "../../../../shared";

interface InvoiceSingleCaseCardProps {
  invoiceCase: NonNullable<DentalInvoice["case"]>;
}

export function InvoiceSingleCaseCard({ invoiceCase }: InvoiceSingleCaseCardProps) {
  return (
    <div className="p-3 bg-primary/40 dark:bg-primary/10 rounded-xl border border-primary dark:border-primary/40">
      <span className="font-bold text-foreground dark:text-muted-foreground block mb-2">
        تفاصيل العمل الفني بالحالة:
      </span>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <span className="text-muted-foreground">نوع الشغل:</span>
          <p className="font-semibold text-foreground">
            {invoiceCase.workTypeName || "…"}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">عدد الوحدات:</span>
          <p className="font-semibold text-foreground font-mono">
            {invoiceCase.unitsCount || 1} وحدة
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">سعر الوحدة:</span>
          <p className="font-semibold text-foreground font-mono">
            {fmtMoney(invoiceCase.unitPrice)} ج.م
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">الأسنان:</span>
          <p className="font-semibold text-foreground">{invoiceCase.teeth || "…"}</p>
        </div>
        <div>
          <span className="text-muted-foreground">اللون (Shade):</span>
          <p className="font-semibold text-foreground">{invoiceCase.shade || "…"}</p>
        </div>
        <div>
          <span className="text-muted-foreground">الخامة:</span>
          <p className="font-semibold text-foreground">{invoiceCase.material || "…"}</p>
        </div>
      </div>
    </div>
  );
}
