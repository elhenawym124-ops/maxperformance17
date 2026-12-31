import React from "react";
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { AdsConnectionTexts } from "../facebookAdsConnection.constants";

export type TokenAppSlot = "standalone" | "primary" | "growth";

export interface SystemUserTokenRow {
  id: string;
  scope: "TENANT" | "CENTRAL" | string;
  mode: "PRIMARY" | "FALLBACK";
  tokenLast4: string | null;
  businessId: string | null;
  appId?: string | null;
  appKey?: TokenAppSlot | string | null;
  label: string | null;
  scopes: string[] | null;
  isEffective?: boolean;
  updatedAt: string;
}

export const ADS_SCOPES = new Set([
  "ads_management",
  "ads_read",
  "business_management",
]);

export const normalizeSlot = (value?: string | null): TokenAppSlot => {
  const s = String(value || "").trim().toLowerCase();
  if (s === "primary" || s === "growth") return s;
  return "standalone";
};

export const slotLabel = (
  slot: string | null | undefined,
  t: AdsConnectionTexts,
): string => {
  const key = normalizeSlot(slot);
  if (key === "primary") return t.suSlotPrimary;
  if (key === "growth") return t.suSlotGrowth;
  return t.suSlotStandalone;
};

interface Props {
  rows: SystemUserTokenRow[];
  isSuperAdmin: boolean;
  canManage: boolean;
  canSync: boolean;
  syncingRowId: string | null;
  testingRowId: string | null;
  clearingId: string | null;
  onSyncRow: (row: SystemUserTokenRow) => void;
  onTestRow: (row: SystemUserTokenRow) => void;
  onClearRow: (row: SystemUserTokenRow) => void;
  t: AdsConnectionTexts;
}

export const FacebookAdsSystemUserTokenList: React.FC<Props> = ({
  rows,
  isSuperAdmin,
  canManage,
  canSync,
  syncingRowId,
  testingRowId,
  clearingId,
  onSyncRow,
  onTestRow,
  onClearRow,
  t,
}) => {
  if (rows.length === 0) return null;

  return (
    <div
      className="divide-y divide-border/70 border-b border-border/70 pb-3"
      data-testid="ads-saved-system-user-tokens"
    >
      {rows.map((row) => {
        const isCentral = String(row.scope).toUpperCase() === "CENTRAL";
        const canDeleteRow = isCentral ? isSuperAdmin : canManage;
        const isSyncing = syncingRowId === row.id;
        const isTesting = testingRowId === row.id;
        const isClearing = clearingId === row.id;

        return (
          <div
            key={row.id}
            data-testid={`su-token-row-${row.id}`}
            className="space-y-1.5 py-2.5 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                <span
                  dir="ltr"
                  className="font-mono text-xs font-semibold tabular-nums text-foreground"
                >
                  ••••{row.tokenLast4 || "****"}
                </span>
                {row.label ? (
                  <span className="truncate text-xs font-semibold text-foreground">
                    {row.label}
                  </span>
                ) : null}
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground">
                  {slotLabel(row.appKey, t)}
                </span>
                <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                  {isCentral ? t.suScopeCentral : t.suScopeTenant}
                  {" · "}
                  {row.mode === "PRIMARY" ? t.suModePrimary : t.suModeFallback}
                </span>
                {row.isEffective ? (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    {t.suEffectiveBadge}
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {row.appId ? (
                  <span
                    dir="ltr"
                    className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground"
                  >
                    App {row.appId}
                  </span>
                ) : null}
                {canManage && canSync ? (
                  <button
                    type="button"
                    data-testid={`su-sync-${row.id}`}
                    onClick={() => onSyncRow(row)}
                    disabled={isSyncing}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-background px-2 text-[11px] font-semibold text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isSyncing ? "animate-spin" : ""}`}
                    />
                    {t.suSyncRow}
                  </button>
                ) : null}
                {canManage ? (
                  <button
                    type="button"
                    data-testid={`su-test-${row.id}`}
                    onClick={() => onTestRow(row)}
                    disabled={isTesting}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-background px-2 text-[11px] font-semibold text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-50"
                  >
                    {isTesting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <FlaskConical className="h-3 w-3" />
                    )}
                    {t.suTestRow}
                  </button>
                ) : null}
                {canDeleteRow ? (
                  <button
                    type="button"
                    data-testid={`su-revoke-${row.id}`}
                    onClick={() => onClearRow(row)}
                    disabled={isClearing}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-destructive/40 px-2 text-[11px] font-semibold text-destructive transition hover:bg-destructive/10 active:scale-[0.97] disabled:opacity-50"
                  >
                    {isClearing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                    {t.suDeleteSlot}
                  </button>
                ) : null}
              </div>
            </div>

            {row.scopes && row.scopes.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {row.scopes.map((perm) => (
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
        );
      })}
    </div>
  );
};
