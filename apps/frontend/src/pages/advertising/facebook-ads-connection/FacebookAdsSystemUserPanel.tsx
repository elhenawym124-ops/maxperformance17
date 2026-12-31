import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  FlaskConical,
  KeyRound,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { envConfig } from "../../../config/environment";
import tokenManager from "../../../utils/tokenManager";
import type { FacebookMetaAppsContext } from "../../../services/facebookAdsService";
import type { AdsConnectionTexts } from "../facebookAdsConnection.constants";
import {
  ADS_SCOPES,
  FacebookAdsSystemUserTokenList,
  normalizeSlot,
  slotLabel,
  type SystemUserTokenRow,
  type TokenAppSlot,
} from "./FacebookAdsSystemUserTokenList";

interface SystemUserStatusResponse {
  tenant: SystemUserTokenRow | null;
  central: SystemUserTokenRow | null;
  effective: { source: "TENANT" | "CENTRAL"; mode: "PRIMARY" | "FALLBACK" } | null;
  effectiveToken?: SystemUserTokenRow | null;
  tenantTokens?: SystemUserTokenRow[];
  centralTokens?: SystemUserTokenRow[];
  appsContext?: FacebookMetaAppsContext | null;
}

interface Props {
  companyId?: string | null;
  userRole?: string;
  canManage: boolean;
  externalAppsContext?: FacebookMetaAppsContext | null;
  onSynced?: () => Promise<void> | void;
  t: AdsConnectionTexts;
}

const getAuthHeaders = (
  companyId?: string | null,
  extra: Record<string, string> = {},
) =>
  tokenManager.createAuthHeaders({
    ...(companyId ? { "X-Company-Id": companyId } : {}),
    ...extra,
  });

