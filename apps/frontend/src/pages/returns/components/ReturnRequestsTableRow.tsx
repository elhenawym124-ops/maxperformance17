import React from "react";
import { Eye, Copy, Bot } from "lucide-react";
import type {
  ReturnRequest,
  ReviewDisplayConfig,
} from "../../../services/returnService";
import type { ReturnDetailsTabKey } from "./ReturnRequestsTable";
import {
  ReturnWhatsappStatusBadge,
  formatWhatsappTimestamp,
  getWhatsappEventLabel,
  getWhatsappLogTimestamp,
} from "./returnWhatsappUtils";
import { formatReturnDate } from "./returnDateFormat";
import { ReturnAmount } from "./ReturnAmount";

export interface ReturnRequestsTableRowProps {
  request: ReturnRequest;
  displayConfig: ReviewDisplayConfig | null;
  responsiblePartyLabel: (role?: string | null) => string;
  copyTracking: (value: string) => Promise<void>;
  onSelectRequest: (request: ReturnRequest, tab?: ReturnDetailsTabKey) => void;
  t: (key: string) => string;
}

export const partyBadgeClass = (party?: string | null) =>
  party === "CUSTOMER"
    ? "bg-destructive/10 text-destructive border-destructive/20"
    : party === "STORE"
      ? "bg-success/10 text-success border-success/20"
      : "bg-muted text-muted-foreground border-border/60";

