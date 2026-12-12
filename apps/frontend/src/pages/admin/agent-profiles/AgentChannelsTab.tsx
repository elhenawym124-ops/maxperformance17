import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpRight, Loader2, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getAgentChannelLabel } from "@/lib/agentLabels";
import { type AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import { tryApiFetch } from "./types";

/** Channels this tab owns. Anything else already on the agent is preserved as-is. */
const CUSTOMER_CHANNELS = [
  "whatsapp",
  "messenger",
  "instagram",
  "telegram",
  "web_chat",
] as const;

const ADMIN_CHANNELS = ["whatsapp_admin", "dashboard"] as const;

const KNOWN_CHANNELS = new Set<string>([
  ...CUSTOMER_CHANNELS,
  ...ADMIN_CHANNELS,
]);

/** Mirrors the backend admin-phone match in WhatsAppInboundService. */
const ADMIN_ROLES = new Set(["OWNER", "COMPANY_ADMIN", "MANAGER"]);

interface AgentChannelsTabProps {
  profile: AgentProfileResponse;
  agentId: string;
  companyId: string;
  /** Reloads the profile so the header badges and overview follow the save. */
  onSaved: () => void;
}

const normalize = (channels: string[] | undefined): string[] =>
  Array.from(
    new Set((channels ?? []).map((c) => String(c).trim().toLowerCase())),
  );

export default function AgentChannelsTab({
  profile,
  agentId,
  companyId,
  onSaved,
}: AgentChannelsTabProps) {
  const { t } = useTranslation();
  const initial = useMemo(
    () => normalize(profile.agent.channels),
    [profile.agent.channels],
  );
  const unknown = useMemo(
    () => initial.filter((c) => !KNOWN_CHANNELS.has(c)),
    [initial],
  );

  const [selected, setSelected] = useState<string[]>(initial);
  const [saving, setSaving] = useState(false);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [adminPhones, setAdminPhones] = useState<number | null>(null);

  // Re-sync when the profile reloads (save, agent switch).
  useEffect(() => {
    setSelected(initial);
  }, [initial]);

  /* Who already claims each channel — a save here moves the channel. */
  const refreshOwners = useCallback(async () => {
    const data = await tryApiFetch<{
      agents?: { id: string; name?: string; allowedChannels?: string[] }[];
    }>("/agent-manager/agents");
    const agents = data?.agents;
    if (!Array.isArray(agents)) return;
    const map: Record<string, string> = {};
    for (const agent of agents) {
      if (!agent || agent.id === agentId) continue;
      for (const channel of agent.allowedChannels ?? []) {
        const key = String(channel).trim().toLowerCase();
        if (key && !map[key]) map[key] = agent.name || agent.id;
      }
    }
    setOwners(map);
  }, [agentId]);

  useEffect(() => {
    void refreshOwners();
  }, [refreshOwners]);

  /* Manager WhatsApp only fires for numbers registered on an admin account. */
  useEffect(() => {
    if (!companyId) return;
    let active = true;
    tryApiFetch<{
      data?: { users?: { phone?: string | null; role?: string | null }[] };
    }>(`/companies/${companyId}/users?limit=100`).then((data) => {
      if (!active) return;
      const users = data?.data?.users;
      if (!Array.isArray(users)) return;
      setAdminPhones(
        users.filter(
          (user) =>
            Boolean(user?.phone) &&
            ADMIN_ROLES.has(String(user?.role ?? "").toUpperCase()),
        ).length,
      );
    });
    return () => {
      active = false;
    };
  }, [companyId]);

  const dirty = useMemo(() => {
    const a = [...selected].sort().join(",");
    const b = [...initial].sort().join(",");
    return a !== b;
  }, [selected, initial]);

  const toggle = useCallback(
    (key: string) => {
      const isOn = selected.includes(key);
      if (!isOn && owners[key]) {
        setPendingKey(key);
        return;
      }
      setSelected((prev) =>
        prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key],
      );
    },
    [selected, owners],
  );

  const confirmMove = useCallback(() => {
    if (!pendingKey) return;
    const key = pendingKey;
    setSelected((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setPendingKey(null);
  }, [pendingKey]);

  const save = async () => {
    setSaving(true);
    const data = await tryApiFetch<{ success?: boolean }>(
      `/agent-manager/agents/${agentId}`,
      {
        method: "PUT",
        body: JSON.stringify({ allowedChannels: [...selected, ...unknown] }),
      },
    );
    setSaving(false);
    if (!data) {
      toast.error(t("agentProfiles.channels.saveFailed", "فشل حفظ القنوات"));
      return;
    }
    toast.success(t("agentProfiles.channels.saved", "تم حفظ القنوات"));
    void refreshOwners();
    onSaved();
  };

  const pendingOwner = pendingKey ? (owners[pendingKey] ?? "") : "";

  const renderRow = (key: string) => {
    const owner = owners[key] ?? "";
    const on = selected.includes(key);
    const isManager = key === "whatsapp_admin";
    return (
      <div key={key} className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">
            {t(`agentProfiles.channel.${key}`, getAgentChannelLabel(key))}
          </p>
          {isManager && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t(
                "agentProfiles.channels.managerHint",
                "يرد على أرقام الإدارة المسجلة في المستخدمين",
              )}
              {on && adminPhones === 0 && (
                <Link
                  to="/users"
                  className="ms-1 inline-flex items-center gap-0.5 font-semibold text-primary hover:underline"
                >
                  {t("agentProfiles.channels.addNumber", "أضف رقمك")}
                  <ArrowUpRight className="size-3" />
                </Link>
              )}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {owner && (
            <span
              className="max-w-[140px] truncate text-[10px] text-muted-foreground"
              title={owner}
            >
              {t("agentProfiles.channels.ownedBy", "عند {{name}}", { name: owner })}
            </span>
          )}
          <Switch
            checked={on}
            disabled={saving}
            onCheckedChange={() => toggle(key)}
            aria-label={String(
              t(`agentProfiles.channel.${key}`, getAgentChannelLabel(key)),
            )}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {t(
            "agentProfiles.channels.hint",
            "القناة المسجلة على وكيل آخر تنتقل هنا عند الحفظ.",
          )}
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!dirty || saving}
            onClick={() => setSelected(initial)}
          >
            <Undo2 className="size-3.5" />
            {t("agentProfiles.channels.reset", "تراجع")}
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!dirty || saving}
            onClick={save}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            {t("agentProfiles.channels.save", "حفظ")}
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/70 bg-card">
        <div className="bg-muted/30 px-4 py-2">
          <p className="text-[10px] font-semibold text-muted-foreground">
            {t("agentProfiles.channels.customerGroup", "قنوات العملاء")}
          </p>
        </div>
        {CUSTOMER_CHANNELS.map(renderRow)}

        <div className="bg-muted/30 px-4 py-2">
          <p className="text-[10px] font-semibold text-muted-foreground">
            {t("agentProfiles.channels.adminGroup", "قناة الإدارة")}
          </p>
        </div>
        {ADMIN_CHANNELS.map(renderRow)}
        {selected.includes("whatsapp_admin") && adminPhones === 0 && (
          <div className="flex items-start gap-2 px-4 py-2.5 text-[11px] text-warning">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {t(
                "agentProfiles.channels.noAdminPhone",
                "مفيش رقم إدارة مسجل — القناة مش هتشغل قبل تسجيل رقم.",
              )}
            </span>
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(pendingKey)}
        onOpenChange={(open) => {
          if (!open) setPendingKey(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {t("agentProfiles.channels.moveTitle", "القناة مسجلة على وكيل آخر")}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t(
                "agentProfiles.channels.moveBody",
                "«{{channel}}» مسجلة على «{{name}}» — هتتنقل للوكيل ده عند الحفظ.",
                {
                  channel: pendingKey
                    ? t(
                        `agentProfiles.channel.${pendingKey}`,
                        getAgentChannelLabel(pendingKey),
                      )
                    : "",
                  name: pendingOwner,
                },
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setPendingKey(null)}
            >
              {t("agentProfiles.channels.cancel", "إلغاء")}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={confirmMove}
            >
              {t("agentProfiles.channels.confirmMove", "انقلها هنا")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
