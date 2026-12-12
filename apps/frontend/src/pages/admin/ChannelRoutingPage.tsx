import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AlertCircle, GitFork, Loader2, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/utils";
import ChannelSettingsDialog, { type ChannelPolicy } from "./channel-routing/ChannelSettingsDialog";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { CHANNELS, MESSAGING_CHANNELS, WORKSPACE_CHANNELS, type ChannelDef } from "./channel-routing/catalog";
import { ChannelGroupRow, ChannelRow, SessionRow } from "./channel-routing/ChannelRow";
import { apiFetch, buildAgentChannelUpdates } from "./channel-routing/api";
import type { AgentOption, AgentSummary, ChannelConfig, ChannelConnection, ChannelTimingSettings, Snapshot, WhatsAppSessionRouting } from "./channel-routing/types";
import { apiClient } from "../../services/apiClient";

const CONTAINER = "mx-auto w-full max-w-[1200px] p-3 sm:p-5";
const SURFACE = "overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs";
const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 border-t border-border/70 bg-muted/20 px-3 py-1.5 text-[10.5px] font-medium text-muted-foreground sm:grid-cols-[minmax(0,1fr)_248px_56px_32px] sm:px-4";

export default function ChannelRoutingPage() {
  const { t, i18n } = useTranslation();
  const dir = String(i18n.language || "ar").startsWith("ar") ? "rtl" : "ltr";

  // t() is typed string | null; attribute props need a plain string.
  const tr = (key: string) => String(t(key));

  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [configs, setConfigs] = useState<ChannelConfig[]>([]);
  const [sessions, setSessions] = useState<WhatsAppSessionRouting[]>([]);
  const [channelReply, setChannelReply] = useState<Record<string, boolean>>({});
  const [autoReply, setAutoReply] = useState(true);
  const [paused, setPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState("");
  const [policy, setPolicy] = useState<Record<string, ChannelPolicy>>({});
  // Server truth about attached accounts - read only, never part of the save.
  const [connections, setConnections] = useState<Record<string, ChannelConnection>>({});
  // Dialog edits wait for the page save - one save model, one dirty state.
  const [timingDrafts, setTimingDrafts] = useState<Record<string, ChannelTimingSettings>>({});
  const [baseline, setBaseline] = useState<Snapshot | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingsChannel, setSettingsChannel] = useState<string | null>(null);

  // Stable reference so `load` never re-subscribes on unrelated re-renders.
  const tRef = useRef(t);
  tRef.current = t;

  const activeAgents = useMemo<AgentOption[]>(
    () => agents.filter((agent) => agent.status === "ACTIVE").map(({ id, name }) => ({ id, name })),
    [agents],
  );

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      // Fail closed: all four global flags must load together, otherwise the UI
      // would show invented defaults and then persist them on the next save.
      const [agentsRes, autoReplyRes, replyRes, pauseRes] = await Promise.all([
        apiFetch<{ agents?: AgentSummary[] }>("/agent-manager/agents"),
        apiFetch<{ autoReplyEnabled?: boolean }>("/agent-manager/auto-reply"),
        apiFetch<{ channels?: Record<string, boolean> }>("/agent-manager/channel-reply"),
        apiFetch<{ paused?: boolean; pauseReason?: string | null }>("/agent-manager/pause"),
      ]);

      const agentList = agentsRes.agents || [];
      const replyFlags = replyRes.channels || {};
      const nextReply: Record<string, boolean> = {};
      CHANNELS.forEach((channel) => {
        nextReply[channel.key] = replyFlags[channel.key] !== false;
      });

      const nextConfigs: ChannelConfig[] = CHANNELS.map((channel) => {
        const owner = agentList.find(
          (agent) =>
            agent.status === "ACTIVE" &&
            (agent.allowedChannels || []).some((value) => value.toUpperCase() === channel.key),
        );
        return { channel: channel.key, agentId: owner?.id ?? null };
      });

      const nextAutoReply = autoReplyRes.autoReplyEnabled !== false;
      const nextPaused = pauseRes.paused === true;
      const nextReason = pauseRes.pauseReason || "";

      const [sessionsRes, policyRes, connectionsRes] = await Promise.allSettled([
        apiFetch<{ sessions?: WhatsAppSessionRouting[] }>("/agent-manager/whatsapp-sessions"),
        apiFetch<{ channels?: Record<string, ChannelPolicy> }>("/agent-manager/reply-policy"),
        apiFetch<{ channels?: Record<string, ChannelConnection> }>("/agent-manager/channel-connections"),
      ]);
      const nextSessions: WhatsAppSessionRouting[] =
        sessionsRes.status === "fulfilled"
          ? (sessionsRes.value.sessions || []).map((session) => ({ ...session, autoReply: session.autoReply !== false }))
          : [];
      const nextPolicy = policyRes.status === "fulfilled" ? policyRes.value.channels || {} : {};
      const nextConnections = connectionsRes.status === "fulfilled" ? connectionsRes.value.channels || {} : {};

      setAgents(agentList);
      setConfigs(nextConfigs);
      setSessions(nextSessions);
      setChannelReply(nextReply);
      setAutoReply(nextAutoReply);
      setPaused(nextPaused);
      setPauseReason(nextReason);
      setPolicy(nextPolicy);
      setConnections(nextConnections);
      setTimingDrafts({});
      setBaseline({
        configs: nextConfigs,
        sessions: nextSessions,
        channelReply: nextReply,
        autoReplyEnabled: nextAutoReply,
        agentPaused: nextPaused,
        pauseReason: nextReason,
        timingDrafts: {},
      });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tRef.current("aiHub.channelRouting.loadFailed"));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = useMemo<Snapshot>(
    () => ({
      configs,
      sessions,
      channelReply,
      autoReplyEnabled: autoReply,
      agentPaused: paused,
      pauseReason,
      timingDrafts,
    }),
    [configs, sessions, channelReply, autoReply, paused, pauseReason, timingDrafts],
  );

  const dirty = useMemo(
    () => Boolean(baseline) && JSON.stringify(current) !== JSON.stringify(baseline),
    [baseline, current],
  );

  const isChannelDirty = useCallback(
    (config: ChannelConfig) => {
      if (!baseline) return false;
      const before = baseline.configs.find((item) => item.channel === config.channel);
      return (
        (before?.agentId ?? null) !== (config.agentId ?? null) ||
        baseline.channelReply[config.channel] !== channelReply[config.channel] ||
        JSON.stringify(timingDrafts[config.channel] ?? null) !==
          JSON.stringify(baseline.timingDrafts[config.channel] ?? null)
      );
    },
    [baseline, channelReply, timingDrafts],
  );

  const isSessionDirty = useCallback(
    (session: WhatsAppSessionRouting) => {
      if (!baseline) return false;
      const before = baseline.sessions.find((item) => item.id === session.id);
      if (!before) return false;
      return (
        (before.agentId ?? null) !== (session.agentId ?? null) ||
        (before.autoReply !== false) !== (session.autoReply !== false)
      );
    },
    [baseline],
  );

  const setAgent = (channel: string, agentId: string | null) =>
    setConfigs((prev) => prev.map((item) => (item.channel === channel ? { ...item, agentId } : item)));

  const setSessionAgent = (sessionId: string, agentId: string | null) =>
    setSessions((prev) => prev.map((item) => (item.id === sessionId ? { ...item, agentId } : item)));

  const setSessionReply = (sessionId: string, enabled: boolean) =>
    setSessions((prev) => prev.map((item) => (item.id === sessionId ? { ...item, autoReply: enabled } : item)));

  const setChannelReplyEnabled = (channel: string, enabled: boolean) =>
    setChannelReply((prev) => ({ ...prev, [channel]: enabled }));

  const assignAll = (agentId: string) => {
    const next = agentId || null;
    setConfigs((prev) => prev.map((item) => ({ ...item, agentId: next })));
    setSessions((prev) => prev.map((item) => ({ ...item, agentId: next })));
  };

  const reset = () => {
    if (!baseline) return;
    setConfigs(baseline.configs.map((item) => ({ ...item })));
    setSessions(baseline.sessions.map((item) => ({ ...item })));
    setChannelReply({ ...baseline.channelReply });
    setAutoReply(baseline.autoReplyEnabled);
    setPaused(baseline.agentPaused);
    setPauseReason(baseline.pauseReason);
    setTimingDrafts({ ...baseline.timingDrafts });
  };

  const save = async () => {
    if (!baseline) return;
    setSaving(true);
    const tasks: Promise<unknown>[] = [];

    // 1. Routing lives on the agent - one PUT per agent, never a racing loop.
    const assignments = configs.map((config) => ({
      channel: config.channel,
      before: baseline.configs.find((item) => item.channel === config.channel)?.agentId ?? null,
      after: config.agentId,
    }));
    buildAgentChannelUpdates(agents, assignments).forEach((update) => {
      tasks.push(
        apiFetch(`/agent-manager/agents/${update.agentId}`, {
          method: "PUT",
          body: JSON.stringify({ allowedChannels: update.allowedChannels }),
        }),
      );
    });

    // 2. Per-number WhatsApp routing.
    sessions.filter(isSessionDirty).forEach((session) => {
      tasks.push(
        apiFetch(`/agent-manager/whatsapp-sessions/${session.id}`, {
          method: "PUT",
          body: JSON.stringify({ agentId: session.agentId ?? null, autoReply: session.autoReply !== false }),
        }),
      );
    });

    // 2b. Reply timing staged from the per-channel dialog.
    Object.entries(timingDrafts).forEach(([channel, settings]) => {
      tasks.push(
        apiFetch("/agent-manager/reply-policy", {
          method: "PUT",
          body: JSON.stringify({ channel, ...settings }),
        }),
      );
    });

    // 3. Global switches - only when they actually changed.
    if (autoReply !== baseline.autoReplyEnabled) {
      tasks.push(apiFetch("/agent-manager/auto-reply", { method: "PUT", body: JSON.stringify({ enabled: autoReply }) }));
    }
    if (paused !== baseline.agentPaused || pauseReason !== baseline.pauseReason) {
      tasks.push(
        apiFetch("/agent-manager/pause", {
          method: "PUT",
          body: JSON.stringify({ paused, reason: paused ? pauseReason : null }),
        }),
      );
    }
    if (CHANNELS.some((channel) => channelReply[channel.key] !== baseline.channelReply[channel.key])) {
      tasks.push(
        apiFetch("/agent-manager/channel-reply", { method: "PUT", body: JSON.stringify({ channels: channelReply }) }),
      );
    }

    // 4. Executive assistant default agent.
    const dashboard = configs.find((config) => config.channel === "DASHBOARD");
    const dashboardBefore = baseline.configs.find((config) => config.channel === "DASHBOARD")?.agentId ?? null;
    if (dashboard?.agentId && dashboard.agentId !== dashboardBefore) {
      const target = agents.find((agent) => agent.id === dashboard.agentId);
      if (target) {
        tasks.push(apiClient.put("/ai/chat/default-agent", { agentSlug: target.slug || target.id }).catch(() => undefined));
      }
    }

    try {
      const results = await Promise.allSettled(tasks);
      const failed = results.filter((result) => result.status === "rejected").length;
      await load(true);
      if (failed > 0) {
        toast.error(t("aiHub.channelRouting.saveFailed"));
      } else {
        toast.success(t("aiHub.channelRouting.saved"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("aiHub.channelRouting.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Pending edits must never vanish silently: browser unload + in-app links.
  const saveRef = useRef(save);
  saveRef.current = save;

  useUnsavedChanges({ hasUnsavedChanges: dirty && !saving });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (dirty && !saving) saveRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty, saving]);

  useEffect(() => {
    if (!dirty || saving) return;
    const guardNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href") || "";
      if (!href || href.startsWith("#") || /^https?:/i.test(href)) return;
      if (window.confirm(String(tRef.current("aiHub.channelRouting.unsavedConfirm")))) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    document.addEventListener("click", guardNavigation, true);
    return () => document.removeEventListener("click", guardNavigation, true);
  }, [dirty, saving]);

  const applyChannelTiming = (settings: ChannelTimingSettings) => {
    if (!settingsChannel) return;
    setTimingDrafts((prev) => ({ ...prev, [settingsChannel]: settings }));
    setSettingsChannel(null);
  };

  const settingsLabel = (() => {
    if (!settingsChannel) return "";
    const def = CHANNELS.find((channel) => channel.key === settingsChannel);
    if (!def) return settingsChannel;
    return dir === "rtl" ? def.labelAr : def.label;
  })();

  const dialogPolicy = (() => {
    if (!settingsChannel) return null;
    const draft = timingDrafts[settingsChannel];
    const saved = policy[settingsChannel];
    if (!draft) return saved ?? null;
    return { ...(saved ?? {}), ...draft, channel: settingsChannel, isCustom: true } as ChannelPolicy;
  })();

  if (loading && !baseline) {
    return (
      <div dir={dir} className={CONTAINER}>
        <div className="flex h-64 items-center justify-center rounded-xl border border-border/70 bg-card">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (error && !baseline) {
    return (
      <div dir={dir} className={CONTAINER}>
        <div className="rounded-xl border border-destructive/40 bg-card p-4">
          <p className="flex items-start gap-2 text-[12.5px] text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
          <Button variant="outline" size="sm" className="mt-3 h-8 text-xs" onClick={() => load()}>
            {t("aiHub.channelRouting.retry")}
          </Button>
        </div>
      </div>
    );
  }

  const replyLabel = t("aiHub.channelRouting.reply");
  const renderChannel = (def: ChannelDef) => {
    const config = configs.find((item) => item.channel === def.key) ?? { channel: def.key, agentId: null };
    const numberedWhatsApp = def.key === "WHATSAPP" && sessions.length > 0;

    return (
      <Fragment key={def.key}>
        {numberedWhatsApp ? (
          <ChannelGroupRow def={def} count={sessions.length} />
        ) : (
          <ChannelRow
            config={config}
            def={def}
            agents={activeAgents}
            connection={connections[def.key] ?? null}
            replyEnabled={channelReply[def.key] !== false}
            modified={isChannelDirty(config)}
            hasCustomPolicy={Boolean(policy[def.key]?.isCustom || timingDrafts[def.key])}
            onAgentChange={(agentId) => setAgent(def.key, agentId)}
            onReplyToggle={(enabled) => setChannelReplyEnabled(def.key, enabled)}
            onOpenSettings={() => setSettingsChannel(def.key)}
          />
        )}
        {numberedWhatsApp &&
          sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              agents={activeAgents}
              modified={isSessionDirty(session)}
              onAgentChange={(agentId) => setSessionAgent(session.id, agentId)}
              onReplyToggle={(enabled) => setSessionReply(session.id, enabled)}
              onOpenSettings={() => setSettingsChannel("WHATSAPP")}
            />
          ))}
      </Fragment>
    );
  };

  return (
    <div dir={dir} className={CONTAINER}>
      <section data-surface="channel-routing" className={SURFACE}>
        <header className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:gap-2.5 sm:px-4">
          <span className="hidden size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-muted/40 text-foreground/70 sm:grid">
            <GitFork className="size-4" aria-hidden="true" />
          </span>
          <h2 className="me-auto hidden min-w-0 truncate text-[15px] font-semibold tracking-tight text-foreground sm:block">
            {t("aiHub.channelRouting.title")}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={reset}
            disabled={!dirty || saving}
            className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <Undo2 className="size-3.5" aria-hidden="true" />
            {t("aiHub.channelRouting.reset")}
          </Button>
          <Button size="sm" onClick={save} disabled={!dirty || saving} className="h-8 gap-1.5 px-3 text-xs" title="Ctrl+S / ⌘S">
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-3.5" aria-hidden="true" />
            )}
            {t("aiHub.channelRouting.save")}
          </Button>
        </header>

        {error && (
          <div className="flex items-center gap-2 border-t border-destructive/30 bg-destructive/5 px-3 py-1.5 text-[11.5px] text-destructive sm:px-4">
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{error}</span>
            <button type="button" onClick={() => load()} className="shrink-0 text-[11px] font-medium underline">
              {t("aiHub.channelRouting.retry")}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 bg-muted/20 px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2">
            <Switch
              size="sm"
              checked={autoReply}
              onCheckedChange={setAutoReply}
              aria-label={tr("aiHub.channelRouting.autoReply")}
            />
            <span className={cn("text-[11.5px] font-medium", autoReply ? "text-foreground" : "text-muted-foreground")}>
              {t("aiHub.channelRouting.autoReply")}
            </span>
          </div>
          <span className="hidden h-4 w-px bg-border/70 sm:block" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <Switch
              size="sm"
              checked={paused}
              onCheckedChange={setPaused}
              aria-label={tr("aiHub.channelRouting.agentPause")}
              className="data-checked:bg-warning"
            />
            <span className={cn("text-[11.5px] font-medium", paused ? "text-warning" : "text-foreground")}>
              {t("aiHub.channelRouting.agentPause")}
            </span>
          </div>

          {activeAgents.length > 0 && (
            <div className="flex w-full items-center gap-2 sm:ms-auto sm:w-auto">
              <span className="shrink-0 text-[11px] text-muted-foreground">{t("aiHub.channelRouting.assignAll")}</span>
              <Select value="" onValueChange={(next: string | null) => assignAll(next ?? "")}>
                <SelectTrigger
                  size="sm"
                  aria-label={tr("aiHub.channelRouting.assignAll")}
                  className="h-7 w-full text-[11px] sm:w-36"
                >
                  <SelectValue placeholder={t("aiHub.channelRouting.assignAllPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">{t("aiHub.channelRouting.noRouting")}</SelectItem>
                  {activeAgents.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.name || agent.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {paused && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 bg-warning/10 px-3 py-1.5 sm:px-4">
            <AlertCircle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
            <Input
              value={pauseReason}
              onChange={(event) => setPauseReason(event.target.value)}
              placeholder={tr("aiHub.channelRouting.pauseReasonPlaceholder")}
              aria-label={tr("aiHub.channelRouting.pauseReasonPlaceholder")}
              className="h-7 max-w-xs flex-1 text-[11.5px]"
            />
            <span className="text-[11px] text-muted-foreground">{t("aiHub.channelRouting.pauseReasonHint")}</span>
          </div>
        )}

        {activeAgents.length === 0 && (
          <p className="border-t border-border/70 bg-muted/20 px-3 py-2 text-[11.5px] text-muted-foreground sm:px-4">
            {t("aiHub.channelRouting.emptyState")}
          </p>
        )}

        <div className={COLUMNS} aria-hidden="true">
          <span>{t("aiHub.channelRouting.channel")}</span>
          <span className="hidden text-start sm:block">{t("aiHub.channelRouting.agent")}</span>
          <span className="hidden text-center sm:block">{replyLabel}</span>
        </div>

        <div className="border-t border-border/70">
          <p className="border-b border-border/70 bg-muted/10 px-3 py-1 text-[10.5px] font-semibold text-muted-foreground sm:px-4">
            {t("aiHub.channelRouting.groupMessaging")}
          </p>
          <div className="divide-y divide-border/70">{MESSAGING_CHANNELS.map(renderChannel)}</div>
        </div>

        <div className="border-t border-border/70">
          <p className="border-b border-border/70 bg-muted/10 px-3 py-1 text-[10.5px] font-semibold text-muted-foreground sm:px-4">
            {t("aiHub.channelRouting.groupWorkspace")}
          </p>
          <div className="divide-y divide-border/70">{WORKSPACE_CHANNELS.map(renderChannel)}</div>
        </div>
      </section>

      <ChannelSettingsDialog
        open={settingsChannel !== null}
        channelLabel={settingsLabel}
        policy={dialogPolicy}
        onClose={() => setSettingsChannel(null)}
        onSave={applyChannelTiming}
      />
    </div>
  );
}
