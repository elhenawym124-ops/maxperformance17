import React from "react";
import { useTranslation } from "react-i18next";
import type { PrepRequestChange } from "./types";

interface Props {
  changes: PrepRequestChange[];
  showReprint?: boolean;
}

const OP_KEYS = {
  return: "preparation.requests.opReturn",
  remove: "preparation.requests.opRemove",
  add: "preparation.requests.opAdd",
} as const;

export const PreparationRequestChanges: React.FC<Props> = ({ changes, showReprint }) => {
  const { t } = useTranslation();

  return (
    <ul className="space-y-1.5 text-sm text-foreground">
      {changes.map((change, index) => {
        if (change.op === "paper") {
          const text =
            change.text ??
            t("preparation.requests.paperFromTo", {
              label: change.label ?? "",
              from: change.from ?? "",
              to: change.to ?? "",
            });
          return <li key={index}>{text}</li>;
        }
        const detail = [change.color, change.size].filter(Boolean).join(" · ");
        return (
          <li key={index} className="flex items-center gap-2">
            {change.image ? (
              <img
                src={change.image}
                alt=""
                className="h-8 w-8 shrink-0 rounded-md border border-border/70 object-cover"
              />
            ) : null}
            <span className="min-w-0">
              <span className="font-semibold">{t(OP_KEYS[change.op])}</span> {change.name}
              {detail ? <span className="text-muted-foreground"> · {detail}</span> : null}{" "}
              <span className="font-mono tabular-nums">× {change.quantity}</span>
            </span>
          </li>
        );
      })}
      {showReprint ? <li className="font-semibold">{t("preparation.requests.reprint")}</li> : null}
    </ul>
  );
};

export default PreparationRequestChanges;
