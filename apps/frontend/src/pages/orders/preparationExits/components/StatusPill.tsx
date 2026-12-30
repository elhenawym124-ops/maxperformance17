import React from "react";
import type { TFunction } from "i18next";
import type { StatusDisplayInfo } from "../../../../utils/statusRegistry";
import type { PreparationExitRow } from "../preparationExitsApi";

interface StatusPillProps {
  info: StatusDisplayInfo;
  compact?: boolean;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  info,
  compact = false,
}) => (
  <span
    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium ${
      compact
        ? "rounded px-1.5 py-0.5 text-[11px]"
        : "rounded-md px-2 py-0.5 text-xs"
    } ${info.colorClass}`}
  >
    <span
      className={`size-1.5 rounded-full ${info.dotClass}`}
      aria-hidden="true"
    />
    {info.label}
  </span>
);

interface RowFlagsBadgesProps {
  row: PreparationExitRow;
  t: TFunction;
}

export const RowFlagsBadges: React.FC<RowFlagsBadgesProps> = ({ row, t }) => {
  const showCancelledShipped = row.flag === "cancelled_shipped";
  const showShippedEarly = row.early && row.group === "shipped";
  if (!showCancelledShipped && !showShippedEarly) return null;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {showCancelledShipped && (
        <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-destructive/10 text-destructive">
          {t("preparationExits.badges.shippedAnyway")}
        </span>
      )}
      {showShippedEarly && (
        <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-warning/10 text-warning">
          {t("preparationExits.badges.shippedEarly")}
        </span>
      )}
    </div>
  );
};