/** Stops a cell control from also triggering the row click. */
const stop =
  (fn: () => void) =>
  (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

export const getRatingBadge = (
  rating: string | undefined,
  t: (key: string) => string
) => {
  if (!rating) return null;
  switch (rating) {
    case "EXCELLENT":
      return (
        <span className="me-2 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
          {t("returns.k_136")}
        </span>
      );
    case "GOOD":
      return (
        <span className="me-2 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
          {t("returns.k_137")}
        </span>
      );
    case "AVERAGE":
      return (
        <span className="me-2 text-xs bg-muted text-foreground px-2 py-0.5 rounded-full">
          {t("returns.k_138")}
        </span>
      );
    // Customers use POOR (CustomersCustomerRating); BAD is the older CustomerRating name.
    case "POOR":
    case "BAD":
      return (
        <span className="me-2 text-xs bg-destructive/10 text-destructive px-2 py-0.5 rounded-full">
          {t("returns.k_139")}
        </span>
      );
    default:
      return null;
  }
};

export const ReturnRequestsTableRow: React.FC<ReturnRequestsTableRowProps> = ({
  request,
  displayConfig,
  responsiblePartyLabel,
  copyTracking,
  onSelectRequest,
  t,
}) => {
  const tracking = request.trackingNumber || request.order?.turboTrackingNumber;
  const currency = request.order?.currency || t("returns.k_22");
  const successScore = Number(request.customer?.successScore ?? 0);
  // 0 with an UNKNOWN rating means "no delivery history", not a 0% rate.
  const rating = request.customer?.customerRating;
  const showSuccessScore =
    displayConfig?.showCustomerSuccessScore !== false &&
    ((Boolean(rating) && rating !== "UNKNOWN") || successScore > 0);
  const openRow = () => {
    // Keep text selection (e.g. copying a phone number) from opening the modal.
    if (window.getSelection?.()?.toString()) return;
    onSelectRequest(request);
  };

  return (
    <tr
      onClick={openRow}
      className="cursor-pointer hover:bg-muted/40 transition-colors"
    >
      {displayConfig?.showOrderColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap">
          <div className="font-mono text-xs font-semibold text-foreground">
            {request.order?.orderNumber || t("returns.k_21")}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {request.refundAmount ? (
              <ReturnAmount value={request.refundAmount} currency={currency} />
            ) : (
              "…"
            )}
          </div>
        </td>
      )}

      {displayConfig?.showCustomerColumn !== false && (
        <td className="px-4 py-3">
          <div className="font-medium text-foreground flex items-center gap-1.5">
            <span>
              {request.customer?.firstName} {request.customer?.lastName}
            </span>
            {displayConfig?.showCustomerRating !== false &&
              getRatingBadge(request.customer?.customerRating, t)}
          </div>
          {displayConfig?.showCustomerPhone !== false && (
            <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {request.customer?.phone}
            </div>
          )}
          {showSuccessScore && (
            <div className="text-[10px] text-muted-foreground">
              {t("returns.k_list_success_rate")}:{" "}
              <span dir="ltr" className="font-mono tabular-nums">
                {successScore.toFixed(1)}%
              </span>
            </div>
          )}
        </td>
      )}

      {displayConfig?.showReasonColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap">
          {request.reason ? (
            <>
              <div className="text-foreground">{request.reason.reason}</div>
              <div className="text-[11px] text-muted-foreground">
                {request.reason.category?.name}
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}

      {displayConfig?.showResponsiblePartyColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap">
          {request.responsibleParty ? (
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${partyBadgeClass(
                request.responsibleParty,
              )}`}
            >
              {responsiblePartyLabel(request.responsibleParty)}
            </span>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}

      {displayConfig?.showTrackingColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap">
          {tracking ? (
            <div className="flex items-center gap-1.5" dir="ltr">
              <span
                className="font-mono tabular-nums text-xs text-muted-foreground"
                title={t("returns.k_223")}
              >
                {tracking}
              </span>
              <button
                type="button"
                onClick={stop(() => void copyTracking(tracking))}
                className="text-muted-foreground hover:text-foreground transition-colors p-0.5 active:scale-[0.97]"
                title={t("returns.k_224")}
                aria-label={t("returns.k_224")}
              >
                <Copy size={12} />
              </button>
            </div>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}

      {displayConfig?.showFinancialColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap">
          {request.returnType && (
            <div className="mb-1 flex items-center gap-1">
              <span className="text-[10px] px-1.5 py-0.5 rounded border border-border/60 bg-muted/40 text-foreground">
                {request.returnType.name}
              </span>
              {request.shippingCompany?.name && (
                <span className="text-[10px] text-muted-foreground">
                  {request.shippingCompany.name}
                </span>
              )}
            </div>
          )}
          {(request.shippingReturnCost !== undefined &&
            request.shippingReturnCost !== null) ||
          (request.settlementAmount !== undefined &&
            request.settlementAmount !== null) ? (
            <div className="text-[11px] space-y-0.5">
              {request.shippingReturnCost !== undefined &&
                request.shippingReturnCost !== null && (
                  <div className="text-destructive">
                    {t("returns.k_228")}:{" "}
                    <ReturnAmount value={request.shippingReturnCost} currency={currency} />
                  </div>
                )}
              {request.settlementAmount !== undefined &&
                request.settlementAmount !== null && (
                  <div
                    className={
                      request.settlementAmount >= 0
                        ? "text-success font-bold"
                        : "text-destructive font-bold"
                    }
                  >
                    {t("returns.k_229")}:{" "}
                    <ReturnAmount value={request.settlementAmount} currency={currency} />
                  </div>
                )}
            </div>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}

      {displayConfig?.showWhatsappColumn !== false && (() => {
        const summary = request.whatsappSummary;
        const status = summary?.status || "NOT_SENT";
        const primaryLog = summary?.latestReturnLog || summary?.latestLog || null;
        const timestamp = getWhatsappLogTimestamp(primaryLog);
        const totalCount = summary?.totalCount ?? 0;

        return (
          <td className="px-4 py-3 whitespace-nowrap">
            <button
              type="button"
              onClick={stop(() => onSelectRequest(request, "whatsapp"))}
              className="text-start group rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              title={
                primaryLog?.failureReason ||
                t("returns.k_list_whatsapp_open_log")
              }
            >
              <div className="flex items-center gap-1.5">
                <ReturnWhatsappStatusBadge
                  status={status}
                  title={primaryLog?.failureReason || undefined}
                />
                {totalCount > 1 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60">
                    +{totalCount - 1}
                  </span>
                )}
              </div>
              {primaryLog && (
                <div className="mt-1 text-[10px] text-muted-foreground group-hover:text-foreground transition-colors">
                  <span>{getWhatsappEventLabel(primaryLog)}</span>
                  {timestamp && (
                    <span className="tabular-nums ms-1">
                      • {formatWhatsappTimestamp(timestamp)}
                    </span>
                  )}
                </div>
              )}
            </button>
          </td>
        );
      })()}

      {displayConfig?.showDateColumn !== false && (
        <td
          className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground"
          title={t("returns.k_222")}
        >
          <div className="font-mono tabular-nums">{formatReturnDate(request.createdAt)}</div>
          {request.reviewedByName && (
            <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium text-foreground">
              {request.reviewedByIsAi && (
                <Bot size={11} className="text-primary shrink-0" />
              )}
              <span>{request.reviewedByName}</span>
            </div>
          )}
        </td>
      )}

      {displayConfig?.showActionsColumn !== false && (
        <td className="px-4 py-3 whitespace-nowrap text-center">
          <button
            type="button"
            onClick={stop(() => onSelectRequest(request))}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-border/70 bg-background hover:bg-muted text-foreground transition active:scale-[0.97]"
            title={t("returns.k_24")}
          >
            <Eye size={13} className="text-muted-foreground" />
            <span>{t("returns.k_list_view")}</span>
          </button>
        </td>
      )}
    </tr>
  );
};
