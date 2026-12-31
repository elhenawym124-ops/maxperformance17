import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Globe, KeyRound, Loader2, Lock, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { VaultItemSummary } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';

const SITE_PRESETS = [
  { label: 'Meta Ads Manager', origin: 'https://adsmanager.facebook.com' },
  { label: 'Amazon Seller Egypt', origin: 'https://sellercentral.amazon.eg' },
  { label: 'Bosta Dashboard', origin: 'https://business.bosta.co' },
  { label: 'Shopify Admin', origin: 'https://admin.shopify.com' },
  { label: 'TikTok Ads', origin: 'https://ads.tiktok.com' },
];

export const VaultSettingsSection: React.FC = () => {
  const [items, setItems] = useState<VaultItemSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [label, setLabel] = useState('');
  const [origin, setOrigin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const api = bridge().vault;
    if (!api) {
      setLoading(false);
      setError('خزنة الدخول المشفّرة متاحة في تطبيق سطح المكتب فقط');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.list();
      if (!res.success) setError(res.error || 'تعذر قراءة الخزنة');
      else setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(undefined);
    setLabel('');
    setOrigin('');
    setIdentifier('');
    setPassword('');
    setTotpSecret('');
  };

  const openEdit = (item: VaultItemSummary) => {
    setEditingId(item.id);
    setLabel(item.label);
    setOrigin(item.origin);
    setIdentifier(item.identifier);
    setPassword('');
    setTotpSecret('');
    setFormOpen(true);
  };

  const handleSave = async () => {
    const api = bridge().vault;
    if (!api) return;
    if (!label.trim() || !origin.trim() || !identifier.trim()) {
      toast.error('أدخل اسم الحساب والرابط والبريد الإلكتروني أو اسم المستخدم');
      return;
    }
    setSaving(true);
    try {
      const res = await api.save({
        id: editingId,
        label: label.trim(),
        origin: origin.trim(),
        identifier: identifier.trim(),
        password: password || undefined,
        totpSecret: totpSecret.trim() ? totpSecret.trim() : undefined,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ الحساب في الخزنة');
        return;
      }
      toast.success(editingId ? 'تم تحديث الحساب في الخزنة المشفّرة' : 'تم حفظ الحساب مشفّرًا على جهازك');
      resetForm();
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: VaultItemSummary) => {
    const api = bridge().vault;
    if (!api) return;
    const res = await api.remove(item.id);
    if (!res.success) {
      toast.error(res.error || 'تعذر حذف الحساب');
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    toast.success(`تم حذف «${item.label}» من الخزنة`);
  };

  const handleCopyTotp = async (item: VaultItemSummary) => {
    const api = bridge().vault;
    if (!api) return;
    const res = await api.copyTotp(item.id);
    if (!res.success) {
      toast.error(res.error || 'تعذر توليد رمز 2FA');
      return;
    }
    toast.success(`تم نسخ رمز 2FA (صالح لـ ${res.expiresInSeconds} ثانية)`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 rounded-xl border border-petrol/25 bg-petrol-tint/40 p-4">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-petrol" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">خزنة الدخول المشفّرة للمتصفح (Local Encrypted Vault)</h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
              تُشفّر كلمات المرور ومفاتيح 2FA عبر خزنة نظام التشغيل (DPAPI) على جهازك فقط. عند فتح الموقع داخل المتصفح المدمج، تُحقن البيانات مباشرة في الحقول بدون أن يراها النموذج أو تغادر جهازك أبدًا.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setFormOpen((v) => !v)}>
          <Plus className="size-3.5" />
          إضافة حساب
        </Button>
      </div>

      {formOpen && (
        <div className="rounded-xl border border-petrol/30 bg-card p-4 space-y-3" data-testid="vault-form">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] text-muted-foreground">اختيار سريع:</span>
            {SITE_PRESETS.map((preset) => (
              <button
                key={preset.origin}
                type="button"
                onClick={() => {
                  setLabel(preset.label);
                  setOrigin(preset.origin);
                }}
                className="rounded-md border border-border/70 bg-surface px-2 py-0.5 text-[11.5px] text-muted-foreground hover:border-petrol/40 hover:text-foreground cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">اسم الحساب</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="مثال: حساب إعلانات سوان"
                aria-label="اسم الحساب في الخزنة"
                className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">رابط الموقع (Origin)</label>
              <input
                type="url"
                dir="ltr"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="https://adsmanager.facebook.com"
                aria-label="رابط الموقع في الخزنة"
                className="h-9 w-full rounded-lg border border-border bg-surface px-3 font-mono text-[12.5px] text-foreground outline-none focus:border-petrol"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">البريد الإلكتروني أو اسم المستخدم</label>
              <input
                type="text"
                dir="ltr"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="owner@store.com"
                aria-label="البريد أو اسم المستخدم في الخزنة"
                className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">
                كلمة المرور {editingId ? '(اتركها فارغة للإبقاء على الحالية)' : ''}
              </label>
              <input
                type="password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                aria-label="كلمة المرور في الخزنة"
                className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-foreground">
              مفتاح التحقق الثنائي 2FA TOTP (اختياري — Base32)
            </label>
            <input
              type="password"
              dir="ltr"
              value={totpSecret}
              onChange={(e) => setTotpSecret(e.target.value)}
              placeholder="JBSWY3DPEHPK3PXP"
              aria-label="مفتاح 2FA TOTP"
              className="h-9 w-full rounded-lg border border-border bg-surface px-3 font-mono text-[12.5px] text-foreground outline-none focus:border-petrol"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={resetForm}>
              إلغاء
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
              حفظ مشفّرًا
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <div role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          جارٍ فتح الخزنة المشفّرة…
        </div>
      ) : items.length === 0 ? (
        <p role="status" className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
          لا توجد حسابات محفوظة في الخزنة بعد — أضف حسابات Meta Ads أو Amazon أو شركات الشحن لتسجيل دخول فوري وآمن داخل المتصفح المدمج.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="vault-items-list">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound className="size-3.5 shrink-0 text-petrol" />
                  <span className="text-sm font-semibold text-foreground">{item.label}</span>
                  {item.hasPassword && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-petrol-tint/60 px-2 py-0.5 text-[10.5px] text-petrol">
                      <Lock className="size-2.5" />
                      كلمة مرور مشفّرة
                    </span>
                  )}
                  {item.hasTotp && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-persimmon-tint/70 px-2 py-0.5 font-mono text-[10.5px] text-persimmon-ink">
                      2FA TOTP
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                  <span dir="ltr" className="inline-flex items-center gap-1 font-mono">
                    <Globe className="size-3" />
                    {item.origin}
                  </span>
                  <span dir="ltr">{item.identifier}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {item.hasTotp && (
                  <Button size="sm" variant="outline" onClick={() => void handleCopyTotp(item)}>
                    <Copy className="size-3.5" />
                    نسخ 2FA
                  </Button>
                )}
                <button
                  type="button"
                  aria-label={`تعديل ${item.label}`}
                  onClick={() => openEdit(item)}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`حذف ${item.label}`}
                  onClick={() => void handleDelete(item)}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
