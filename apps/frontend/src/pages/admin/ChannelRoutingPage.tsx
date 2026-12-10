import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, Save, GitFork, MessageSquareOff, MessageSquare, Undo2, Pause, Play, AlertCircle, Clock, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { apiClient } from "../../services/apiClient";

interface AgentSummary {
  id: string;
  slug?: string;
  name: string;
  role: string;
  status: string;
  allowedChannels: string[];
  allowedTools: string[];
}

interface WhatsAppSessionRouting {
  id: string;
  name: string;
  phoneNumber: string | null;
  status: string;
  agentId: string | null;
  autoReply: boolean;
  aiEnabled: boolean;
  isDefault: boolean;
  provider?: string;
}

interface ChannelConfig {
  channel: string;
  label: string;
  labelAr?: string;
  description?: string;
  descriptionAr?: string;
  icon: string;
  agentId: string | null;
  toolName: string;
  toolActive: boolean;
  replyEnabled: boolean;
}

interface ReplyPolicy {
  replyDelaySeconds: number;
  humanPauseMinutes: number;
  workingHoursEnabled: boolean;
  workingHours: Record<string, { enabled: boolean; start: string; end: string } | string> | null;
  timezone: string;
  isOpenNow?: boolean;
}

const POLICY_DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
const POLICY_TIMEZONE_FALLBACK = "Africa/Cairo";

function readDayWindow(workingHours: ReplyPolicy["workingHours"]) {
  if (!workingHours) return { days: [] as string[], start: "09:00", end: "18:00", timezone: POLICY_TIMEZONE_FALLBACK };
  const days = POLICY_DAYS.filter((day) => {
    const entry = workingHours[day];
    return Boolean(entry && typeof entry === "object" && entry.enabled);
  });
  const firstWindow = POLICY_DAYS.map((day) => workingHours[day]).find(
    (entry) => entry && typeof entry === "object" && entry.start && entry.end
  ) as { start?: string; end?: string } | undefined;
  const storedTimezone = typeof workingHours["timezone"] === "string" && workingHours["timezone"].trim()
    ? workingHours["timezone"]
    : POLICY_TIMEZONE_FALLBACK;
  return {
    days,
    start: firstWindow?.start || "09:00",
    end: firstWindow?.end || "18:00",
    timezone: storedTimezone,
  };
}

function buildWorkingHours(days: string[], start: string, end: string, timezone: string) {
  const payload: Record<string, unknown> = { timezone: timezone || POLICY_TIMEZONE_FALLBACK };
  POLICY_DAYS.forEach((day) => {
    payload[day] = { enabled: days.includes(day), start, end };
  });
  return payload as ReplyPolicy["workingHours"];
}

const CHANNELS: {
  key: string;
  label: string;
  labelAr?: string;
  description?: string;
  descriptionAr?: string;
  icon: string;
  tool: string;
}[] = [
  { key: "MESSENGER", label: "Messenger", labelAr: "ماسنجر (Messenger)", icon: "💬", tool: "facebook.reply" },
  { key: "WHATSAPP", label: "WhatsApp", labelAr: "واتساب (WhatsApp)", icon: "💚", tool: "whatsapp.send" },
  { key: "INSTAGRAM", label: "Instagram", labelAr: "انستغرام (Instagram)", icon: "📸", tool: "" },
  { key: "TELEGRAM", label: "Telegram", labelAr: "تيليجرام (Telegram)", icon: "✈️", tool: "" },
  { key: "WEB_CHAT", label: "Web Chat", labelAr: "شات الموقع (Web Chat)", icon: "🌐", tool: "" },
  {
    key: "DASHBOARD",
    label: "Executive Assistant (Dashboard)",
    labelAr: "المساعد التنفيذي (لوحة التحكم)",
    description: "The agent you link here is the one responding in Executive Assistant (Ctrl+J)",
    descriptionAr: "الوكيل اللي بتربطه هنا هو نفسه اللي بيرد في المساعد التنفيذي (Ctrl+J)",
    icon: "🖥️",
    tool: "",
  },
  {
    key: "MARKETING_STUDIO",
    label: "Marketing Studio",
    labelAr: "استوديو التسويق الذكي (Marketing Studio)",
    icon: "🎯",
    tool: "facebook_ad_create_full_draft",
  },
  {
    key: "INVENTORY_STUDIO",
    label: "Inventory & Products Studio",
    labelAr: "استوديو المنتجات والمخزون الذكي (Inventory Studio)",
    icon: "📦",
    tool: "inventory_check",
  },
];

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { ...tokenManager.createAuthHeaders(), "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.error || data.message || `Error ${res.status}`);
  return data as T;
}

