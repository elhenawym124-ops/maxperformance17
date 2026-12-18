import React from "react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";

interface FacebookAdsDashboardNoticesProps {
  dataWarning: string | null;
  isEn: boolean;
  loading: boolean;
  onDismissRequestedNotice: () => void;
  onRetry: () => void;
  showDataWarning: boolean;
  showRequestedAccountNotice: boolean;
}

const FacebookAdsDashboardNotices: React.FC<FacebookAdsDashboardNoticesProps> = ({
  dataWarning,
  isEn,
  loading,
  onDismissRequestedNotice,
  onRetry,
  showDataWarning,
  showRequestedAccountNotice,
}) => {
  return (
    <>
      {showRequestedAccountNotice && (
        <section
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          <p className="min-w-0 flex-1">
            {isEn
              ? "The ad account in the link is not available for this company. Showing another account instead."
              : "الحساب الإعلاني المذكور في الرابط غير متاح لهذه الشركة؛ يتم عرض حساب آخر بدلاً منه."}
          </p>
          <button
            type="button"
            onClick={onDismissRequestedNotice}
            aria-label={isEn ? "Dismiss" : "إخفاء"}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-warning/20 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {showDataWarning && (
        <section
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          <p className="min-w-0 flex-1">{dataWarning}</p>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-card px-2 text-[11px] font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {isEn ? "Retry" : "إعادة المحاولة"}
          </button>
        </section>
      )}
    </>
  );
};

export default FacebookAdsDashboardNotices;
