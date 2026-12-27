import React, { type Dispatch, type SetStateAction } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface LogsPaginationProps {
  isEn: boolean;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  limit: number;
  setLimit: Dispatch<SetStateAction<number>>;
  totalPages: number;
  totalCount: number;
}

export const LogsPagination: React.FC<LogsPaginationProps> = ({
  isEn,
  page,
  setPage,
  limit,
  setLimit,
  totalPages,
  totalCount,
}) => {
  return (
    <>
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-card border border-border text-xs">
          <div className="text-muted-foreground">
            {isEn ? (
              <>Showing page <span className="font-bold text-foreground">{page}</span> of <span className="font-bold text-foreground">{totalPages}</span> (Total {totalCount} logs)</>
            ) : (
              <>عرض صفحة <span className="font-bold text-foreground">{page}</span> من أصل <span className="font-bold text-foreground">{totalPages}</span> (إجمالي {totalCount} سجل)</>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 rounded border border-border bg-background text-foreground text-xs"
            >
              <option value="15">{isEn ? "15 per page" : "15 لكل صفحة"}</option>
              <option value="25">{isEn ? "25 per page" : "25 لكل صفحة"}</option>
              <option value="50">{isEn ? "50 per page" : "50 لكل صفحة"}</option>
              <option value="100">{isEn ? "100 per page" : "100 لكل صفحة"}</option>
            </select>

            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-background hover:bg-muted disabled:opacity-40 disabled:pointer-events-none text-foreground transition-colors"
            >
              <ChevronRight className={`w-3.5 h-3.5 ${isEn ? "rotate-180" : ""}`} />
              <span>{isEn ? "Previous" : "السابق"}</span>
            </button>

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-background hover:bg-muted disabled:opacity-40 disabled:pointer-events-none text-foreground transition-colors"
            >
              <span>{isEn ? "Next" : "التالي"}</span>
              <ChevronLeft className={`w-3.5 h-3.5 ${isEn ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
