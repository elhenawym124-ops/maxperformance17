import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { storefrontThemeCatalogService } from "../../services/storefrontThemeCatalogService";
import type { StorefrontThemeCatalogItem } from "../../services/storefrontThemeCatalogService";
import {
  themeMarketplaceService,
  type ThemeReleaseVersion,
} from "../../services/themeMarketplaceService";
import ThemePreviewFallback from "./ThemePreviewFallback";

export default function ThemeDetails() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<StorefrontThemeCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<ThemeReleaseVersion[]>([]);
  const [selectedRelease, setSelectedRelease] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [resetPages, setResetPages] = useState(false);

  useEffect(() => {
    if (!slug) return;
    storefrontThemeCatalogService
      .getCompanyCatalog("")
      .then(({ data }) => {
        const found = data.find((item) => item.themeId === slug) ?? null;
        setTheme(found);
      })
      .catch(() => toast.error("تعذر تحميل تفاصيل القالب"))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!theme?.themeReleaseId) return;
    setSelectedRelease(theme.themeReleaseId);
    themeMarketplaceService
      .listPublishedVersions(theme.themeId)
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [theme?.themeId, theme?.themeReleaseId]);

  const activate = async (releaseId?: string) => {
    if (!theme) return;
    setBusy(true);
    try {
      await storefrontThemeCatalogService.activateTheme(theme.themeId, {
        releaseId: releaseId || theme.themeReleaseId || undefined,
        resetPages,
      });
      toast.success(`تم تفعيل «${theme.name}»`);
      const { data } = await storefrontThemeCatalogService.getCompanyCatalog("");
      setTheme(data.find((item) => item.themeId === theme.themeId) ?? theme);
    } catch {
      toast.error("تعذر تفعيل القالب");
    } finally {
      setBusy(false);
    }
  };

  const purchase = async () => {
    if (!theme) return;
    setBusy(true);
    try {
      const result = await storefrontThemeCatalogService.purchaseTheme(theme.themeId);
      if (result.theme) {
        setTheme(result.theme);
      }
      toast.success("تم شراء القالب");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر شراء القالب");
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async () => {
    if (!theme) return;
    setReviewBusy(true);
    try {
      const result = await themeMarketplaceService.createThemeReview(theme.themeId, {
        rating: reviewRating,
        title: reviewTitle,
        body: reviewBody,
      });
      setTheme({
        ...theme,
        rating: result.rating,
        reviewCount: result.reviewCount,
      });
      setReviewTitle("");
      setReviewBody("");
      toast.success("تم إرسال المراجعة");
    } catch {
      toast.error("تعذر إرسال المراجعة");
    } finally {
      setReviewBusy(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted-foreground">جارٍ التحميل…</div>;
  }

  if (!theme) {
    return (
      <div className="p-8 text-sm text-muted-foreground">
        القالب غير موجود.
      </div>
    );
  }

  return (
    <div dir="rtl" className="p-6 md:p-8">
      <button
        className="text-sm text-muted-foreground mb-4"
        onClick={() => navigate("/marketplace/themes")}
      >
        ← رجوع
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
          {theme.preview?.imageUrl ? (
            <img src={theme.preview.imageUrl} alt={theme.name} className="w-full h-64 object-cover" />
          ) : (
            <ThemePreviewFallback theme={theme} className="h-64 w-full" />
          )}
        </div>

        <div className="space-y-4">
          <h1 className="text-2xl font-semibold text-foreground">{theme.name}</h1>
          <p className="text-sm text-muted-foreground">{theme.description}</p>

          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold tabular-nums">
              {theme.pricingModel === "FREE" ? "مجاني" : `${theme.monthlyPrice} ${theme.currency}`}
            </span>
            {theme.isDefaultTheme && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">افتراضي</span>
            )}
          </div>

          {theme.canPurchase ? (
            <button
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white active:scale-[0.97]"
              disabled={busy}
              onClick={purchase}
            >
              {busy ? "جارٍ…" : `شراء القالب — ${theme.monthlyPrice} ${theme.currency}`}
            </button>
          ) : (
            <button
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white active:scale-[0.97]"
              disabled={busy || !theme.canActivate}
              onClick={() => activate()}
            >
              {busy ? "جارٍ…" : theme.canActivate ? "تفعيل القالب" : "مفعّل بالفعل"}
            </button>
          )}

          {theme.themeReleaseId && (
            <label className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <input
                type="checkbox"
                checked={resetPages}
                onChange={(event) => setResetPages(event.target.checked)}
                className="mt-1"
              />
              استبدال صفحات المتجر الحالية بصفحات القالب عند التفعيل
            </label>
          )}

          {versions.length > 0 && (
            <div className="rounded-lg border border-border/70 bg-card p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="block text-sm font-medium">إصدار القالب</label>
                {versions[0] && theme.themeReleaseId && versions[0].id !== theme.themeReleaseId && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">تحديث متاح</span>
                )}
              </div>
              <select
                value={selectedRelease}
                onChange={(event) => setSelectedRelease(event.target.value)}
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              >
                {versions.map((version) => (
                  <option key={version.id} value={version.id}>
                    v{version.version}
                    {version.publishedAt ? ` — ${new Date(version.publishedAt).toLocaleDateString("ar-EG")}` : ""}
                  </option>
                ))}
              </select>
              <button
                className="mt-2 rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97] disabled:opacity-60"
                disabled={busy || selectedRelease === theme.themeReleaseId}
                onClick={() => activate(selectedRelease)}
              >
                {selectedRelease === theme.themeReleaseId ? "الإصدار المثبّت" : "تثبيت الإصدار"}
              </button>
            </div>
          )}

          {(theme.isOwned || theme.isCurrentTheme) && (
            <div className="rounded-lg border border-border/70 bg-card p-4">
              <div className="text-sm font-medium">قيّم القالب</div>
              <div className="mt-3 grid gap-2">
                <select
                  value={reviewRating}
                  onChange={(event) => setReviewRating(Number(event.target.value))}
                  className="rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value} value={value}>
                      {"★".repeat(value)} {value}/5
                    </option>
                  ))}
                </select>
                <input
                  value={reviewTitle}
                  onChange={(event) => setReviewTitle(event.target.value)}
                  placeholder="عنوان المراجعة"
                  className="rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                />
                <textarea
                  value={reviewBody}
                  onChange={(event) => setReviewBody(event.target.value)}
                  placeholder="اكتب تجربتك مع القالب"
                  className="min-h-[80px] rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                />
                <button
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
                  disabled={reviewBusy}
                  onClick={submitReview}
                >
                  {reviewBusy ? "جارٍ الإرسال…" : "إرسال المراجعة"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
