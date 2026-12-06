import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, Mail, Store } from "lucide-react";
import {
  themeMarketplaceService,
  type PublicDeveloperPortfolio,
} from "../../services/themeMarketplaceService";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import ThemePreviewFallback from "./ThemePreviewFallback";

const safeExternalUrl = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
};

export default function PublicDeveloperProfile() {
  const { slug } = useParams<{ slug: string }>();
  const [portfolio, setPortfolio] = useState<PublicDeveloperPortfolio | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    themeMarketplaceService
      .getPublicDeveloperPortfolio(slug)
      .then(setPortfolio)
      .catch(() => setPortfolio(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const developer = portfolio?.developer;
  const stats = portfolio?.stats;
  const themes = (portfolio?.themes || []) as unknown as StorefrontThemeCatalogItem[];
  const safeWebsite = developer?.website ? safeExternalUrl(developer.website) : "";

  return (
    <div dir="rtl" className="min-h-screen bg-white text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link to="/themes" className="text-xl font-semibold tracking-tight">
              MaxP <span className="font-normal text-muted-foreground">themes</span>
            </Link>
            <nav className="hidden items-center gap-5 text-sm md:flex">
              <Link to="/themes" className="text-muted-foreground hover:text-foreground">
                كل القوالب
              </Link>
              <Link to="/developer" className="text-muted-foreground hover:text-foreground">
                بوابة المطورين
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/login" className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground">
              تسجيل الدخول
            </Link>
            <Link to="/register" className="rounded-lg bg-black px-3.5 py-2 text-sm font-medium text-white">
              ابدأ مجانًا
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-10">
        <nav className="mb-6 flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/themes" className="hover:text-foreground">القوالب</Link>
          <span>/</span>
          <span>المطورون</span>
          <span>/</span>
          <span className="text-foreground">{developer?.displayName || slug}</span>
        </nav>

        {loading ? (
          <div className="py-24 text-center text-sm text-muted-foreground">جارٍ تحميل ملف المطور…</div>
        ) : !developer ? (
          <div className="rounded-xl border border-border/60 bg-muted/20 py-20 text-center">
            <h1 className="text-xl font-semibold">ملف المطور غير موجود</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              قد يكون الرابط غير صحيح أو لم يتم تفعيل حساب المطور بعد.
            </p>
            <Link
              to="/themes"
              className="mt-5 inline-block rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white"
            >
              تصفح كل القوالب
            </Link>
          </div>
        ) : (
          <div className="space-y-10">
            <section className="rounded-2xl border border-border/70 bg-muted/20 p-6 md:p-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-4">
                  <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-black text-lg font-bold text-white">
                    {developer.displayName.slice(0, 2)}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
                        {developer.displayName}
                      </h1>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        شريك مطوّر معتمد
                      </span>
                    </div>
                    {developer.bio && (
                      <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                        {developer.bio}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
                      {safeWebsite && (
                        <a
                          href={safeWebsite}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
                        >
                          <ExternalLink className="size-3.5" />
                          <span>الموقع الرسمي</span>
                        </a>
                      )}
                      {developer.supportEmail && (
                        <a
                          href={`mailto:${developer.supportEmail}`}
                          className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
                        >
                          <Mail className="size-3.5" />
                          <span dir="ltr">{developer.supportEmail}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:min-w-[340px]">
                  {[
                    ["القوالب", stats?.themesCount ?? 0],
                    ["التثبيتات", stats?.totalInstalls ?? 0],
                    ["التقييم", stats?.averageRating ? stats.averageRating.toFixed(1) : "جديد"],
                    ["المراجعات", stats?.totalReviews ?? 0],
                  ].map(([label, value]) => (
                    <div
                      key={String(label)}
                      className="rounded-xl border border-border/60 bg-white px-4 py-3 text-center"
                    >
                      <div className="text-lg font-semibold tabular-nums">{value}</div>
                      <div className="text-[11px] text-muted-foreground">{label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-xl font-semibold tracking-tight">
                  قوالب {developer.displayName} ({themes.length})
                </h2>
              </div>

              {themes.length === 0 ? (
                <div className="rounded-xl border border-border/60 bg-white p-12 text-center">
                  <Store className="mx-auto size-8 text-muted-foreground/50" />
                  <div className="mt-3 text-sm font-medium">لا توجد قوالب منشورة حالياً</div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    لم ينشر هذا الاستوديو قوالب متاحة للجمهور بعد.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {themes.map((theme) => (
                    <Link
                      key={theme.themeId}
                      to={`/themes/${encodeURIComponent(theme.themeId)}`}
                      className="group flex flex-col overflow-hidden rounded-lg border border-border/60 bg-white transition-shadow hover:shadow-[0_10px_40px_rgba(0,0,0,0.08)]"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-muted/40">
                        {theme.preview?.imageUrl ? (
                          <img
                            src={theme.preview.imageUrl}
                            alt={theme.name}
                            loading="lazy"
                            className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <ThemePreviewFallback theme={theme} className="h-full w-full" />
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-medium">{theme.name}</h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                              {theme.description}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-medium">
                            {theme.pricingModel === "FREE"
                              ? "مجاني"
                              : `${theme.monthlyPrice} ${theme.currency}`}
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
