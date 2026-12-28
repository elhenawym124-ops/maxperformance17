import { fmtDate, fmtMoney, type DentalInvoice } from "../../../../shared";
import { SHEET_COLUMNS, toSheetRow } from "../../../utils/invoiceSheet";
import type { ConsolidatedItem } from "../types";

interface InvoiceConsolidatedTableProps {
  invoice: DentalInvoice;
  items: ConsolidatedItem[];
}

export function InvoiceConsolidatedTable({ invoice, items }: InvoiceConsolidatedTableProps) {
  return (
    <div className="overflow-x-auto border border-border">
      <table className="w-full text-center text-xs tabular-nums whitespace-nowrap">
        <thead className="bg-primary/15 font-bold text-foreground">
          <tr>
            {SHEET_COLUMNS.map((title) => (
              <th key={title} className="px-2.5 py-2">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-foreground">
          {items.map((item, idx) => {
            const row = toSheetRow(invoice, item);
            return (
              <tr key={item.caseId || idx}>
                <td className="px-2.5 py-2 font-semibold">{fmtDate(row.date)}</td>
                <td className="px-2.5 py-2">{row.clinic}</td>
                <td className="px-2.5 py-2">{row.doctor}</td>
                <td className="px-2.5 py-2 font-semibold">{row.patient}</td>
                <td className="px-2.5 py-2">{fmtMoney(row.units)}</td>
                <td className="px-2.5 py-2">{row.type}</td>
                <td className="px-2.5 py-2">{fmtMoney(row.price)}</td>
                <td className="px-2.5 py-2 font-semibold">
                  {fmtMoney(row.total)}
                  {row.discountPercent > 0 && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      خصم {fmtMoney(row.discountPercent)}٪
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="font-bold text-foreground">
          <tr className="border-t border-border">
            <td colSpan={SHEET_COLUMNS.length - 2} />
            <td className="bg-primary/15 px-2.5 py-2">الإجمالي</td>
            <td className="bg-primary/15 px-2.5 py-2">{fmtMoney(invoice.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
