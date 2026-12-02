import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Facebook,
  Key,
  Music2,
  RefreshCcw,
  Save,
  ShieldCheck,
  Youtube,
} from "lucide-react";
import { toast } from "sonner";
import {
  listPlatformApps,
  savePlatformApp,
  type SocialPlatformApp,
  type SocialPlatformKey,
} from "../../../services/socialPlatformAppsService";
import { extractErrorMessage } from "../../publishing/publishingUtils";

const PLATFORMS: {
  key: Exclude<SocialPlatformKey, "FACEBOOK">;
  label: string;
  icon: typeof Key;
  docs: string;
  scopesHint: string;
}[] = [
  {
    key: "TIKTOK",
    label: "TikTok",
    icon: Music2,
    docs: "https://developers.tiktok.com/apps/",
    scopesHint: "user.info.basic,video.publish,video.upload",
  },
  {
    key: "YOUTUBE",
    label: "YouTube",
    icon: Youtube,
    docs: "https://console.cloud.google.com/apis/credentials",
    scopesHint: "youtube.upload,youtube.readonly",
  },
];

type Draft = {
  name: string;
  clientId: string;
  clientSecret: string;
  clearSecret: boolean;
  redirectUri: string;
  scopes: string;
  isActive: boolean;
  isDefault: boolean;
};

const emptyDraft = (): Draft => ({
  name: "",
  clientId: "",
  clientSecret: "",
  clearSecret: false,
  redirectUri: "",
  scopes: "",
  isActive: true,
  isDefault: true,
});

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";
const labelClass = "mb-1 block text-[11px] font-medium text-foreground";

