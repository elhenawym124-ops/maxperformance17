import React from "react";
import { FileSpreadsheet, FileText, Link2, MessageCircle, Printer, Receipt } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogContent } from "../../../components/ui/dialog";
import { AgencyInvoiceSheet } from "./AgencyInvoiceSheet";
import { printElement, type InvoiceExportFormat } from "./invoiceExport";
import { ClientInvoiceStatement, InvoicesResponse } from "./types";

interface AgencyInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedInvoice: ClientInvoiceStatement | null;
  invoicesData: InvoicesResponse | null;
  currency: string;
  onShareWhatsApp: (stmt: ClientInvoiceStatement) => void;
  onDownloadInvoice: (stmt: ClientInvoiceStatement, format: InvoiceExportFormat) => void;
  onCopyInvoiceLink: (stmt: ClientInvoiceStatement) => void;
}

const PRINT_AREA_ID = "agency-formal-invoice-print-area";

export const AgencyInvoiceDialog: React.FC<AgencyInvoiceDialogProps> = ({
  open,
  onOpenChange,
  selectedInvoice,
  invoicesData,
  currency,
  onShareWhatsApp,
  onDownloadInvoice,
  onCopyInvoiceLink,
}) => {
  if (!selectedInvoice) return null;

  const printInvoice = () =>
    printElement(
      PRINT_AREA_ID,
      `فاتورة ${selectedInvoice.clientName} - ${selectedInvoice.month}`,
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90dvh] flex flex-col p-0 overflow-hidden" dir="rtl">
        <div className="bg-background flex flex-col h-full overflow-hidden">
          {/* شريط الأدوات */}
          <div className="p-3.5 sm:p-4 bg-muted/40 border-b border-border flex flex-col gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-primary/10 text-primary rounded-lg shrink-0">
                <Receipt className="size-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-foreground">
                  معاينة الفاتورة وكشف الحساب الرسمي
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  طباعة، تصدير PDF / Excel، أو مشاركة رابط عام للعميل
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none sm:flex-wrap sm:overflow-visible">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px] font-bold"
                onClick={printInvoice}
              >
                <Printer className="size-3.5 text-primary" />
                طباعة
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px] font-bold"
                onClick={() => onDownloadInvoice(selectedInvoice, "pdf")}
                title="تصدير الفاتورة كملف PDF"
              >
                <FileText className="size-3.5 text-destructive" />
                PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px] font-bold"
                onClick={() => onDownloadInvoice(selectedInvoice, "xlsx")}
                title="تصدير الفاتورة كملف Excel"
              >
                <FileSpreadsheet className="size-3.5 text-success" />
                Excel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px] font-bold"
                onClick={() => onCopyInvoiceLink(selectedInvoice)}
                title="توليد رابط HTML عام يفتح الفاتورة بدون تسجيل دخول"
              >
                <Link2 className="size-3.5 text-primary" />
                رابط العميل
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px] font-bold bg-success hover:bg-success/90 text-white"
                onClick={() => onShareWhatsApp(selectedInvoice)}
              >
                <MessageCircle className="size-3.5" />
                واتساب
              </Button>
            </div>
          </div>

          {/* ورقة الفاتورة القابلة للطباعة */}
          <div className="flex-1 overflow-y-auto">
            <AgencyInvoiceSheet
              id={PRINT_AREA_ID}
              statement={selectedInvoice}
              agencyName={invoicesData?.agencyName}
              agency={invoicesData?.agency}
              billing={invoicesData?.billing}
              currency={currency}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
