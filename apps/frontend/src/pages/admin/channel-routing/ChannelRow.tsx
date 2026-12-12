import { useTranslation } from "react-i18next";
import { AlertCircle, Phone, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { ChannelDef } from "./catalog";
import type { AgentOption, ChannelConfig, ChannelConnection, WhatsAppSessionRouting } from "./types";

/** Shared 4-column track: identity + agent + reply + settings (stacks on phones). */
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_248px_56px_32px] sm:gap-y-0 sm:px-4 sm:py-2";

const IDENTITY =
  "col-start-1 row-start-1 flex min-w-0 items-center gap-2.5";

const AGENT_CELL = "col-span-3 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1";

const REPLY_CELL = "col-start-2 row-start-1 justify-self-end sm:col-start-3 sm:justify-self-center";

const SETTINGS_CELL = "col-start-3 row-start-1 justify-self-end sm:col-start-4";

function ChannelIcon({ def }: { def: ChannelDef }) {
  const Icon = def.icon;
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-muted/40 text-foreground/70">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  );
}

export function AgentPicker({
  value,
  agents,
  label,
  onChange,
}: {
  value: string | null;
  agents: AgentOption[];
  label: string;
  onChange: (agentId: string | null) => void;
}) {
  const { t } = useTranslation();
  const selected = value ? agents.find((agent) => agent.id === value) : undefined;

  return (
    <Select value={value ?? ""} onValueChange={(next: string | null) => onChange(next ? next : null)}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn("w-full text-[12px]", !value && "text-muted-foreground")}
      >
        <SelectValue placeholder={t("aiHub.channelRouting.selectPlaceholder")}>{selected?.name}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="">{t("aiHub.channelRouting.noRouting")}</SelectItem>
        {agents.map((agent) => (
          <SelectItem key={agent.id} value={agent.id}>
            {agent.name || agent.id}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SettingsButton({ label, custom, onClick }: { label: string; custom: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "size-7 rounded-md text-muted-foreground/70 hover:bg-muted hover:text-foreground",
        custom && "text-petrol hover:text-petrol",
      )}
    >
      <Settings2 className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

function DirtyDot({ title }: { title: string }) {
  return <span className="size-1.5 shrink-0 rounded-full bg-warning" title={title} aria-hidden="true" />;
}

interface ChannelRowProps {
  config: ChannelConfig;
  def: ChannelDef;
  agents: AgentOption[];
  connection?: ChannelConnection | null;
  replyEnabled: boolean;
  modified: boolean;
  hasCustomPolicy: boolean;
  onAgentChange: (agentId: string | null) => void;
  onReplyToggle: (enabled: boolean) => void;
  onOpenSettings: () => void;
}

export function ChannelRow({
  config,
  def,
  agents,
  connection,
  replyEnabled,
  modified,
  hasCustomPolicy,
  onAgentChange,
  onReplyToggle,
  onOpenSettings,
}: ChannelRowProps) {
  const { t, i18n } = useTranslation();
  const isRtl = String(i18n.language || "ar").startsWith("ar");
  const label = isRtl ? def.labelAr : def.label;
  const caption = isRtl ? def.captionAr : def.caption || def.captionAr;
  const unassignedDashboard = def.key === "DASHBOARD" && !config.agentId;

  return (
    <div data-channel={def.key} className={cn(ROW_GRID, "transition-colors hover:bg-muted/25", modified && "bg-warning/[0.06]")}>
      <div className={IDENTITY}>
        <ChannelIcon def={def} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] leading-5 font-medium text-foreground">{label}</span>
            {modified && <DirtyDot title={t("aiHub.channelRouting.modified")} />}
          </div>
          {connection && (
            <p className="mt-0.5 flex items-center gap-1 text-[10.5px] leading-4 text-muted-foreground">
              <span
                className={cn("size-1.5 shrink-0 rounded-full", connection.connected ? "bg-success" : "bg-muted-foreground/40")}
                aria-hidden="true"
              />
              <span className="truncate">
                {connection.connected
                  ? connection.detail
                    ? `${t("aiHub.channelRouting.connected")} · ${connection.detail}`
                    : t("aiHub.channelRouting.connected")
                  : t("aiHub.channelRouting.notConnected")}
              </span>
            </p>
          )}
          {caption && (
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{caption}</p>
          )}
          {unassignedDashboard && (
            <p className="mt-1 flex items-start gap-1 text-[11px] leading-4 text-warning">
              <AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              <span>
                {isRtl
                  ? "مفيش وكيل متعيّن - الرد الافتراضي: المساعد التنفيذي لإدارة المتجر (كريم)"
                  : "No agent assigned - Default responder: Executive Store Assistant (Karim)"}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className={AGENT_CELL}>
        <AgentPicker
          value={config.agentId}
          agents={agents}
          label={`${t("aiHub.channelRouting.agent")}: ${label}`}
          onChange={onAgentChange}
        />
      </div>

      <div className={REPLY_CELL}>
        <Switch
          checked={replyEnabled}
          onCheckedChange={onReplyToggle}
          aria-label={`${t("aiHub.channelRouting.reply")}: ${label}`}
        />
      </div>

      <div className={SETTINGS_CELL}>
        <SettingsButton
          label={`${t("aiHub.channelRouting.channelSettings")}: ${label}`}
          custom={hasCustomPolicy}
          onClick={onOpenSettings}
        />
      </div>
    </div>
  );
}

/** WhatsApp with connected numbers: the channel itself becomes a group header. */
export function ChannelGroupRow({ def, count }: { def: ChannelDef; count: number }) {
  const { i18n } = useTranslation();
  const isRtl = String(i18n.language || "ar").startsWith("ar");
  const label = isRtl ? def.labelAr : def.label;

  return (
    <div data-channel={def.key} data-group="true" className={cn(ROW_GRID, "transition-colors hover:bg-muted/25")}>
      <div className={IDENTITY}>
        <ChannelIcon def={def} />
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] leading-5 font-medium text-foreground">{label}</span>
          <span
            className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-border/70 bg-card px-1 text-[10px] font-semibold tabular-nums text-muted-foreground"
            aria-label={`${label}: ${count}`}
          >
            {count}
          </span>
        </div>
      </div>
    </div>
  );
}

interface SessionRowProps {
  session: WhatsAppSessionRouting;
  agents: AgentOption[];
  modified: boolean;
  onAgentChange: (agentId: string | null) => void;
  onReplyToggle: (enabled: boolean) => void;
  onOpenSettings: () => void;
}

const digits = (value?: string | null) => (value || "").replace(/\D/g, "");

export function SessionRow({ session, agents, modified, onAgentChange, onReplyToggle, onOpenSettings }: SessionRowProps) {
  const { t, i18n } = useTranslation();
  const isRtl = String(i18n.language || "ar").startsWith("ar");
  const connected = String(session.status).toUpperCase() === "CONNECTED";
  const phone = (session.phoneNumber || "").trim();
  // Session names often repeat the phone number - never print it twice.
  const showName = Boolean(session.name) && digits(session.name).slice(-9) !== digits(phone).slice(-9);
  const primary = phone || session.name || "-";
  const statusLabel = connected ? (isRtl ? "متصل" : "Connected") : isRtl ? "غير متصل" : "Disconnected";

  return (
    <div
      data-session={session.id}
      className={cn(ROW_GRID, "bg-muted/[0.18] transition-colors hover:bg-muted/30", modified && "bg-warning/[0.06]")}
    >
      <div className={IDENTITY}>
        <div className="ms-2.5 flex min-w-0 items-center gap-2 border-s border-border/70 ps-2.5 sm:ms-3.5 sm:ps-3">
          <Phone className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span dir="ltr" className="truncate font-mono text-[11.5px] tabular-nums text-foreground">
                {primary}
              </span>
              {session.isDefault && (
                <Badge variant="outline" className="h-4 shrink-0 rounded px-1 text-[9px] font-medium text-muted-foreground">
                  {isRtl ? "افتراضي" : "Default"}
                </Badge>
              )}
              {modified && <DirtyDot title={t("aiHub.channelRouting.modified")} />}
            </div>
            <p className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] text-muted-foreground">
              <span
                className={cn("size-1.5 shrink-0 rounded-full", connected ? "bg-success" : "bg-muted-foreground/40")}
                aria-hidden="true"
              />
              <span>
                {statusLabel}
                {showName ? ` · ${session.name}` : ""}
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className={AGENT_CELL}>
        <AgentPicker
          value={session.agentId}
          agents={agents}
          label={`${t("aiHub.channelRouting.agent")}: ${primary}`}
          onChange={onAgentChange}
        />
      </div>

      <div className={REPLY_CELL}>
        <Switch
          checked={session.autoReply !== false}
          onCheckedChange={onReplyToggle}
          aria-label={`${t("aiHub.channelRouting.reply")}: ${primary}`}
        />
      </div>

      <div className={SETTINGS_CELL}>
        <SettingsButton
          label={`${t("aiHub.channelRouting.channelSettings")}: WhatsApp`}
          custom={false}
          onClick={onOpenSettings}
        />
      </div>
    </div>
  );
}
