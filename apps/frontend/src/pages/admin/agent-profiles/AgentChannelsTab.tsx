import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  AgentOption,
  BindingRow,
  ChannelAccount,
  ChannelBinding,
  ChannelMeta,
  buildChannelRows,
  rowsAreDirty,
  rowsSignature,
  toBindingPayload,
} from "./channelsModel";

interface AgentChannelsTabProps {
  agentId: string;
  onBrowseAll?: () => void;
}

const CONNECTED_STATUSES = new Set(["CONNECTED", "OPEN", "ACTIVE"]);

function statusLabel(
  status: string | null | undefined,
  t: (key: string, fallback: string) => string | null,
): string {
  const value = String(status || "").toUpperCase();
  if (!value) return String(t("agentProfiles.channels.statusUnknown", "حالة غير معروفة") || "حالة غير معروفة");
  if (CONNECTED_STATUSES.has(value)) return String(t("agentProfiles.channels.statusConnected", "متصل") || "متصل");
  return String(t("agentProfiles.channels.statusDisconnected", "غير متصل") || "غير متصل");
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let companyId = "";
  try {
    const raw = localStorage.getItem("user");
    if (raw) companyId = JSON.parse(raw).companyId || "";
  } catch {
    companyId = "";
  }
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: {
      ...tokenManager.createAuthHeaders(companyId ? { "X-Company-Id": companyId } : {}),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || data.detail || data.message || `HTTP ${res.status}`);
  }
  return data as T;
}

/**
 * Per-agent channel settings.
 *
 * Every channel gets a company-default row (`account_id = "*"`) plus one row
 * per connected account, so the answer is explicit: this agent answers here,
 * or nobody does. Saving replaces the whole set atomically in the ai-service.
 */
export const AgentChannelsTab: React.FC<AgentChannelsTabProps> = ({ agentId, onBrowseAll }) => {
  const { t } = useTranslation();
  const [channels, setChannels] = useState<ChannelMeta[]>([]);
  const [accounts, setAccounts] = useState<ChannelAccount[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [bindings, setBindings] = useState<ChannelBinding[]>([]);
  const [rows, setRows] = useState<BindingRow[]>([]);
  const [baseline, setBaseline] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bindingsResponse, agentsResponse] = await Promise.all([
        apiFetch<{
          channels: ChannelMeta[];
          accounts: ChannelAccount[];
          bindings: ChannelBinding[];
          warning?: string | null;
        }>("/agent-manager/channel-bindings"),
        apiFetch<{ agents: AgentOption[] }>("/agent-manager/agents").catch(() => ({ agents: [] })),
      ]);

      const channelList = bindingsResponse.channels || [];
      const accountList = bindingsResponse.accounts || [];
      const bindingList = bindingsResponse.bindings || [];
      const nextRows = buildChannelRows(channelList, accountList, bindingList, t);

      setChannels(channelList);
      setAccounts(accountList);
      setBindings(bindingList);
      setAgents(
        (agentsResponse.agents || [])
          .filter((agent) => (agent.status || "ACTIVE").toUpperCase() === "ACTIVE")
          // The agent whose profile is open stays first in every picker.
          .sort((left, right) => Number(right.id === agentId) - Number(left.id === agentId)),
      );
      setRows(nextRows);
      setBaseline(rowsSignature(nextRows));
      if (bindingsResponse.warning) setError(bindingsResponse.warning);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("agentProfiles.channels.loadFailed", "تعذر تحميل القنوات"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(() => rowsAreDirty(rows, baseline), [rows, baseline]);

  const setRowAgent = (key: string, value: string) => {
    setRows((previous) =>
      previous.map((row) =>
        row.key === key
          ? { ...row, agentId: value === "none" ? null : value, isActive: value !== "none" }
          : row,
      ),
    );
  };

  const toggleRowActive = (key: string, next: boolean) => {
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, isActive: next } : row)),
    );
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await apiFetch<{
        released?: { agent_id: string; agent_name: string; channels: string }[];
        sessionSync?: number;
      }>("/agent-manager/channel-bindings", {
        method: "PUT",
        body: JSON.stringify({ bindings: toBindingPayload(rows) }),
      });

      const released = response.released || [];
      if (released.length > 0) {
        const summary = released.map((item) => `${item.agent_name}: ${item.channels}`).join(" · ");
        toast.warning(
          t("agentProfiles.channels.released", "تم سحب القنوات من: {{list}}", { list: summary }),
        );
      }

      await load();
      toast.success(t("agentProfiles.channels.saved", "تم حفظ القنوات"));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("agentProfiles.channels.saveFailed", "تعذر الحفظ");
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setRows(buildChannelRows(channels, accounts, bindings, t));
    setError(null);
  };

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">
          {t("agentProfiles.channels.title", "القنوات")}
        </span>
        <div className="flex items-center gap-2">
          {onBrowseAll && (
            <Button type="button" variant="ghost" size="sm" onClick={onBrowseAll}>
              {t("agentProfiles.channels.browseAll", "كل القنوات")}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={discard}
            disabled={!dirty || saving}
          >
            {t("agentProfiles.channels.discard", "تراجع")}
          </Button>
          <Button type="button" size="sm" onClick={save} disabled={!dirty || saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {t("agentProfiles.channels.save", "حفظ")}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {t("agentProfiles.channels.empty", "لا توجد قنوات متاحة")}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="divide-y divide-border/70">
            {rows.map((row) => {
              const connected = String(row.status || "").toUpperCase();
              const isConnected = CONNECTED_STATUSES.has(connected);
              return (
                <div
                  key={row.key}
                  className={cn(
                    "flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
                    row.isDefaultAccount ? "bg-muted/30" : "",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    {!row.isDefaultAccount && (
                      <span
                        className={cn(
                          "mt-1.5 size-1.5 shrink-0 rounded-full",
                          isConnected ? "bg-success" : "bg-muted-foreground/40",
                        )}
                        aria-hidden
                      />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-foreground sm:text-[13px]">
                        {row.label}
                      </div>
                      {!row.isDefaultAccount && (
                        <div className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                          {statusLabel(row.status, t)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      value={row.agentId || "none"}
                      onValueChange={(value) => setRowAgent(row.key, value ?? "none")}
                    >
                      <SelectTrigger
                        className="h-9 w-full min-w-0 text-xs sm:w-56"
                        aria-label={`${row.label} — ${String(t("agentProfiles.channels.pickAgent", "الوكيل") || "")}`}
                      >
                        <SelectValue placeholder={t("agentProfiles.channels.pickAgent", "بدون وكيل")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          {t("agentProfiles.channels.none", "بدون وكيل")}
                        </SelectItem>
                        {agents.map((agent) => (
                          <SelectItem key={agent.id} value={agent.id}>
                            {agent.name}
                            {agent.id === agentId ? ` · ${t("agentProfiles.channels.currentAgent", "الحالي")}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Switch
                      checked={row.isActive && Boolean(row.agentId)}
                      disabled={!row.agentId}
                      onCheckedChange={(next) => toggleRowActive(row.key, next)}
                      aria-label={String(t("agentProfiles.channels.replyEnabled", "الرد مفعّل") || "الرد مفعّل")}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[10.5px] text-muted-foreground">
        {t("agentProfiles.channels.footer", "{{count}} وكيل متاح", { count: agents.length })}
      </p>
    </div>
  );
};

export default AgentChannelsTab;
