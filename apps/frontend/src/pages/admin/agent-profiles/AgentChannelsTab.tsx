import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Loader2, Link2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  AgentOption,
  ChannelAccount,
  ChannelBinding,
  ChannelMeta,
  ChannelSlot,
  buildChannelSlots,
  mergeAgentBindings,
  slotsForAgent,
  splitSlotsForAgent,
} from "./channelsModel";

interface AgentChannelsTabProps {
  agentId: string;
  agentName?: string;
  onBrowseAll?: () => void;
}

const CONNECTED_STATUSES = new Set(["CONNECTED", "OPEN", "ACTIVE"]);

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
 * Channel settings for one agent: what reaches it, what is still free, and
 * what already belongs to a different agent. Every action saves immediately —
 * there is nothing to "apply" and no way to detach another agent by accident.
 */
export const AgentChannelsTab: React.FC<AgentChannelsTabProps> = ({
  agentId,
  agentName,
  onBrowseAll,
}) => {
  const { t } = useTranslation();
  const [channels, setChannels] = useState<ChannelMeta[]>([]);
  const [accounts, setAccounts] = useState<ChannelAccount[]>([]);
  const [bindings, setBindings] = useState<ChannelBinding[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectChannel, setConnectChannel] = useState<"telegram" | "whatsapp">("telegram");
  const [connectLabel, setConnectLabel] = useState("");
  const [connectToken, setConnectToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectUrl, setConnectUrl] = useState<string | null>(null);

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

      setChannels(bindingsResponse.channels || []);
      setAccounts(bindingsResponse.accounts || []);
      setBindings(bindingsResponse.bindings || []);
      setAgents(
        (agentsResponse.agents || []).filter(
          (agent) => (agent.status || "ACTIVE").toUpperCase() === "ACTIVE",
        ),
      );
      if (bindingsResponse.warning) setError(bindingsResponse.warning);
    } catch (err) {
      // No `t` here on purpose: the loader must keep a stable identity so the
      // effect never re-runs just because a translation function was recreated.
      setError(err instanceof Error ? err.message : "تعذر تحميل القنوات");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const agentNames = useMemo(
    () => Object.fromEntries(agents.map((agent) => [agent.id, agent.name])),
    [agents],
  );

  const slots = useMemo(
    () => buildChannelSlots({ channels, accounts, bindings, agentNames }),
    [channels, accounts, bindings, agentNames],
  );

  const { bound, available, taken } = useMemo(
    () => splitSlotsForAgent(slots, agentId),
    [slots, agentId],
  );

  const persist = useCallback(
    async (nextSlots: { channel: string; accountId: string; isActive: boolean }[], key: string) => {
      setPendingKey(key);
      setError(null);
      try {
        const payload = mergeAgentBindings(bindings, agentId, nextSlots);
        const response = await apiFetch<{ bindings?: ChannelBinding[] }>(
          "/agent-manager/channel-bindings",
          { method: "PUT", body: JSON.stringify({ bindings: payload }) },
        );
        if (Array.isArray(response.bindings)) {
          setBindings(
            response.bindings.map((binding) => ({
              channel: binding.channel,
              account_id: binding.account_id,
              agent_id: binding.agent_id,
              is_active: binding.is_active !== false,
            })),
          );
        } else {
          await load();
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : t("agentProfiles.channels.saveFailed", "تعذر الحفظ");
        setError(message);
        toast.error(message);
      } finally {
        setPendingKey(null);
      }
    },
    [agentId, bindings, load, t],
  );

  const attach = (slot: ChannelSlot) => {
    const next = [
      ...slotsForAgent(slots, agentId),
      { channel: slot.channel, accountId: slot.accountId, isActive: true },
    ];
    void persist(next, slot.key);
  };

  const detach = (slot: ChannelSlot) => {
    const next = slotsForAgent(slots, agentId).filter(
      (item) => !(item.channel === slot.channel && item.accountId === slot.accountId),
    );
    void persist(next, slot.key);
  };

  const toggle = (slot: ChannelSlot, isActive: boolean) => {
    const next = slotsForAgent(slots, agentId).map((item) =>
      item.channel === slot.channel && item.accountId === slot.accountId
        ? { ...item, isActive }
        : item,
    );
    void persist(next, slot.key);
  };

  const connectAccount = async () => {
    setConnecting(true);
    setError(null);
    setConnectUrl(null);
    try {
      const response = await apiFetch<{ connectUrl?: string }>(
        `/agent-manager/channel-accounts/${connectChannel}`,
        {
          method: "POST",
          body: JSON.stringify(
            connectChannel === "telegram"
              ? { agentId, label: connectLabel, botToken: connectToken }
              : { agentId, name: connectLabel },
          ),
        },
      );
      setConnectToken("");
      setConnectLabel("");
      setConnectOpen(false);
      if (response.connectUrl) {
        setConnectUrl(response.connectUrl);
        toast.success(t("agentProfiles.channels.createdWhatsapp", "تم إنشاء الرقم — امسح QR لإكمال الربط"));
      } else {
        toast.success(t("agentProfiles.channels.connected", "تم ربط القناة"));
      }
      await load();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("agentProfiles.channels.connectFailed", "تعذر ربط القناة");
      setError(message);
      toast.error(message);
    } finally {
      setConnecting(false);
    }
  };

  const renderRow = (slot: ChannelSlot, mode: "bound" | "available" | "taken") => {
    const connection = String(slot.status || "").toUpperCase();
    const isConnected = CONNECTED_STATUSES.has(connection);
    const busy = pendingKey === slot.key;

    return (
      <div
        key={slot.key}
        className={cn(
          "flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
          mode === "taken" ? "opacity-70" : "",
        )}
      >
        <div className="flex min-w-0 items-start gap-2">
          <span
            className={cn(
              "mt-1.5 size-1.5 shrink-0 rounded-full",
              mode === "bound"
                ? slot.isActive
                  ? "bg-success"
                  : "bg-muted-foreground/40"
                : isConnected
                  ? "bg-success"
                  : "bg-muted-foreground/40",
            )}
            aria-hidden
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-foreground sm:text-[13px]">
              {slot.label}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
              {slot.label !== slot.channelLabel && <span>{slot.channelLabel}</span>}
              {mode === "taken" && slot.ownerAgentName && (
                <span>
                  {t("agentProfiles.channels.ownedBy", "مربوط بـ {{agent}}", {
                    agent: slot.ownerAgentName,
                  })}
                </span>
              )}
              {mode !== "taken" && slot.status && (
                <span>
                  {isConnected
                    ? t("agentProfiles.channels.statusConnected", "متصل")
                    : t("agentProfiles.channels.statusDisconnected", "غير متصل")}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {busy ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : mode === "bound" ? (
            <>
              <Switch
                checked={slot.isActive}
                onCheckedChange={(next) => toggle(slot, next)}
                aria-label={String(t("agentProfiles.channels.replyEnabled", "الرد مفعّل") || "الرد مفعّل")}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => detach(slot)}
                className="text-muted-foreground"
              >
                <Unlink className="size-3.5" />
                {t("agentProfiles.channels.detach", "فصل")}
              </Button>
            </>
          ) : mode === "available" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => attach(slot)}>
              <Link2 className="size-3.5" />
              {t("agentProfiles.channels.attach", "ربط")}
            </Button>
          ) : null}
        </div>
      </div>
    );
  };

  const section = (title: string, rows: ChannelSlot[], mode: "bound" | "available" | "taken") => {
    if (rows.length === 0) return null;
    return (
      <div>
        <div className="flex items-center justify-between px-4 py-2">
          <span className="text-[10.5px] font-semibold text-muted-foreground">{title}</span>
          <span className="text-[10.5px] font-mono tabular-nums text-muted-foreground">
            {rows.length}
          </span>
        </div>
        <div className="divide-y divide-border/70 border-t border-border/70">
          {rows.map((slot) => renderRow(slot, mode))}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-semibold text-foreground">
          {t("agentProfiles.channels.title", "قنوات {{agent}}", {
            agent: agentName || t("agentProfiles.channels.thisAgent", "هذا الوكيل"),
          })}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={connectOpen ? "default" : "outline"}
            onClick={() => setConnectOpen((open) => !open)}
          >
            <Link2 className="size-3.5" />
            {t("agentProfiles.channels.addChannel", "إضافة قناة")}
          </Button>
          {onBrowseAll && (
            <Button type="button" variant="ghost" size="sm" onClick={onBrowseAll}>
              {t("agentProfiles.channels.browseAll", "كل القنوات")}
            </Button>
          )}
        </div>
      </div>

      {connectOpen && (
        <form
          className="rounded-xl border border-border/70 bg-card p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void connectAccount();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant={connectChannel === "telegram" ? "default" : "outline"}
                onClick={() => setConnectChannel("telegram")}
              >
                {t("agentProfiles.channels.telegram", "تليجرام")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={connectChannel === "whatsapp" ? "default" : "outline"}
                onClick={() => setConnectChannel("whatsapp")}
              >
                {t("agentProfiles.channels.whatsapp", "واتساب")}
              </Button>
            </div>
            <Input
              value={connectLabel}
              onChange={(event) => setConnectLabel(event.target.value)}
              placeholder={String(t("agentProfiles.channels.labelPlaceholder", "اسم اختياري") || "")}
              className="h-9 w-full text-xs sm:w-44"
            />
            {connectChannel === "telegram" && (
              <Input
                value={connectToken}
                onChange={(event) => setConnectToken(event.target.value)}
                placeholder="123456789:AA…"
                dir="ltr"
                className="h-9 w-full font-mono text-xs sm:w-64"
              />
            )}
            <Button
              type="submit"
              size="sm"
              disabled={connecting || (connectChannel === "telegram" && !connectToken.trim())}
            >
              {connecting ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-3.5" />}
              {t("agentProfiles.channels.connect", "ربط القناة")}
            </Button>
          </div>
          {connectChannel === "whatsapp" && (
            <p className="mt-2 text-[10.5px] text-muted-foreground">
              {t("agentProfiles.channels.whatsappNext", "بعد الإنشاء امسح QR من صفحة واتساب.")}
            </p>
          )}
        </form>
      )}

      {connectUrl && (
        <a href={connectUrl} className="text-xs font-semibold text-primary hover:underline">
          {t("agentProfiles.channels.finishQr", "إكمال مسح QR")}
        </a>
      )}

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
      ) : slots.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {t("agentProfiles.channels.empty", "لا توجد قنوات متاحة")}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          {section(t("agentProfiles.channels.boundSection", "مربوط"), bound, "bound")}
          {bound.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              {t("agentProfiles.channels.noneBound", "مفيش قناة مربوطة بالوكيل ده")}
            </div>
          )}
          {section(t("agentProfiles.channels.availableSection", "متاح للربط"), available, "available")}
          {section(t("agentProfiles.channels.takenSection", "عند وكلاء آخرين"), taken, "taken")}
        </div>
      )}
    </div>
  );
};

export default AgentChannelsTab;
