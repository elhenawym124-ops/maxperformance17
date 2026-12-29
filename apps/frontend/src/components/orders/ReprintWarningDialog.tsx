import React from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDateTime } from "../../utils/dateFormat";

export interface PrintableInvoice {
  id: string;
  invoiceNumber?: string;
  printCount?: number;
  printedAt?: string | null;
  lastPrintedBy?: string | null;
  order?: { orderNumber?: string } | null;
}

export const wasPrinted = (invoice?: PrintableInvoice | null) => (invoice?.printCount ?? 0) > 0;

interface ReprintWarningDialogProps {
  open: boolean;
  /** Only the invoices that were already printed. */
  printed: PrintableInvoice[];
  /** Everything in this print job, printed before or not. */
  total: number;
  onPrintAll: () => void;
  onPrintNew?: () => void;
  onCancel: () => void;
}

export const ReprintWarningDialog: React.FC<ReprintWarningDialogProps> = ({
  open,
  printed,
  total,
  onPrintAll,
  onPrintNew,
  onCancel,
}) => {
  const { t, i18n } = useTranslation();
  const fresh = total - printed.length;

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent
        dir={i18n.dir()}
        className="max-w-[calc(100vw-2rem)] data-[size=default]:max-w-[calc(100vw-2rem)] data-[size=default]:sm:max-w-md print:hidden"
      >
        <AlertDialogHeader className="place-items-start text-start sm:group-data-[size=default]/alert-dialog-content:text-start">
          <AlertDialogTitle>
            {total === 1
              ? t("orders.invoice.reprint.titleOne")
              : t("orders.invoice.reprint.titleMany", { printed: printed.length, total })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <ul className="max-h-60 divide-y divide-border/70 overflow-y-auto text-sm">
          {printed.map((invoice) => (
            <li key={invoice.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <bdi className="font-mono tabular-nums">
                  {invoice.order?.orderNumber || invoice.invoiceNumber}
                </bdi>
                <p className="text-xs text-muted-foreground">
                  {[invoice.printedAt && formatDateTime(invoice.printedAt), invoice.lastPrintedBy]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">
                {t("orders.invoice.reprint.times", { times: invoice.printCount })}
              </span>
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("orders.invoice.reprint.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant={fresh > 0 && onPrintNew ? "outline" : "default"}
            onClick={onPrintAll}
          >
            {total === 1
              ? t("orders.invoice.reprint.again")
              : t("orders.invoice.reprint.all", { total })}
          </AlertDialogAction>
          {fresh > 0 && onPrintNew && (
            <AlertDialogAction onClick={onPrintNew}>
              {t("orders.invoice.reprint.onlyNew", { fresh })}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
