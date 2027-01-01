import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePreparationRequestsContext } from "./context";
import { rejectionText, timeAgo } from "./helpers";
import { stageLabel } from "./PreparationRequestDialog";
import PreparationRequestChanges from "./PreparationRequestChanges";
import { RequestTypeTag } from "./RequestTags";
import type { PrepRequest } from "./types";

const CARRIER_MANUAL = ["by_hand", "failed", "too_late"];

const Row: React.FC<{ request: PrepRequest }> = ({ request }) => {
  const { t } = useTranslation();
  const { setFocusId, waybillDone, busy } = usePreparationRequestsContext();
  const carrier = request.carrier;
  const needsWaybill =
    request.status === "APPROVED" && carrier && CARRIER_MANUAL.includes(carrier.state);

  const state =
    request.status === "PENDING"
      ? t("preparation.requests.waiting")
      : request.status === "APPROVED"
        ? [t("preparation.requests.done"), request.decidedByName].filter(Boolean).join(" · ")
        : t("preparation.requests.rejectedWith", { reason: rejectionText(request) });

  return (
    <li className="space-y-1.5 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Link
          to={`/orders/${encodeURIComponent(request.order.orderNumber)}`}
          className="font-mono text-sm font-semibold tabular-nums text-foreground hover:text-primary"
        >
          <bdi dir="ltr">#{request.order.orderNumber}</bdi>
        </Link>
        {request.order.customerName ? (
          <span className="text-foreground">{request.order.customerName}</span>
        ) : null}
        <RequestTypeTag type={request.type} />
        <span className="text-muted-foreground">
          {[stageLabel(request.stage, t), request.requestedByName, timeAgo(request.createdAt, t)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      {request.reason ? <p className="text-xs text-foreground">{request.reason}</p> : null}
      <PreparationRequestChanges changes={request.changes} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{state}</span>
        {request.status === "PENDING" ? (
          <button
            type="button"
            onClick={() => setFocusId(request.id)}
            className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition active:scale-[0.97]"
          >
            {t("preparation.requests.reply")}
          </button>
        ) : null}
      </div>
      {needsWaybill && carrier ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          <span>
            {t(
              carrier.action === "cancel"
                ? "preparation.requests.carrierCancel"
                : "preparation.requests.carrierUpdate",
            )}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void waybillDone(request.id)}
            className="inline-flex min-h-9 items-center rounded-lg border border-warning/40 bg-card px-3 font-medium text-foreground transition active:scale-[0.97] disabled:opacity-50"
          >
            {t("preparation.requests.carrierDone")}
          </button>
        </div>
      ) : null}
    </li>
  );
};

export const PreparationRequestsList: React.FC<{ requests: PrepRequest[] }> = ({ requests }) => (
  <ul className="divide-y divide-border/70 rounded-xl border border-border/70 bg-card">
    {requests.map((request) => (
      <Row key={request.id} request={request} />
    ))}
  </ul>
);

export default PreparationRequestsList;
