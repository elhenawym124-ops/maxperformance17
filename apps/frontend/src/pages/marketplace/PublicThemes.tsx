import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";

const FALLBACK_GRADIENT = "bg-muted";

export default function PublicThemes() {
  const [themes, setThemes] = useState<StorefrontThemeCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");

  useEffect(() => {
    storefrontFetch("/themes/catalog")
      .then((payload) => {
        const items = Array.isArray(payload?.data) ? payload.data : [];
        setThemes(items);
      })
      .catch(() => setThemes([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    themes.forEach((theme) => {
      const id = theme.category?.primary?.id;
      const label = theme.category?.primary?.label;
      if (id && label) map.set(id, label);
    });
    return Array.from(map.entries());
  }, [themes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return themes.filter((theme) => {
      if (category !== "all" && theme.category?.primary?.id !== category) return false;
      if (!q) return true;
      return `${theme.name} ${theme.description}`.toLowerCase().includes(q);
    });
  }, [themes, query, category]);

  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/70 bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="text-lg font-semibold tracking-tight">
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

      <section className="border-b border-border/70 bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-14 md:py-20">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-accent">MaxP Theme Store</p>
          <h1 className="mt-3 max-w-2xl text-3xl font-semibold leading-tight md:text-5xl">
            قوالب متجر جاهزة، عربية أولاً، وسريعة.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground md:text-base">
            اختر التصميم الذي يناسب نشاطك، عاينه، وابدأ البيع. كل قالب يخضع لفحص الجودة والأداء قبل النشر.
          </p>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-col gap-3 border-b border-border/70 pb-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setCategory("all")}
              className={`rounded-full px-3 py-1.5 text-xs ${category === "all" ? "bg-petrol text-white" : "border border-border/70"}`}
            >
              الكل
            </button>
            {categories.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setCategory(id)}
                className={`rounded-full px-3 py-1.5 text-xs ${category === id ? "bg-petrol text-white" : "border border-border/70"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث عن قالب…"
            className="w-full rounded-lg border border-border/70 bg-card px-3 py-2 text-sm md:w-64"
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">لا توجد قوالب مطابقة.</div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((theme) => (
              <Link
                key={theme.themeId}
                to={`/marketplace/themes/${encodeURIComponent(theme.themeId)}`}
                className="group overflow-hidden rounded-xl border border-border/70 bg-card transition-transform active:scale-[0.99]"
              >
                <div className={`relative aspect-[4/3] overflow-hidden ${FALLBACK_GRADIENT}`}>
                  {theme.preview?.imageUrl ? (
                    <img
                      src={theme.preview.imageUrl}
                      alt={theme.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-xs text-muted-foreground">معاينة</div>
                  )}
                  {theme.isDefaultTheme && (
                    <span className="absolute top-3 start-3 rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium text-white">
                      الافتراضي
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold">{theme.name}</h2>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-6 text-muted-foreground">{theme.description}</p>
                  <div className="mt-3 flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span>{theme.category?.primary?.label}</span>
                    <span>{theme.pageStats?.totalSections ?? 0} قسم</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-border/70 bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
          <span>MaxP Themes — قوالب متجر عربية.</span>
          <span>كل قالب يخضع لمراجعة الجودة قبل النشر.</span>
        </div>
      </footer>
    </div>
  );
}
