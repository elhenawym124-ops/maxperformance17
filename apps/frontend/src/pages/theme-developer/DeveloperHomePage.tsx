import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  Layers,
  Palette,
  ShieldCheck,
  Star,
  UploadCloud,
  Wallet,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import {
  themeMarketplaceService,
  type ThemeDeveloperAnalyticsReport,
  type ThemeDeveloperProfile,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const STEPS = [
  {
    title: "1. حساب مطور مستقل",
    desc: "سجّل كمطور قوالب في ثوانٍ بدون الحاجة لإنشاء متجر أو شركة.",
    icon: Code2,
  },
  {
    title: "2. قوالب + Multi-Presets",
    desc: "ارفع JSON أو ZIP مع صور WebP تلقائية وحتى 6 أنماط ألوان لكل قالب.",
    icon: Layers,
  },
  {
    title: "3. فحص أمني ومعاينة",
    desc: "فحص آلي فوري للأمان والروابط + رابط معاينة سري على متجر ديمو حقيقي.",
    icon: ShieldCheck,
  },
  {
    title: "4. عائد 85% وتقارير حية",
    desc: "احصل على 85% من كل عملية بيع مع تتبع التثبيتات والتقييمات والتسويات.",
    icon: Wallet,
  },
];

export default function DeveloperHomePage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [analytics, setAnalytics] = useState<ThemeDeveloperAnalyticsReport | null>(null);
  const [profile, setProfile] = useState<ThemeDeveloperProfile | null | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setProfile(undefined);
      setAnalytics(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      themeMarketplaceService.getDeveloperProfile().catch(() => null),
      themeMarketplaceService.getDeveloperAnalytics().catch(() => null),
    ])
      .then(([prof, report]) => {
        if (cancelled) return;
        setProfile(prof);
        setAnalytics(report);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const summary = analytics?.summary;
  const themes = analytics?.themes || [];

  return (
    <DeveloperPortalLayout profile={profile} skipProfileFetch={isAuthenticated}>
      {!isAuthenticated ? (
        <div className="space-y-8">
          <section className="overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-bl from-emerald-50/60 via-card to-card p-7 md:p-12">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100/80 px-3 py-1 text-xs font-medium text-emerald-800">
              <Palette className="size-3.5" />
              MaxP Partners · بوابة مطوري القوالب المستقلة
            </div>
            <h1 className="mt-4 max-w-3xl text-3xl font-bold leading-tight text-foreground md:text-5xl">
              ابنِ قوالب متاجر MaxP، واحتفظ بـ 85% من أرباح كل بيع.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base">
              ارفع ملف القالب (JSON أو ZIP مع صور تتحول تلقائياً لـ WebP)، أضف أنماط ألوان متعددة (Presets)، شغّل الفحص الآلي، وتابع تثبيتات التجار والأرباح والتسويات من لوحة شركاء مستقلة بالكامل.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/developer/register"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-medium text-white shadow-sm hover:bg-emerald-500"
              >
                <span>إنشاء حساب مطور مجاناً</span>
                <ArrowLeft className="size-4" />
              </Link>
              <Link
                to="/developer/login"
                className="rounded-xl border border-border bg-background px-5 py-3 text-sm font-medium hover:bg-muted/40"
              >
                تسجيل الدخول للبوابة
              </Link>
              <Link
                to="/developer/docs"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm text-muted-foreground hover:text-foreground"
              >
                <BookOpen className="size-4" />
                <span>دليل المواصفات وملف البداية</span>
              </Link>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="rounded-xl border border-border/70 bg-card p-5"
                >
                  <div className="grid size-9 place-items-center rounded-lg bg-petrol/10 text-petrol">
                    <Icon className="size-4" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-foreground">{step.title}</h2>
                  <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{step.desc}</p>
                </div>
              );
            })}
          </section>

          <section className="flex flex-col justify-between gap-4 rounded-xl border border-border/70 bg-card p-6 md:flex-row md:items-center">
            <div>
              <h2 className="text-base font-semibold">جاهز لتجهيز أول قالب؟</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                افتح دليل المواصفات وحمّل نموذج{" "}
                <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-mono">
                  starter-theme.json
                </code>{" "}
                الجاهز الذي يجتاز الفحص الآلي بدرجة 100.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/developer/docs"
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted/40"
              >
                عرض المواصفات
              </Link>
              <Link
                to="/themes"
                className="rounded-lg bg-black px-4 py-2 text-xs font-medium text-white"
              >
                تصفح القوالب المنشورة
              </Link>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-border/70 bg-card p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-foreground">
                  مرحباً {profile?.displayName || "بك في استوديو المطورين"}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  ملخص أداء قوالبك، التثبيتات النشطة، التقييمات وصافي الأرباح في MaxP Theme Store.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/developer/submit")}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.98]"
                >
                  <UploadCloud className="size-4" />
                  <span>تقديم قالب جديد</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/developer/themes")}
                  className="rounded-lg border border-border/70 px-4 py-2 text-sm font-medium hover:bg-muted/40"
                >
                  إدارة الإصدارات
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>قوالب منشورة</span>
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? "…" : (summary?.publishedThemes ?? 0)}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary?.inReviewReleases ?? 0} إصدار قيد المراجعة · {summary?.draftReleases ?? 0} مسودة
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>إجمالي التثبيتات</span>
                  <Download className="size-3.5 text-sky-600" />
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? "…" : (summary?.totalInstalls ?? 0)}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary?.activeInstalls ?? 0} متجر نشط حالياً
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>صافي أرباحك (85%)</span>
                  <Wallet className="size-3.5 text-emerald-600" />
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? (
                    "…"
                  ) : (
                    <span dir="ltr" className="inline-block">
                      {summary?.netEarnings ?? 0} {summary?.currency || "EGP"}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary?.totalPurchases ?? 0} عملية بيع مكتملة
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>متوسط التقييم</span>
                  <Star className="size-3.5 text-amber-500" />
                </div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? (
                    "…"
                  ) : summary && summary.averageRating > 0 ? (
                    <span dir="ltr" className="inline-block">
                      {summary.averageRating.toFixed(1)} / 5
                    </span>
                  ) : (
                    "—"
                  )}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {summary?.totalReviews ?? 0} تقييم من التجار
                </div>
              </div>
            </div>
          </div>

          {themes.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <BarChart3 className="size-4 text-petrol" />
                  <span>أداء القوالب الحقيقي</span>
                </div>
                <Link to="/developer/payouts" className="text-xs text-emerald-700 hover:underline">
                  تفاصيل الأرباح والتسويات
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
                      <th className="px-5 py-3 font-medium">القالب</th>
                      <th className="px-5 py-3 font-medium">التسعير</th>
                      <th className="px-5 py-3 font-medium">التثبيتات / النشط</th>
                      <th className="px-5 py-3 font-medium">التقييم</th>
                      <th className="px-5 py-3 font-medium">صافي العائد</th>
                    </tr>
                  </thead>
                  <tbody>
                    {themes.map((item) => (
                      <tr key={item.slug} className="border-b border-border/70 last:border-0">
                        <td className="px-5 py-3">
                          <div className="font-medium text-foreground">{item.name}</div>
                          <div className="text-[11px] text-muted-foreground" dir="ltr">
                            {item.slug} · v{item.publishedVersion || item.latestVersion}
                            {item.presetsCount > 0 ? ` · ${item.presetsCount} presets` : ""}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-xs">
                          {item.pricingModel === "FREE" ? (
                            "مجاني"
                          ) : (
                            <span dir="ltr" className="inline-block tabular-nums">
                              {item.price} {item.currency}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs tabular-nums">
                          {item.installations} <span className="text-muted-foreground">({item.activeInstallations} نشط)</span>
                        </td>
                        <td className="px-5 py-3 text-xs tabular-nums">
                          {item.rating > 0 ? (
                            <span dir="ltr" className="inline-block">
                              ★ {item.rating.toFixed(1)} ({item.reviewCount})
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs font-semibold tabular-nums text-emerald-700">
                          <span dir="ltr" className="inline-block">
                            {item.netEarnings} {item.currency}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Link
              to="/developer/docs"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <BookOpen className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">مواصفات القوالب وملف البداية</div>
              <p className="mt-1 text-xs text-muted-foreground">
                استعرض الأقسام المدعومة والـ Presets والألوان وحمّل قالب JSON جاهز.
              </p>
            </Link>
            <Link
              to="/developer/payouts"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <Wallet className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">الأرباح وإعدادات التحويل</div>
              <p className="mt-1 text-xs text-muted-foreground">
                أضف حساب InstaPay أو الحساب البنكي وتابع الرصيد المتاح وفترة الضمان.
              </p>
            </Link>
            <Link
              to="/themes"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <Palette className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">معرض القوالب العام</div>
              <p className="mt-1 text-xs text-muted-foreground">
                استعرض شكل عرض القوالب وصفحات التفاصيل والتقييمات لدى التجار.
              </p>
            </Link>
          </div>
        </div>
      )}
    </DeveloperPortalLayout>
  );
}
