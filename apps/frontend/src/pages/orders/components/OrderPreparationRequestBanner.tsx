import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import PreparationRequestChanges from "../preparation/requests/PreparationRequestChanges";
import { timeAgo } from "../preparation/requests/helpers";
import { prepRequestErrorMessage, withdrawPrepRequest } from "../preparation/requests/api";
import type { PrepRequest } from "../preparation/requests/types";

interface Props {
  pending?: PrepRequest;
  rejected?: PrepRequest;
  /** Refetch the order and this banner after an action. */
  onChanged: () => void | Promise<void>;
}

export const OrderPreparationRequestBanner: React.FC<Props> = ({ pending, rejected, onChanged }) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  if (!pending && !rejected) return null;

  const withdraw = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await withdrawPrepRequest(pending.id);
    } catch (error) {
      toast.error(prepRequestErrorMessage(error, t("preparation.requests.genericError")));
    } finally {
      setBusy(false);
      await onChanged();
    }
  };

  if (pending) {
    return (
      <div className="mb-3 space-y-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5">
        <p className="text-sm font-semibold text-foreground">
          {t(
            pending.type === "CANCEL"
              ? "preparation.requests.bannerCancel"
              : "preparation.requests.bannerEdit",
          )}
        </p>
        <PreparationRequestChanges changes={pending.changes} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {t("preparation.requests.bannerRequestedBy", {
              name: pending.requestedByName ?? "",
              time: timeAgo(pending.createdAt, t),
            })}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void withdraw()}
            className="inline-flex min-h-9 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-medium text-foreground transition active:scale-[0.97] disabled:opacity-50"
          >
            {t("preparation.requests.withdraw")}
          </button>
        </div>
      </div>
    );
  }

  if (!rejected) return null;
  return (
    <div className="mb-3 space-y-0.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
      <p className="text-sm font-semibold text-foreground">
        {t(
          rejected.type === "CANCEL"
            ? "preparation.requests.rejectedCancel"
            : "preparation.requests.rejectedEdit",
          { reason: rejected.rejectReason ?? "" },
        )}
      </p>
      {rejected.rejectNote ? (
        <p className="text-xs text-muted-foreground">{rejected.rejectNote}</p>
      ) : null}
    </div>
  );
};

export default OrderPreparationRequestBanner;
