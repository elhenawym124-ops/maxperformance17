import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Music2,
  RefreshCcw,
  Send,
  Youtube,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuthSimple";
import {
  getReadiness,
  getTikTokPublishUrl,
  getTikTokPublishingSettings,
  saveTikTokPublishingSettings,
  type PlatformReadiness,
  type Readiness,
  type TikTokPublishingSettings,
} from "../../services/socialReadinessService";
import {
  FacebookIcon,
  InstagramIcon,
  TelegramIcon,
  WhatsAppIcon,
} from "../../components/icons/brands";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage } from "./publishingUtils";

const PLATFORM_ICONS: Record<string, typeof Send> = {
  FACEBOOK: FacebookIcon as unknown as typeof Send,
  INSTAGRAM: InstagramIcon as unknown as typeof Send,
  TIKTOK: Music2,
  YOUTUBE: Youtube,
  TELEGRAM: TelegramIcon as unknown as typeof Send,
  WHATSAPP: WhatsAppIcon as unknown as typeof Send,
};

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";

function RequirementRow({ item }: { item: { label: string; met: boolean; critical: boolean; hint?: string | null } }) {
  return (
    <li className="flex items-start gap-2 py-1">
      {item.met ? (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
      ) : item.critical ? (
        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
      ) : (
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
      )}
      <span className="min-w-0">
        <span className={`block text-[11px] ${item.met ? "text-foreground" : "text-foreground"}`}>
          {item.label}
        </span>
        {item.hint && (
          <span className="block truncate text-[10px] text-muted-foreground" dir="auto">
            {item.hint}
          </span>
        )}
      </span>
    </li>
  );
}

