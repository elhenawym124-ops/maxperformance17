import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import PreparationRequestChanges from "../requests/PreparationRequestChanges";
import { formatTime } from "./helpers";
import { useBatchOrders } from "./usePreparationBatches";
import type { BatchState } from "./types";

interface Props {
  batchId: string;
  state: BatchState;
}

export const BatchOrdersList: React.FC<Props> = ({ batchId, state }) => {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useBatchOrders(batchId, true);
  const orders = (data ?? []).filter((o) => o.state === state);

  if (isLoading) return <div className="py-2 text-xs text-muted-foreground">...</div>;
  if (isError) {
    return <div className="py-2 text-xs text-destructive">{t("preparation.batches.loadError")}</div>;
  }

  return (
    <ul className="divide-y divide-border/70 border-t border-border/70">
      {orders.map((order) => (
        <li key={order.orderId} className="space-y-1.5 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              to={`/orders/${order.orderNumber}`}
              className="font-mono font-semibold tabular-nums text-foreground hover:text-primary"
            >
              <bdi dir="ltr">{order.orderNumber}</bdi>
            </Link>
            {order.customerName ? (
              <span className="min-w-0 text-foreground">{order.customerName}</span>
            ) : null}
            {state === "OUT" ? (
              <span className="text-xs text-muted-foreground">
                {order.handedAt
                  ? t("preparation.batches.scannedAt", { time: formatTime(order.handedAt) })
                  : t("preparation.batches.outUnscanned")}
              </span>
            ) : null}
          </div>
          {state === "CANCELLED" && order.pieces?.length ? (
            <PreparationRequestChanges changes={order.pieces} />
          ) : null}
        </li>
      ))}
    </ul>
  );
};

export default BatchOrdersList;
