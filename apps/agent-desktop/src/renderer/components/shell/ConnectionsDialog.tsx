import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, Copy, FileSpreadsheet, FolderOpen, Globe, Loader2, Mail, Plug, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { CompanyConnectionItem, ConnectionProvider, InboundEmailRecord } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';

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
    id: 'google_sheets',
    label: 'Google Sheets',
    hint: 'قراءة وتحديث شيتات الشحن والموردين والطلبات',
    fieldKey: 'sheetUrl',
    fieldLabel: 'رابط الشيت أو المعرف',
    placeholder: 'https://docs.google.com/spreadsheets/d/...',
    icon: FileSpreadsheet,
  },
  {
    id: 'google_drive',
    label: 'Google Drive (مجلد محدد)',
    hint: 'سحب صور المنتجات وحفظ تقارير PDF/Excel تلقائيًا',
    fieldKey: 'folderUrl',
    fieldLabel: 'رابط أو معرف المجلد المصرح به',
    placeholder: 'https://drive.google.com/drive/folders/...',
    icon: FolderOpen,
  },
  {
    id: 'google_calendar',
    label: 'Google Calendar',
    hint: 'مزامنة مواعيد العيادات والتعليم والـ HR والوكالات',
    fieldKey: 'calendarId',
    fieldLabel: 'معرف التقويم أو البريد',
    placeholder: 'primary أو clinic@company.com',
    icon: Calendar,
  },
  {
    id: 'google_ads',
    label: 'Google Ads',
    hint: 'معرف العميل + توكن Google Ads لتقارير وإدارة الحملات',
    fieldKey: 'customerId',
    fieldLabel: 'معرف حساب Google Ads (Customer ID)',
    placeholder: '123-456-7890',
    icon: Globe,
  },
  {
    id: 'email_inbound',
    label: 'البريد الوارد (Inbound / فواتير)',
    hint: 'استقبال الفواتير والتنبيهات مع عزل كامل ضد Prompt Injection',
    fieldKey: 'forwardEmail',
    fieldLabel: 'عنوان البريد المخصّص للتحويل',
    placeholder: 'invoices@company.com',
    icon: Mail,
  },
  {
    id: 'email_smtp',
    label: 'إرسال الإيميل',
    hint: 'إرسال من إيميل الشركة بعد موافقتك على كل رسالة',
    fieldKey: 'host',
    fieldLabel: 'خادم SMTP',
    placeholder: 'mail.company.com',
    icon: Send,
  },
  {
    id: 'remote_mcp',
    label: 'خادم MCP سحابي (Streamable HTTP)',
    hint: 'ربط Notion أو Slack أو ERP خارجي عبر بوابة الموافقات',
    fieldKey: 'url',
    fieldLabel: 'رابط خادم MCP (HTTPS فقط)',
    placeholder: 'https://mcp.example.com/mcp',
    icon: Globe,
  },
];

