import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "../../../../hooks/useAuthSimple";
import { useCompanyApi } from "../../../../services/companyApi";
import { AREA, BTN, BTN_PRIMARY, DIALOG, FIELD, useT } from "../styles";

interface ReturnReason {
  id: string;
  reason: string;
}

interface ReturnDialogProps {
  open: boolean;
  orderNumber: string;
  onClose: () => void;
  onDone: () => void;
}

const errorText = (error: unknown): string | undefined => {
  const text = (error as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
  return typeof text === "string" && text ? text : undefined;
};

export const ReturnDialog: React.FC<ReturnDialogProps> = ({ open, orderNumber, onClose, onDone }) => {
  const { t } = useT();
  const api = useCompanyApi();
  const companyId = useAuth().user?.companyId ?? "";
  const [reasonId, setReasonId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const reasons = useQuery({
    queryKey: ["order-tickets", companyId, "return-reasons"],
    queryFn: async () => (await api.get<ReturnReason[]>("/returns/reasons")).data,
    enabled: open,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (open) {
      setReasonId("");
      setNotes("");
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      await api.post("/returns/requests", {
        orderNumber,
        reasonId: reasonId || undefined,
        customerNotes: notes.trim() || undefined,
      });
      toast.success(t("orderTickets.returnCreated"));
      onClose();
      onDone();
    } catch (error) {
      toast.error(errorText(error) ?? t("orderTickets.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={DIALOG} closeLabel={t("orderTickets.cancel")}>
        <DialogHeader>
          <DialogTitle>
            {t("orderTickets.returnTitle")}{" "}
            <bdi dir="ltr" className="font-mono tabular-nums">
              #{orderNumber}
            </bdi>
          </DialogTitle>
        </DialogHeader>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t("orderTickets.returnReason")}
          <select value={reasonId} onChange={(e) => setReasonId(e.target.value)} className={FIELD}>
            <option value="" />
            {(Array.isArray(reasons.data) ? reasons.data : []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.reason}
              </option>
            ))}
          </select>
        </label>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t("orderTickets.notePlaceholder")}
          aria-label={t("orderTickets.details")}
          className={AREA}
        />
        <DialogFooter className="flex-row gap-2">
          <button type="button" className={BTN} onClick={onClose}>
            {t("orderTickets.cancel")}
          </button>
          <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void submit()}>
            {t("orderTickets.save")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ReturnDialog;
