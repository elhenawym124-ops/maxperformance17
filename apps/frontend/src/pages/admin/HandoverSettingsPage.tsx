import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  Loader2,
  MessageCircle,
  Phone,
  Plus,
  Save,
  Send,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "../../services/apiClient";
import AlertTemplateRow from "./AlertTemplateRow";

type Recipients = {
  roles: string[];
  userIds: string[];
  phones: string[];
  telegramChatIds: string[];
};

type HandoverSettings = {
  enabled: boolean;
  slaMinutes: number;
  channels: { inApp: boolean; whatsapp: boolean; telegram: boolean };
  knowledge: { recipients: Recipients };
  escalation: { recipients: Recipients };
};

type TeamUser = { id: string; name: string; email?: string | null; phone?: string | null; role: string };
type Channels = {
  whatsapp: { connected: boolean; phoneNumber?: string | null };
  telegram: { connected: boolean; type?: string };
};
type HandoverEvent = {
  id: string;
  action: string;
  description: string;
  createdAt: string;
  metadata?: string | null;
};

const ROLE_OPTIONS = [
  { value: "OWNER", label: "المالك" },
  { value: "COMPANY_ADMIN", label: "أدمن الشركة" },
  { value: "MANAGER", label: "مدير" },
];

const EMPTY_RECIPIENTS: Recipients = { roles: [], userIds: [], phones: [], telegramChatIds: [] };

function emptySettings(): HandoverSettings {
  return {
    enabled: true,
    slaMinutes: 30,
    channels: { inApp: true, whatsapp: true, telegram: false },
    knowledge: { recipients: { ...EMPTY_RECIPIENTS } },
    escalation: { recipients: { ...EMPTY_RECIPIENTS } },
  };
}

function normalizeRecipients(raw: Partial<Recipients> | undefined): Recipients {
  return {
    roles: Array.isArray(raw?.roles) ? raw!.roles : [],
    userIds: Array.isArray(raw?.userIds) ? raw!.userIds : [],
    phones: Array.isArray(raw?.phones) ? raw!.phones : [],
    telegramChatIds: Array.isArray(raw?.telegramChatIds) ? raw!.telegramChatIds : [],
  };
}

function normalizeSettings(raw: any): HandoverSettings {
  return {
    enabled: raw?.enabled !== false,
    slaMinutes: Number(raw?.slaMinutes) > 0 ? Number(raw.slaMinutes) : 30,
    channels: {
      inApp: raw?.channels?.inApp !== false,
      whatsapp: raw?.channels?.whatsapp !== false,
      telegram: Boolean(raw?.channels?.telegram),
    },
    knowledge: { recipients: normalizeRecipients(raw?.knowledge?.recipients) },
    escalation: { recipients: normalizeRecipients(raw?.escalation?.recipients) },
  };
}

