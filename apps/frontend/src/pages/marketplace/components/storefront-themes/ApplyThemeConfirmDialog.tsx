import React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ApplyThemeConfirmDialogProps {
  open: boolean;
  themeName: string;
  resetPages: boolean;
  onResetPagesChange: (next: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation step for applying a theme from the marketplace.
 *
 * Applying a theme preserves the merchant's authored pages, page overrides,
 * header/footer and typography unless `resetPages` is checked. Without this
 * step the theme only swaps tokens, which makes it look like nothing happened.
 */
export const ApplyThemeConfirmDialog: React.FC<
  ApplyThemeConfirmDialogProps
> = ({
  open,
  themeName,
  resetPages,
  onResetPagesChange,
  busy,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-md gap-0 overflow-hidden rounded-xl border border-border/70 bg-card p-0 text-card-foreground shadow-2xl"
      >
        <DialogHeader className="border-b border-border/60 bg-muted/20 px-5 py-4 text-start">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <CheckCircle2 className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm font-semibold text-foreground">
                {t("storefrontThemes.applyDialogTitle", { name: themeName })}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {t("storefrontThemes.applyDialogDescription")}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 px-5 py-4">
          <label className="flex cursor-pointer select-none items-start gap-2.5 rounded-lg border border-border/70 bg-muted/20 p-3">
            <input
              type="checkbox"
              checked={resetPages}
              disabled={busy}
              onChange={(event) => onResetPagesChange(event.target.checked)}
              className="mt-0.5 size-4 cursor-pointer accent-primary"
              data-testid="marketplace-reset-pages-checkbox"
            />
            <span className="space-y-0.5">
              <span className="block text-[12px] font-bold text-foreground">
                {t("storefrontThemes.applyDialogResetLabel")}
              </span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">
                {t("storefrontThemes.applyDialogResetHint")}
              </span>
            </span>
          </label>

          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            {t("storefrontThemes.applyDialogKeepNote")}
          </p>
        </div>

        <DialogFooter className="flex items-center justify-end gap-2 border-t border-border/60 bg-muted/30 px-5 py-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={busy}
            className="h-8 border-border/70 text-xs font-medium hover:bg-muted"
          >
            {t("storefrontThemes.cancelAddCategory")}
          </Button>
          <Button
            onClick={onConfirm}
            size="sm"
            disabled={busy}
            className="h-8 text-xs font-semibold"
          >
            {busy ? (
              <>
                <Loader2 className="me-1.5 size-3.5 animate-spin" />
                {t("storefrontThemes.applyDialogApplying")}
              </>
            ) : (
              t("storefrontThemes.applyDialogConfirm")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ApplyThemeConfirmDialog;
