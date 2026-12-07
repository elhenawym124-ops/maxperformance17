import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, KeyRound, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperCliTokenRecord,
  type ThemeDeveloperProfile,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

export default function ThemeDeveloperSettings() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ThemeDeveloperProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [cliTokens, setCliTokens] = useState<ThemeDeveloperCliTokenRecord[]>([]);
  const [tokenName, setTokenName] = useState("");
  const [tokenExpiryDays, setTokenExpiryDays] = useState("90");
  const [tokenBusy, setTokenBusy] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    Promise.all([
      themeMarketplaceService.getDeveloperProfile(),
      typeof themeMarketplaceService.listDeveloperCliTokens === "function"
        ? themeMarketplaceService.listDeveloperCliTokens().catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([data, tokens]) => {
        setProfile(data);
        setCliTokens(tokens);
        if (data) {
          setDisplayName(data.displayName);
          setSlug(data.slug);
          setBio(data.bio);
          setWebsite(data.website);
          setSupportEmail(data.supportEmail);
        }
      })
      .catch(() => toast.error("تعذر تحميل بيانات المطور"))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (!displayName.trim()) {
      toast.error("اسم المطور مطلوب");
      return;
    }
    setBusy(true);
    try {
      const saved = await themeMarketplaceService.saveDeveloperProfile({
        displayName,
        slug,
        bio,
        website,
        supportEmail,
      });
      setProfile(saved);
      toast.success("تم حفظ بيانات المطور");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر حفظ البيانات");
    } finally {
      setBusy(false);
    }
  };

  const createToken = async () => {
    setTokenBusy(true);
    try {
      const created = await themeMarketplaceService.createDeveloperCliToken({
        name: tokenName.trim() || "CLI / GitHub Actions",
        expiresInDays: Number(tokenExpiryDays) || 90,
      });
      setRevealedToken(created.token);
      setCopiedToken(false);
      setTokenName("");
      setCliTokens((prev) => [created.tokenRecord, ...prev]);
      toast.success("تم إنشاء توكن النشر بنجاح — انسخه الآن");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر إنشاء التوكن");
    } finally {
      setTokenBusy(false);
    }
  };

  const revokeToken = async (tokenItem: ThemeDeveloperCliTokenRecord) => {
    if (!window.confirm(`هل تريد إلغاء التوكن "${tokenItem.name}"؟ سيتوقف أي ربط يستخدمه فوراً.`)) {
      return;
    }
    setTokenBusy(true);
    try {
      await themeMarketplaceService.revokeDeveloperCliToken(tokenItem.id);
      setCliTokens((prev) => prev.filter((item) => item.id !== tokenItem.id));
      toast.success("تم إلغاء التوكن");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر إلغاء التوكن");
    } finally {
      setTokenBusy(false);
    }
  };

  const copyToken = async () => {
    if (!revealedToken) return;
    try {
      await navigator.clipboard.writeText(revealedToken);
      setCopiedToken(true);
      toast.success("تم نسخ التوكن");
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      toast.error("تعذر النسخ التلقائي — انسخ التوكن يدوياً");
    }
  };

  return (
    <DeveloperPortalLayout
      profile={loading ? undefined : profile}
      hideStatusBanner={!loading && profile === null}
      skipProfileFetch
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">إعدادات المطور</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            بياناتك تظهر في صفحة القالب بجانب اسم المطور.
          </p>
        </div>

        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">اسم العرض / الاستوديو</label>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="MaxP Studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">المعرّف (Slug)</label>
              <input
                dir="ltr"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="maxp-studio"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">بريد الدعم الفني</label>
              <input
                dir="ltr"
                value={supportEmail}
                onChange={(event) => setSupportEmail(event.target.value)}
                placeholder="support@example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">الموقع الإلكتروني</label>
              <input
                dir="ltr"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">نبذة عن الاستوديو</label>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="نبذة عن استوديو التصميم وأعمالك."
              className="min-h-[110px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
              disabled={busy || loading}
              onClick={save}
            >
              {busy ? "…" : "حفظ التغييرات"}
            </button>
            <button
              type="button"
              className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
              onClick={() => navigate("/developer/themes")}
            >
              رجوع
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-6">
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <div>
              <h2 className="text-base font-semibold text-foreground">
                توكن النشر لسطر الأوامر و GitHub Actions (
                <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  MAXP_DEVELOPER_TOKEN
                </code>
                )
              </h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                يُستخدم مع أداة <code dir="ltr">maxp-theme-cli.js</code> لرفع وتحديث القوالب آلياً، ومقيّد بصلاحيات إدارة القوالب فقط (لا يسمح بالوصول لبيانات الأرباح أو السحب).
              </p>
            </div>
          </div>

          {revealedToken && (
            <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>انسخ التوكن الآن — لن يظهر مرة أخرى بعد إغلاق هذه الرسالة:</span>
                <button
                  type="button"
                  onClick={() => setRevealedToken(null)}
                  className="rounded p-1 text-emerald-800 hover:bg-emerald-100"
                  aria-label="إغلاق"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code
                  dir="ltr"
                  className="block flex-1 break-all rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-[11px] text-zinc-900"
                >
                  {revealedToken}
                </code>
                <button
                  type="button"
                  onClick={copyToken}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 font-medium text-white hover:bg-emerald-600"
                >
                  {copiedToken ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  <span>{copiedToken ? "تم النسخ" : "نسخ"}</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-6">
            <input
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder="اسم التوكن (مثلاً: GitHub Actions)"
              className="sm:col-span-3 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
            />
            <select
              value={tokenExpiryDays}
              onChange={(e) => setTokenExpiryDays(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
            >
              <option value="30">صالح لمدة 30 يوماً</option>
              <option value="90">صالح لمدة 90 يوماً</option>
              <option value="180">صالح لمدة 180 يوماً</option>
              <option value="365">صالح لمدة 365 يوماً</option>
            </select>
            <button
              type="button"
              disabled={tokenBusy || loading}
              onClick={createToken}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-petrol px-3 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-60"
            >
              <Plus className="size-3.5" />
              <span>إنشاء</span>
            </button>
          </div>

          {cliTokens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
              لا توجد توكنات CLI نشطة حالياً.
            </div>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border/70">
              {cliTokens.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">{item.name}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono">
                        {item.tokenPrefix}
                      </code>
                      {item.expiresAt && (
                        <span>
                          ينتهي: {new Date(item.expiresAt).toLocaleDateString("ar-EG")}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={tokenBusy}
                    onClick={() => revokeToken(item)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-700 hover:bg-red-100 disabled:opacity-60"
                  >
                    <Trash2 className="size-3" />
                    <span>إلغاء</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DeveloperPortalLayout>
  );
}
