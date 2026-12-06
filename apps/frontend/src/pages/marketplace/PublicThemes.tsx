import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import ThemePreviewFallback from "./ThemePreviewFallback";

const Stars = ({ rating }: { rating: number }) => {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] text-amber-500" aria-label={`${rating} من 5`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <span key={index} className={index < rounded ? "opacity-100" : "opacity-25"}>★</span>
      ))}
    </span>
  );
};

const Price = ({ theme }: { theme: StorefrontThemeCatalogItem }) => (
  <span className="text-sm font-medium">
    {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
  </span>
);

export default function PublicThemes() {
  const [themes, setThemes] = useState<StorefrontThemeCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const allThemesRef = useRef<HTMLDivElement>(null);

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

  const topThemes = themes.slice(0, 3);

  const card = (theme: StorefrontThemeCatalogItem, large = false) => (
    <Link
      key={theme.themeId}
      to={`/themes/${encodeURIComponent(theme.themeId)}`}
      className="group overflow-hidden rounded-lg border border-border/60 bg-white transition-shadow hover:shadow-[0_10px_40px_rgba(0,0,0,0.08)]"
    >
      <div className={`relative overflow-hidden bg-muted/40 ${large ? "aspect-[16/10]" : "aspect-[4/3]"}`}>
        {theme.preview?.imageUrl ? (
          <img
            src={theme.preview.imageUrl}
            alt={theme.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
          />
        ) : (
          <ThemePreviewFallback theme={theme} className="h-full w-full" />
        )}
        {theme.isDefaultTheme && (
          <span className="absolute top-3 start-3 rounded-full bg-black px-2.5 py-1 text-[10px] font-medium text-white">
            الافتراضي
          </span>
        )}
      </div>
      <div className={large ? "p-5" : "p-4"}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className={`truncate font-medium ${large ? "text-lg" : "text-sm"}`}>{theme.name}</h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{theme.description}</p>
          </div>
          <div className="shrink-0 text-end">
            <Price theme={theme} />
            <div className="mt-1 flex items-center justify-end gap-1">
              {theme.rating && theme.rating > 0 ? (
                <>
                  <Stars rating={theme.rating} />
                  <span className="text-[10px] text-muted-foreground">{theme.rating.toFixed(1)}</span>
                </>
              ) : (
                <span className="text-[10px] text-muted-foreground">جديد</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );

  return (
    <div dir="rtl" className="min-h-screen bg-white text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link to="/themes" className="text-xl font-semibold tracking-tight">
              MaxP <span className="font-normal text-muted-foreground">themes</span>
            </Link>
            <nav className="hidden items-center gap-5 text-sm md:flex">
              <a href="#all-themes" className="text-muted-foreground hover:text-foreground">تصفح القوالب</a>
              <Link to="/pricing" className="text-muted-foreground hover:text-foreground">الأسعار</Link>
              <Link to="/developer" className="text-muted-foreground hover:text-foreground">بوابة المطورين</Link>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden items-center rounded-full border border-border/70 px-3 py-1.5 md:flex">
              <span className="text-xs text-muted-foreground">⌕</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحث عن قالب"
                className="w-36 bg-transparent px-2 text-xs outline-none"
              />
            </div>
            <Link to="/login" className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground">
              تسجيل الدخول
            </Link>
            <Link to="/register" className="rounded-lg bg-black px-3.5 py-2 text-sm font-medium text-white">
              ابدأ مجانًا
            </Link>
          </div>
        </div>
      </header>

      <section className="border-b border-border/60">
        <div className="mx-auto max-w-7xl px-4 py-16 md:py-24">
          <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight md:text-6xl">
            اختر القالب المناسب
            <br />
            لمتجرك.
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground md:text-base">
            تصاميم عربية أولاً، سريعة، ومتوافقة مع الجوال. عاين القالب، وابدأ البيع.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              onClick={() => allThemesRef.current?.scrollIntoView({ behavior: "smooth" })}
              className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white"
            >
              عرض كل القوالب
            </button>
            <span className="text-xs text-muted-foreground">{themes.length} قالب متاح</span>
          </div>
        </div>
      </section>

      {topThemes.length > 0 && (
        <section className="border-b border-border/60">
          <div className="mx-auto max-w-7xl px-4 py-12">
            <div className="mb-6 flex items-end justify-between">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">أفضل القوالب</h2>
                <p className="mt-1 text-sm text-muted-foreground">الأكثر استخدامًا وأحدث الإصدارات.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {topThemes.map((theme) => card(theme, true))}
            </div>
          </div>
        </section>
      )}

      <main ref={allThemesRef} id="all-themes" className="mx-auto max-w-7xl px-4 py-12">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">كل القوالب</h2>
            <p className="mt-1 text-sm text-muted-foreground">تصفح حسب النشاط أو ابحث بالاسم.</p>
          </div>
          <div className="flex items-center rounded-full border border-border/70 px-3 py-2 md:hidden">
            <span className="text-xs text-muted-foreground">⌕</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث عن قالب"
              className="w-full bg-transparent px-2 text-xs outline-none"
            />
          </div>
        </div>

        <div className="mb-6 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setCategory("all")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs ${category === "all" ? "bg-black text-white" : "border border-border/70 bg-white"}`}
          >
            الكل
          </button>
          {categories.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setCategory(id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs ${category === id ? "bg-black text-white" : "border border-border/70 bg-white"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-24 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
        ) : filtered.length === 0 ? (
          <div className="py-24 text-center text-sm text-muted-foreground">لا توجد قوالب مطابقة.</div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((theme) => card(theme))}
          </div>
        )}
      </main>

      <footer className="border-t border-border/60 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-10 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
          <span>MaxP themes — قوالب متجر عربية.</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/developer" className="hover:text-foreground">
              هل أنت مطور؟ قدّم قالبك عبر بوابة المطورين
            </Link>
            <span>كل قالب يخضع لفحص الجودة قبل النشر.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
