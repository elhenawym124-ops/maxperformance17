import { fmtDate, fmtMoney } from "../../shared";
import { deliveryLabel, getSheetTotals, type DeliveryChoice, type SheetTotal } from "../utils/deliveryChoice";
import { SHEET_COLUMNS, type SheetRow } from "../utils/invoiceSheet";

interface InvoiceSheetTableProps {
  rows: SheetRow[];
  /** Adds the last column, and a total for each kind when both are listed */
  delivery?: DeliveryChoice;
  totals?: Pick<SheetTotal, "label" | "total">[];
}

/** The table of the Excel file and the PDF, on screen: one row per case. */
export function InvoiceSheetTable({ rows, delivery = "", totals = getSheetTotals(rows, delivery) }: InvoiceSheetTableProps) {
  const columns = delivery ? [...SHEET_COLUMNS, "التسليم"] : SHEET_COLUMNS;
  const cell = delivery ? "px-1.5 py-2" : "px-2.5 py-2";
  const labelSpan = totals.length > 1 ? 2 : 1;
  return (
    <div className="overflow-x-auto border border-border">
      <table className="w-full text-center text-xs tabular-nums whitespace-nowrap">
        <thead className="bg-primary/15 font-bold text-foreground">
          <tr>
            {columns.map((title) => (
              <th key={title} className={cell}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-foreground">
          {rows.map((row, idx) => (
            <tr key={idx}>
              <td className={`${cell} font-semibold`}>{fmtDate(row.date)}</td>
              <td className={cell}>{row.clinic}</td>
              <td className={cell}>{row.doctor}</td>
              <td className={`${cell} font-semibold`}>{row.patient}</td>
              <td className={cell}>{fmtMoney(row.units)}</td>
              <td className={cell}>{row.type}</td>
              <td className={cell}>{fmtMoney(row.price)}</td>
              <td className={`${cell} font-semibold`}>
                {fmtMoney(row.total)}
                {row.discountPercent > 0 && (
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    خصم {fmtMoney(row.discountPercent)}٪
                  </span>
                )}
              </td>
              {delivery && <td className={cell}>{deliveryLabel(row)}</td>}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="py-8 text-muted-foreground">
                لا توجد حالات في هذه الفترة
              </td>
            </tr>
          )}
        </tbody>
        <tfoot className="font-bold text-foreground">
          {totals.map(({ label, total }) => (
            <tr key={label} className="border-t border-border">
              <td colSpan={SHEET_COLUMNS.length - 1 - labelSpan} />
              <td colSpan={labelSpan} className={`bg-primary/15 ${cell}`}>
                {label}
              </td>
              <td className={`bg-primary/15 ${cell}`}>{fmtMoney(total)}</td>
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}
