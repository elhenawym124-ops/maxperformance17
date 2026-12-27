import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  Save,
  Loader2,
  Globe,
  Key,
  ShieldCheck,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import i18n from '../../i18n';

interface EnabledChannels {
  website: boolean;
  instagram: boolean;
  youtube: boolean;
  googleMaps: boolean;
  telegram: boolean;
  metaSwipe: boolean;
}

interface RadarSettings {
  emailAlerts: boolean;
  dashboardAlerts: boolean;
  weeklyDigest: boolean;
  whatsappAlerts: boolean;
  priceChangeThreshold: number;
  newProductAlerts: boolean;
  adChangeAlerts: boolean;
  keyMode: 'platform' | 'own';
  enabledChannels: EnabledChannels;
  hasYoutubeApiKey?: boolean;
  hasGooglePlacesApiKey?: boolean;
  hasSerperApiKey?: boolean;
  hasSearchApiKey?: boolean;
  hasApifyToken?: boolean;
  hasEgyptProxyUrl?: boolean;
}

const DEFAULT_SETTINGS: RadarSettings = {
  emailAlerts: true,
  dashboardAlerts: true,
  weeklyDigest: true,
  whatsappAlerts: false,
  priceChangeThreshold: 10,
  newProductAlerts: true,
  adChangeAlerts: false,
  keyMode: 'platform',
  enabledChannels: {
    website: true,
    instagram: true,
    youtube: true,
    googleMaps: true,
    telegram: true,
    metaSwipe: true,
  },
};