export default function ChannelRoutingPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language === "ar";
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [channelConfigs, setChannelConfigs] = useState<ChannelConfig[]>([]);
  const [whatsappSessions, setWhatsappSessions] = useState<WhatsAppSessionRouting[]>([]);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);
  const [channelReply, setChannelReply] = useState<Record<string, boolean>>({});
  const [agentPaused, setAgentPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState("");
  const [policy, setPolicy] = useState<ReplyPolicy | null>(null);
  const [policyDays, setPolicyDays] = useState<string[]>([]);
  const [policyWindow, setPolicyWindow] = useState({ start: "09:00", end: "18:00" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dirtyChannels, setDirtyChannels] = useState<Set<string>>(new Set());
  const [dirtySessionIds, setDirtySessionIds] = useState<Set<string>>(new Set());
  const initialConfigsRef = React.useRef<string | null>(null);
  const initialSessionsRef = React.useRef<string | null>(null);
  const initialPolicyRef = React.useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ agents: AgentSummary[] }>("/agent-manager/agents");
      const agentsList = data.agents || [];
      setAgents(agentsList);

      const activeAgents = agentsList.filter((a) => a.status === "ACTIVE");
      const autoReplyResp = await apiFetch<{ autoReplyEnabled: boolean }>("/agent-manager/auto-reply").catch(() => ({ autoReplyEnabled: false }));
      setAutoReplyEnabled(autoReplyResp.autoReplyEnabled !== false);
      const channelReplyResp = await apiFetch<{ channels: Record<string, boolean> }>("/agent-manager/channel-reply").catch(() => ({ channels: {} as Record<string, boolean> }));
      const channelFlags = channelReplyResp.channels || {};
      setChannelReply(channelFlags);
      const pauseResp = await apiFetch<{ paused: boolean; pauseReason: string | null }>("/agent-manager/pause").catch(() => ({ paused: false, pauseReason: null }));
      setAgentPaused(pauseResp.paused === true);
      setPauseReason(pauseResp.pauseReason || "");
      const policyResp = await apiFetch<{ policy: ReplyPolicy }>("/agent-manager/reply-policy").catch(() => null);
      if (policyResp?.policy) {
        setPolicy(policyResp.policy);
        initialPolicyRef.current = JSON.stringify(policyResp.policy);
        const window = readDayWindow(policyResp.policy.workingHours);
        setPolicyDays(window.days);
        setPolicyWindow({ start: window.start, end: window.end });
      }
      let defaultCopilotSlug = "executive-assistant-agent";
      try {
        const defRes = await apiClient.get<any>("/ai/chat/default-agent");
        if (defRes.data?.defaultAgentSlug) {
          defaultCopilotSlug = defRes.data.defaultAgentSlug;
        }
      } catch (_) {}

      const configs: ChannelConfig[] = CHANNELS.map((ch) => {
        let assigned = activeAgents.find((a) =>
          (a.allowedChannels || []).map((c) => c.toUpperCase()).includes(ch.key)
        );
        // Fallback default for Dashboard / Copilot: company default copilot agent
        if (!assigned && ch.key === "DASHBOARD") {
          assigned = activeAgents.find((a) => a.slug === defaultCopilotSlug || a.id === defaultCopilotSlug || a.role === "EXECUTIVE_ASSISTANT");
        }
        // Fallback default for Marketing Studio: media buyer agent if not explicitly claimed
        if (!assigned && ch.key === "MARKETING_STUDIO") {
          assigned = activeAgents.find((a) => a.role === "MEDIA_BUYER");
        }
        // Fallback default for Inventory Studio: inventory agent if not explicitly claimed
        if (!assigned && ch.key === "INVENTORY_STUDIO") {
          assigned = activeAgents.find((a) => a.role === "INVENTORY" || a.role === "INVENTORY_PRICING");
        }
        const assignedAgent = assigned ? activeAgents.find((a) => a.id === assigned.id) : null;
        return {
          channel: ch.key,
          label: ch.label,
          labelAr: ch.labelAr,
          description: ch.description,
          descriptionAr: ch.descriptionAr,
          icon: ch.icon,
          agentId: assigned?.id || null,
          toolName: ch.tool,
          toolActive: !ch.tool || (assignedAgent
            ? (assignedAgent.allowedTools || []).includes(ch.tool)
            : activeAgents.some((a) => (a.allowedTools || []).includes(ch.tool))),
          replyEnabled: channelFlags[ch.key] !== false,
        };
      });
      setChannelConfigs(configs);
      initialConfigsRef.current = JSON.stringify(configs);
      setDirtyChannels(new Set());

      // Load WhatsApp sessions with dedicated agent routing
      try {
        const sessionsResp = await apiFetch<{ sessions: WhatsAppSessionRouting[] }>("/agent-manager/whatsapp-sessions");
        const waSessions = sessionsResp.sessions || [];
        setWhatsappSessions(waSessions);
        initialSessionsRef.current = JSON.stringify(waSessions);
        setDirtySessionIds(new Set());
      } catch (_) {
        setWhatsappSessions([]);
        initialSessionsRef.current = JSON.stringify([]);
        setDirtySessionIds(new Set());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("aiHub.channelRouting.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAgentChange = (channel: string, agentId: string) => {
    setChannelConfigs((prev) =>
      prev.map((c) => {
        if (c.channel !== channel) return c;
        const targetAgent = agents.find((a) => a.id === agentId);
        const toolActive = !c.toolName || (targetAgent
          ? (targetAgent.allowedTools || []).includes(c.toolName)
          : agents.some((a) => a.status === "ACTIVE" && (a.allowedTools || []).includes(c.toolName)));
        return { ...c, agentId: agentId || null, toolActive };
      })
    );
    setDirtyChannels((prev) => new Set(prev).add(channel));
    setDirty(true);
  };

  const handleSessionAgentChange = (sessionId: string, agentId: string) => {
    setWhatsappSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, agentId: agentId || null } : s))
    );
    setDirtySessionIds((prev) => new Set(prev).add(sessionId));
    setDirty(true);
  };

  const handleSessionReplyToggle = (sessionId: string, autoReply: boolean) => {
    setWhatsappSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, autoReply } : s))
    );
    setDirtySessionIds((prev) => new Set(prev).add(sessionId));
    setDirty(true);
  };

  const handleAutoReplyToggle = (enabled: boolean) => {
    setAutoReplyEnabled(enabled);
    setDirty(true);
  };

  const handleChannelReplyToggle = (channel: string, enabled: boolean) => {
    setChannelReply((prev) => ({ ...prev, [channel]: enabled }));
    setDirty(true);
  };

  const handlePauseToggle = (paused: boolean) => {
    setAgentPaused(paused);
    setDirty(true);
  };

  const handleAssignAll = (agentId: string) => {
    const targetAgent = agents.find((a) => a.id === agentId);
    setChannelConfigs((prev) => prev.map((c) => ({
      ...c,
      agentId: agentId || null,
      toolActive: !c.toolName || (targetAgent
        ? (targetAgent.allowedTools || []).includes(c.toolName)
        : agents.some((a) => a.status === "ACTIVE" && (a.allowedTools || []).includes(c.toolName))),
    })));
    setDirtyChannels(new Set(CHANNELS.map((c) => c.key)));
    setWhatsappSessions((prev) =>
      prev.map((s) => ({
        ...s,
        agentId: agentId || null,
      }))
    );
    setDirtySessionIds(new Set(whatsappSessions.map((s) => s.id)));
    setDirty(true);
  };

  const handleReset = () => {
    if (initialConfigsRef.current) setChannelConfigs(JSON.parse(initialConfigsRef.current));
    if (initialSessionsRef.current) setWhatsappSessions(JSON.parse(initialSessionsRef.current));
    if (initialPolicyRef.current) {
      const restored: ReplyPolicy = JSON.parse(initialPolicyRef.current);
      setPolicy(restored);
      const window = readDayWindow(restored.workingHours);
      setPolicyDays(window.days);
      setPolicyWindow({ start: window.start, end: window.end });
    }
    setChannelReply({});
    setDirtyChannels(new Set());
    setDirtySessionIds(new Set());
    setDirty(false);
  };

  const updatePolicy = (patch: Partial<ReplyPolicy>) => {
    setPolicy((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const togglePolicyDay = (day: string) => {
    setPolicyDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
    setDirty(true);
  };

  const handleSave = async () => {
    if (policy?.workingHoursEnabled && policyDays.length === 0) {
      toast.error(t("aiHub.channelRouting.pickOneDay", "اختر يوم واحد على الأقل"));
      return;
    }
    setSaving(true);
    try {
      // Reply timing first: these are plain DB settings, saved even when the AI
      // service is unreachable and the channel/agent writes below can't land.
      if (policy) {
        await apiFetch("/agent-manager/reply-policy", {
          method: "PUT",
          body: JSON.stringify({
            replyDelaySeconds: policy.replyDelaySeconds,
            humanPauseMinutes: policy.humanPauseMinutes,
            workingHoursEnabled: policy.workingHoursEnabled,
            workingHours: buildWorkingHours(
              policyDays,
              policyWindow.start,
              policyWindow.end,
              policy.timezone,
            ),
          }),
        });
      }
      const agentMap = new Map(agents.filter((a) => a.status === "ACTIVE").map((a) => [a.id, { ...a }]));
      for (const config of channelConfigs) {
        const prevAgent = [...agentMap.values()].find((a) =>
          (a.allowedChannels || []).map((c) => c.toUpperCase()).includes(config.channel)
        );
        if (prevAgent && prevAgent.id !== config.agentId) {
          const updated = (prevAgent.allowedChannels || []).filter(
            (c) => c.toUpperCase() !== config.channel
          );
          await apiFetch(`/agent-manager/agents/${prevAgent.id}`, {
            method: "PUT",
            body: JSON.stringify({ allowedChannels: updated }),
          });
          agentMap.set(prevAgent.id, { ...prevAgent, allowedChannels: updated });
        }
        if (config.agentId) {
          const target = agentMap.get(config.agentId);
          if (target) {
            const current = (target.allowedChannels || []).map((c) => c.toUpperCase());
            if (!current.includes(config.channel)) {
              const updated = [...(target.allowedChannels || []), config.channel];
              await apiFetch(`/agent-manager/agents/${config.agentId}`, {
                method: "PUT",
                body: JSON.stringify({ allowedChannels: updated }),
              });
              agentMap.set(config.agentId, { ...target, allowedChannels: updated });
            }
          }
        }
      }

      // Persist default copilot agent if DASHBOARD routing was set or updated
      const dashboardConfig = channelConfigs.find((c) => c.channel === "DASHBOARD");
      if (dashboardConfig?.agentId) {
        const targetAgent = agents.find((a) => a.id === dashboardConfig.agentId);
        const resolvedSlug = targetAgent?.slug || (targetAgent?.role ? `${targetAgent.role.toLowerCase().replace(/_/g, '-')}-agent` : dashboardConfig.agentId);
        if (resolvedSlug) {
          await apiClient.put("/ai/chat/default-agent", { agentSlug: resolvedSlug }).catch(() => {});
        }
      }

      // Save individual WhatsApp sessions routing
      for (const session of whatsappSessions) {
        if (dirtySessionIds.has(session.id)) {
          await apiFetch(`/agent-manager/whatsapp-sessions/${session.id}`, {
            method: "PUT",
            body: JSON.stringify({
              agentId: session.agentId || null,
              autoReply: session.autoReply !== false,
            }),
          });
        }
      }

      await apiFetch("/agent-manager/auto-reply", {
        method: "PUT",
        body: JSON.stringify({ enabled: autoReplyEnabled }),
      });
      await apiFetch("/agent-manager/pause", {
        method: "PUT",
        body: JSON.stringify({ paused: agentPaused, reason: agentPaused ? pauseReason : null }),
      });
      const replyMap: Record<string, boolean> = {};
      CHANNELS.forEach((ch) => {
        replyMap[ch.key] = channelReply[ch.key] !== false;
      });
      await apiFetch("/agent-manager/channel-reply", {
        method: "PUT",
        body: JSON.stringify({ channels: replyMap }),
      });
      toast.success(t("aiHub.channelRouting.saved"));
      setDirty(false);
      setDirtyChannels(new Set());
      setDirtySessionIds(new Set());
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("aiHub.channelRouting.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <GitFork className="size-5 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">{t("aiHub.channelRouting.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("aiHub.channelRouting.subtitle")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleReset} disabled={!dirty || saving} className="gap-1.5">
            <Undo2 className="size-4" />
            {t("aiHub.channelRouting.reset")}
          </Button>
          <Button onClick={handleSave} disabled={!dirty || saving} className="gap-2">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {t("aiHub.channelRouting.save")}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className={agentPaused ? "border-warning" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                {agentPaused ? <Pause className="size-4 text-warning" /> : <Play className="size-4 text-success" />}
                {t("aiHub.channelRouting.agentPause")}
              </CardTitle>
              <CardDescription>
                {agentPaused
                  ? t("aiHub.channelRouting.pausedBody")
                  : t("aiHub.channelRouting.resumeBody")}
              </CardDescription>
            </div>
            <Switch checked={agentPaused} onCheckedChange={handlePauseToggle} />
          </div>
        </CardHeader>
        {agentPaused && (
          <CardContent>
            <Input
              value={pauseReason}
              onChange={(e) => { setPauseReason(e.target.value); setDirty(true); }}
              placeholder={t("aiHub.channelRouting.pauseReasonPlaceholder") as string}
              className="max-w-md"
            />
            <p className="text-xs text-muted-foreground mt-2">{t("aiHub.channelRouting.pauseReasonHint")}</p>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Timer className="size-4 text-primary" />
              {t("aiHub.channelRouting.replyPolicy", "إعدادات الرد")}
            </CardTitle>
            {policy?.workingHoursEnabled && (
              <Badge variant={policy.isOpenNow ? "default" : "secondary"} className="font-normal">
                {policy.isOpenNow
                  ? t("aiHub.channelRouting.openNow", "مفتوح الآن")
                  : t("aiHub.channelRouting.closedNow", "مغلق الآن")}
              </Badge>
            )}
          </div>
        </CardHeader>
        {policy && (
          <>
            <CardContent className="flex flex-wrap items-start gap-x-8 gap-y-4 p-4 pt-0">
              <div className="min-w-[176px] space-y-1.5">
                <label htmlFor="ai-reply-delay" className="text-xs font-medium text-muted-foreground">
                  {t("aiHub.channelRouting.replyDelay", "تأخير الرد")}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="ai-reply-delay"
                    type="number"
                    min={0}
                    max={120}
                    inputMode="numeric"
                    value={policy.replyDelaySeconds}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      updatePolicy({ replyDelaySeconds: Math.min(Math.max(Number.isFinite(next) ? next : 0, 0), 120) });
                    }}
                    className="w-24 tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.seconds", "ثانية")}</span>
                </div>
              </div>
              <div className="min-w-[176px] space-y-1.5">
                <label htmlFor="ai-human-pause" className="text-xs font-medium text-muted-foreground">
                  {t("aiHub.channelRouting.humanPause", "التوقف بعد رد بشري")}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="ai-human-pause"
                    type="number"
                    min={0}
                    max={10080}
                    inputMode="numeric"
                    value={policy.humanPauseMinutes}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      updatePolicy({ humanPauseMinutes: Math.min(Math.max(Number.isFinite(next) ? next : 0, 0), 10080) });
                    }}
                    className="w-24 tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.minutes", "دقيقة")}</span>
                  {policy.humanPauseMinutes === 0 && (
                    <span className="text-[11px] text-muted-foreground">
                      {t("aiHub.channelRouting.humanPauseOff", "بدون توقف")}
                    </span>
                  )}
                </div>
              </div>
            </CardContent>
            <div className="border-t border-border/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Clock className="size-4 text-muted-foreground" />
                  {t("aiHub.channelRouting.workingHours", "الرد في ساعات العمل فقط")}
                </span>
                <Switch
                  id="ai-working-hours"
                  checked={policy.workingHoursEnabled}
                  onCheckedChange={(checked) => {
                    updatePolicy({ workingHoursEnabled: checked });
                    if (checked && policyDays.length === 0) setPolicyDays([...POLICY_DAYS]);
                  }}
                />
              </div>
              {policy.workingHoursEnabled && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {POLICY_DAYS.map((day) => {
                      const active = policyDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={active}
                          onClick={() => togglePolicyDay(day)}
                          className={`h-7 rounded-md border px-2.5 text-xs font-medium transition active:scale-[0.97] ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {t(`aiHub.channelRouting.days.${day}`)}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.from", "من")}</span>
                    <Input
                      type="time"
                      dir="ltr"
                      value={policyWindow.start}
                      onChange={(e) => { setPolicyWindow((prev) => ({ ...prev, start: e.target.value })); setDirty(true); }}
                      className="w-[132px] font-mono tabular-nums"
                    />
                    <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.to", "إلى")}</span>
                    <Input
                      type="time"
                      dir="ltr"
                      value={policyWindow.end}
                      onChange={(e) => { setPolicyWindow((prev) => ({ ...prev, end: e.target.value })); setDirty(true); }}
                      className="w-[132px] font-mono tabular-nums"
                    />
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">{t("aiHub.channelRouting.cardTitle")}</CardTitle>
              <CardDescription>{t("aiHub.channelRouting.cardDesc")}</CardDescription>
            </div>
            <div className="flex items-center gap-4">
              {agents.filter((a) => a.status === "ACTIVE").length > 0 && (
                <div className="flex items-center gap-2 max-sm:hidden">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">{t("aiHub.channelRouting.assignAll")}</span>
                  <Select onValueChange={handleAssignAll}>
                    <SelectTrigger className="w-[140px] h-8">
                      <SelectValue placeholder={t("aiHub.channelRouting.assignAllPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">{t("aiHub.channelRouting.noRouting")}</SelectItem>
                      {agents.filter((a) => a.status === "ACTIVE").map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name || a.id}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="flex items-center gap-2">
                {autoReplyEnabled ? (
                  <MessageSquare className="size-4 text-success" />
                ) : (
                  <MessageSquareOff className="size-4 text-muted-foreground" />
                )}
                <span className="text-sm text-muted-foreground">{t("aiHub.channelRouting.autoReply")}</span>
                <Switch checked={autoReplyEnabled} onCheckedChange={handleAutoReplyToggle} />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[280px]">{t("aiHub.channelRouting.channel")}</TableHead>
                <TableHead>{t("aiHub.channelRouting.agent")}</TableHead>
                <TableHead className="w-[140px]">{t("aiHub.channelRouting.reply")}</TableHead>
                <TableHead className="w-[140px]">{t("aiHub.channelRouting.toolStatus")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {channelConfigs.map((config) => {
                if (config.channel === "WHATSAPP" && whatsappSessions.length > 0) {
                  return (
                    <React.Fragment key="whatsapp-sessions-group">
                      {whatsappSessions.map((session) => {
                        const isDirty = dirtySessionIds.has(session.id);
                        const isConnected = String(session.status).toUpperCase() === "CONNECTED";
                        const sessionAgent = session.agentId ? agents.find((a) => a.id === session.agentId) : null;
                        const isToolActive = !config.toolName || (sessionAgent
                          ? (sessionAgent.allowedTools || []).includes(config.toolName)
                          : config.toolActive);

                        return (
                          <TableRow
                            key={`wa-session-${session.id}`}
                            className={isDirty ? "bg-warning/60 dark:bg-warning/20" : ""}
                          >
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2.5">
                                <span className="text-lg">💚</span>
                                <div className="flex flex-col min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-sm">
                                      {isRtl ? "واتساب" : "WhatsApp"}
                                      {session.name ? ` - ${session.name}` : ""}
                                    </span>
                                    {session.isDefault && (
                                      <Badge variant="outline" className="text-[10px] py-0 px-1.5 h-4 border-success/40 text-success dark:text-success">
                                        {isRtl ? "افتراضي" : "Default"}
                                      </Badge>
                                    )}
                                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                      <span
                                        className={`size-2 rounded-full ${
                                          isConnected ? "bg-success shadow-[0_0_6px_rgba(16,185,129,0.5)]" : "bg-muted"
                                        }`}
                                      />
                                      {isConnected ? (isRtl ? "متصل" : "Connected") : (isRtl ? "غير متصل" : "Disconnected")}
                                    </span>
                                  </div>
                                  {session.phoneNumber && (
                                    <span className="text-xs text-muted-foreground font-mono tracking-wider" dir="ltr">
                                      {session.phoneNumber}
                                    </span>
                                  )}
                                </div>
                                {isDirty && (
                                  <span className="size-1.5 rounded-full bg-warning" title={t("aiHub.channelRouting.modified")} />
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Select
                                value={session.agentId || ""}
                                onValueChange={(val) => handleSessionAgentChange(session.id, val)}
                              >
                                <SelectTrigger className="w-[240px]">
                                  <SelectValue placeholder={isRtl ? "اختر وكيلاً لهذا الرقم..." : "Select agent for this number..."}>
                                    {session.agentId
                                      ? (agents.find((a) => a.id === session.agentId)?.name || session.agentId)
                                      : undefined}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="">{t("aiHub.channelRouting.noRouting")}</SelectItem>
                                  {agents
                                    .filter((a) => a.status === "ACTIVE")
                                    .map((agent) => (
                                      <SelectItem key={agent.id} value={agent.id}>
                                        {agent.name || agent.id}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={session.autoReply !== false}
                                  onCheckedChange={(val) => handleSessionReplyToggle(session.id, val)}
                                />
                                <span className={`text-xs ${session.autoReply !== false ? "text-success" : "text-muted-foreground"}`}>
                                  {session.autoReply !== false ? t("aiHub.channelRouting.active") : t("aiHub.channelRouting.inactive")}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant={isToolActive ? "default" : "secondary"}>
                                {isToolActive ? t("aiHub.channelRouting.active") : t("aiHub.channelRouting.inactive")}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </React.Fragment>
                  );
                }

                const isModified = dirtyChannels.has(config.channel);
                const desc = isRtl ? config.descriptionAr : (config.description || config.descriptionAr);
                return (
                  <TableRow key={config.channel} className={isModified ? "bg-warning/60 dark:bg-warning/20" : ""}>
                    <TableCell className="font-medium">
                      <div className="flex items-start gap-2.5">
                        <span className="text-lg leading-tight mt-0.5">{config.icon}</span>
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-sm">{isRtl ? (config.labelAr || config.label) : config.label}</span>
                          {desc && (
                            <span className="text-xs text-muted-foreground mt-0.5">
                              {desc}
                            </span>
                          )}
                          {config.channel === "DASHBOARD" && !config.agentId && (
                            <span className="inline-flex items-center gap-1.5 text-[11px] text-warning dark:text-warning bg-warning/10 dark:bg-warning/40 border border-warning/60 dark:border-warning/40 rounded px-1.5 py-0.5 mt-1 font-normal w-fit">
                              <AlertCircle className="size-3 shrink-0 text-warning dark:text-warning" />
                              {isRtl
                                ? "مفيش وكيل متعيّن - الرد الافتراضي: المساعد التنفيذي لإدارة المتجر (كريم)"
                                : "No agent assigned - Default responder: Executive Store Assistant (Karim)"}
                            </span>
                          )}
                          {config.channel === "WHATSAPP" && whatsappSessions.length === 0 && (
                            <span className="text-xs text-muted-foreground mt-0.5">
                              {isRtl ? "لا توجد أرقام واتساب مربوطة حالياً" : "No WhatsApp numbers connected yet"}
                            </span>
                          )}
                        </div>
                        {isModified && (
                          <span className="size-1.5 rounded-full bg-warning mt-1" title={t("aiHub.channelRouting.modified")} />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={config.agentId || ""}
                        onValueChange={(val) => handleAgentChange(config.channel, val)}
                      >
                        <SelectTrigger className="w-[240px]">
                          <SelectValue placeholder={t("aiHub.channelRouting.selectPlaceholder")}>
                            {config.agentId ? (agents.find((a) => a.id === config.agentId)?.name || config.agentId) : undefined}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">{t("aiHub.channelRouting.noRouting")}</SelectItem>
                          {agents
                            .filter((a) => a.status === "ACTIVE")
                            .map((agent) => (
                              <SelectItem key={agent.id} value={agent.id}>
                                {agent.name || agent.id}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={channelReply[config.channel] !== false}
                          onCheckedChange={(val) => handleChannelReplyToggle(config.channel, val)}
                        />
                        <span className={`text-xs ${channelReply[config.channel] !== false ? "text-success" : "text-muted-foreground"}`}>
                          {channelReply[config.channel] !== false ? t("aiHub.channelRouting.active") : t("aiHub.channelRouting.inactive")}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {config.toolName ? (
                        <Badge variant={config.toolActive ? "default" : "secondary"}>
                          {config.toolActive ? t("aiHub.channelRouting.active") : t("aiHub.channelRouting.inactive")}
                        </Badge>
                      ) : (
                        <Badge variant="outline">{t("aiHub.channelRouting.comingSoon")}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

    </div>
  );
}