function RecipientBlock({
  title,
  recipients,
  teamUsers,
  onChange,
}: {
  title: string;
  recipients: Recipients;
  teamUsers: TeamUser[];
  onChange: (next: Recipients) => void;
}) {
  const [phone, setPhone] = useState("");
  const [chatId, setChatId] = useState("");

  const toggleRole = (role: string) => {
    const exists = recipients.roles.includes(role);
    onChange({
      ...recipients,
      roles: exists ? recipients.roles.filter((r) => r !== role) : [...recipients.roles, role],
    });
  };

  const toggleUser = (id: string) => {
    const exists = recipients.userIds.includes(id);
    onChange({
      ...recipients,
      userIds: exists ? recipients.userIds.filter((u) => u !== id) : [...recipients.userIds, id],
    });
  };

  const addPhone = () => {
    const value = phone.replace(/[^\d+]/g, "").trim();
    if (value.length < 8 || recipients.phones.includes(value)) return;
    onChange({ ...recipients, phones: [...recipients.phones, value] });
    setPhone("");
  };

  const addChatId = () => {
    const value = chatId.trim();
    if (!value || recipients.telegramChatIds.includes(value)) return;
    onChange({ ...recipients, telegramChatIds: [...recipients.telegramChatIds, value] });
    setChatId("");
  };

  return (
    <section className="border-t border-border/70 pt-4 first:border-t-0 first:pt-0">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
        {ROLE_OPTIONS.map((role) => {
          const checked = recipients.roles.includes(role.value);
          return (
            <label
              key={role.value}
              className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                checked ? "border-primary/60 bg-primary/5" : "border-border/70 hover:bg-muted/20"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleRole(role.value)}
                className="h-3.5 w-3.5 rounded border-border text-primary"
              />
              <span className="text-foreground">{role.label}</span>
            </label>
          );
        })}
      </div>

      {teamUsers.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-2 max-h-40 overflow-y-auto">
          {teamUsers.map((user) => {
            const checked = recipients.userIds.includes(user.id);
            return (
              <label
                key={user.id}
                className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                  checked ? "border-primary/60 bg-primary/5" : "border-border/70 hover:bg-muted/20"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleUser(user.id)}
                  className="h-3.5 w-3.5 rounded border-border text-primary shrink-0"
                />
                <span className="min-w-0">
                  <span className="block truncate text-foreground">{user.name}</span>
                  <span className="block truncate text-[10px] text-muted-foreground font-mono" dir="ltr">
                    {user.phone || user.role}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mt-3">
        <div className="flex items-center gap-2 w-full sm:max-w-xs">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addPhone();
              }
            }}
            placeholder="201012345678"
            dir="ltr"
            className="w-full min-w-0 h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-mono"
          />
          <button
            type="button"
            onClick={addPhone}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs shrink-0 active:scale-97"
          >
            <Plus className="w-3 h-3" />
            <span>رقم</span>
          </button>
        </div>
        <div className="flex items-center gap-2 w-full sm:max-w-xs">
          <input
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addChatId();
              }
            }}
            placeholder="Telegram chat id"
            dir="ltr"
            className="w-full min-w-0 h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-mono"
          />
          <button
            type="button"
            onClick={addChatId}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs shrink-0 active:scale-97"
          >
            <Plus className="w-3 h-3" />
            <span>تيليجرام</span>
          </button>
        </div>
      </div>

      {(recipients.phones.length > 0 || recipients.telegramChatIds.length > 0) && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {recipients.phones.map((value) => (
            <span
              key={`p-${value}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/40 border border-border/70 text-[11px] font-mono"
              dir="ltr"
            >
              {value}
              <button
                type="button"
                onClick={() => onChange({ ...recipients, phones: recipients.phones.filter((p) => p !== value) })}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          {recipients.telegramChatIds.map((value) => (
            <span
              key={`t-${value}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted/40 border border-border/70 text-[11px] font-mono"
              dir="ltr"
            >
              TG:{value}
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...recipients,
                    telegramChatIds: recipients.telegramChatIds.filter((c) => c !== value),
                  })
                }
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

export default function HandoverSettingsPage() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<HandoverSettings>(emptySettings);
  const [teamUsers, setTeamUsers] = useState<TeamUser[]>([]);
  const [channels, setChannels] = useState<Channels>({
    whatsapp: { connected: false },
    telegram: { connected: false },
  });
  const [templateStatus, setTemplateStatus] = useState<string | null>(null);
  const [events, setEvents] = useState<HandoverEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, eventsRes] = await Promise.all([
        apiClient.get("/ai-handover/settings"),
        apiClient.get("/ai-handover/events?limit=20").catch(() => ({ data: { data: [] } })),
      ]);
      const payload = (settingsRes as any)?.data;
      setSettings(normalizeSettings(payload?.data));
      setTeamUsers(Array.isArray(payload?.meta?.teamUsers) ? payload.meta.teamUsers : []);
      setChannels({
        whatsapp: payload?.meta?.channels?.whatsapp || { connected: false },
        telegram: payload?.meta?.channels?.telegram || { connected: false },
      });
      setTemplateStatus(payload?.meta?.alertTemplate?.status || null);
      setEvents(Array.isArray((eventsRes as any)?.data?.data) ? (eventsRes as any).data.data : []);
    } catch (error: any) {
      setMessage({ kind: "error", text: error?.message || t("handover.loadError", "تعذر تحميل الإعدادات") });
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await apiClient.put("/ai-handover/settings", settings);
      setMessage({ kind: "ok", text: t("handover.saved", "تم الحفظ") });
      void load();
    } catch (error: any) {
      setMessage({ kind: "error", text: error?.message || t("handover.saveError", "تعذر الحفظ") });
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const res: any = await apiClient.post("/ai-handover/test", {});
      const delivered = res?.data?.data?.ok;
      setMessage({
        kind: delivered ? "ok" : "error",
        text: delivered
          ? t("handover.testSent", "تم إرسال رسالة تجريبية")
          : t("handover.testFailed", "مفيش قناة وصّلت — راجع الاتصال والمستلمين"),
      });
      void load();
    } catch (error: any) {
      setMessage({ kind: "error", text: error?.message || t("handover.testError", "فشل الاختبار") });
    } finally {
      setTesting(false);
    }
  };

  const channelLabel = useMemo(
    () =>
      [
        { key: "whatsapp", label: "واتساب", ok: channels.whatsapp.connected, detail: channels.whatsapp.phoneNumber },
        { key: "telegram", label: "تيليجرام", ok: channels.telegram.connected, detail: channels.telegram.type },
      ] as const,
    [channels]
  );

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin me-2" />
        {t("common.loading", "جاري التحميل...")}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-background text-foreground font-sans">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-primary shrink-0" />
            <h1 className="text-sm font-bold truncate">
              {t("handover.title", "التصعيد البشري وأسئلة المعرفة")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={sendTest}
              disabled={testing}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted/50 text-xs disabled:opacity-50 active:scale-97"
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{t("handover.test", "اختبار")}</span>
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50 active:scale-97"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t("common.save", "حفظ")}</span>
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg border ${
              message.kind === "ok"
                ? "border-primary/40 bg-primary/5 text-foreground"
                : "border-destructive/40 bg-destructive/5 text-foreground"
            }`}
          >
            {message.kind === "ok" ? <Check className="w-3.5 h-3.5 text-primary" /> : <AlertTriangle className="w-3.5 h-3.5 text-destructive" />}
            <span>{message.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {channelLabel.map((channel) => (
            <span
              key={channel.key}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] ${
                channel.ok
                  ? "border-primary/40 bg-primary/5 text-foreground"
                  : "border-warning/40 bg-warning/5 text-foreground"
              }`}
            >
              <MessageCircle className="w-3 h-3" />
              <span>{channel.label}</span>
              <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                {channel.ok ? channel.detail || "connected" : "غير متصل"}
              </span>
            </span>
          ))}
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-4 space-y-4">
          <RecipientBlock
            title={t("handover.knowledgeRecipients", "من يستلم أسئلة المعرفة")}
            recipients={settings.knowledge.recipients}
            teamUsers={teamUsers}
            onChange={(next) => setSettings((prev) => ({ ...prev, knowledge: { recipients: next } }))}
          />
          <RecipientBlock
            title={t("handover.escalationRecipients", "من يستلم تصعيد المحادثات")}
            recipients={settings.escalation.recipients}
            teamUsers={teamUsers}
            onChange={(next) => setSettings((prev) => ({ ...prev, escalation: { recipients: next } }))}
          />

          <section className="border-t border-border/70 pt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">{t("handover.sla", "المهلة قبل التصاعد")}</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={settings.slaMinutes}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, slaMinutes: Number(e.target.value) || 1 }))
                  }
                  className="w-20 h-8 px-2 rounded-lg border border-border bg-background text-xs font-mono tabular-nums"
                  dir="ltr"
                />
                <span className="text-muted-foreground">دقيقة</span>
              </label>

              {(["inApp", "whatsapp", "telegram"] as const).map((key) => (
                <label key={key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.channels[key]}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        channels: { ...prev.channels, [key]: e.target.checked },
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-border text-primary"
                  />
                  <span className="text-foreground">
                    {key === "inApp" ? "داخل التطبيق" : key === "whatsapp" ? "واتساب" : "تيليجرام"}
                  </span>
                </label>
              ))}
            </div>
            {templateStatus && settings.channels.whatsapp && (
              <AlertTemplateRow status={templateStatus} onChange={setTemplateStatus} />
            )}
          </section>
        </div>

        <div className="rounded-xl border border-border/70 bg-card">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/70">
            <Phone className="w-3.5 h-3.5 text-muted-foreground" />
            <h2 className="text-xs font-semibold">{t("handover.log", "آخر الأحداث")}</h2>
          </div>
          {events.length === 0 ? (
            <p className="px-4 py-3 text-xs text-muted-foreground">{t("handover.emptyLog", "مفيش أحداث بعد")}</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {events.map((event) => (
                <li key={event.id} className="px-4 py-2 flex items-start justify-between gap-3">
                  <span className="text-xs text-foreground min-w-0 truncate">{event.description}</span>
                  <span className="text-[10px] text-muted-foreground font-mono tabular-nums shrink-0" dir="ltr">
                    {new Date(event.createdAt).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
