import React from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Button } from "../../../components/ui/button";
import type { ManualConfirmationSource } from "../confirmationSource";

export interface ConfirmSourceDialogProps {
  open: boolean;
  count?: number;
  busy?: boolean;
  onSelect: (source: ManualConfirmationSource) => void;
  onCancel: () => void;
}

export const ConfirmSourceDialog: React.FC<ConfirmSourceDialogProps> = ({
  open,
  count,
  busy = false,
  onSelect,
  onCancel,
}) => {
  const { t } = useTranslation();

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !busy) {
      onCancel();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        dir="rtl"
        closeLabel={String(t("orders.cancel", { defaultValue: "إلغاء" }))}
        className="rounded-xl border border-border/70 bg-card p-5 text-foreground shadow-xl sm:max-w-sm"
      >
        <DialogHeader className="pe-6">
          <DialogTitle className="flex items-center gap-2 text-base font-bold leading-snug text-foreground">
            <span>
              {t("orders.confirmSourceDialogTitle", {
                defaultValue: "العميل أكد الطلب؟",
              })}
            </span>
            {typeof count === "number" && count > 1 && (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-mono font-semibold tabular-nums text-primary">
                {count}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-2 pt-1">
          <Button
            type="button"
            autoFocus
            disabled={busy}
            onClick={() => {
              if (!busy) onSelect("EMPLOYEE");
            }}
            className="h-10 w-full justify-center bg-success text-sm font-bold text-white hover:bg-success/90"
          >
            {t("orders.customerConfirmedAction", {
              defaultValue: "العميل أكد",
            })}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (!busy) onSelect("UNCONFIRMED");
            }}
            className="h-10 w-full justify-center border-border bg-muted/60 text-sm font-semibold text-foreground hover:bg-muted dark:border-border dark:bg-muted/60"
          >
            {t("orders.passWithoutConfirmation", {
              defaultValue: "تمرير بدون تأكيد",
            })}
          </Button>
        </div>

        <DialogFooter className="-mx-5 -mb-5 rounded-b-xl border-t border-border/70 bg-muted/40 p-3 sm:justify-start">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (!busy) onCancel();
            }}
          >
            {t("orders.cancel", { defaultValue: "إلغاء" })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ConfirmSourceDialog;
