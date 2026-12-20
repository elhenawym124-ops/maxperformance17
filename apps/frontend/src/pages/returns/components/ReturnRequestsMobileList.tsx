import React from "react";
import { ChevronLeft } from "lucide-react";
import type {
  ReturnRequest,
  ReviewDisplayConfig,
} from "../../../services/returnService";
import type { ReturnDetailsTabKey } from "./ReturnRequestsTable";
import { getRatingBadge } from "./ReturnRequestsTableRow";
import { ReturnWhatsappStatusBadge } from "./returnWhatsappUtils";

export interface ReturnRequestsMobileListProps {
  requests: ReturnRequest[];
  displayConfig: ReviewDisplayConfig | null;
  responsiblePartyLabel: (role?: string | null) => string;
  onSelectRequest: (request: ReturnRequest, tab?: ReturnDetailsTabKey) => void;
  t: (key: string) => string;
}

const partyClass = (party?: string | null) =>
  party === "CUSTOMER"
    ? "bg-destructive/10 text-destructive border-destructive/20"
    : party === "STORE"
      ? "bg-success/10 text-success border-success/20"
      : "bg-muted text-muted-foreground border-border/60";

/** Card list shown below `sm` instead of the 9-column table. */
export const ReturnRequestsMobileList: React.FC<ReturnRequestsMobileListProps> = ({
  requests,
  displayConfig,
  responsiblePartyLabel,
  onSelectRequest,
  t,
}) => {
  const show = (key: keyof ReviewDisplayConfig) => displayConfig?.[key] !== false;

  return (
    <ul className="divide-y divide-border/60">
      {requests.map((request) => {
        const currency = request.order?.currency || t("returns.k_22");
        const settlement = request.settlementAmount;
        return (
          <li key={request.id}>
            <button
              type="button"
              onClick={() => onSelectRequest(request)}
              className="w-full text-start px-3 py-3 flex items-center gap-2 active:bg-muted/40 transition-colors"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {request.order?.orderNumber || t("returns.k_21")}
                  </span>
                  {show("showDateColumn") && (
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {new Date(request.createdAt).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {show("showCustomerColumn") && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="font-medium text-foreground">
                      {request.customer?.firstName} {request.customer?.lastName}
                    </span>
                    {show("showCustomerRating") &&
                      getRatingBadge(request.customer?.customerRating, t)}
                    {show("showCustomerPhone") && request.customer?.phone && (
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground" dir="ltr">
                        {request.customer.phone}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {show("showResponsiblePartyColumn") && request.responsibleParty && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full font-medium border ${partyClass(
                        request.responsibleParty,
                      )}`}
                    >
                      {responsiblePartyLabel(request.responsibleParty)}
                    </span>
                  )}
                  {show("showReasonColumn") && request.reason && (
                    <span className="text-foreground">{request.reason.reason}</span>
                  )}
                </div>

                {(show("showFinancialColumn") || show("showWhatsappColumn")) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {show("showFinancialColumn") && settlement !== undefined && settlement !== null ? (
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          settlement >= 0 ? "text-success" : "text-destructive"
                        }`}
                      >
                        {t("returns.k_229")}: {settlement} {currency}
                      </span>
                    ) : (
                      <span />
                    )}
                    {show("showWhatsappColumn") && (
                      <ReturnWhatsappStatusBadge
                        status={request.whatsappSummary?.status || "NOT_SENT"}
                      />
                    )}
                  </div>
                )}
              </div>
              <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        );
      })}
    </ul>
  );
};
