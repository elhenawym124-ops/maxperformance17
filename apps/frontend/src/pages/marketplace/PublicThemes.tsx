import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { SlidersHorizontal, X } from "lucide-react";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import ThemePreviewFallback from "./ThemePreviewFallback";
import {
  filterAndSortPublicThemes,
  type PublicThemeFeatureFilter,
  type PublicThemePriceFilter,
  type PublicThemeSortBy,
} from "./utils/publicThemesCatalogFilter";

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

const PRICE_OPTIONS: Array<{ id: PublicThemePriceFilter; label: string }> = [
  { id: "all", label: "كل الأسعار" },
  { id: "free", label: "مجاني" },
  { id: "paid", label: "مدفوع" },
];

const FEATURE_OPTIONS: Array<{ id: PublicThemeFeatureFilter; label: string }> = [
  { id: "all", label: "كل المميزات" },
  { id: "presets", label: "أنماط متعددة (Presets)" },
  { id: "highSections", label: "أقسام متكاملة (+12)" },
  { id: "community", label: "قوالب المطورين" },
];

const SORT_OPTIONS: Array<{ id: PublicThemeSortBy; label: string }> = [
  { id: "featured", label: "الأبرز" },
  { id: "popular", label: "الأكثر تثبيتاً" },
  { id: "rating", label: "الأعلى تقييماً" },
  { id: "price-asc", label: "السعر: الأقل أولاً" },
  { id: "price-desc", label: "السعر: الأعلى أولاً" },
];

