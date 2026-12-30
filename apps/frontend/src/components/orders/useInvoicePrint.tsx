import { useCallback, useState } from "react";
import { useCompanyApi } from "../../services/companyApi";
import { printClean } from "../../utils/printClean";
import { ReprintWarningDialog, wasPrinted, type PrintableInvoice } from "./ReprintWarningDialog";

/** Prints the invoice shown on screen: warns when it was printed before, and records every print. */
export function useInvoicePrint(invoiceId?: string) {
  const apiClient = useCompanyApi();
  const [printing, setPrinting] = useState(false);
  const [printedBefore, setPrintedBefore] = useState<PrintableInvoice | null>(null);

  const recordAndPrint = useCallback(async () => {
    await apiClient
      .post(`/order-invoices/${invoiceId}/print`)
      .catch((err) => console.error("Error recording invoice print:", err));
    printClean();
  }, [invoiceId, apiClient]);

  const requestPrint = useCallback(async () => {
    if (!invoiceId) {
      printClean();
      return;
    }
    setPrinting(true);
    try {
      // Read it again: a colleague may have printed it since this screen was opened.
      const latest = await apiClient
        .get<{ data?: PrintableInvoice }>(`/order-invoices/${invoiceId}`)
        .then((res) => res.data?.data ?? null)
        .catch(() => null);
      if (latest && wasPrinted(latest)) {
        setPrintedBefore(latest);
        return;
      }
      await recordAndPrint();
    } finally {
      setPrinting(false);
    }
  }, [invoiceId, recordAndPrint, apiClient]);

  const reprintDialog = printedBefore && (
    <ReprintWarningDialog
      open
      printed={[printedBefore]}
      total={1}
      onPrintAll={() => {
        setPrintedBefore(null);
        void recordAndPrint();
      }}
      onCancel={() => setPrintedBefore(null)}
    />
  );

  return { printing, requestPrint, reprintDialog };
}
