import React from "react";
import { useTranslation } from "react-i18next";
import type { PrepRequestType } from "./types";

export const RequestTypeTag: React.FC<{ type: PrepRequestType }> = ({ type }) => {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
        type === "CANCEL"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-warning/30 bg-warning/10 text-warning"
      }`}
    >
      {t(type === "CANCEL" ? "preparation.requests.typeCancel" : "preparation.requests.typeEdit")}
    </span>
  );
};

/** Small "held" tag for an order with a waiting request. */
export const PendingRequestTag: React.FC<{ type: PrepRequestType }> = ({ type }) => {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
      {t(type === "CANCEL" ? "preparation.requests.heldCancel" : "preparation.requests.heldEdit")}
    </span>
  );
};
