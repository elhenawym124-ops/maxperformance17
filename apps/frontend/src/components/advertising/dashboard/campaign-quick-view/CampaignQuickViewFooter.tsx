import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Loader2, Check } from "lucide-react";

export interface CampaignQuickViewFooterProps {
  isEn: boolean;
  fullDetailsUrl: string;
  saving: boolean;
  hasChanges?: boolean;
  onClose: () => void;
  onSaveChanges: () => void;
}

export const CampaignQuickViewFooter: React.FC<CampaignQuickViewFooterProps> = ({
  isEn,
  fullDetailsUrl,
  saving,
  hasChanges = true,
  onClose,
  onSaveChanges,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted px-4 py-3 sm:px-6 dark:border-border dark:bg-muted">
      <Link
        to={fullDetailsUrl}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primary dark:text-primary"
      >
        <span>
          {isEn ? "Open Full Campaign Studio Page" : "الانتقال لصفحة استوديو الحملة الكاملة"}
        </span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted dark:border-border dark:bg-muted dark:text-muted-foreground"
        >
          {isEn ? "Close" : "إغلاق"}
        </button>

        <button
          type="button"
          onClick={onSaveChanges}
          disabled={saving || !hasChanges}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground shadow-2xs hover:opacity-90 active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{isEn ? "Saving..." : "جاري الحفظ..."}</span>
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>{isEn ? "Save Changes" : "حفظ التعديلات"}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
