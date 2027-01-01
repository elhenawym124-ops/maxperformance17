import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AREA, BTN, BTN_PRIMARY, DIALOG, useT } from "../styles";

interface SolveDialogProps {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSolve: (resolution: string) => void;
}

export const SolveDialog: React.FC<SolveDialogProps> = ({ open, busy, onClose, onSolve }) => {
  const { t } = useT();
  const [text, setText] = useState("");
  useEffect(() => {
    if (open) setText("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={DIALOG} closeLabel={t("orderTickets.cancel")}>
        <DialogHeader>
          <DialogTitle>{t("orderTickets.solveTitle")}</DialogTitle>
        </DialogHeader>
        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("orderTickets.notePlaceholder")}
          aria-label={t("orderTickets.solveTitle")}
          className={AREA}
        />
        <DialogFooter className="flex-row gap-2">
          <button type="button" className={BTN} onClick={onClose}>
            {t("orderTickets.cancel")}
          </button>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => onSolve(text.trim())}>
            {t("orderTickets.actions.solve")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SolveDialog;
