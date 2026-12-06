import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ExternalLink, MessageSquare, Monitor, Smartphone } from "lucide-react";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import {
  themeMarketplaceService,
  type ThemeReleaseVersion,
  type ThemeReview,
} from "../../services/themeMarketplaceService";
import ThemePreviewFallback from "./ThemePreviewFallback";
import { buildThemeDemoUrl } from "./themeDemoUrl";
import {
  buildThemeSeo,
  THEME_NOT_FOUND_TITLE,
} from "../../seo/themeSeo";

const Stars = ({ rating }: { rating: number }) => {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5 text-sm text-amber-500" aria-label={`${rating} من 5`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <span key={index} className={index < rounded ? "opacity-100" : "opacity-25"}>★</span>
      ))}
    </span>
  );
};

const Check = () => (
  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-emerald-50 text-[10px] text-emerald-700">✓</span>
);

export default function PublicThemeDetails() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const initialPresetParam = searchParams.get("preset")?.trim() || "";
  const [theme, setTheme] = useState<StorefrontThemeCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [versions, setVersions] = useState<ThemeReleaseVersion[]>([]);
  const [reviews, setReviews] = useState<ThemeReview[]>([]);
  const [tab, setTab] = useState<"overview" | "features" | "reviews" | "releases">("overview");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialPresetParam);
  const [activeImageUrl, setActiveImageUrl] = useState<string>("");
  const [deviceView, setDeviceView] = useState<"desktop" | "mobile">("desktop");
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportName, setSupportName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportStore, setSupportStore] = useState("");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportFeedback, setSupportFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const sendSupportTicket = async () => {
    if (!theme?.themeId) return;
    setSupportFeedback(null);
    setSupportBusy(true);
    try {
      const created = await themeMarketplaceService.createSupportTicket(theme.themeId, {
        requesterName: supportName,
        requesterEmail: supportEmail,
        storeName: supportStore,
        subject: supportSubject,
        message: supportMessage,
      });
      setSupportFeedback({
        type: "ok",
        text: `تم إرسال تذكرتك رقم ${created.id} إلى مطور القالب بنجاح.`,
      });
      setSupportSubject("");
      setSupportMessage("");
    } catch (error: any) {
      setSupportFeedback({
        type: "err",
        text: error?.response?.data?.message ?? "تعذر إرسال تذكرة الدعم، تحقق من البيانات المدخلة",
      });
    } finally {
      setSupportBusy(false);
    }
  };

  useEffect(() => {
    storefrontFetch("/themes/catalog")
      .then((payload) => {
        const items = Array.isArray(payload?.data) ? payload.data : [];
        setTheme(items.find((item: StorefrontThemeCatalogItem) => item.themeId === slug) ?? null);
      })
      .catch(() => setTheme(null))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!theme?.themeId || !theme.themeReleaseId) return;
    themeMarketplaceService
      .listPublishedVersions(theme.themeId)
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [theme?.themeId, theme?.themeReleaseId]);

  useEffect(() => {
    if (!theme?.themeId) return;
    themeMarketplaceService
      .listThemeReviews(theme.themeId)
      .then(setReviews)
      .catch(() => setReviews([]));
  }, [theme?.themeId]);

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

  const presets = useMemo(
    () => (theme && Array.isArray(theme.presets) ? theme.presets : []),
    [theme],
  );
  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) || null,
    [presets, selectedPresetId],
  );
  const galleryImages = useMemo(() => {
    const urls = [
      selectedPreset?.previewImage,
      theme?.preview?.imageUrl,
      ...(theme && Array.isArray(theme.preview?.galleryImages) ? theme.preview.galleryImages : []),
    ].filter((u): u is string => typeof u === "string" && Boolean(u.trim()));
    return Array.from(new Set(urls));
  }, [selectedPreset?.previewImage, theme]);

  useEffect(() => {
    if (presets.length > 0 && presets[0] && !presets.some((p) => p.id === selectedPresetId)) {
      setSelectedPresetId(presets[0].id);
    } else if (presets.length === 0 && selectedPresetId) {
      setSelectedPresetId("");
    }
  }, [presets, selectedPresetId]);

  useEffect(() => {
    setActiveImageUrl(galleryImages[0] || "");
  }, [galleryImages]);

  const isOfficial = !theme?.themeReleaseId;
  const developerName =
    theme?.developer?.displayName ||
    (isOfficial ? "MaxP Official" : "Community Developer");
  const demoStoreHost =
    theme && typeof theme.features?.["demoStoreHost"] === "string"
      ? String(theme.features["demoStoreHost"])
      : null;
  const demoUrl = theme
    ? buildThemeDemoUrl({
        themeId: theme.themeId,
        releaseId: theme.themeReleaseId,
        presetId: selectedPreset?.id || undefined,
        demoStoreHost,
      })
    : "";
  const liveDemoRoute = theme
    ? `/themes/${encodeURIComponent(theme.themeId)}/demo${
        selectedPreset ? `?preset=${encodeURIComponent(selectedPreset.id)}` : ""
      }`
    : "/themes";
  const activationUrl = theme
    ? `/marketplace/themes/${encodeURIComponent(theme.themeId)}`
    : "/themes";

  return (
    <div dir="rtl" className="min-h-screen bg-white pb-24 text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4">
          <Link to="/themes" className="text-xl font-semibold tracking-tight">
            MaxP <span className="font-normal text-muted-foreground">themes</span>
          </Link>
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

      <main className="mx-auto max-w-7xl px-4 py-8">
        <nav className="mb-5 flex items-center gap-2 text-xs text-muted-foreground">
          <Link to="/themes" className="hover:text-foreground">القوالب</Link>
          <span>/</span>
          <span>{theme?.category?.primary?.label || "قالب"}</span>
          <span>/</span>
          <span className="text-foreground">{theme?.name || slug}</span>
        </nav>

        {loading ? (
          <div className="py-24 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
        ) : !theme ? (
          <div className="py-24 text-center">
            <h1 className="text-xl font-semibold">القالب غير موجود</h1>
            <p className="mt-2 text-sm text-muted-foreground">قد يكون الرابط غير صحيح أو تم حذف القالب.</p>
            <Link to="/themes" className="mt-4 inline-block text-sm underline">العودة للقوالب</Link>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  {galleryImages.length > 1 ? `${galleryImages.length} لقطات معاينة متاحة` : "معاينة القالب"}
                </div>
                <div className="inline-flex rounded-lg border border-border/70 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setDeviceView("desktop")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 ${
                      deviceView === "desktop" ? "bg-black text-white" : "text-muted-foreground"
                    }`}
                  >
                    <Monitor className="size-3.5" />
                    <span>ديسكتوب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceView("mobile")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 ${
                      deviceView === "mobile" ? "bg-black text-white" : "text-muted-foreground"
                    }`}
                  >
                    <Smartphone className="size-3.5" />
                    <span>جوال</span>
                  </button>
                </div>
              </div>

              <div className="flex justify-center overflow-hidden rounded-xl border border-border/60 bg-muted/30 p-2 md:p-4">
                {activeImageUrl ? (
                  <img
                    src={activeImageUrl}
                    alt={theme.name}
                    className={`rounded-lg border border-border/40 bg-white object-cover object-top transition-all ${
                      deviceView === "mobile" ? "h-[520px] w-[320px] shadow-lg" : "max-h-[540px] w-full"
                    }`}
                  />
                ) : (
                  <ThemePreviewFallback
                    theme={theme}
                    className={`transition-all ${
                      deviceView === "mobile" ? "min-h-[460px] w-[320px] rounded-xl shadow-lg" : "min-h-[420px] w-full"
                    }`}
                  />
                )}
              </div>

              {galleryImages.length > 1 && (
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {galleryImages.map((imgUrl, idx) => (
                    <button
                      key={imgUrl}
                      type="button"
                      onClick={() => setActiveImageUrl(imgUrl)}
                      className={`shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                        activeImageUrl === imgUrl ? "border-black" : "border-border/60 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={imgUrl}
                        alt={`${theme.name} screenshot ${idx + 1}`}
                        className="h-16 w-28 object-cover object-top"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="text-3xl font-semibold tracking-tight">{theme.name}</h1>
                      {theme.isDefaultTheme && (
                        <span className="rounded-full bg-black px-2 py-0.5 text-[10px] font-medium text-white">الافتراضي</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">{theme.description}</p>
                  </div>
                </div>

                <div className="mt-6 flex gap-6 border-b border-border/60 text-sm">
                  {[
                    ["overview", "نظرة عامة"],
                    ["features", "الميزات"],
                    ["reviews", `التقييمات (${theme.reviewCount || 0})`],
                    ["releases", "الإصدارات"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setTab(key as typeof tab)}
                      className={`pb-3 ${tab === key ? "border-b-2 border-black font-medium text-foreground" : "text-muted-foreground"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="py-6">
                  {tab === "overview" && (
                    <div className="space-y-4 text-sm leading-7 text-muted-foreground">
                      <p>{theme.description}</p>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {[
                          ["الأقسام", theme.pageStats?.totalSections ?? 0],
                          ["الرئيسية", theme.pageStats?.homeSections ?? 0],
                          ["المنتج", theme.pageStats?.pdpSections ?? 0],
                          ["السلة", theme.pageStats?.cartSections ?? 0],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="rounded-lg border border-border/60 bg-white p-3 text-center">
                            <div className="text-lg font-semibold tabular-nums text-foreground">{value}</div>
                            <div className="text-[11px]">{label}</div>
                          </div>
                        ))}
                      </div>
                      {Array.isArray(theme.showcaseUrls) && theme.showcaseUrls.length > 0 && (
                        <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                          <div className="text-xs font-semibold text-foreground">
                            متاجر حية تعمل بهذا القالب
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {theme.showcaseUrls.map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-white px-3 py-1.5 text-xs text-foreground hover:bg-muted/30"
                                dir="ltr"
                              >
                                <span>{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
                                <ExternalLink className="size-3 text-muted-foreground" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {tab === "features" && (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {(theme.highlights && theme.highlights.length > 0
                        ? theme.highlights
                        : [
                            "متوافق مع RTL والعربية",
                            "متوافق مع الجوال والتابلت",
                            "صفحات: الرئيسية / المتجر / المنتج / السلة",
                            "أقسام قابلة للتخصيص من محرر المتجر",
                            "صور محسّنة وسريعة التحميل",
                            "بدون أكواد خارجية أو تتبع",
                          ]
                      ).map((feature) => (
                        <li key={feature} className="flex gap-2 text-sm text-muted-foreground">
                          <Check />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {tab === "reviews" && (
                    reviews.length === 0 ? (
                      <div className="rounded-lg border border-border/60 bg-white p-8 text-center">
                        <div className="text-lg font-semibold">لا توجد مراجعات بعد</div>
                        <p className="mt-1 text-sm text-muted-foreground">كن أول من يقيّم هذا القالب بعد استخدامه.</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                          <div className="mb-2 flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">ملخص تقييمات التجار</span>
                            <span className="text-muted-foreground">
                              متوسط {(theme.rating || 0).toFixed(1)} من 5 ({reviews.length} تقييم)
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {[5, 4, 3, 2, 1].map((star) => {
                              const count = reviews.filter((r) => Math.round(r.rating) === star).length;
                              const pct = Math.round((count / reviews.length) * 100);
                              return (
                                <div key={star} className="flex items-center gap-2 text-[11px]">
                                  <span className="w-8 tabular-nums text-muted-foreground">{star} ★</span>
                                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                                    <div
                                      className="h-full rounded-full bg-amber-400"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="w-10 text-end tabular-nums text-muted-foreground">
                                    {pct}%
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-3">
                          {reviews.map((review) => (
                          <div key={review.id} className="rounded-lg border border-border/60 bg-white p-4">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <Stars rating={review.rating} />
                                <span className="text-sm font-medium">{review.companyName || "متجر"}</span>
                              </div>
                              <span className="text-[11px] text-muted-foreground">
                                {review.createdAt ? new Date(review.createdAt).toLocaleDateString("ar-EG") : ""}
                              </span>
                            </div>
                            {review.title && <div className="mt-2 text-sm font-medium">{review.title}</div>}
                            {review.body && <p className="mt-1 text-sm leading-6 text-muted-foreground">{review.body}</p>}
                            {review.reply?.body && (
                              <div className="mt-3 rounded-lg border border-border/60 bg-muted/30 p-3">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-foreground">
                                    رد {review.reply.developerName || "المطوّر"}
                                  </span>
                                  {review.reply.repliedAt && (
                                    <span className="text-muted-foreground">
                                      {new Date(review.reply.repliedAt).toLocaleDateString("ar-EG")}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                  {review.reply.body}
                                </p>
                              </div>
                            )}
                          </div>
                        ))}
                        </div>
                      </div>
                    )
                  )}

                  {tab === "releases" && (
                    <div className="space-y-4">
                      {versions.length === 0 ? (
                        <div className="rounded-lg border border-border/60 bg-white p-4">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">الإصدار 1.0.0</span>
                            <span className="text-xs text-muted-foreground">الإصدار الحالي</span>
                          </div>
                          <p className="mt-2 text-sm text-muted-foreground">الإصدار الأول من القالب.</p>
                        </div>
                      ) : (
                        versions.map((version, index) => (
                          <div key={version.id} className="rounded-lg border border-border/60 bg-white p-4">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-medium">الإصدار {version.version}</span>
                              <span className="text-xs text-muted-foreground">
                                {index === 0 ? "الإصدار الحالي" : version.publishedAt ? new Date(version.publishedAt).toLocaleDateString("ar-EG") : ""}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-muted-foreground">
                              {version.changelog || "تحديث للقالب."}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border/60 bg-muted/20 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">المطوّر</div>
                      {theme.developer?.slug && !isOfficial ? (
                        <Link
                          to={`/themes/developers/${encodeURIComponent(theme.developer.slug)}`}
                          className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline"
                        >
                          <span>{developerName}</span>
                          <span className="text-xs text-muted-foreground">← عرض كل أعمال المطور</span>
                        </Link>
                      ) : (
                        <div className="mt-1 text-sm text-muted-foreground">{developerName}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!isOfficial && (
                        <button
                          type="button"
                          onClick={() => {
                            setSupportOpen((prev) => !prev);
                            setSupportFeedback(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-white px-3 py-1.5 text-xs font-medium hover:bg-muted/40"
                        >
                          <MessageSquare className="size-3.5" />
                          <span>تواصل مع المطور</span>
                        </button>
                      )}
                      <span className={`rounded-full px-2.5 py-1 text-[10px] ${isOfficial ? "bg-emerald-50 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
                        {isOfficial ? "قالب رسمي" : "قالب مجتمع"}
                      </span>
                    </div>
                  </div>

                  {supportOpen && !isOfficial && (
                    <div className="mt-4 space-y-2.5 border-t border-border/60 pt-4">
                      <div className="text-xs font-semibold text-foreground">
                        إرسال تذكرة دعم مباشرة إلى {developerName}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          value={supportName}
                          onChange={(e) => setSupportName(e.target.value)}
                          placeholder="اسمك الكامل *"
                          className="rounded-lg border border-border/70 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          dir="ltr"
                          type="email"
                          value={supportEmail}
                          onChange={(e) => setSupportEmail(e.target.value)}
                          placeholder="email@store.com *"
                          className="rounded-lg border border-border/70 bg-white px-3 py-2 text-xs"
                        />
                        <input
                          value={supportStore}
                          onChange={(e) => setSupportStore(e.target.value)}
                          placeholder="اسم متجرك (اختياري)"
                          className="rounded-lg border border-border/70 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <input
                        value={supportSubject}
                        onChange={(e) => setSupportSubject(e.target.value)}
                        placeholder="موضوع الاستفسار أو المشكلة *"
                        className="w-full rounded-lg border border-border/70 bg-white px-3 py-2 text-xs"
                      />
                      <textarea
                        value={supportMessage}
                        onChange={(e) => setSupportMessage(e.target.value)}
                        placeholder="اشرح سؤالك للمطور (توافق، تخصيص، إصلاح)..."
                        className="min-h-[76px] w-full rounded-lg border border-border/70 bg-white px-3 py-2 text-xs"
                      />
                      {supportFeedback && (
                        <div
                          className={`rounded-lg px-3 py-2 text-xs ${
                            supportFeedback.type === "ok"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {supportFeedback.text}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={supportBusy}
                        onClick={() => void sendSupportTicket()}
                        className="rounded-lg bg-black px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                      >
                        {supportBusy ? "جارٍ الإرسال…" : "إرسال التذكرة للمطور"}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <aside className="space-y-4">
                {presets.length > 0 && (
                  <div className="rounded-xl border border-border/60 bg-white p-5">
                    <div className="text-sm font-medium">أنماط القالب (Presets)</div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      اختر النمط قبل المعاينة المباشرة
                    </p>
                    <div className="mt-3 space-y-2">
                      {presets.map((preset) => {
                        const active = preset.id === selectedPreset?.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setSelectedPresetId(preset.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-start text-xs transition-colors ${
                              active ? "border-black bg-muted/40 font-medium" : "border-border/70 hover:bg-muted/20"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">{preset.name}</div>
                              {preset.description && (
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {preset.description}
                                </div>
                              )}
                            </div>
                            <div className="flex shrink-0 gap-1">
                              {(preset.colors || []).slice(0, 3).map((c, idx) => (
                                <span
                                  key={idx}
                                  className="size-3.5 rounded-full border border-black/15"
                                  style={{ backgroundColor: `hsl(${c})` }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border/60 bg-white p-5">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-2xl font-semibold">
                        {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">ترخيص لمتجر واحد</div>
                    </div>
                    {theme.rating && theme.rating > 0 ? (
                      <div className="text-end">
                        <Stars rating={theme.rating} />
                        <div className="mt-1 text-[10px] text-muted-foreground">{theme.reviewCount} مراجعة</div>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">جديد</span>
                    )}
                  </div>
                  <Link
                    to={liveDemoRoute}
                    className="mt-4 block rounded-lg bg-black px-4 py-2.5 text-center text-sm font-medium text-white"
                  >
                    معاينة مباشرة
                  </Link>
                  <a
                    href={demoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 block text-center text-[11px] text-muted-foreground hover:text-foreground hover:underline"
                  >
                    أو افتح المعاينة في نافذة مستقلة ↗
                  </a>
                  <Link
                    to={activationUrl}
                    className="mt-2 block rounded-lg border border-border/70 px-4 py-2.5 text-center text-sm"
                  >
                    تفعيل على متجرك
                  </Link>
                  <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
                    التفعيل يتم من لوحة المتجر بعد تسجيل الدخول. يمكنك الرجوع لأي إصدار لاحقًا.
                  </p>
                </div>

                <div className="rounded-xl border border-border/60 bg-white p-5 text-sm">
                  <div className="font-medium">يشمل</div>
                  <ul className="mt-3 space-y-2 text-muted-foreground">
                    {["تحديثات مجانية", "دعم فني", "توثيق كامل", "تخصيص من محرر المتجر"].map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span className="text-emerald-600">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>

      {theme && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{theme.name}</div>
              <div className="text-xs text-muted-foreground">
                {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={activationUrl}
                className="hidden rounded-lg border border-border/70 px-4 py-2 text-sm sm:block"
              >
                تفعيل
              </Link>
              <Link
                to={liveDemoRoute}
                className="rounded-lg bg-black px-5 py-2 text-sm font-medium text-white"
              >
                معاينة مباشرة
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
