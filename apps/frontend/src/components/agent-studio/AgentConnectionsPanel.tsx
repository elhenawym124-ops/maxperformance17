import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Copy,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Loader2,
  Mail,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

type ConnectionProvider = "google_sheets" | "google_drive" | "google_calendar" | "email_inbound" | "email_smtp" | "remote_mcp";

interface CompanyConnectionItem {
  id: string;
  provider: ConnectionProvider;
  label: string;
  status: string;
  config: Record<string, unknown>;
  enabled: boolean;
}

interface InboundEmailItem {
  id: string;
  fromAddress: string;
  subject: string;
  injectionFlagged: boolean;
  receivedAt: string;
}

const PROVIDERS: Array<{
  id: ConnectionProvider;
  label: string;
  hint: string;
  fieldKey: string;
  fieldLabel: string;
  placeholder: string;
  icon: React.ElementType;
}> = [
  {
    id: "google_sheets",
    label: "Google Sheets",
    hint: "قراءة وتحديث شيتات الشحن والموردين والطلبات",
    fieldKey: "sheetUrl",
    fieldLabel: "رابط الشيت أو المعرف",
    placeholder: "https://docs.google.com/spreadsheets/d/...",
    icon: FileSpreadsheet,
  },
  {
    id: "google_drive",
    label: "Google Drive (مجلد محدد)",
    hint: "مجلد مصرح به فقط (drive.file) لصور المنتجات والتقارير",
    fieldKey: "folderUrl",
    fieldLabel: "رابط أو معرف المجلد",
    placeholder: "https://drive.google.com/drive/folders/...",
    icon: FolderOpen,
  },
  {
    id: "google_calendar",
    label: "Google Calendar",
    hint: "مزامنة مواعيد العيادات والتعليم والـ HR والوكالات",
    fieldKey: "calendarId",
    fieldLabel: "معرف التقويم أو البريد",
    placeholder: "primary أو clinic@company.com",
    icon: Calendar,
  },
  {
    id: "email_inbound",
    label: "البريد الوارد المعزول",
    hint: "استقبال الفواتير والتنبيهات مع عزل كامل ضد Prompt Injection",
    fieldKey: "forwardEmail",
    fieldLabel: "البريد المصدر للتحويل",
    placeholder: "invoices@company.com",
    icon: Mail,
  },
  {
    id: "email_smtp",
    label: "إرسال الإيميل",
    hint: "إرسال من إيميل الشركة بعد موافقتك على كل رسالة",
    fieldKey: "host",
    fieldLabel: "خادم SMTP",
    placeholder: "mail.company.com",
    icon: Mail,
  },
  {
    id: "remote_mcp",
    label: "خادم MCP سحابي (HTTPS)",
    hint: "ربط Notion أو Slack أو ERP خارجي عبر بوابة الموافقات",
    fieldKey: "url",
    fieldLabel: "رابط خادم MCP (HTTPS عام فقط)",
    placeholder: "https://mcp.example.com/mcp",
    icon: Globe,
  },
];

