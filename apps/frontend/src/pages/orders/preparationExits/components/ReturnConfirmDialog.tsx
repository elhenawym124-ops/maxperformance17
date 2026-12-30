import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { PreparationExitRow } from "../preparationExitsApi";

interface ReturnConfirmDialogProps {
  rows: PreparationExitRow[] | null;
  isSubmitting: boolean;
  onConfirm: (reason: string, customerAskedConfirmed: boolean) => void;
  onCancel: () => void;
}

export const ReturnConfirmDialog: React.FC<ReturnConfirmDialogProps> = ({
  rows: pendingRows,
  isSubmitting,
  onConfirm,
  onCancel,
}) => {
  const { t, i18n } = useTranslation();
  const [reason, setReason] = useState("");
  const [customerAskedConfirmed, setCustomerAskedConfirmed] = useState(false);

  // Keeps the text in place while the dialog fades out.
  const [rows, setRows] = useState<PreparationExitRow[]>([]);
  const open = pendingRows !== null && pendingRows.length > 0;
  if (open && pendingRows !== rows) setRows(pendingRows);
  const count = rows.length;
  const packedCount = rows.filter((row) => row.wasPacked).length;
  const isSingleCustomerAsked = count === 1 && Boolean(rows[0]?.customerAsked);

  useEffect(() => {
    if (open) {
      setReason("");
      setCustomerAskedConfirmed(false);
    }
  }, [open]);

  const confirmDisabled =
    isSubmitting || (isSingleCustomerAsked && !customerAskedConfirmed);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isSubmitting) onCancel();
      }}
    >
      <AlertDialogContent
        dir={i18n.dir()}
        className="max-w-[calc(100vw-2rem)] data-[size=default]:max-w-[calc(100vw-2rem)] data-[size=default]:sm:max-w-md"
      >
        <AlertDialogHeader className="place-items-start text-start sm:group-data-[size=default]/alert-dialog-content:text-start">
          <AlertDialogTitle>
            {t("preparationExits.confirmReturn.title", { count })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {count === 1
              ? t("preparationExits.confirmReturn.bodySingle")
              : t("preparationExits.confirmReturn.bodyMany")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {packedCount > 0 && (
          <p className="text-sm font-medium text-foreground">
            {count === 1
              ? t("preparationExits.confirmReturn.packedSingle")
              : t("preparationExits.confirmReturn.packedMany", {
                  count: packedCount,
                })}
          </p>
        )}

        {isSingleCustomerAsked && (
          <div className="space-y-2.5 rounded-lg bg-warning/10 p-3 text-warning">
            <div className="flex items-start gap-2 text-sm font-medium">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>
                {t("preparationExits.confirmReturn.customerAskedWarning")}
              </span>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={customerAskedConfirmed}
                onChange={(e) => setCustomerAskedConfirmed(e.target.checked)}
                disabled={isSubmitting}
                className="size-4 shrink-0 rounded border-border accent-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
              />
              <span>
                {t("preparationExits.confirmReturn.customerAskedCheckbox")}
              </span>
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="prep-exits-return-reason"
            className="text-xs font-medium text-foreground"
          >
            {t("preparationExits.confirmReturn.reasonLabel")}
          </label>
          <input
            id="prep-exits-return-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={isSubmitting}
            placeholder={t("preparationExits.confirmReturn.reasonPlaceholder")}
            className="h-10 w-full rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/30"
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>
            {t("preparationExits.confirmReturn.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={confirmDisabled}
            onClick={() =>
              onConfirm(
                reason.trim(),
                isSingleCustomerAsked ? customerAskedConfirmed : false,
              )
            }
            className="bg-petrol text-on-petrol hover:bg-petrol-hover active:scale-[0.97] disabled:opacity-50"
          >
            {isSubmitting
              ? t("preparationExits.confirmReturn.submitting")
              : count === 1
                ? t("preparationExits.confirmReturn.confirmSingle")
                : t("preparationExits.confirmReturn.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