export const FacebookAdsSystemUserPanel: React.FC<Props> = ({
  companyId,
  userRole,
  canManage,
  externalAppsContext,
  onSynced,
  t,
}) => {
  const isSuperAdmin = userRole === "SUPER_ADMIN";
  const canLoadStatus = Boolean(companyId) || isSuperAdmin;

  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<SystemUserStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncingRowId, setSyncingRowId] = useState<string | null>(null);
  const [testingRowId, setTestingRowId] = useState<string | null>(null);
  const [clearingId, setClearingId] = useState<string | null>(null);

  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"FALLBACK" | "PRIMARY">("PRIMARY");
  const [scope, setScope] = useState<"TENANT" | "CENTRAL">("TENANT");
  const [appKey, setAppKey] = useState<TokenAppSlot>("standalone");
  const [keepExisting, setKeepExisting] = useState(true);
  const [label, setLabel] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [testResult, setTestResult] = useState<{
    identity?: { id?: string; name?: string } | null;
    app?: { id?: string; name?: string | null } | null;
    permissions?: string[] | null;
  } | null>(null);

  const appsContext = status?.appsContext ?? externalAppsContext ?? null;
  const appLessMode = appsContext?.hasConfiguredApps === false;

  const loadStatus = useCallback(async () => {
    if (!canLoadStatus) return;
    try {
      setLoading(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/status`, {
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const next: SystemUserStatusResponse = {
          tenant: data.tenant ?? null,
          central: data.central ?? null,
          effective: data.effective ?? null,
          effectiveToken: data.effectiveToken ?? null,
          tenantTokens: Array.isArray(data.tenantTokens)
            ? data.tenantTokens
            : data.tenant
              ? [data.tenant]
              : [],
          centralTokens: Array.isArray(data.centralTokens)
            ? data.centralTokens
            : data.central
              ? [data.central]
              : [],
          appsContext: data.appsContext ?? null,
        };
        setStatus(next);
        if (next.appsContext?.hasConfiguredApps === false) {
          setExpanded(true);
          setAppKey("standalone");
        } else if (next.appsContext?.activeAppKey) {
          setAppKey(normalizeSlot(next.appsContext.activeAppKey));
        }
      }
    } catch {
      /* فشل صامت حتى لا يعطل الشاشة الأساسية */
    } finally {
      setLoading(false);
    }
  }, [canLoadStatus, companyId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (appLessMode) {
      setExpanded(true);
      setAppKey("standalone");
    }
  }, [appLessMode]);

  useEffect(() => {
    setKeepExisting(appKey === "standalone");
  }, [appKey]);

  const savedRows = useMemo(() => {
    const tenants = status?.tenantTokens ?? (status?.tenant ? [status.tenant] : []);
    const centrals = status?.centralTokens ?? (status?.central ? [status.central] : []);
    return [...tenants, ...centrals];
  }, [status]);

  const activeScope = isSuperAdmin ? scope : "TENANT";
  const matchingSlotRow = useMemo(
    () =>
      savedRows.find(
        (r) =>
          String(r.scope).toUpperCase() === activeScope &&
          normalizeSlot(r.appKey) === appKey,
      ) ?? null,
    [savedRows, activeScope, appKey],
  );

  const handleSave = async () => {
    setFeedback(null);
    if (!token.trim()) {
      setFeedback({ kind: "err", text: t.suPasteTokenFirst });
      return;
    }
    try {
      setSaving(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/token`, {
        method: "POST",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          token: token.trim(),
          mode,
          scope: activeScope,
          appKey,
          keepExisting: matchingSlotRow ? keepExisting : false,
          label: label.trim() || null,
          syncAdAccounts: Boolean(companyId),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setToken("");
        setLabel("");
        setTestResult(null);
        const syncedCount = data?.adAccountsSync?.syncedCount;
        setFeedback({
          kind: "ok",
          text:
            typeof syncedCount === "number" && syncedCount > 0
              ? t.suSavedSynced.replace("{count}", String(syncedCount))
              : t.suSavedOk,
        });
        await loadStatus();
        await onSynced?.();
      } else {
        const detail = data?.detail?.message ? ` — ${data.detail.message}` : "";
        setFeedback({ kind: "err", text: `${data?.error || res.status}${detail}` });
      }
    } catch {
      setFeedback({ kind: "err", text: t.suNetworkError });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async (payload: Record<string, unknown>, rowId: string | null = null) => {
    setFeedback(null);
    setTestResult(null);
    try {
      if (rowId) setTestingRowId(rowId);
      else setTesting(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/test`, {
        method: "POST",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.valid) {
        setTestResult({
          identity: data.identity ?? null,
          app: data.app ?? null,
          permissions: data.permissions ?? null,
        });
      } else {
        setFeedback({
          kind: "err",
          text: `${t.suTestFailed}${data?.error?.message ? ` — ${data.error.message}` : ""}`,
        });
      }
    } catch {
      setFeedback({ kind: "err", text: t.suNetworkError });
    } finally {
      if (rowId) setTestingRowId(null);
      else setTesting(false);
    }
  };

  const runSync = async (payload: Record<string, unknown>, rowId: string | null = null) => {
    setFeedback(null);
    try {
      if (rowId) setSyncingRowId(rowId);
      else setSyncing(true);
      const res = await fetch(`${envConfig.apiUrl}/facebook-system-user/sync-ad-accounts`, {
        method: "POST",
        headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const count = Number(data.syncedCount || 0);
        setFeedback({
          kind: "ok",
          text:
            count > 0
              ? t.suSyncedOk.replace("{count}", String(count))
              : t.suSyncEmpty,
        });
        await onSynced?.();
      } else {
        setFeedback({
          kind: "err",
          text: data?.error?.message || data?.error || t.suTestFailed,
        });
      }
    } catch {
      setFeedback({ kind: "err", text: t.suNetworkError });
    } finally {
      if (rowId) setSyncingRowId(null);
      else setSyncing(false);
    }
  };

  const handleClearRow = async (row: SystemUserTokenRow) => {
    setFeedback(null);
    const rowScope = String(row.scope).toUpperCase() === "CENTRAL" ? "CENTRAL" : "TENANT";
    try {
      setClearingId(row.id);
      const params = new URLSearchParams({ scope: rowScope, id: row.id });
      const res = await fetch(
        `${envConfig.apiUrl}/facebook-system-user/token?${params.toString()}`,
        {
          method: "DELETE",
          headers: getAuthHeaders(companyId, { "Content-Type": "application/json" }),
        },
      );
      const data = await res.json();
      if (res.ok && data?.success) {
        setFeedback({ kind: "ok", text: t.suClearedOk });
        setTestResult(null);
        await loadStatus();
        await onSynced?.();
      } else {
        setFeedback({ kind: "err", text: String(data?.error || res.status) });
      }
    } catch {
      setFeedback({ kind: "err", text: t.suNetworkError });
    } finally {
      setClearingId(null);
    }
  };

  const effective = status?.effective ?? null;
  const effectiveToken =
    status?.effectiveToken ??
    (effective?.source === "TENANT" ? status?.tenant : status?.central) ??
    null;

  const saveLabel = matchingSlotRow
    ? keepExisting
      ? t.suAddAndSync
      : t.suUpdateAndSync
    : t.suSaveAndSync;

  return (
    <section
      className="rounded-xl border border-border/70 bg-card shadow-xs"
      data-testid="ads-system-user-panel"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <KeyRound className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate text-sm font-bold text-foreground">{t.suTitle}</span>
          {appLessMode ? (
            <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
              {t.suAppLessBadge}
            </span>
          ) : null}
          {loading && !status ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : effective ? (
            <>
              <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-semibold text-success">
                {effective.source === "TENANT" ? t.suActiveTenant : t.suActiveCentral}
                {" · "}
                {effective.mode === "PRIMARY" ? t.suModePrimary : t.suModeFallback}
              </span>
              {savedRows.length > 1 ? (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-primary">
                  {t.suTokensCountBadge.replace("{count}", String(savedRows.length))}
                </span>
              ) : null}
              {effectiveToken?.appKey ? (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground">
                  {slotLabel(effectiveToken.appKey, t)}
                </span>
              ) : null}
              {effectiveToken?.tokenLast4 ? (
                <span
                  dir="ltr"
                  className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground"
                >
                  ••••{effectiveToken.tokenLast4}
                </span>
              ) : null}
            </>
          ) : (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {t.suInactive}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
            expanded ? "rotate-180" : ""
          }`}
        />
      </button>

      {expanded ? (
        <div className="space-y-3 border-t border-border/70 px-4 py-3.5">
          <FacebookAdsSystemUserTokenList
            rows={savedRows}
            isSuperAdmin={isSuperAdmin}
            canManage={canManage}
            canSync={Boolean(companyId)}
            syncingRowId={syncingRowId}
            testingRowId={testingRowId}
            clearingId={clearingId}
            onSyncRow={(row) => void runSync({ tokenId: row.id }, row.id)}
            onTestRow={(row) => void runTest({ tokenId: row.id }, row.id)}
            onClearRow={(row) => void handleClearRow(row)}
            t={t}
          />

          {canManage ? (
            <>
              <textarea
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="EAA…"
                dir="ltr"
                aria-label={t.suTitle}
                className="h-20 w-full resize-none rounded-lg border border-border/70 bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={appKey}
                  onChange={(e) => setAppKey(normalizeSlot(e.target.value))}
                  aria-label="app-slot"
                  className="h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="standalone">{t.suSlotStandalone}</option>
                  <option value="primary">{t.suSlotPrimary}</option>
                  <option value="growth">{t.suSlotGrowth}</option>
                </select>

                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "FALLBACK" | "PRIMARY")}
                  aria-label="token-mode"
                  className="h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="PRIMARY">{t.suModePrimary}</option>
                  <option value="FALLBACK">{t.suModeFallback}</option>
                </select>

                {isSuperAdmin ? (
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as "TENANT" | "CENTRAL")}
                    aria-label="token-scope"
                    className="h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="TENANT">{t.suScopeTenant}</option>
                    <option value="CENTRAL">{t.suScopeCentral}</option>
                  </select>
                ) : null}

                {matchingSlotRow ? (
                  <select
                    value={keepExisting ? "add" : "replace"}
                    onChange={(e) => setKeepExisting(e.target.value === "add")}
                    aria-label="save-strategy"
                    data-testid="su-save-strategy"
                    className="h-9 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="add">{t.suAddAdditionalToken}</option>
                    <option value="replace">{t.suReplaceSlotToken}</option>
                  </select>
                ) : null}

                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={t.suLabelPlaceholder}
                  className="h-9 min-w-[140px] flex-1 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition active:scale-[0.97] disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {saveLabel}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void runTest(token.trim() ? { token: token.trim() } : { appKey })
                  }
                  disabled={testing || (!effective && !token.trim())}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-50"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5" />
                  )}
                  {t.suTest}
                </button>

                <button
                  type="button"
                  onClick={() => void runSync({})}
                  disabled={syncing || !effective || !companyId}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                  {savedRows.length > 1 ? t.suSyncAllAccounts : t.suSyncAccounts}
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t.suReadOnlyNotice}</p>
          )}

          {feedback ? (
            <p
              className={`text-xs font-semibold ${
                feedback.kind === "ok" ? "text-success" : "text-destructive"
              }`}
            >
              {feedback.text}
            </p>
          ) : null}

          {testResult ? (
            <div className="border-t border-border/70 pt-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                <span>{testResult.identity?.name || testResult.identity?.id || "…"}</span>
                {testResult.identity?.id ? (
                  <span
                    dir="ltr"
                    className="font-mono text-[10px] tabular-nums text-muted-foreground"
                  >
                    {testResult.identity.id}
                  </span>
                ) : null}
                {testResult.app?.id ? (
                  <span
                    dir="ltr"
                    className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground"
                  >
                    App {testResult.app.id}
                  </span>
                ) : null}
              </div>
              {testResult.permissions && testResult.permissions.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {testResult.permissions.map((perm) => (
                    <span
                      key={perm}
                      dir="ltr"
                      className={[
                        "rounded-full px-2 py-0.5 font-mono text-[10px]",
                        ADS_SCOPES.has(perm)
                          ? "bg-success/15 font-medium text-success"
                          : "bg-muted text-muted-foreground",
                      ].join(" ")}
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
