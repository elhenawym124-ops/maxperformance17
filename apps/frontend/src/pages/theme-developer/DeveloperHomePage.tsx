import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Layers,
  Palette,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import {
  themeMarketplaceService,
  type ThemeDeveloperProfile,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const STEPS = [
  {
    title: "1. حساب مطور مستقل",
    desc: "سجّل كمطور قوالب في ثوانٍ بدون الحاجة لإنشاء متجر أو شركة.",
    icon: Code2,
  },
  {
    title: "2. التزم بمواصفات MaxP",
    desc: "ارفع ملف JSON مطابق للسكشنات والألوان والصفحات الأربعة الأساسية.",
    icon: Layers,
  },
  {
    title: "3. فحص أمني ومعاينة",
    desc: "فحص آلي فوري للأمان والروابط + رابط معاينة سري على متجر ديمو حقيقي.",
    icon: ShieldCheck,
  },
  {
    title: "4. نشر وتحديثات آمنة",
    desc: "بعد المراجعة القالب بيظهر في /themes مع دعم Version Pinning و Rollback.",
    icon: CheckCircle2,
  },
];

export default function DeveloperHomePage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [profile, setProfile] = useState<ThemeDeveloperProfile | null | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      setProfile(undefined);
      setReleases([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      themeMarketplaceService.getDeveloperProfile().catch(() => null),
      themeMarketplaceService.listDeveloperReleases().catch(() => []),
    ])
      .then(([prof, list]) => {
        if (cancelled) return;
        setProfile(prof);
        setReleases(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const published = releases.filter((r) => r.status === "PUBLISHED").length;
  const inReview = releases.filter((r) =>
    ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(r.status),
  ).length;
  const drafts = releases.filter((r) => r.status === "DRAFT").length;

  return (
    <DeveloperPortalLayout profile={profile}>
      {!isAuthenticated ? (
        <div className="space-y-8">
          <section className="rounded-2xl border border-border/70 bg-card p-7 md:p-12">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <Palette className="size-3.5" />
              MaxP Theme Store · بوابة الشركاء والمطورين
            </div>
            <h1 className="mt-4 max-w-3xl text-3xl font-bold leading-tight text-foreground md:text-5xl">
              ابنِ قوالب متاجر MaxP، واعرضها لآلاف التجار من بوابة مستقلة.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground md:text-base">
              ارفع ملف القالب (JSON أو ZIP)، شغّل الفحص الآلي للأمان والهيكل، عاين القالب مباشرة قبل النشر، وتابع حالة المراجعة والإصدارات من مكان واحد منفصل تماماً عن لوحة التاجر.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/developer/register"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-medium text-white hover:bg-emerald-500"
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
                افتح دليل المواصفات وحمّل نموذج `starter-theme.json` الجاهز اللي بيجتاز الفحص الآلي بدرجة 100.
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
                  مرحباً {profile?.displayName || "بك في بوابة المطورين"}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  لوحة مستقلة لإدارة قوالب MaxP، إرسال الإصدارات للمراجعة، ومتابعة الحالة.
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
                  إدارة قوالبي
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">منشور في المتجر</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? "…" : published}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">تحت المراجعة</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? "…" : inReview}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">مسودات</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {loading ? "…" : drafts}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Link
              to="/developer/docs"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <BookOpen className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">مواصفات القوالب وملف البداية</div>
              <p className="mt-1 text-xs text-muted-foreground">
                استعرض الأقسام المدعومة والألوان المطلوبة وحمّل قالب JSON جاهز.
              </p>
            </Link>
            <Link
              to="/developer/settings"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <Code2 className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">ملف الاستوديو والدعم</div>
              <p className="mt-1 text-xs text-muted-foreground">
                حدّث اسم الاستوديو، الرابط، وبريد الدعم اللي بيظهر للتجار.
              </p>
            </Link>
            <Link
              to="/themes"
              className="rounded-xl border border-border/70 bg-card p-5 transition-colors hover:bg-muted/30"
            >
              <Palette className="size-5 text-petrol" />
              <div className="mt-3 text-sm font-semibold">معرض القوالب العام</div>
              <p className="mt-1 text-xs text-muted-foreground">
                شوف شكل عرض القوالب وصفحات التفاصيل والتقييمات عند التجار.
              </p>
            </Link>
          </div>
        </div>
      )}
    </DeveloperPortalLayout>
  );
}
