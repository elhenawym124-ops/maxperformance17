import { fmtDate, fmtMoney, type DentalInvoice } from "../../../../shared";
import type { ConsolidatedItem } from "../types";

interface InvoiceConsolidatedTableProps {
  invoice: DentalInvoice;
  items: ConsolidatedItem[];
}

const COLUMNS = ["التاريخ", "العيادة", "الدكتور", "المريض", "العدد", "النوع", "السعر", "الإجمالي"];

const discountPercent = ({ total = 0, discount = 0 }: ConsolidatedItem) =>
  discount > 0 ? Math.round((discount / (total + discount)) * 100) : 0;

export function InvoiceConsolidatedTable({ invoice, items }: InvoiceConsolidatedTableProps) {
  const customer = invoice.doctor;

  return (
    <div className="overflow-x-auto border border-border">
      <table className="w-full text-center text-xs tabular-nums whitespace-nowrap">
        <thead className="bg-primary/15 font-bold text-foreground">
          <tr>
            {COLUMNS.map((title) => (
              <th key={title} className="px-2.5 py-2">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-foreground">
          {items.map((item, idx) => {
            const percent = discountPercent(item);
            // A customer with no clinic name is itself the clinic when another doctor treated the case
            const clinic =
              customer?.clinicName ||
              (item.doctorName && item.doctorName !== customer?.name ? customer?.name : "");
            return (
              <tr key={item.caseId || idx}>
                <td className="px-2.5 py-2 font-semibold">{fmtDate(item.receivedDate)}</td>
                <td className="px-2.5 py-2">{clinic || "-"}</td>
                <td className="px-2.5 py-2">{item.doctorName || invoice.doctorName || "-"}</td>
                <td className="px-2.5 py-2 font-semibold">{item.patientName || "-"}</td>
                <td className="px-2.5 py-2">{fmtMoney(item.unitsCount || 1)}</td>
                <td className="px-2.5 py-2">{item.workTypeName || "-"}</td>
                <td className="px-2.5 py-2">{fmtMoney(item.unitPrice || 0)}</td>
                <td className="px-2.5 py-2 font-semibold">
                  {fmtMoney(item.total || 0)}
                  {percent > 0 && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      خصم {fmtMoney(percent)}٪
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="font-bold text-foreground">
          <tr className="border-t border-border">
            <td colSpan={COLUMNS.length - 2} />
            <td className="bg-primary/15 px-2.5 py-2">الإجمالي</td>
            <td className="bg-primary/15 px-2.5 py-2">{fmtMoney(invoice.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
