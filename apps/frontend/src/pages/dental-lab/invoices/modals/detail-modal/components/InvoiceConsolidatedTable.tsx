import type { DentalInvoice } from "../../../../shared";
import { InvoiceSheetTable } from "../../../components/InvoiceSheetTable";
import { toSheetRow } from "../../../utils/invoiceSheet";
import type { ConsolidatedItem } from "../types";

interface InvoiceConsolidatedTableProps {
  invoice: DentalInvoice;
  items: ConsolidatedItem[];
}

export function InvoiceConsolidatedTable({ invoice, items }: InvoiceConsolidatedTableProps) {
  return (
    <InvoiceSheetTable
      rows={items.map((item) => toSheetRow(invoice, item))}
      totals={[{ label: "الإجمالي", total: invoice.total }]}
    />
  );
}