export default function SocialPlatformAppsPage() {
  const [apps, setApps] = useState<SocialPlatformApp[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listPlatformApps();
      setApps(data);
      const next: Record<string, Draft> = {};
      for (const platform of PLATFORMS) {
        const app = data.find((item) => item.platform === platform.key && item.isDefault)
          || data.find((item) => item.platform === platform.key);
        next[platform.key] = app
          ? {
              name: app.name || "",
              clientId: app.clientId || "",
              clientSecret: "",
              clearSecret: false,
              redirectUri: app.redirectUri || "",
              scopes: app.scopes || platform.scopesHint,
              isActive: app.isActive,
              isDefault: app.isDefault,
            }
          : { ...emptyDraft(), scopes: platform.scopesHint };
      }
      setDrafts(next);
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byPlatform = useMemo(() => {
    const map = new Map<string, SocialPlatformApp>();
    for (const app of apps) {
      if (!map.has(app.platform) || app.isDefault) map.set(app.platform, app);
    }
    return map;
  }, [apps]);

  const updateDraft = (platform: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({
      ...prev,
      [platform]: { ...(prev[platform] || emptyDraft()), ...patch },
    }));
  };

  const save = async (platform: Exclude<SocialPlatformKey, "FACEBOOK">) => {
    const draft = drafts[platform];
    if (!draft) return;
    setSaving(platform);
    try {
      await savePlatformApp(platform, {
        name: draft.name.trim() || undefined,
        clientId: draft.clientId.trim() || undefined,
        clientSecret: draft.clientSecret.trim() || undefined,
        clearSecret: draft.clearSecret,
        redirectUri: draft.redirectUri.trim() || undefined,
        scopes: draft.scopes.trim() || undefined,
        isActive: draft.isActive,
        isDefault: draft.isDefault,
      });
      toast.success(`تم حفظ إعدادات ${platform === "TIKTOK" ? "TikTok" : "YouTube"}`);
      await load();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">تطبيقات المنصات (OAuth)</h1>
              <span className="text-[10px] text-muted-foreground">
                تُخزَّن المفاتيح مشفرة في قاعدة البيانات
              </span>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
              تحديث
            </button>
          </header>

          <div className="border-b border-border/70 bg-muted/10 px-4 py-3 text-[11px] text-muted-foreground">
            هذه التطبيقات هي الافتراضية لكل عملاء MaxP. العميل لا يحتاج حساب مطور؛ فقط يضغط "ربط".
            العملاء الذين يريدون تطبيقهم الخاص يستخدمون وضع "تطبيقي الخاص" من صفحة القنوات.
          </div>

          {loading ? (
            <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
              جاري تحميل تطبيقات المنصات…
            </div>
          ) : (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              {PLATFORMS.map((platform) => {
                const Icon = platform.icon;
                const app = byPlatform.get(platform.key);
                const draft = drafts[platform.key] || emptyDraft();
                return (
                  <section
                    key={platform.key}
                    className="rounded border border-border/70 bg-background"
                  >
                    <header className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-muted/50">
                          <Icon className="h-4 w-4 text-foreground" />
                        </span>
                        <div>
                          <h2 className="text-xs font-semibold text-foreground">
                            {platform.label}
                          </h2>
                          <p className="text-[10px] text-muted-foreground">
                            {app?.hasClientSecret ? "مفاتيح محفوظة" : "لم تُضف مفاتيح بعد"}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                          app?.isActive
                            ? "bg-success/10 text-success"
                            : "bg-warning/10 text-warning"
                        }`}
                      >
                        {app?.isActive ? "نشط" : "غير نشط"}
                      </span>
                    </header>

                    <div className="space-y-3 p-3">
                      <div>
                        <label className={labelClass}>اسم التطبيق (داخلي)</label>
                        <input
                          value={draft.name}
                          onChange={(event) =>
                            updateDraft(platform.key, { name: event.target.value })
                          }
                          placeholder={`MaxP ${platform.label}`}
                          className={fieldClass}
                        />
                      </div>

                      <div>
                        <label className={labelClass}>
                          {platform.key === "TIKTOK" ? "Client Key" : "Client ID"}
                        </label>
                        <input
                          value={draft.clientId}
                          onChange={(event) =>
                            updateDraft(platform.key, { clientId: event.target.value })
                          }
                          className={`${fieldClass} font-mono`}
                          dir="ltr"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Client Secret</label>
                        <input
                          type="password"
                          value={draft.clientSecret}
                          onChange={(event) =>
                            updateDraft(platform.key, {
                              clientSecret: event.target.value,
                              clearSecret: false,
                            })
                          }
                          placeholder={
                            app?.hasClientSecret
                              ? "محفوظ — اكتب قيمة جديدة للتغيير"
                              : "أدخل Client Secret"
                          }
                          className={`${fieldClass} font-mono`}
                          dir="ltr"
                        />
                        {app?.hasClientSecret && (
                          <label className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={draft.clearSecret}
                              onChange={(event) =>
                                updateDraft(platform.key, {
                                  clearSecret: event.target.checked,
                                  clientSecret: event.target.checked ? "" : draft.clientSecret,
                                })
                              }
                              className="h-3.5 w-3.5 accent-petrol"
                            />
                            حذف السيكرت الحالي
                          </label>
                        )}
                      </div>

                      <div>
                        <label className={labelClass}>Redirect URI</label>
                        <input
                          value={draft.redirectUri}
                          onChange={(event) =>
                            updateDraft(platform.key, { redirectUri: event.target.value })
                          }
                          placeholder={
                            platform.key === "TIKTOK"
                              ? "https://maxp.online/api/v1/tiktok/auth/callback"
                              : "https://maxp.online/api/v1/youtube/auth/callback"
                          }
                          className={`${fieldClass} font-mono`}
                          dir="ltr"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Scopes</label>
                        <input
                          value={draft.scopes}
                          onChange={(event) =>
                            updateDraft(platform.key, { scopes: event.target.value })
                          }
                          placeholder={platform.scopesHint}
                          className={`${fieldClass} font-mono`}
                          dir="ltr"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            onChange={(event) =>
                              updateDraft(platform.key, { isActive: event.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-petrol"
                          />
                          نشط
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.isDefault}
                            onChange={(event) =>
                              updateDraft(platform.key, { isDefault: event.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-petrol"
                          />
                          افتراضي لكل العملاء
                        </label>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <a
                          href={platform.docs}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] font-medium text-petrol hover:underline"
                        >
                          فتح بوابة {platform.label}
                        </a>
                        <button
                          type="button"
                          onClick={() => void save(platform.key)}
                          disabled={saving === platform.key}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded bg-petrol px-3 text-[10px] font-semibold text-on-petrol hover:bg-petrol-hover disabled:opacity-50"
                        >
                          <Save className="h-3 w-3" />
                          {saving === platform.key ? "جاري الحفظ…" : "حفظ"}
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}

              <section className="rounded border border-border/70 bg-background">
                <header className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-muted/50">
                    <Facebook className="h-4 w-4 text-foreground" />
                  </span>
                  <div>
                    <h2 className="text-xs font-semibold text-foreground">Facebook / Instagram</h2>
                    <p className="text-[10px] text-muted-foreground">
                      تُدار من صفحة Facebook OAuth الحالية (Primary + Growth)
                    </p>
                  </div>
                </header>
                <div className="p-3">
                  <Link
                    to="/super-admin/facebook-oauth"
                    className="inline-flex min-h-8 items-center rounded border border-border/70 px-3 text-[10px] font-medium text-foreground hover:bg-muted"
                  >
                    فتح إعدادات Meta
                  </Link>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
