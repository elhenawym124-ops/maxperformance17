import React from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  AlertTriangle,
  X,
  MessageSquare,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { SkippedPage, AffectedCompany, FacebookPage } from "./types";

interface FacebookOAuthAlertsProps {
  success: string | null;
  error: string | null;
  lostPages: FacebookPage[];
  loading: boolean;
  skippedPages: SkippedPage[];
  noPageGrants: boolean;
  affectedCompanies: AffectedCompany[];
  reconsenting: boolean;
  forceDisconnecting: string | null;
  userRole?: string;
  onDismissSuccess: () => void;
  onDismissError: () => void;
  onReconnectLost: () => void;
  onResolveSkipped: () => void;
  onForceDisconnectPage: (pageId: string) => void;
  onFullReconsent: () => void;
}

export const FacebookOAuthAlerts: React.FC<FacebookOAuthAlertsProps> = ({
  success,
  error,
  lostPages,
  loading,
  skippedPages,
  noPageGrants,
  affectedCompanies,
  reconsenting,
  forceDisconnecting,
  userRole,
  onDismissSuccess,
  onDismissError,
  onReconnectLost,
  onResolveSkipped,
  onForceDisconnectPage,
  onFullReconsent,
}) => {
  const { t } = useTranslation();

  const canForceClaim =
    userRole === "SUPER_ADMIN" ||
    userRole === "OWNER" ||
    userRole === "MANAGER" ||
    userRole === "COMPANY_ADMIN" ||
    userRole === "ADMIN";

  return (
    <div className="space-y-3">
      {/* Success Notification */}
      {success && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-success/20 bg-success/10 p-3 text-success dark:text-success">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success dark:text-success" />
            <p className="text-xs sm:text-sm font-medium whitespace-pre-line">{success}</p>
          </div>
          <button
            onClick={onDismissSuccess}
            className="rounded p-1 text-success hover:bg-success/20 dark:text-success"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error Notification */}
      {error && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-destructive">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <p className="text-xs sm:text-sm font-medium whitespace-pre-line">{error}</p>
          </div>
          <button
            onClick={onDismissError}
            className="rounded p-1 text-destructive hover:bg-destructive/20"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Access Lost Pages Alert */}
      {lostPages.length > 0 && !noPageGrants && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-destructive mt-0.5" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <h4 className="text-sm font-semibold text-destructive">
                {lostPages.length === 1
                  ? `فيسبوك أوقف الوصول إلى صفحة «${lostPages[0]?.pageName}»`
                  : `فيسبوك أوقف الوصول إلى ${lostPages.length} من صفحاتك`}
              </h4>
              {lostPages.length > 1 && (
                <p className="text-xs text-destructive leading-relaxed">
                  {lostPages
                    .slice(0, 5)
                    .map((page) => page.pageName)
                    .join("، ")}
                  {lostPages.length > 5 ? ` و${lostPages.length - 5} أخرى` : ""}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={onReconnectLost}
                  disabled={loading}
                  className="h-8 gap-1.5 text-xs font-medium"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  إعادة الربط
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Skipped Pages Warning */}
      {skippedPages.length > 0 && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-5 w-5 shrink-0 text-warning dark:text-warning mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-warning dark:text-warning">
                  {t("facebookOAuth.skippedPagesTitle", { count: skippedPages.length })}
                </h4>
                <p className="mt-0.5 text-xs text-warning/90 dark:text-warning">
                  {t("facebookOAuth.skippedPagesDesc")}
                </p>
              </div>
            </div>
            <button
              onClick={onResolveSkipped}
              className="rounded p-1 text-warning hover:bg-warning/20 dark:text-warning"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {skippedPages.map((page) => (
              <div
                key={page.pageId}
                className="flex items-center justify-between gap-3 rounded-md border border-warning/20 bg-background/80 p-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-warning/15 text-warning dark:text-warning">
                    <MessageSquare className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {page.pageName}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      ID: {page.pageId}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-medium text-warning dark:text-warning">
                    {t("facebookOAuth.skippedPageBoundToOther")}
                  </span>
                  {canForceClaim && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onForceDisconnectPage(page.pageId)}
                      disabled={forceDisconnecting === page.pageId}
                      className="h-7 text-xs font-medium"
                    >
                      {forceDisconnecting === page.pageId
                        ? t("facebookOAuth.forceDisconnecting")
                        : t("facebookOAuth.claimPageToCompany", "ضم الصفحة")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-warning/20 pt-2.5">
            <p className="text-[11px] text-warning/80 dark:text-warning/80">
              {t("facebookOAuth.skippedPagesNote")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={onResolveSkipped}
              className="h-7 text-xs font-medium text-warning dark:text-warning"
            >
              {t("facebookOAuth.skippedPagesAcknowledge")}
            </Button>
          </div>
        </div>
      )}

      {/* Zero Page Grants Guided Alert */}
      {noPageGrants && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-warning dark:text-warning mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <h4 className="text-sm font-semibold text-warning dark:text-warning">
                {t("facebookOAuth.noPageGrantsTitle")}
              </h4>
              <p className="text-xs text-warning dark:text-warning leading-relaxed">
                {t("facebookOAuth.noPageGrantsMessage")}
              </p>

              {affectedCompanies.length > 0 && (
                <p className="text-[11px] text-warning dark:text-warning font-medium">
                  {t("facebookOAuth.reconsentWarningCompanies", {
                    companies: affectedCompanies
                      .map((c) => c.companyName)
                      .join("، "),
                  })}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <Button
                  size="sm"
                  onClick={onFullReconsent}
                  disabled={reconsenting}
                  className="h-8 gap-1.5 bg-primary text-xs font-medium text-white hover:bg-primary"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {reconsenting
                    ? t("facebookOAuth.reconsentProcessing")
                    : t("facebookOAuth.reconsentButton")}
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  {t("facebookOAuth.reconsentManualHint")}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
