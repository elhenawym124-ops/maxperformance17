import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import {
  buildThemeSeo,
  THEME_NOT_FOUND_TITLE,
} from "../../seo/themeSeo";

export default function PublicThemeDetails() {
  const { slug } = useParams<{ slug: string }>();
  const [theme, setTheme] = useState<StorefrontThemeCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    storefrontFetch("/themes/catalog")
      .then((payload) => {
        const items = Array.isArray(payload?.data) ? payload.data : [];
        setTheme(items.find((item: StorefrontThemeCatalogItem) => item.themeId === slug) ?? null);
      })
      .catch(() => setTheme(null))
      .finally(() => setLoading(false));
  }, [slug]);

  // Tab title / OpenGraph / canonical for the theme itself. A miss (deleted or
  // mistyped slug) is marked noindex with an explicit reason instead of
  // inheriting the homepage meta.
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    void import("@/seo/publicRouteSeo").then(({ applyDynamicPublicSeo }) => {
      if (cancelled) return;
      const seo = theme ? buildThemeSeo(theme) : null;
      if (!seo) {
        applyDynamicPublicSeo({
          title: THEME_NOT_FOUND_TITLE,
          description: "قد يكون الرابط غير صحيح أو تم حذف القالب.",
          noindex: true,
        });
        return;
      }
      applyDynamicPublicSeo(seo);
    });
    return () => {
      cancelled = true;
    };
  }, [loading, theme]);

  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70 bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/themes" className="text-lg font-semibold tracking-tight">
            MaxP <span className="text-accent">Themes</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/login" className="rounded-lg border border-border/70 px-3 py-1.5 text-sm">
              دخول
            </Link>
            <Link to="/register" className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">
              ابدأ متجرك
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        <Link to="/themes" className="text-sm text-muted-foreground">
          ← كل القوالب
        </Link>

        {loading ? (
          <div className="py-20 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
        ) : !theme ? (
          <div className="py-20 text-center">
            <h1 className="text-xl font-semibold">القالب غير موجود</h1>
            <p className="mt-2 text-sm text-muted-foreground">قد يكون الرابط غير صحيح أو تم حذف القالب.</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
              {theme.preview?.imageUrl ? (
                <img src={theme.preview.imageUrl} alt={theme.name} className="h-full w-full object-cover" />
              ) : (
                <div className="grid min-h-[320px] place-items-center text-sm text-muted-foreground">معاينة</div>
              )}
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-accent">
                {theme.category?.primary?.label}
              </p>
              <h1 className="mt-2 text-3xl font-semibold leading-tight md:text-4xl">{theme.name}</h1>
              <p className="mt-4 text-sm leading-7 text-muted-foreground">{theme.description}</p>

              <div className="mt-6 flex items-center gap-4">
                <span className="text-xl font-semibold">
                  {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
                </span>
                {theme.isDefaultTheme && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">
                    الافتراضي
                  </span>
                )}
              </div>

              <div className="mt-6 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg border border-border/70 bg-card p-3">
                  <div className="text-lg font-semibold tabular-nums">{theme.pageStats?.totalSections ?? 0}</div>
                  <div className="text-[11px] text-muted-foreground">قسم</div>
                </div>
                <div className="rounded-lg border border-border/70 bg-card p-3">
                  <div className="text-lg font-semibold tabular-nums">{theme.pageStats?.homeSections ?? 0}</div>
                  <div className="text-[11px] text-muted-foreground">الرئيسية</div>
                </div>
                <div className="rounded-lg border border-border/70 bg-card p-3">
                  <div className="text-lg font-semibold tabular-nums">{theme.pageStats?.pdpSections ?? 0}</div>
                  <div className="text-[11px] text-muted-foreground">المنتج</div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to={`/marketplace/themes/${encodeURIComponent(theme.themeId)}`}
                  className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white active:scale-[0.97]"
                >
                  تفعيل القالب
                </Link>
                <Link
                  to="/login"
                  className="rounded-lg border border-border/70 px-5 py-2.5 text-sm active:scale-[0.97]"
                >
                  سجّل دخولك الأول
                </Link>
              </div>

              <p className="mt-4 text-xs text-muted-foreground">
                تفعيل القالب يتم من لوحة المتجر بعد تسجيل الدخول.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
