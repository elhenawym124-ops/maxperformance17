import React from "react";
import { Building2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/utils";
import type { WorkCompanies } from "../../hooks/useWorkCompanies";

/** Every company together, or one. Nothing to choose for someone who works in one. */
export const CompanyScopeSelect: React.FC<{ work: Pick<WorkCompanies, "mine" | "scope" | "setScope">; className?: string }> = ({ work, className }) => {
  const { t } = useTranslation();
  if (!work.mine.length) return null;
  return (
    <label className={cn("flex min-w-0 items-center gap-2 text-sm", className)}>
      <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <select
        aria-label={t("unifiedInbox.company")}
        value={work.scope}
        onChange={(event) => work.setScope(event.target.value)}
        className="min-h-11 w-full min-w-0 truncate rounded-lg border border-border/70 bg-card px-2.5 font-medium text-foreground sm:min-h-9"
      >
        <option value="">{t("unifiedInbox.allCompanies")}</option>
        {work.mine.map(({ id, name }) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </select>
    </label>
  );
};

/** The company a row belongs to. */
export const CompanyTag: React.FC<{ name?: string | null; className?: string }> = ({ name, className }) =>
  name ? (
    <span title={name} className={cn("inline-block max-w-32 truncate rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-primary", className)}>
      {name}
    </span>
  ) : null;
