import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompanyApi, useRecordCompanyId } from "../../../services/companyApi";
import { createTicket, ticketErrorMessage } from "./api";
import { TICKETS_KEY, ticketPath } from "./helpers";
import { AREA, BTN, BTN_PRIMARY, DIALOG, FIELD, MONO, useT } from "./styles";
import { TICKET_KINDS, type TicketKind } from "./types";

export interface NewTicketDialogProps {
  open: boolean;
  onClose: () => void;
  orderRef?: string;
  orderLabel?: string;
  source: "STAFF" | "CHAT";
  conversationId?: string;
  onCreated?: (ticketId: string) => void;
}

const NewTicketDialog: React.FC<NewTicketDialogProps> = ({
  open,
  onClose,
  orderRef,
  orderLabel,
  source,
  conversationId,
  onCreated,
}) => {
  const { t } = useT();
  const api = useCompanyApi();
  const recordCompanyId = useRecordCompanyId();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [kind, setKind] = useState<TicketKind | "">("");
  const [note, setNote] = useState("");
  const [typedOrder, setTypedOrder] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setKind("");
      setNote("");
      setTypedOrder("");
    }
  }, [open]);

  const ref = (orderRef ?? typedOrder).trim();

  const submit = async () => {
    if (!kind || !ref) return;
    setBusy(true);
    try {
      const { ticket, existed } = await createTicket(api, {
        orderRef: ref,
        kind,
        note: note.trim() || undefined,
        source,
        conversationId,
      });
      toast.success(t(existed ? "orderTickets.added" : "orderTickets.created"), {
        action: {
          label: t("orderTickets.openTicket"),
          onClick: () => navigate(ticketPath(ticket.id, recordCompanyId)),
        },
      });
      void qc.invalidateQueries({ queryKey: [TICKETS_KEY] });
      onCreated?.(ticket.id);
      onClose();
    } catch (error) {
      toast.error(ticketErrorMessage(error, t("orderTickets.failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={DIALOG} closeLabel={t("orderTickets.cancel")}>
        <DialogHeader>
          <DialogTitle>
            {t("orderTickets.newTicket")}
            {orderRef ? (
              <>
                {" "}
                <bdi dir="ltr" className={MONO}>
                  #{orderLabel ?? orderRef}
                </bdi>
              </>
            ) : null}
          </DialogTitle>
        </DialogHeader>

        {orderRef ? null : (
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t("orderTickets.orderNumber")}
            <input
              dir="ltr"
              inputMode="numeric"
              value={typedOrder}
              onChange={(e) => setTypedOrder(e.target.value)}
              className={`${FIELD} ${MONO}`}
            />
          </label>
        )}

        <div role="radiogroup" aria-label={t("orderTickets.problem")} className="grid grid-cols-2 gap-2">
          {TICKET_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-9 ${
                kind === k
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/70 bg-card text-foreground hover:bg-muted"
              }`}
            >
              {t(`orderTickets.kinds.${k}`)}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("orderTickets.details")}
          aria-label={t("orderTickets.details")}
          className={AREA}
        />

        <DialogFooter className="flex-row gap-2">
          <button type="button" className={BTN} onClick={onClose}>
            {t("orderTickets.cancel")}
          </button>
          <button type="button" className={BTN_PRIMARY} disabled={busy || !kind || !ref} onClick={() => void submit()}>
            {t("orderTickets.create")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default NewTicketDialog;
