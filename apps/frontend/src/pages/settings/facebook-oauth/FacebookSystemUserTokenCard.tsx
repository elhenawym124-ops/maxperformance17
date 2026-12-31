import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyRound, ChevronDown, Loader2, Trash2, FlaskConical, ListChecks } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { envConfig } from "../../../config/environment";
import tokenManager from "../../../utils/tokenManager";
import {
  FacebookSystemUserSavedList,
  FacebookSystemUserDiagnostics,
  type SystemUserTokenRow,
  type SystemUserStatus,
  type SystemUserPage,
  type SystemUserTestResult,
} from "./FacebookSystemUserSavedTokens";

interface FacebookSystemUserTokenCardProps {
  companyId?: string | null;
  userRole?: string;
}

const getAuthHeaders = (companyId?: string | null, extra: Record<string, string> = {}) =>
  tokenManager.createAuthHeaders({ ...(companyId ? { "X-Company-Id": companyId } : {}), ...extra });

const parseStatus = (data: Record<string, any>): SystemUserStatus => ({
  tenant: data?.tenant ?? null,
  central: data?.central ?? null,
  effective: data?.effective ?? null,
});

export const FacebookSystemUserTokenCard: React.FC<FacebookSystemUserTokenCardProps> = ({
  companyId,
  userRole,
}) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<SystemUserStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingPages, setLoadingPages] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"FALLBACK" | "PRIMARY">("FALLBACK");
  const [scope, setScope] = useState<"TENANT" | "CENTRAL">("TENANT");
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [testResult, setTestResult] = useState<SystemUserTestResult | null>(null);
  const [pagesResult, setPagesResult] = useState<SystemUserPage[] | null>(null);

  const isSuperAdmin = userRole === "SUPER_ADMIN";
  const canLoadStatus = Boolean(companyId) || isSuperAdmin;

  const syncFormFromRow = useCallback((row: SystemUserTokenRow | null, fallbackMode?: "PRIMARY" | "FALLBACK") => {
    setMode(row?.mode || fallbackMode || "FALLBACK");
    setLabel(row?.label || "");
  }, []);

  const loadStatus = useCallback(async () => {
    if (!canLoadStatus) return;
    try {
      setLoading(true);
      setLoadFailed(false);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/status`, {
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const next = parseStatus(data);
        setStatus(next);
        const nextScope: "TENANT" | "CENTRAL" =
          isSuperAdmin && !next.tenant && next.central ? "CENTRAL" : "TENANT";
        if (isSuperAdmin) setScope(nextScope);
        syncFormFromRow(nextScope === "CENTRAL" ? next.central : next.tenant, next.effective?.mode);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [canLoadStatus, companyId, isSuperAdmin, syncFormFromRow]);

  useEffect(() => {
    if (!canLoadStatus) return;
    setTestResult(null);
    setPagesResult(null);
    void loadStatus();
  }, [canLoadStatus, companyId, loadStatus]);

  const handleToggleExpand = () => {
    const nextExpanded = !expanded;
    setExpanded(nextExpanded);
    if (nextExpanded && !status && canLoadStatus && !loading) {
      void loadStatus();
    }
  };

  const handleScopeChange = (nextScope: "TENANT" | "CENTRAL") => {
    setScope(nextScope);
    syncFormFromRow(nextScope === "CENTRAL" ? status?.central ?? null : status?.tenant ?? null);
  };

  const save = async () => {
    setMessage(null);
    if (!token.trim()) {
      setMessage({ kind: "err", text: t("facebookSystemUser.pasteTokenFirst", "الصق التوكن أولاً") });
      return;
    }
    try {
      setSaving(true);
      const activeScope = isSuperAdmin ? scope : "TENANT";
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/token`, {
        method: "POST",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        body: JSON.stringify({ token: token.trim(), mode, scope: activeScope, label: label.trim() || null }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const next = parseStatus(data);
        setStatus(next);
        setLoadFailed(false);
        syncFormFromRow(activeScope === "CENTRAL" ? next.central : next.tenant, next.effective?.mode);
        setToken("");
        setTestResult(null);
        setPagesResult(null);
        setMessage({ kind: "ok", text: t("facebookSystemUser.saved", "تم الحفظ والتحقق من التوكن") });
      } else {
        const detail = data?.detail?.message ? ` - ${data.detail.message}` : "";
        setMessage({ kind: "err", text: `${t("facebookSystemUser.saveFailed", "فشل الحفظ")}: ${data?.error || res.status}${detail}` });
      }
    } catch {
      setMessage({ kind: "err", text: t("facebookSystemUser.networkError", "خطأ شبكة") });
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setMessage(null);
    try {
      setClearing(true);
      const activeScope = isSuperAdmin ? scope : "TENANT";
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/token?scope=${activeScope}`, {
        method: "DELETE",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const next = parseStatus(data);
        setStatus(next);
        syncFormFromRow(activeScope === "CENTRAL" ? next.central : next.tenant, next.effective?.mode);
        setTestResult(null);
        setPagesResult(null);
        setMessage({ kind: "ok", text: t("facebookSystemUser.cleared", "تم إلغاء التوكن") });
      } else {
        setMessage({ kind: "err", text: `${t("facebookSystemUser.clearFailed", "فشل الإلغاء")}: ${data?.error || res.status}` });
      }
    } catch {
      setMessage({ kind: "err", text: t("facebookSystemUser.networkError", "خطأ شبكة") });
    } finally {
      setClearing(false);
    }
  };

  const test = async () => {
    setMessage(null);
    setTestResult(null);
    try {
      setTesting(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/test`, {
        method: "POST",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data?.valid) {
        setTestResult({ identity: data.identity, permissions: data.permissions });
      } else {
        setMessage({
          kind: "err",
          text: `${t("facebookSystemUser.testFailed", "التوكن غير صالح")}${data?.error?.message ? ` - ${data.error.message}` : ""}`,
        });
      }
    } catch {
      setMessage({ kind: "err", text: t("facebookSystemUser.networkError", "خطأ شبكة") });
    } finally {
      setTesting(false);
    }
  };

  const listPages = async () => {
    setMessage(null);
    setPagesResult(null);
    try {
      setLoadingPages(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/pages`, {
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setPagesResult(Array.isArray(data.pages) ? data.pages : []);
        if (data.reason === "NO_ACTIVE_SYSTEM_USER_TOKEN") {
          setMessage({ kind: "err", text: t("facebookSystemUser.noToken", "لا يوجد توكن نشط") });
        }
      }
    } catch {
      setMessage({ kind: "err", text: t("facebookSystemUser.networkError", "خطأ شبكة") });
    } finally {
      setLoadingPages(false);
    }
  };

  const effective = status?.effective ?? null;
  const effectiveRow =
    effective?.source === "TENANT" ? status?.tenant ?? null : effective?.source === "CENTRAL" ? status?.central ?? null : null;
  const activeScope = isSuperAdmin ? scope : "TENANT";
  const selectedScopeRow = activeScope === "CENTRAL" ? status?.central ?? null : status?.tenant ?? null;
  const savedRows = [
    status?.tenant ? { key: "TENANT" as const, row: status.tenant, isEffective: effective?.source === "TENANT" } : null,
    status?.central ? { key: "CENTRAL" as const, row: status.central, isEffective: effective?.source === "CENTRAL" } : null,
  ].filter((x): x is { key: "TENANT" | "CENTRAL"; row: SystemUserTokenRow; isEffective: boolean } => Boolean(x));

  return (
    <div className="rounded-lg border border-border/70 bg-card">
      <button
        type="button"
        onClick={handleToggleExpand}
        className="flex w-full items-center justify-between gap-3 px-3 py-3 text-start sm:px-4"
        aria-expanded={expanded}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-semibold text-foreground">
            {t("facebookSystemUser.title", "توكن السيستم يوزر")}
          </span>
          {loading && !status ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : effective ? (
            <>
              <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success dark:text-success">
                {effective.source === "TENANT"
                  ? t("facebookSystemUser.activeTenant", "فعّال - الشركة")
                  : t("facebookSystemUser.activeCentral", "فعّال - مركزي")}
                {" · "}
                {effective.mode === "PRIMARY"
                  ? t("facebookSystemUser.modePrimary", "أساسي")
                  : t("facebookSystemUser.modeFallback", "احتياطي")}
              </span>
              {effectiveRow?.label && (
                <span className="max-w-[140px] truncate text-xs text-muted-foreground">{effectiveRow.label}</span>
              )}
              {effectiveRow?.tokenLast4 && (
                <span dir="ltr" className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                  ••••{effectiveRow.tokenLast4}
                </span>
              )}
            </>
          ) : loadFailed ? (
            <span className="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
              {t("facebookSystemUser.loadFailed", "تعذّر تحميل الحالة")}
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {t("facebookSystemUser.inactive", "غير مفعّل")}
            </span>
          )}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-border/70 px-3 py-3 sm:px-4">
          <FacebookSystemUserSavedList savedRows={savedRows} />

          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={
              selectedScopeRow
                ? String(t("facebookSystemUser.replaceTokenPlaceholder", "الصق توكن جديد للاستبدال (EAA…)"))
                : "EAA…"
            }
            dir={token ? "ltr" : "auto"}
            className={`h-20 w-full resize-none rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground placeholder:font-sans placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${token ? "font-mono" : ""}`}
            aria-label={String(t("facebookSystemUser.tokenAria", "توكن السيستم يوزر"))}
          />

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "FALLBACK" | "PRIMARY")}
              className="h-8 rounded-md border border-border/70 bg-background px-2 text-xs text-foreground"
              aria-label={String(t("facebookSystemUser.modeAria", "وضع الاستخدام"))}
            >
              <option value="FALLBACK">{t("facebookSystemUser.modeFallback", "احتياطي")}</option>
              <option value="PRIMARY">{t("facebookSystemUser.modePrimary", "أساسي")}</option>
            </select>

            {isSuperAdmin && (
              <select
                value={scope}
                onChange={(e) => handleScopeChange(e.target.value as "TENANT" | "CENTRAL")}
                className="h-8 rounded-md border border-border/70 bg-background px-2 text-xs text-foreground"
                aria-label={String(t("facebookSystemUser.scopeAria", "النطاق"))}
              >
                <option value="TENANT">{t("facebookSystemUser.scopeTenant", "هذه الشركة")}</option>
                <option value="CENTRAL">{t("facebookSystemUser.scopeCentral", "مركزي - كل الشركات")}</option>
              </select>
            )}

            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={String(t("facebookSystemUser.labelPlaceholder", "وسم (اختياري)"))}
              className="h-8 min-w-0 flex-1 rounded-md border border-border/70 bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void save()} disabled={saving} className="h-8 text-xs font-medium">
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : selectedScopeRow ? (
                t("facebookSystemUser.update", "تحديث التوكن")
              ) : (
                t("facebookSystemUser.save", "حفظ")
              )}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void test()} disabled={testing || !effective} className="h-8 gap-1.5 text-xs font-medium">
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
              {t("facebookSystemUser.test", "اختبار")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void listPages()} disabled={loadingPages || !effective} className="h-8 gap-1.5 text-xs font-medium">
              {loadingPages ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}
              {t("facebookSystemUser.pages", "الصفحات")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void clear()}
              disabled={clearing || !selectedScopeRow}
              className="h-8 gap-1.5 text-xs font-medium text-destructive hover:bg-destructive/10"
            >
              {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {t("facebookSystemUser.clear", "إلغاء")}
            </Button>
          </div>

          {message && (
            <p className={`text-xs font-medium ${message.kind === "ok" ? "text-success dark:text-success" : "text-destructive"}`}>
              {message.text}
            </p>
          )}

          <FacebookSystemUserDiagnostics testResult={testResult} pagesResult={pagesResult} />
        </div>
      )}
    </div>
  );
};