function PlatformCard({
  platform,
  tiktok,
  canManage,
  onTikTokSaved,
}: {
  platform: PlatformReadiness;
  tiktok?: TikTokPublishingSettings | null;
  canManage: boolean;
  onTikTokSaved: () => void;
}) {
  const Icon = PLATFORM_ICONS[platform.platform] || Send;
  const [clientKey, setClientKey] = useState(tiktok?.clientKey || "");
  const [clientSecret, setClientSecret] = useState("");
  const [appMode, setAppMode] = useState<"platform" | "own">(tiktok?.appMode || "platform");
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    setClientKey(tiktok?.clientKey || "");
    setAppMode(tiktok?.appMode || "platform");
  }, [tiktok?.clientKey, tiktok?.appMode]);

  const saveTikTok = async () => {
    setSaving(true);
    try {
      await saveTikTokPublishingSettings({ appMode, clientKey, clientSecret });
      setClientSecret("");
      toast.success("تم حفظ إعدادات TikTok");
      onTikTokSaved();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const connectTikTok = async () => {
    setConnecting(true);
    try {
      const { url } = await getTikTokPublishUrl();
      window.location.assign(url);
    } catch (error) {
      toast.error(extractErrorMessage(error));
      setConnecting(false);
    }
  };

  const copyRedirect = async () => {
    if (!tiktok?.redirectUri) return;
    try {
      await navigator.clipboard.writeText(tiktok.redirectUri);
      toast.success("تم نسخ Redirect URI");
    } catch {
      toast.error("تعذر النسخ");
    }
  };

  return (
    <article className="flex flex-col rounded border border-border/70 bg-background">
      <header className="flex items-start justify-between gap-2 border-b border-border/60 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-muted/50">
            <Icon className="h-4 w-4 text-foreground" />
          </span>
          <div>
            <h3 className="text-xs font-semibold text-foreground">{platform.label}</h3>
            <p className="text-[10px] text-muted-foreground">
              {platform.connected} حساب متصل
            </p>
          </div>
        </div>
        <span
          className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
            platform.ready
              ? "bg-success/10 text-success"
              : "bg-warning/10 text-warning"
          }`}
        >
          {platform.ready ? "جاهز للنشر" : `${platform.missing.length} ناقص`}
        </span>
      </header>

      <div className="flex-1 px-3 py-2">
        <ul className="divide-y divide-border/40">
          {platform.requirements.map((item) => (
            <RequirementRow key={item.key} item={item} />
          ))}
        </ul>

        {platform.platform === "TIKTOK" && (
          <div className="mt-3 space-y-2 rounded border border-border/60 bg-muted/10 p-2.5">
            <p className="text-[10px] font-medium text-foreground">إعدادات تطبيق TikTok</p>
            {canManage && (
            <>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setAppMode("platform")}
                className={`min-h-7 rounded border px-2 text-[9px] font-medium ${
                  appMode === "platform"
                    ? "border-petrol bg-petrol/10 text-petrol"
                    : "border-border/70 text-muted-foreground hover:bg-muted"
                }`}
              >
                تطبيق MaxP
              </button>
              <button
                type="button"
                onClick={() => setAppMode("own")}
                className={`min-h-7 rounded border px-2 text-[9px] font-medium ${
                  appMode === "own"
                    ? "border-petrol bg-petrol/10 text-petrol"
                    : "border-border/70 text-muted-foreground hover:bg-muted"
                }`}
              >
                تطبيقي الخاص
              </button>
            </div>
            {appMode === "platform" ? (
              <p
                className={`rounded border px-2 py-1.5 text-[10px] ${
                  tiktok?.platformConfigured
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-warning/30 bg-warning/10 text-warning"
                }`}
              >
                {tiktok?.platformConfigured
                  ? "تطبيق MaxP مهيأ على السيرفر — مش محتاج تدخل مفاتيح."
                  : "تطبيق MaxP غير مهيأ — تواصل مع إدارة MaxP."}
              </p>
            ) : (
              <>
                <input
                  value={clientKey}
                  onChange={(event) => setClientKey(event.target.value)}
                  placeholder="Client Key"
                  className={fieldClass}
                  dir="ltr"
                />
                <input
                  value={clientSecret}
                  onChange={(event) => setClientSecret(event.target.value)}
                  placeholder={tiktok?.hasClientSecret ? "Client Secret محفوظ — اكتب للتغيير" : "Client Secret"}
                  type="password"
                  className={fieldClass}
                  dir="ltr"
                />
              </>
            )}
            </>
            )}
            {!canManage && (
              <p className="rounded border border-border/60 bg-background px-2 py-1.5 text-[10px] text-muted-foreground">
                وضع الربط: {tiktok?.appMode === "own" ? "تطبيق الشركة" : "تطبيق MaxP"}
              </p>
            )}
            {tiktok?.redirectUri && (
              <button
                type="button"
                onClick={() => void copyRedirect()}
                className="flex w-full items-center justify-between gap-2 rounded border border-border/60 bg-background px-2 py-1.5 text-start"
              >
                <span className="truncate font-mono text-[9px] text-muted-foreground" dir="ltr">
                  {tiktok.redirectUri}
                </span>
                <Copy className="h-3 w-3 shrink-0 text-muted-foreground" />
              </button>
            )}
            <a
              href="https://developers.tiktok.com/apps/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[9px] font-medium text-petrol hover:underline"
            >
              بوابة TikTok للمطورين
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
            <div className="flex items-center gap-1.5">
              {canManage && (
                <button
                  type="button"
                  onClick={() => void saveTikTok()}
                  disabled={saving}
                  className="inline-flex min-h-8 items-center gap-1 rounded bg-petrol px-2.5 text-[10px] font-semibold text-on-petrol hover:bg-petrol-hover disabled:opacity-50"
                >
                  <KeyRound className="h-3 w-3" />
                  {saving ? "جاري الحفظ…" : "حفظ"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void connectTikTok()}
                disabled={connecting}
                className="inline-flex min-h-8 items-center gap-1 rounded border border-border/70 px-2.5 text-[10px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                <Music2 className="h-3 w-3" />
                {connecting ? "جاري التحويل…" : "ربط للنشر"}
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
        <Link
          to={platform.settingsPath}
          className="text-[10px] font-medium text-petrol hover:underline"
        >
          فتح الإعدادات
        </Link>
        <span className="font-mono text-[9px] tabular-nums text-muted-foreground">
          {platform.met}/{platform.total}
        </span>
      </footer>
    </article>
  );
}

export default function PlatformSetup() {
  const { user } = useAuth();
  const canManage =
    Boolean(user) && ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || ''));
  const [data, setData] = useState<Readiness | null>(null);
  const [tiktok, setTiktok] = useState<TikTokPublishingSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [readiness, tiktokSettings] = await Promise.all([
        getReadiness(),
        getTikTokPublishingSettings().catch(() => null),
      ]);
      setData(readiness);
      setTiktok(tiktokSettings);
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const readyCount = data?.platforms.filter((platform) => platform.ready).length || 0;
  const total = data?.platforms.length || 0;

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">ربط القنوات والجاهزية</h1>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {readyCount}/{total} جاهز
              </span>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="تحديث"
              className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
              تحديث
            </button>
          </header>

          <PublishingTabs />

          <section className="border-b border-border/70 px-4 py-3">
            <h2 className="mb-2 text-xs font-semibold text-foreground">فحوصات عامة</h2>
            {data ? (
              <div className="grid gap-2 sm:grid-cols-3">
                {data.global.requirements.map((item) => (
                  <div
                    key={item.key}
                    className="rounded border border-border/60 bg-muted/10 px-2.5 py-2"
                  >
                    <RequirementRow item={item} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {loading ? "جاري فحص الإعدادات…" : "لا توجد بيانات."}
              </p>
            )}
          </section>

          {loading && !data ? (
            <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
              جاري فحص القنوات…
            </div>
          ) : (
            <section className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
              {(data?.platforms || []).map((platform) => (
                <PlatformCard
                  key={platform.platform}
                  platform={platform}
                  tiktok={platform.platform === "TIKTOK" ? tiktok : null}
                  canManage={canManage}
                  onTikTokSaved={() => void load()}
                />
              ))}
            </section>
          )}

          <footer className="border-t border-border/70 px-4 py-3 text-[10px] text-muted-foreground">
            الوسائط تُنشر من الدومين العام:{" "}
            <span className="font-mono" dir="ltr">
              {data?.global.publicUrl || "—"}
            </span>
            {" — "}
            لازم يكون HTTPS ومتاح للمنصات بدون تسجيل دخول.
          </footer>
        </div>
      </div>
    </div>
  );
}
