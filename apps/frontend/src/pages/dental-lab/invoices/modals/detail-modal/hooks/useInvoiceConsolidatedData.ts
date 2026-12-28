import { useMemo } from "react";
import type { DentalInvoice } from "../../../../shared";
import { getInvoiceItems, parseConsolidated } from "../../../utils/invoiceSheet";

export function useInvoiceConsolidatedData(invoice: DentalInvoice) {
  const consolidatedData = useMemo(() => parseConsolidated(invoice.notes), [invoice.notes]);
  const items = getInvoiceItems(invoice, consolidatedData);
  const casesCount = items.length || consolidatedData?.casesCount || 0;
  const totalUnits =
    consolidatedData?.totalUnits ||
    consolidatedData?.summary?.totalUnits ||
    items.reduce((acc, it) => acc + (Number(it.unitsCount) || 1), 0);

  const displayNote = consolidatedData
    ? consolidatedData.title || consolidatedData.note || ""
    : invoice.notes;

  return {
    consolidatedData,
    items,
    casesCount,
    totalUnits,
    displayNote,
  };
}
