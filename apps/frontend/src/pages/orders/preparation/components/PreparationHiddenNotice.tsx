import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EyeOff, Route } from "lucide-react";

export interface PreparationHiddenNoticeProps {
  hiddenCount: number;
  search: string;
  showExitsLink: boolean;
  onShowAll: () => void;
}

/** Filters stay saved on the device, so orders can be hidden without anyone having filtered today. */
const PreparationHiddenNotice = ({
  hiddenCount,
  search,
  showExitsLink,
  onShowAll,
}: PreparationHiddenNoticeProps) => {
  const { t } = useTranslation();
  if (hiddenCount === 0 && !showExitsLink) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs">
      {hiddenCount > 0 ? (
        <div className="flex items-center gap-2" role="status">
          <EyeOff className="h-3.5 w-3.5 shrink-0 text-warning" />
          <span className="text-foreground">{t("preparationExits.hidden", { count: hiddenCount })}</span>
          <button
            type="button"
            onClick={onShowAll}
            className="min-h-10 px-1 font-semibold text-primary underline-offset-4 hover:underline active:scale-[0.97] sm:min-h-0"
          >
            {t("preparationExits.showAll")}
          </button>
        </div>
      ) : null}
      {showExitsLink ? (
        <Link
          to={search ? `/orders/preparation/exits?q=${encodeURIComponent(search)}` : "/orders/preparation/exits"}
          className="ms-auto inline-flex min-h-10 items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline active:scale-[0.97] sm:min-h-0"
        >
          <Route className="h-3.5 w-3.5 shrink-0" />
          {search ? t("preparationExits.searchEverywhere", { search }) : t("preparationExits.title")}
        </Link>
      ) : null}
    </div>
  );
};

export default PreparationHiddenNotice;
