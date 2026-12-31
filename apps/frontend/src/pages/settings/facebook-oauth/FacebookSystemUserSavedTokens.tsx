import React from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2 } from "lucide-react";

export interface SystemUserTokenRow {
  id: string;
  scope: string;
  mode: "PRIMARY" | "FALLBACK";
  tokenLast4: string | null;
  businessId: string | null;
  appId?: string | null;
  label: string | null;
  scopes: string[] | null;
  updatedAt: string;
}

export interface SystemUserStatus {
  tenant: SystemUserTokenRow | null;
  central: SystemUserTokenRow | null;
  effective: { source: "TENANT" | "CENTRAL"; mode: "PRIMARY" | "FALLBACK" } | null;
}

export interface SystemUserPage {
  id: string;
  name: string;
  category: string | null;
}

export interface SystemUserTestResult {
  identity?: { id?: string; name?: string } | null;
  permissions?: string[] | null;
}

interface SavedRowEntry {
  key: "TENANT" | "CENTRAL";
  row: SystemUserTokenRow;
  isEffective: boolean;
}

const formatUpdatedAt = (iso?: string | null, locale = "ar-EG"): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
};

export const FacebookSystemUserSavedList: React.FC<{ savedRows: SavedRowEntry[] }> = ({ savedRows }) => {
  const { t, i18n } = useTranslation();
  if (savedRows.length === 0) return null;
  const dateLocale = i18n?.language?.startsWith("en") ? "en-US" : "ar-EG";

  return (
    <div className="divide-y divide-border/70 border-b border-border/70 pb-3" data-testid="saved-system-user-tokens">
      {savedRows.map(({ key, row, isEffective }) => {
        const updatedText = formatUpdatedAt(row.updatedAt, dateLocale);
        return (
          <div key={row.id || key} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                <span dir="ltr" className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  ••••{row.tokenLast4 || "****"}
                </span>
                {row.label && <span className="truncate text-xs font-medium text-foreground">{row.label}</span>}
                <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                  {key === "TENANT"
                    ? t("facebookSystemUser.scopeTenant", "هذه الشركة")
                    : t("facebookSystemUser.scopeCentral", "مركزي - كل الشركات")}
                  {" · "}
                  {row.mode === "PRIMARY"
                    ? t("facebookSystemUser.modePrimary", "أساسي")
                    : t("facebookSystemUser.modeFallback", "احتياطي")}
                </span>
                {savedRows.length > 1 && isEffective && (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                    {t("facebookSystemUser.effectiveBadge", "المُستخدم حاليًا")}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                {row.appId && (
                  <span dir="ltr" className="font-mono tabular-nums">
                    App {row.appId}
                  </span>
                )}
                {updatedText && <span className="tabular-nums">{updatedText}</span>}
              </div>
            </div>
            {row.scopes && row.scopes.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {row.scopes.map((perm) => (
                  <span key={perm} dir="ltr" className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {perm}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const FacebookSystemUserDiagnostics: React.FC<{
  testResult: SystemUserTestResult | null;
  pagesResult: SystemUserPage[] | null;
}> = ({ testResult, pagesResult }) => {
  const { t } = useTranslation();

  return (
    <>
      {testResult && (
        <div className="border-t border-border/70 pt-2.5">
          <p className="text-xs font-semibold text-foreground">
            {testResult.identity?.name || testResult.identity?.id || "…"}
            {testResult.identity?.id && (
              <span className="ms-2 font-mono text-[10px] tabular-nums text-muted-foreground">{testResult.identity.id}</span>
            )}
          </p>
          {testResult.permissions && testResult.permissions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {testResult.permissions.map((p) => (
                <span key={p} dir="ltr" className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {p}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {pagesResult && (
        <div className="border-t border-border/70 pt-2.5">
          <p className="text-xs font-semibold text-foreground">
            {t("facebookSystemUser.assignedPages", { defaultValue: "صفحات مخصصة للسيستم يوزر", count: pagesResult.length })}{" "}
            <span className="font-mono tabular-nums text-muted-foreground">({pagesResult.length})</span>
          </p>
          {pagesResult.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {pagesResult.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate text-foreground">{p.name}</span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">{p.id}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
};
