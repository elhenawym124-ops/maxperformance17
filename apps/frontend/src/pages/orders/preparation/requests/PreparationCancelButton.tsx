import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { XCircle } from "lucide-react";
import { toast } from "sonner";
import OrderModal from "../../../../components/common/OrderModal";
import { useAuth } from "../../../../hooks/useAuthSimple";
import { cancellationService } from "../../../../services/cancellationService";
import type { PreparationOrder } from "../types";
import { cancelFromPreparation, prepRequestErrorMessage } from "./api";
import PreparationRequestChanges from "./PreparationRequestChanges";
import type { PrepRequestChange } from "./types";
import { useInvalidatePrepRequests } from "./usePreparationRequests";

const field =
  "w-full rounded-lg border border-border/70 bg-background px-2 py-2 text-sm text-foreground";

const piecesOf = (order: PreparationOrder): PrepRequestChange[] =>
  order.itemInsights.map((item) => ({
    op: "return",
    name: item.displayName || item.productName || item.name || "",
    color: item.color || null,
    size: item.size || null,
    image: null,
    quantity: item.quantityNumber,
  }));

/** The warehouse cancels by itself: a reason, the pieces to put back, and no approval to wait for. */
export const PreparationCancelButton: React.FC<{ order: PreparationOrder; disabled: boolean }> = ({
  order,
  disabled,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const invalidate = useInvalidatePrepRequests();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);

  const allowed =
    user?.role === "OWNER" ||
    user?.role === "SUPER_ADMIN" ||
    Boolean(user?.permissions?.includes("orders.status.change"));

  const { data: reasons = [] } = useQuery({
    queryKey: ["cancellation-reasons", user?.companyId],
    queryFn: async () => (await cancellationService.getReasons()).data ?? [],
    enabled: open && allowed,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: () =>
      cancelFromPreparation(order.orderNumber, [reason, note.trim()].filter(Boolean).join(" - ")),
    onSuccess: (carrier) => {
      setOpen(false);
      toast.success(String(t("preparation.requests.cancelDone", { order: order.orderNumber })));
      if (carrier?.state === "by_hand" || carrier?.state === "failed") {
        toast.warning(String(t("preparation.requests.carrierCancel")), { duration: 15_000 });
      }
    },
    onError: (error) =>
      toast.error(prepRequestErrorMessage(error, String(t("preparation.requests.genericError")))),
    onSettled: invalidate,
  });

  if (!allowed) return null;

  const start = () => {
    setReason("");
    setNote("");
    setMissing(false);
    setOpen(true);
  };
  const confirm = () => {
    if (!reason && !note.trim()) setMissing(true);
    else mutation.mutate();
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={disabled}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-card px-3 py-1.5 text-xs font-medium text-destructive transition-all active:scale-[0.98] hover:bg-destructive/10 disabled:opacity-50 max-sm:min-h-[40px] max-sm:flex-1"
      >
        <XCircle className="h-3.5 w-3.5" />
        {t("preparation.requests.cancelOrder")}
      </button>
      {open ? (
        <OrderModal
          open
          onOpenChange={(next) => {
            if (!next && !mutation.isPending) setOpen(false);
          }}
          title={String(t("preparation.requests.cancelTitle", { order: order.orderNumber }))}
          icon={XCircle}
          tone="danger"
          size="md"
          busy={mutation.isPending}
          cancelLabel={String(t("preparation.requests.back"))}
          primaryAction={{
            label: String(t("preparation.requests.cancelConfirm")),
            onClick: confirm,
            loading: mutation.isPending,
            variant: "destructive",
          }}
        >
          <div className="space-y-3">
            <PreparationRequestChanges changes={piecesOf(order)} />
            {reasons.length > 0 ? (
              <select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setMissing(false);
                }}
                aria-label={String(t("preparation.requests.cancelReason"))}
                className={field}
              >
                <option value="">{String(t("preparation.requests.cancelReasonPick"))}</option>
                {reasons.map((item) => (
                  <option key={item.id} value={item.reason}>
                    {item.reason}
                  </option>
                ))}
              </select>
            ) : null}
            <textarea
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setMissing(false);
              }}
              rows={2}
              placeholder={String(
                t(
                  reasons.length > 0
                    ? "preparation.requests.rejectNote"
                    : "preparation.requests.cancelReason",
                ),
              )}
              className={field}
            />
            {missing ? (
              <p role="alert" className="text-xs text-destructive">
                {t("preparation.requests.cancelReasonRequired")}
              </p>
            ) : null}
          </div>
        </OrderModal>
      ) : null}
    </>
  );
};

export default PreparationCancelButton;
