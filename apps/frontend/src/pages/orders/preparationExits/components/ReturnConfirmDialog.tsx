import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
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

interface ReturnConfirmDialogProps {
  open: boolean;
  count: number;
  isSubmitting: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export const ReturnConfirmDialog: React.FC<ReturnConfirmDialogProps> = ({
  open,
  count,
  isSubmitting,
  onConfirm,
  onCancel,
}) => {
  const { t, i18n } = useTranslation();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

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
            {t("preparationExits.confirmReturn.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>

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
            disabled={isSubmitting}
            onClick={() => onConfirm(reason.trim())}
            className="bg-petrol text-on-petrol hover:bg-petrol-hover active:scale-[0.97]"
          >
            {isSubmitting
              ? t("preparationExits.confirmReturn.submitting")
              : t("preparationExits.confirmReturn.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