export const Settings: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [settings, setSettings] = useState<RadarSettings>(DEFAULT_SETTINGS);
  const [secretInputs, setSecretInputs] = useState({
    youtubeApiKey: '',
    googlePlacesApiKey: '',
    serperApiKey: '',
    searchApiKey: '',
    apifyToken: '',
    egyptProxyUrl: '',
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/competitors/settings')
      .then((res) => {
        if (!active) return;
        const data = res.data?.data;
        if (data) {
          setSettings({
            ...DEFAULT_SETTINGS,
            ...data,
            enabledChannels: {
              ...DEFAULT_SETTINGS.enabledChannels,
              ...(data.enabledChannels || {}),
            },
          });
        }
      })
      .catch(() => {
        // keep defaults
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        emailAlerts: settings.emailAlerts,
        dashboardAlerts: settings.dashboardAlerts,
        weeklyDigest: settings.weeklyDigest,
        whatsappAlerts: settings.whatsappAlerts,
        priceChangeThreshold: settings.priceChangeThreshold,
        newProductAlerts: settings.newProductAlerts,
        adChangeAlerts: settings.adChangeAlerts,
        keyMode: settings.keyMode,
        enabledChannels: settings.enabledChannels,
      };
      (Object.keys(secretInputs) as Array<keyof typeof secretInputs>).forEach((k) => {
        if (secretInputs[k].trim()) {
          payload[k] = secretInputs[k].trim();
        }
      });

      const res = await apiClient.put('/competitors/settings', payload);
      if (res.data?.data) {
        setSettings((prev) => ({
          ...prev,
          ...res.data.data,
          enabledChannels: {
            ...prev.enabledChannels,
            ...(res.data.data.enabledChannels || {}),
          },
        }));
      }
      setSecretInputs({
        youtubeApiKey: '',
        googlePlacesApiKey: '',
        serperApiKey: '',
        searchApiKey: '',
        apifyToken: '',
        egyptProxyUrl: '',
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      // handled silently
    } finally {
      setIsSaving(false);
    }
  };

  const Toggle = ({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) => (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onChange(!enabled)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
        enabled ? 'bg-primary' : 'bg-muted/70'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-background shadow-xs ring-0 transition duration-200 ease-in-out ${
          enabled ? 'ltr:translate-x-4 rtl:-translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );

  const channelItems: Array<{ key: keyof EnabledChannels; title: string; desc: string }> = [
    { key: 'website', title: 'المواقع والمتاجر (Snapshot Diff + الأسعار)', desc: 'فحص Shopify/WooCommerce واستخراج الباقات النصية ورصد تغييرات الصفحات' },
    { key: 'instagram', title: 'إنستجرام (Business Discovery API الرسمي)', desc: 'مزامنة المتابعين والريلز ومعدل التفاعل لحسابات المنافسين التجارية العامة' },
    { key: 'youtube', title: 'يوتيوب (YouTube Data API v3 الرسمي)', desc: 'تحليل القنوات والفيديوهات واستخراج شكاوى وأسئلة الجمهور من التعليقات' },
    { key: 'googleMaps', title: 'خرائط جوجل وتقييمات العملاء', desc: 'اكتشاف المنافسين المحليين وفحص التقييمات والمراجعات' },
    { key: 'telegram', title: 'قنوات تليجرام العامة (t.me/s/...)', desc: 'قراءة العروض والأسعار المنشورة في قنوات المنافسين العامة' },
    { key: 'metaSwipe', title: 'مكتبة الإعلانات والـ Swipe File', desc: 'الرابط المباشر لمكتبة Meta والتقاط الإعلانات وأرشفتها لتحليل الـ Hooks' },
  ];

  const byokFields: Array<{
    key: keyof typeof secretInputs;
    hasFlag: keyof RadarSettings;
    label: string;
    placeholder: string;
  }> = [
    { key: 'youtubeApiKey', hasFlag: 'hasYoutubeApiKey', label: 'YouTube Data API v3 Key', placeholder: 'AIzaSy...' },
    { key: 'googlePlacesApiKey', hasFlag: 'hasGooglePlacesApiKey', label: 'Google Places API (New) Key', placeholder: 'AIzaSy...' },
    { key: 'serperApiKey', hasFlag: 'hasSerperApiKey', label: 'Serper Search / Maps API Key', placeholder: 'اختياري لاكتشاف Google Maps ونتائج البحث' },
    { key: 'searchApiKey', hasFlag: 'hasSearchApiKey', label: 'SearchApi Key (موصى به لإعلانات Meta في مصر)', placeholder: 'searchapi_...' },
    { key: 'apifyToken', hasFlag: 'hasApifyToken', label: 'Apify API Token (اختياري لأتمتة إعلانات Meta/TikTok)', placeholder: 'apify_api_...' },
    { key: 'egyptProxyUrl', hasFlag: 'hasEgyptProxyUrl', label: 'Egypt Residential Proxy URL (اختياري لمواقع Geo-IP)', placeholder: 'http://user:pass@eg-proxy:port' },
  ];

  return (
    <div className="w-full min-h-screen bg-background text-foreground space-y-4 p-3 sm:p-5" dir={i18n.dir()}>
      {/* Top Command Bar */}
      <div className="bg-card border border-border/70 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/competitors')}
            className="p-2 rounded-lg border border-border/70 hover:bg-muted/40 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title={t('common.back')}
          >
            {i18n.dir() === 'rtl' ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-foreground">{t('competitors.settings')}</h1>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-semibold">
                RADAR CONFIG
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              تخصيص قنوات التتبع، وضع المفاتيح المرنة (المنصة أو BYOK)، وحساسية تنبيهات الأسعار
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {saved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-success">
              <CheckCircle2 size={13} />
              <span>{t('common.saved')}</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isLoading}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold flex items-center gap-2 transition-all disabled:opacity-50 shadow-xs active:scale-[0.98] cursor-pointer"
          >
            {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            <span>{isSaving ? t('common.saving') : t('common.save')}</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2 text-xs">
          <Loader2 size={16} className="animate-spin text-primary" />
          <span>جاري تحميل إعدادات الرادار…</span>
        </div>
      ) : (
        <div className="max-w-4xl mx-auto space-y-4">
          {/* Section 1: Enabled Monitoring Channels */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-border/60">
              <Globe size={15} className="text-primary" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                قنوات تتبع المنافسين المفعّلة لشركتك
              </h2>
            </div>

            <div className="divide-y divide-border/50">
              {channelItems.map((ch) => (
                <div key={ch.key} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-foreground">{ch.title}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{ch.desc}</div>
                  </div>
                  <Toggle
                    enabled={settings.enabledChannels[ch.key]}
                    onChange={(v) =>
                      setSettings((s) => ({
                        ...s,
                        enabledChannels: { ...s.enabledChannels, [ch.key]: v },
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Flexible API Keys (Platform vs Own BYOK) */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Key size={15} className="text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  مرونة مصادر البيانات والمفاتيح (Platform vs BYOK)
                </h2>
              </div>
              <div className="inline-flex rounded-lg border border-border/70 p-0.5 bg-muted/30 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, keyMode: 'platform' }))}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    settings.keyMode === 'platform'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  مفاتيح MaxP المركزية
                </button>
                <button
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, keyMode: 'own' }))}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    settings.keyMode === 'own'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  مفاتيحي الخاصة (BYOK)
                </button>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              في وضع <strong>مفاتيح MaxP</strong> تعمل الأدوات فوراً ضمن حصة باقتك. وفي وضع <strong>BYOK</strong> يمكنك إدخال مفاتيحك الخاصة (تُحفظ مشفّرة AES-GCM ولا تُعرض مجدداً) لتوسيع الحدود اليومية أو تفعيل Proxy مصري للمواقع المقيدة جغرافياً.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {byokFields.map((field) => {
                const isConfigured = Boolean(settings[field.hasFlag]);
                return (
                  <div key={field.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-foreground">{field.label}</label>
                      {isConfigured && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-success">
                          <ShieldCheck size={11} />
                          <span>محفوظ ومشفّر</span>
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      autoComplete="off"
                      value={secretInputs[field.key]}
                      onChange={(e) =>
                        setSecretInputs((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={isConfigured ? '•••••••• (اتركه فارغاً للإبقاء على المفتاح الحالي)' : field.placeholder}
                      className="w-full h-9 px-3 rounded-lg border border-border/70 bg-background text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-hidden focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: General Notification Routing */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-border/60">
              <Bell size={15} className="text-primary" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t('competitors.notifications')}
              </h2>
            </div>

            <div className="divide-y divide-border/50">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('competitors.emailAlerts')}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.emailAlertsDesc')}</div>
                </div>
                <Toggle enabled={settings.emailAlerts} onChange={(v) => setSettings((s) => ({ ...s, emailAlerts: v }))} />
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('competitors.dashboardAlerts')}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.dashboardAlertsDesc')}</div>
                </div>
                <Toggle enabled={settings.dashboardAlerts} onChange={(v) => setSettings((s) => ({ ...s, dashboardAlerts: v }))} />
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">تنبيهات واتساب الفورية</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">إشعار فوري عند خفض منافس لسعر منتج أو إطلاق عرض جديد</div>
                </div>
                <Toggle enabled={settings.whatsappAlerts} onChange={(v) => setSettings((s) => ({ ...s, whatsappAlerts: v }))} />
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('competitors.weeklyDigest')}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.weeklyDigestDesc')}</div>
                </div>
                <Toggle enabled={settings.weeklyDigest} onChange={(v) => setSettings((s) => ({ ...s, weeklyDigest: v }))} />
              </div>
            </div>
          </div>

          {/* Section 4: Price Fluctuation Thresholds */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-border/60">
              <AlertTriangle size={15} className="text-warning" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t('competitors.priceAlerts')}
              </h2>
            </div>

            <div className="divide-y divide-border/50">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('competitors.newProductAlerts')}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.newProductAlertsDesc')}</div>
                </div>
                <Toggle enabled={settings.newProductAlerts} onChange={(v) => setSettings((s) => ({ ...s, newProductAlerts: v }))} />
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-foreground">{t('competitors.priceChangeAlerts')}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.priceChangeAlertsDesc')}</div>
                </div>
                <Toggle
                  enabled={settings.priceChangeThreshold > 0}
                  onChange={(v) => setSettings((s) => ({ ...s, priceChangeThreshold: v ? 10 : 0 }))}
                />
              </div>

              {settings.priceChangeThreshold > 0 && (
                <div className="pt-3 pb-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground">
                      {t('competitors.priceChangeThreshold')}
                    </label>
                    <span className="text-xs font-mono font-bold text-primary px-2 py-0.5 rounded bg-primary/10 border border-primary/20 tabular-nums">
                      ±{settings.priceChangeThreshold}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={settings.priceChangeThreshold}
                      onChange={(e) => setSettings((s) => ({ ...s, priceChangeThreshold: Number(e.target.value) }))}
                      className="w-full accent-primary h-1.5 bg-muted rounded-lg cursor-pointer"
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    يتم إرسال التنبيه فقط عندما يغير المنافس سعر المنتج بنسبة تتجاوز هذا الحد.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Section 5: Ad & Campaign Monitoring */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b border-border/60">
              <Sliders size={15} className="text-primary" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t('competitors.adMonitoring')}
              </h2>
            </div>

            <div className="py-1 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-foreground">{t('competitors.adChangeAlerts')}</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{t('competitors.adChangeAlertsDesc')}</div>
              </div>
              <Toggle enabled={settings.adChangeAlerts} onChange={(v) => setSettings((s) => ({ ...s, adChangeAlerts: v }))} />
            </div>
          </div>

          {/* Section 6: MaxP Browser Extension (Foreplay-style Capture + Egyptian Geo-IP) */}
          <div className="bg-card border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Globe size={15} className="text-primary" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  إضافة متصفح MaxP (Swipe File + التقاط المواقع المصرية Geo-IP)
                </h2>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-success/10 text-success border border-success/20">
                Chrome MV3
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              تتيح إضافة <strong>MaxP Competitor Clipper</strong> التقاط إعلانات المنافسين بنقرة واحدة من <strong>Meta Ad Library</strong> و<strong>TikTok Creative Center</strong> (وحفظ الصور قبل انتهاء روابط CDN)، وكذلك التقاط أسعار المواقع المصرية المحجوبة جغرافياً من جهازك مباشرة.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] bg-muted/20 border border-border/60 rounded-lg p-3">
              <div>
                <div className="font-semibold text-foreground">1. رابط الـ API للإضافة:</div>
                <code className="text-[10px] font-mono text-primary break-all">{window.location.origin}/api/v1/competitors</code>
              </div>
              <div>
                <div className="font-semibold text-foreground">2. تحميل الإضافة (Chrome / Edge):</div>
                <a
                  href={`${window.location.origin}/downloads/maxp-competitor-clipper.zip`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline mt-0.5"
                >
                  تحميل MaxP Competitor Clipper (.zip)
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