export default function PublicThemes() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [themes, setThemes] = useState<StorefrontThemeCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePresetsByTheme, setActivePresetsByTheme] = useState<Record<string, string>>({});
  const allThemesRef = useRef<HTMLDivElement>(null);

  const query = searchParams.get("q") || "";
  const category = searchParams.get("category") || "all";
  const price = (searchParams.get("price") as PublicThemePriceFilter) || "all";
  const feature = (searchParams.get("feature") as PublicThemeFeatureFilter) || "all";
  const sortBy = (searchParams.get("sort") as PublicThemeSortBy) || "featured";

  const updateFilterParam = (key: string, value: string, defaultValue = "all") => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === defaultValue) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const resetAllFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };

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
    const map = new Map<string, { label: string; count: number }>();
    themes.forEach((theme) => {
      const id = theme.category?.primary?.id;
      const label = theme.category?.primary?.label;
      if (!id || !label) return;
      const existing = map.get(id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(id, { label, count: 1 });
      }
    });
    return Array.from(map.entries());
  }, [themes]);

  const filtered = useMemo(
    () =>
      filterAndSortPublicThemes(themes, {
        query,
        category,
        price,
        feature,
        sortBy,
      }),
    [themes, query, category, price, feature, sortBy],
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    category !== "all" ||
    price !== "all" ||
    feature !== "all" ||
    sortBy !== "featured";

  const topThemes = useMemo(() => themes.slice(0, 3), [themes]);

  const card = (theme: StorefrontThemeCatalogItem, large = false) => {
    const presets = Array.isArray(theme.presets) ? theme.presets : [];
    const activePresetId = activePresetsByTheme[theme.themeId] || presets[0]?.id || "";
    const activePreset = presets.find((p) => p.id === activePresetId) || null;
    const cardImageUrl = activePreset?.previewImage || theme.preview?.imageUrl || "";
    const detailHref = activePreset
      ? `/themes/${encodeURIComponent(theme.themeId)}?preset=${encodeURIComponent(activePreset.id)}`
      : `/themes/${encodeURIComponent(theme.themeId)}`;
    const installs = Math.max(0, Number(theme.usageStats?.installCount ?? theme.installCount ?? 0));

    return (
      <Link
        key={theme.themeId}
        to={detailHref}
        className="group flex flex-col overflow-hidden rounded-lg border border-border/60 bg-white transition-shadow hover:shadow-[0_10px_40px_rgba(0,0,0,0.08)]"
      >
        <div className={`relative overflow-hidden bg-muted/40 ${large ? "aspect-[16/10]" : "aspect-[4/3]"}`}>
          {cardImageUrl ? (
            <img
              src={cardImageUrl}
              alt={theme.name}
              loading="lazy"
              className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
            />
          ) : (
            <ThemePreviewFallback theme={theme} className="h-full w-full" />
          )}
          <div className="absolute top-3 start-3 flex flex-wrap gap-1.5">
            {theme.isDefaultTheme && (
              <span className="rounded-full bg-black px-2.5 py-1 text-[10px] font-medium text-white">
                الافتراضي
              </span>
            )}
            {presets.length > 0 && (
              <span className="rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-medium text-foreground shadow-sm">
                {presets.length} أنماط
              </span>
            )}
          </div>
        </div>
        <div className={`flex flex-1 flex-col justify-between ${large ? "p-5" : "p-4"}`}>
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

          {(presets.length > 0 || theme.developer?.displayName || installs > 0) && (
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
              <span className="truncate text-[10px] text-muted-foreground">
                {theme.developer?.slug ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      navigate(`/themes/developers/${encodeURIComponent(theme.developer!.slug)}`);
                    }}
                    className="hover:text-foreground hover:underline"
                  >
                    {theme.developer.displayName}
                  </button>
                ) : (
                  theme.developer?.displayName || "MaxP Official"
                )}
                {installs > 0 ? ` · ${installs} تثبيت` : ""}
              </span>
              {presets.length > 0 && (
                <div className="flex shrink-0 items-center gap-1">
                  {presets.slice(0, 6).map((preset) => {
                    const dotColor = preset.colors?.[0] || preset.tokens?.colors?.["primary"];
                    const isSelected = preset.id === activePreset?.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.name}
                        aria-label={preset.name}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActivePresetsByTheme((prev) => ({
                            ...prev,
                            [theme.themeId]: preset.id,
                          }));
                        }}
                        className={`size-3.5 rounded-full border transition-transform ${
                          isSelected ? "scale-110 border-black ring-1 ring-black/30" : "border-black/20 opacity-80 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: dotColor ? `hsl(${dotColor})` : "#18181b" }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </Link>
    );
  };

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
                onChange={(event) => updateFilterParam("q", event.target.value, "")}
                placeholder="ابحث بالاسم، النشاط، أو المطور"
                className="w-44 bg-transparent px-2 text-xs outline-none"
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
            تصاميم عربية أولاً، سريعة، مع أنماط متعددة ومعاينة حية قبل التثبيت. عاين القالب على متجرك وابدأ البيع.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              onClick={() => allThemesRef.current?.scrollIntoView({ behavior: "smooth" })}
              className="rounded-lg bg-black px-5 py-2.5 text-sm font-medium text-white"
            >
              عرض كل القوالب
            </button>
            <Link
              to="/developer"
              className="rounded-lg border border-border/70 px-5 py-2.5 text-sm font-medium hover:bg-muted/40"
            >
              بوابة المطورين والشركاء
            </Link>
            <span className="text-xs text-muted-foreground">{themes.length} قالب متاح</span>
          </div>
        </div>
      </section>

      {topThemes.length > 0 && !hasActiveFilters && (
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
        <div className="mb-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">كل القوالب</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              عرض {filtered.length} من أصل {themes.length} قالب — صمّم حسب صناعتك.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 items-center rounded-lg border border-border/70 px-3 py-1.5 md:hidden">
              <span className="text-xs text-muted-foreground">⌕</span>
              <input
                value={query}
                onChange={(event) => updateFilterParam("q", event.target.value, "")}
                placeholder="ابحث عن قالب"
                className="w-full bg-transparent px-2 text-xs outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-white px-2.5 py-1.5 text-xs">
              <SlidersHorizontal className="size-3.5 text-muted-foreground" />
              <select
                value={sortBy}
                onChange={(e) => updateFilterParam("sort", e.target.value, "featured")}
                aria-label="ترتيب القوالب"
                className="bg-transparent font-medium outline-none"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
                <span>مسح الفلاتر</span>
              </button>
            )}
          </div>
        </div>

        {/* Industry Categories */}
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => updateFilterParam("category", "all")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs ${
              category === "all" ? "bg-black text-white" : "border border-border/70 bg-white hover:bg-muted/30"
            }`}
          >
            الكل ({themes.length})
          </button>
          {categories.map(([id, meta]) => (
            <button
              key={id}
              onClick={() => updateFilterParam("category", id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs ${
                category === id ? "bg-black text-white" : "border border-border/70 bg-white hover:bg-muted/30"
              }`}
            >
              {meta.label} ({meta.count})
            </button>
          ))}
        </div>

        {/* Shopify-style Price & Feature Filters */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="ms-1 text-[11px] font-medium text-muted-foreground">السعر:</span>
            {PRICE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateFilterParam("price", opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                  price === opt.id
                    ? "bg-white font-medium text-foreground shadow-sm border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="ms-1 text-[11px] font-medium text-muted-foreground">المميزات:</span>
            {FEATURE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateFilterParam("feature", opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                  feature === opt.id
                    ? "bg-white font-medium text-foreground shadow-sm border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-24 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-20 text-center">
            <div className="text-sm font-medium">لا توجد قوالب مطابقة للفلاتر الحالية</div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-3 rounded-lg bg-black px-4 py-2 text-xs font-medium text-white"
              >
                إعادة ضبط الفلاتر
              </button>
            )}
          </div>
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