export const AgentConnectionsPanel: React.FC<{ companyId?: string }> = ({ companyId }) => {
  const [items, setItems] = useState<CompanyConnectionItem[]>([]);
  const [forwardingAddress, setForwardingAddress] = useState("");
  const [emails, setEmails] = useState<InboundEmailItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<ConnectionProvider>("google_sheets");
  const [label, setLabel] = useState("");
  const [fieldValue, setFieldValue] = useState("");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [otherMail, setOtherMail] = useState(false);
  const [gmailAvailable, setGmailAvailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pingingId, setPingingId] = useState<string | null>(null);

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) =>
      tokenManager.createAuthHeaders({
        ...(companyId ? { "X-Company-Id": companyId } : {}),
        ...extra,
      }),
    [companyId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [connRes, emailRes] = await Promise.all([
        fetch(buildApiUrl("agent/connections"), { headers: authHeaders() }),
        fetch(buildApiUrl("agent/inbound-emails?limit=10"), { headers: authHeaders() }),
      ]);
      const connData = await connRes.json().catch(() => ({}));
      const emailData = await emailRes.json().catch(() => ({}));
      if (connRes.ok && Array.isArray(connData.connections)) setItems(connData.connections);
      setGmailAvailable(connData.gmailAvailable === true);
      if (emailRes.ok) {
        setForwardingAddress(String(emailData.forwardingAddress || ""));
        if (Array.isArray(emailData.emails)) setEmails(emailData.emails);
      }
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  const currentSpec = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  const handleSave = async () => {
    if (!fieldValue.trim()) {
      toast.error(`أدخل ${currentSpec.fieldLabel}`);
      return;
    }
    if (provider === "email_smtp" && (!smtpUser.trim() || !smtpPass.trim())) {
      toast.error("أدخل إيميل الشركة وكلمة المرور");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(buildApiUrl("agent/connections"), {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          provider,
          label: label.trim() || currentSpec.label,
          config: {
            [currentSpec.fieldKey]: fieldValue.trim(),
            ...(provider === "email_smtp" ? { user: smtpUser.trim(), pass: smtpPass } : {}),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        toast.error(data.error || "تعذر حفظ الاتصال");
        return;
      }
      setItems((prev) => [
        data.connection,
        ...prev.filter((item) => provider !== "email_smtp" || item.provider !== "email_smtp"),
      ]);
      setLabel("");
      setFieldValue("");
      setSmtpUser("");
      setSmtpPass("");
      toast.success(`تم ربط «${data.connection.label}» بنجاح`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(buildApiUrl(`agent/connections/${id}`), {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (!res.ok) {
      toast.error("تعذر حذف الاتصال");
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success("تم إزالة الاتصال");
  };

  const handlePingMcp = async (item: CompanyConnectionItem) => {
    const url = String(item.config?.url || "").trim();
    if (!url) return;
    setPingingId(item.id);
    try {
      const res = await fetch(buildApiUrl("agent/mcp/ping"), {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ url }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) toast.success(`خادم MCP يستجيب (${data.latencyMs}ms)`);
      else toast.error(data.error || "تعذر الاتصال بخادم MCP");
    } finally {
      setPingingId(null);
    }
  };

  return (
    <section dir="rtl" className="rounded-xl border border-border/70 bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Plug className="size-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold text-foreground">مركز اتصالات وتكاملات الشركة (Google / البريد / MCP)</h2>
            <p className="text-xs text-muted-foreground">معزولة لكل شركة على السيرفر — متاحة لمالك الشركة والمدير العام، وتعمل تلقائيًا مع الويب والديسكتوب.</p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          تحديث
        </Button>
      </div>

      {/* Provider selector */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2.5 rounded-lg border border-border/70 bg-muted/20 p-3">
          <div className="flex flex-wrap gap-1.5">
            {PROVIDERS.map((p) => {
              const Icon = p.icon;
              const active = p.id === provider;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setProvider(p.id);
                    setFieldValue("");
                    setSmtpPass("");
                    setOtherMail(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    active ? "border-primary bg-primary/10 text-primary font-medium" : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" />
                  {p.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{currentSpec.hint}</p>
          {provider === "email_smtp" && !otherMail ? (
            <div className="flex flex-wrap items-center gap-2">
              {gmailAvailable && (
                <Button size="sm" onClick={() => window.location.assign("/connect/gmail")}>
                  <Mail className="size-3.5" />
                  ربط Gmail
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setOtherMail(true)}>
                إيميل غير Gmail
              </Button>
            </div>
          ) : (
          <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={`اسم مخصص (${currentSpec.label})`}
              className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
            />
            <input
              type="text"
              dir="ltr"
              value={fieldValue}
              onChange={(e) => setFieldValue(e.target.value)}
              placeholder={currentSpec.placeholder}
              className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
            />
            {provider === "email_smtp" && (
              <>
                <input
                  type="email"
                  dir="ltr"
                  autoComplete="off"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="info@company.com"
                  aria-label="إيميل الشركة"
                  className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                />
                <input
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={smtpPass}
                  onChange={(e) => setSmtpPass(e.target.value)}
                  placeholder="كلمة المرور"
                  aria-label="كلمة مرور الإيميل"
                  className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary"
                />
              </>
            )}
          </div>
          <Button size="sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            حفظ وربط القناة
          </Button>
          </>
          )}
        </div>

        {/* Isolated Inbound Email address & recent inbox */}
        <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Mail className="size-3.5 text-primary" />
              عنوان التحويل المعزول للبريد الوارد
            </span>
            {forwardingAddress && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(forwardingAddress);
                  toast.success("تم نسخ عنوان البريد المعزول");
                }}
                className="inline-flex items-center gap-1 rounded border border-border/70 bg-card px-2 py-0.5 text-[11px] hover:bg-muted cursor-pointer"
              >
                <Copy className="size-3" />
                نسخ
              </button>
            )}
          </div>
          <code dir="ltr" className="block truncate rounded border border-border/60 bg-card px-2.5 py-1.5 font-mono text-xs text-foreground">
            {forwardingAddress || "جارٍ التوليد..."}
          </code>
          <p className="text-[11px] text-muted-foreground">
            أي بريد يُحوَّل هنا يُغلّف تلقائيًا كـ <code dir="ltr">&lt;untrusted_email_data&gt;</code> ويُفحص ضد حقن الأوامر قبل أن يقرأه الوكيل.
          </p>
          {emails.length > 0 && (
            <ul className="max-h-28 space-y-1 overflow-y-auto pt-1">
              {emails.slice(0, 5).map((em) => (
                <li key={em.id} className="flex items-center justify-between gap-2 rounded border border-border/50 bg-card px-2 py-1 text-[11px]">
                  <span className="truncate font-medium text-foreground">{em.subject}</span>
                  <span className="flex items-center gap-1 shrink-0 text-muted-foreground">
                    {em.injectionFlagged && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">
                        <AlertTriangle className="size-2.5" />
                        مشبوه
                      </span>
                    )}
                    <span dir="ltr">{em.fromAddress}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Connected items */}
      {items.length > 0 && (
        <ul className="divide-y divide-border/60 rounded-lg border border-border/70">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{item.label}</p>
                <p dir="ltr" className="truncate font-mono text-[11px] text-muted-foreground">
                  {item.provider} · {item.provider === "email_smtp" ? String(item.config?.["user"] || item.config?.["host"] || "") : Object.values(item.config || {}).filter(Boolean).join(" | ")}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {item.provider === "remote_mcp" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pingingId === item.id}
                    onClick={() => void handlePingMcp(item)}
                  >
                    {pingingId === item.id ? <Loader2 className="size-3 animate-spin" /> : "اختبار Ping"}
                  </Button>
                )}
                <Button size="icon-sm" variant="ghost" onClick={() => void handleDelete(item.id)}>
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default AgentConnectionsPanel;