export const ConnectionsDialog: React.FC<{ open: boolean; serverUrl: string; onClose: () => void }> = ({ open, serverUrl, onClose }) => {
  const [items, setItems] = useState<CompanyConnectionItem[]>([]);
  const [forwardingAddress, setForwardingAddress] = useState('');
  const [emails, setEmails] = useState<InboundEmailRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<ConnectionProvider>('google_sheets');
  const [label, setLabel] = useState('');
  const [fieldValue, setFieldValue] = useState('');
  const [secretToken, setSecretToken] = useState('');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [otherMail, setOtherMail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pingingId, setPingingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [res, emailRes] = await Promise.all([
        bridge().control.listConnections(),
        bridge().control.getInboundEmails?.().catch(() => ({ success: false as const, error: '' })) ?? Promise.resolve({ success: false as const, error: '' }),
      ]);
      if (res.success) setItems(res.connections);
      else toast.error(res.error || 'تعذر تحميل الاتصالات');
      if (emailRes.success) {
        setForwardingAddress(emailRes.forwardingAddress);
        setEmails(emailRes.emails);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePingMcp = async (item: CompanyConnectionItem) => {
    const url = String(item.config?.url || '').trim();
    if (!url || !bridge().control.pingRemoteMcp) return;
    setPingingId(item.id);
    try {
      const res = await bridge().control.pingRemoteMcp(url);
      if (res.success) toast.success(`خادم MCP يستجيب (${res.latencyMs}ms)`);
      else toast.error(res.error || 'تعذر الوصول إلى خادم MCP');
    } finally {
      setPingingId(null);
    }
  };

  useEffect(() => {
    if (open) void load();
  }, [open]);

  const currentSpec = PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  const handleSave = async () => {
    if (!fieldValue.trim()) {
      toast.error(`أدخل ${currentSpec.fieldLabel}`);
      return;
    }
    if (provider === 'email_smtp' && (!smtpUser.trim() || !smtpPass.trim())) {
      toast.error('أدخل إيميل الشركة وكلمة المرور');
      return;
    }
    setSaving(true);
    try {
      const config: Record<string, unknown> = { [currentSpec.fieldKey]: fieldValue.trim() };
      if (secretToken.trim()) {
        if (provider === 'remote_mcp') config.apiKey = secretToken.trim();
        else if (provider === 'google_ads') config.accessToken = secretToken.trim();
      }
      if (provider === 'email_smtp') Object.assign(config, { user: smtpUser.trim(), pass: smtpPass });
      const res = await bridge().control.saveConnection({
        provider,
        label: label.trim() || currentSpec.label,
        config,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ الاتصال');
        return;
      }
      setItems((prev) => [
        res.connection,
        ...prev.filter((item) => provider !== 'email_smtp' || item.provider !== 'email_smtp'),
      ]);
      setLabel('');
      setFieldValue('');
      setSecretToken('');
      setSmtpUser('');
      setSmtpPass('');
      toast.success(`تم ربط «${res.connection.label}» على مستوى الشركة`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await bridge().control.deleteConnection(id);
    if (!res.success) {
      toast.error(res.error || 'تعذر حذف الاتصال');
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success('تم فصل الاتصال');
  };

  return (
    <Dialog open={open} onClose={onClose} title="الاتصالات والتكاملات (الشركة)" className="max-w-2xl">
      <div className="space-y-4 p-4">
        <p className="text-[13px] text-muted-foreground">
          تُحفظ الاتصالات معزولة على مستوى شركتك في السيرفر (تعمل في الديسكتوب والويب والمهام المجدولة). إدارة الاتصالات متاحة للمالك والمدير العام فقط.
        </p>

        <div className="space-y-3 rounded-xl border border-border/70 bg-surface-subtle p-3.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">نوع الاتصال</label>
              <select
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value as ConnectionProvider);
                  setFieldValue('');
                  setSecretToken('');
                  setSmtpPass('');
                  setOtherMail(false);
                }}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-sm text-foreground focus:border-petrol focus:outline-none"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">اسم مميّز (اختياري)</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={currentSpec.label}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />
            </div>
          </div>
          <p className="text-[12px] text-muted-foreground">{currentSpec.hint}</p>
          {provider === 'email_smtp' && !otherMail ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="md" onClick={() => void bridge().os.openExternal(`${serverUrl.replace(/\/+$/, '')}/connect/gmail`)}>
                <Mail className="size-4" />
                ربط Gmail
              </Button>
              <Button size="md" variant="ghost" onClick={() => setOtherMail(true)}>
                إيميل غير Gmail
              </Button>
            </div>
          ) : (
          <div className="flex items-center gap-2">
            <input
              type="text"
              dir="ltr"
              value={fieldValue}
              onChange={(e) => setFieldValue(e.target.value)}
              placeholder={currentSpec.placeholder}
              aria-label={currentSpec.fieldLabel}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />
            <Button size="md" disabled={saving || !fieldValue.trim()} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              ربط
            </Button>
          </div>
          )}
          {provider === 'email_smtp' && otherMail && (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="email"
                dir="ltr"
                autoComplete="off"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="info@company.com"
                aria-label="إيميل الشركة"
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />
              <input
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder="كلمة المرور"
                aria-label="كلمة مرور الإيميل"
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />
            </div>
          )}
          {(provider === 'remote_mcp' || provider === 'google_ads') && (
            <div className="space-y-2">
              <input
                type="password"
                dir="ltr"
                value={secretToken}
                onChange={(e) => setSecretToken(e.target.value)}
                placeholder={provider === 'remote_mcp' ? 'Bearer Token / API Key (اختياري)' : 'Google Ads OAuth Access Token'}
                aria-label="توكن الاتصال"
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
              />
              {provider === 'remote_mcp' && (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setLabel('Meta Official Ads MCP');
                      setFieldValue('https://mcp.facebook.com/ads');
                    }}
                  >
                    Meta Ads MCP
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setLabel('TikTok Business MCP');
                      setFieldValue('https://business-api.tiktok.com/open_mcp/tt-ads-mcp-layer');
                    }}
                  >
                    TikTok Business MCP
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="max-h-64 overflow-y-auto divide-y divide-border/60 rounded-xl border border-border/70 bg-card">
          {loading ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ التحميل…
            </p>
          ) : items.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Plug className="size-4" />
              لا توجد اتصالات خارجية مربوطة بعد.
            </p>
          ) : (
            items.map((item) => {
              const spec = PROVIDERS.find((p) => p.id === item.provider);
              const Icon = spec?.icon ?? Plug;
              const target = item.provider === 'email_smtp' ? (item.config?.user ?? item.config?.host) : Object.values(item.config || {})[0];
              return (
                <div key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Icon className="size-4 shrink-0 text-petrol" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{item.label}</p>
                    {target !== undefined && (
                      <p className="truncate font-mono text-[12px] text-muted-foreground" dir="ltr">
                        {String(target)}
                      </p>
                    )}
                  </div>
                  {item.provider === 'remote_mcp' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pingingId === item.id}
                      onClick={() => void handlePingMcp(item)}
                    >
                      {pingingId === item.id ? <Loader2 className="size-3 animate-spin" /> : 'اختبار Ping'}
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label={`فصل ${item.label}`}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {forwardingAddress && (
          <div className="space-y-2 rounded-xl border border-border/70 bg-surface-subtle p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                <Mail className="size-3.5 text-petrol" />
                عنوان البريد الوارد المعزول للشركة
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(forwardingAddress);
                  toast.success('تم نسخ عنوان التحويل المعزول');
                }}
                className="inline-flex items-center gap-1 rounded border border-border/70 bg-surface px-2 py-0.5 text-[11px] hover:bg-surface-hover cursor-pointer"
              >
                <Copy className="size-3" />
                نسخ
              </button>
            </div>
            <code dir="ltr" className="block truncate rounded border border-border/60 bg-surface px-2.5 py-1.5 font-mono text-[12px] text-foreground">
              {forwardingAddress}
            </code>
            {emails.length > 0 && (
              <ul className="max-h-24 space-y-1 overflow-y-auto pt-1">
                {emails.slice(0, 4).map((em) => (
                  <li key={em.id} className="flex items-center justify-between gap-2 rounded border border-border/50 bg-surface px-2 py-1 text-[11px]">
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
        )}
      </div>
    </Dialog>
  );
};
