import React, { useEffect, useState } from "react";
import { Package, RefreshCw } from "lucide-react";
import type {
  ReturnRequest,
  ReviewDisplayConfig,
} from "../../../services/returnService";
import { ReturnRequestsTableRow } from "./ReturnRequestsTableRow";
import { ReturnRequestsPagination } from "./ReturnRequestsPagination";
import { ReturnRequestsMobileList } from "./ReturnRequestsMobileList";

export type ReturnDetailsTabKey = "details" | "contact" | "activity" | "whatsapp";

const SM_DOWN = "(max-width: 639px)";

/** True below Tailwind's `sm` breakpoint; renders one view instead of both. */
const useIsBelowSm = () => {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(SM_DOWN).matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.(SM_DOWN);
    if (!mq) return;
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return matches;
};

export interface ReturnRequestsTableProps {
  requests: ReturnRequest[];
  loading: boolean;
  displayConfig: ReviewDisplayConfig | null;
  responsiblePartyLabel: (role?: string | null) => string;
  copyTracking: (value: string) => Promise<void>;
  onSelectRequest: (request: ReturnRequest, tab?: ReturnDetailsTabKey) => void;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
  total: number;
  t: (key: string) => string;
}

export const ReturnRequestsTable: React.FC<ReturnRequestsTableProps> = ({
  requests,
  loading,
  displayConfig,
  responsiblePartyLabel,
  copyTracking,
  onSelectRequest,
  page,
  setPage,
  totalPages,
  total,
  t,
}) => {
  const isMobile = useIsBelowSm();
  const loadingState = (
    <div className="text-center py-12 text-muted-foreground space-y-2">
      <RefreshCw className="size-5 animate-spin mx-auto text-primary" />
      <p>{t("returns.k_144")}</p>
    </div>
  );
  const emptyState = (
    <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
      <Package size={32} className="opacity-40" />
      <span className="text-xs">{t("returns.k_145")}</span>
    </div>
  );

  return (
    <>
      {isMobile ? (
        loading ? (
          loadingState
        ) : requests.length === 0 ? (
          emptyState
        ) : (
          <ReturnRequestsMobileList
            requests={requests}
            displayConfig={displayConfig}
            responsiblePartyLabel={responsiblePartyLabel}
            onSelectRequest={onSelectRequest}
            t={t}
          />
        )
      ) : (
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border/60 text-right">
          <thead className="bg-muted/30 text-xs font-semibold text-muted-foreground">
            <tr>
              {displayConfig?.showOrderColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_143")}</th>
              )}
              {displayConfig?.showCustomerColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_49")}</th>
              )}
              {displayConfig?.showReasonColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_57")}</th>
              )}
              {displayConfig?.showResponsiblePartyColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_59")}</th>
              )}
              {displayConfig?.showTrackingColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_221")}</th>
              )}
              {displayConfig?.showFinancialColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_227")}</th>
              )}
              {displayConfig?.showWhatsappColumn !== false && (
                <th className="px-4 py-2.5">إشعارات الواتساب</th>
              )}
              {displayConfig?.showDateColumn !== false && (
                <th className="px-4 py-2.5">{t("returns.k_65")}</th>
              )}
              {displayConfig?.showActionsColumn !== false && (
                <th className="px-4 py-2.5 text-center">{t("returns.k_67")}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={99}>{loadingState}</td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={99}>{emptyState}</td>
              </tr>
            ) : (
              requests.map((request) => (
                <ReturnRequestsTableRow
                  key={request.id}
                  request={request}
                  displayConfig={displayConfig}
                  responsiblePartyLabel={responsiblePartyLabel}
                  copyTracking={copyTracking}
                  onSelectRequest={onSelectRequest}
                  t={t}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Unified Pagination Bar */}
      <ReturnRequestsPagination
        page={page}
        setPage={setPage}
        totalPages={totalPages}
        total={total}
        t={t}
      />
    </>
  );
};

export default ReturnRequestsTable;
