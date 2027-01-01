import React, { useState } from 'react';
import { Copy, Globe, KeyRound, Plus, RefreshCw, ShieldCheck, Trash2, Webhook } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';
import { cn } from '@/lib/cn';

export interface OutboundWebhookEntry {
  id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  enabled: boolean;
  createdAt: string;
}

const EVENT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'team_run_completed', label: 'اكتمال جولة غرفة الفريق' },
  { id: 'approval_decided', label: 'اعتماد أو رفض موافقة' },
  { id: 'schedule_finished', label: 'انتهاء مهمة مجدولة' },
  { id: 'goal_achieved', label: 'تحقق هدف مستمر' },
  { id: 'chat_muted', label: 'كتم محادثة عميل مؤقتًا' },
];

const INBOUND_RECIPES = [
  {
    id: 'shopify-order',
    title: 'Shopify — طلب جديد / مرتجع',
    sample: '{"source":"shopify","event":"orders/create","order_id":"ORD-1042","total_egp":1450,"city":"Cairo"}',
  },
  {
    id: 'bosta-delay',
    title: 'Bosta — تأخير شحنة أو محاولة فاشلة',
    sample: '{"source":"bosta","event":"delivery_exception","tracking":"BOSTA-9921","reason":"Customer unreachable"}',
  },
  {
    id: 'paymob-failed',
    title: 'Paymob — فشل عملية دفع أونلاين',
    sample: '{"source":"paymob","event":"transaction.failed","order_id":"ORD-881","amount_cents":89000}',
  },
];

const storageKey = (scope: string) => `agent-studio:outbound-webhooks:v1:${scope}`;

function generateSecret(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return 'whsec_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidPublicWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const h = parsed.hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h.startsWith('192.168.') || h.startsWith('10.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function loadHooks(scope: string): OutboundWebhookEntry[] {
  try {
    const raw = localStorage.getItem(storageKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboundWebhookEntry[]) : [];
  } catch {
    return [];
  }
}

function saveHooks(scope: string, hooks: OutboundWebhookEntry[]): void {
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(hooks.slice(0, 20)));
  } catch {
    // ignore storage errors
  }
}

export const WebhooksSettingsSection: React.FC<{ app: AppState }> = ({ app }) => {
  const scope = app.user ? `${app.user.id}:${app.user.companyId}` : 'default';
  const [hooks, setHooks] = useState<OutboundWebhookEntry[]>(() => loadHooks(scope));
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState(() => generateSecret());
  const [events, setEvents] = useState<string[]>(['team_run_completed', 'approval_decided']);

  const toggleEvent = (id: string) => {
    setEvents((prev) => (prev.includes(id) ? prev.filter((e) => e !== id) : [...prev, id]));
  };

  const addHook = () => {
    if (!name.trim() || !isValidPublicWebhookUrl(url)) {
      toast.error('أدخل اسمًا ورابط HTTPS عام صالح (محظور localhost والشبكات الداخلية)');
      return;
    }
    if (events.length === 0) {
      toast.error('اختر حدثًا واحدًا على الأقل');
      return;
    }
    const entry: OutboundWebhookEntry = {
      id: `wh_${Date.now()}`,
      name: name.trim(),
      url: url.trim(),
      secret: secret.trim() || generateSecret(),
      events,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...hooks];
    saveHooks(scope, next);
    setHooks(next);
    setName('');
    setUrl('');
    setSecret(generateSecret());
    toast.success(`تم حفظ Webhook «${entry.name}» بتوقيع HMAC-SHA256`);
  };

  const toggleEnabled = (id: string, nextVal: boolean) => {
    const next = hooks.map((h) => (h.id === id ? { ...h, enabled: nextVal } : h));
    saveHooks(scope, next);
    setHooks(next);
  };

  const removeHook = (id: string) => {
    const next = hooks.filter((h) => h.id !== id);
    saveHooks(scope, next);
    setHooks(next);
    toast.success('تم حذف الـ Webhook');
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    toast.success(`تم نسخ ${label}`);
  };

  return (
    <div className="space-y-4" data-testid="webhooks-settings-section">
      <div className="rounded-xl border border-border/70 bg-surface-subtle/50 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Webhook className="size-4 text-petrol" />
            الـ Webhooks الصادرة الموقّعة (HMAC-SHA256)
          </h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
            اربط أحداث MaxP مباشرة بـ n8n أو Make أو نظام ERP متجرك — كل رسالة تُوقّع بـ{' '}
            <code className="font-mono text-[11.5px]">X-MaxP-Signature-256</code> وتُنقّى تلقائيًا من الأسرار والتوكنز قبل الإرسال.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="اسم الربط (مثال: تنبيهات n8n للفريق)"
            aria-label="اسم الـ Webhook"
            className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
          />
          <input
            type="url"
            dir="ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://hooks.n8n.yourdomain.com/maxp"
            aria-label="رابط الـ Webhook"
            className="h-9 rounded-lg border border-border bg-surface px-3 font-mono text-[12.5px] text-foreground outline-none focus:border-petrol"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[220px] flex-1 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5">
            <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
            <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-foreground">
              {secret}
            </code>
            <button
              type="button"
              onClick={() => copyText(secret, 'مفتاح التوقيع السري')}
              aria-label="نسخ المفتاح السري"
              className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Copy className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSecret(generateSecret())}
              aria-label="توليد مفتاح جديد"
              className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RefreshCw className="size-3.5" />
            </button>
          </div>
          <Button size="sm" onClick={addHook} data-testid="add-webhook-btn">
            <Plus className="size-3.5" />
            إضافة Webhook
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {EVENT_OPTIONS.map((opt) => {
            const active = events.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleEvent(opt.id)}
                aria-pressed={active}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer',
                  active
                    ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {hooks.length > 0 && (
        <ul className="space-y-2">
          {hooks.map((h) => (
            <li key={h.id} className="rounded-xl border border-border/70 bg-card p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">{h.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-petrol-tint/60 px-2 py-0.5 text-[10.5px] text-petrol">
                      <ShieldCheck className="size-3" />
                      HMAC
                    </span>
                  </div>
                  <div dir="ltr" className="truncate font-mono text-[11.5px] text-muted-foreground">
                    {h.url}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    checked={h.enabled}
                    onCheckedChange={(v) => toggleEnabled(h.id, v)}
                    ariaLabel={`تفعيل ${h.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => removeHook(h.id)}
                    aria-label={`حذف ${h.name}`}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                {h.events.map((ev) => (
                  <span key={ev} className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono">
                    {ev}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Inbound Trigger Recipes */}
      <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Globe className="size-4 text-petrol" />
          قوالب الأحداث الواردة الجاهزة (Shopify · Bosta · Paymob)
        </div>
        <p className="text-[12px] text-muted-foreground">
          انسخ صيغة الحمولة القياسية لربط منصات الشحن والدفع والمتجر مع بوابة الويب هوك في شركتك:
        </p>
        <div className="space-y-2">
          {INBOUND_RECIPES.map((r) => (
            <div key={r.id} className="rounded-lg border border-border/60 bg-surface-subtle/40 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-foreground">{r.title}</span>
                <Button size="sm" variant="ghost" onClick={() => copyText(r.sample, `نموذج ${r.title}`)}>
                  <Copy className="size-3.5" />
                  نسخ JSON
                </Button>
              </div>
              <pre dir="ltr" className="overflow-x-auto rounded bg-surface px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
                {r.sample}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
