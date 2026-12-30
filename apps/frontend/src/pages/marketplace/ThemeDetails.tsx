import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useCompanyAccess } from "@/hooks/useCompanyAccess";
import { Eye, MessageSquare, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { storefrontThemeCatalogService } from "../../services/storefrontThemeCatalogService";
import type { StorefrontThemeCatalogItem } from "../../services/storefrontThemeCatalogService";
import {
  themeMarketplaceService,
  type ThemeReleaseVersion,
} from "../../services/themeMarketplaceService";
import ThemePreviewFallback from "./ThemePreviewFallback";
import { getCurrentPreviewStoreTarget } from "./types/storefrontThemesTypes";
import { buildStorefrontThemePreviewUrl } from "./utils/storefrontThemesPreviewUtils";
import { openUrlInNewTab } from "../../utils/openUrlInNewTab";

export default function ThemeDetails() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { canControlApps, canDesignStore } = useCompanyAccess();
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
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [activeImageUrl, setActiveImageUrl] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportName, setSupportName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);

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
        presetId: selectedPreset?.id || undefined,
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

  const tryThemeOnStore = () => {
    if (!theme) return;
    const previewUrl = buildStorefrontThemePreviewUrl({
      themeId: theme.themeId,
      releaseId: selectedRelease || theme.themeReleaseId,
      presetId: selectedPreset?.id || undefined,
      previewSource: "try",
      previewStoreTarget: getCurrentPreviewStoreTarget(),
      origin: window.location.origin,
    });
    if (!previewUrl) {
      toast.error("حدد متجرك الحالي أولاً لتجربة القالب عليه");
      return;
    }
    if (!openUrlInNewTab(previewUrl)) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لفتح تجربة القالب");
    }
  };

  const customizeAsDraft = async () => {
    if (!theme) return;
    setDraftBusy(true);
    try {
      await storefrontThemeCatalogService.saveThemeDraft(theme.themeId, {
        releaseId: selectedRelease || theme.themeReleaseId,
        presetId: selectedPreset?.id || undefined,
      });
      toast.success("تم حفظ القالب في وضع المسودة — عدّل التصميم قبل الشراء");
      navigate(`/settings/storefront/editor?theme=${encodeURIComponent(theme.themeId)}&draft=1`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر فتح وضع المسودة التجريبية");
    } finally {
      setDraftBusy(false);
    }
  };

  const sendSupport = async () => {
    if (!theme) return;
    setSupportBusy(true);
    try {
      await themeMarketplaceService.createSupportTicket(theme.themeId, {
        requesterName: supportName,
        requesterEmail: supportEmail,
        subject: supportSubject,
        message: supportMessage,
      });
      toast.success("تم إرسال رسالتك إلى مطور القالب بنجاح");
      setSupportSubject("");
      setSupportMessage("");
      setSupportOpen(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر إرسال التذكرة");
    } finally {
      setSupportBusy(false);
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
        <div className="space-y-3">
          <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
            {activeImageUrl ? (
              <img src={activeImageUrl} alt={theme.name} className="w-full h-72 object-cover object-top" />
            ) : (
              <ThemePreviewFallback theme={theme} className="h-72 w-full" />
            )}
          </div>
          {galleryImages.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {galleryImages.map((imgUrl, idx) => (
                <button
                  key={imgUrl}
                  type="button"
                  onClick={() => setActiveImageUrl(imgUrl)}
                  className={`shrink-0 overflow-hidden rounded-md border-2 ${
                    activeImageUrl === imgUrl ? "border-primary" : "border-border/60 opacity-75"
                  }`}
                >
                  <img src={imgUrl} alt={`${theme.name} ${idx + 1}`} className="h-14 w-24 object-cover object-top" />
                </button>
              ))}
            </div>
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

          {presets.length > 0 && (
            <div className="rounded-lg border border-border/70 bg-card p-4">
              <div className="mb-2 text-sm font-medium">نمط القالب (Preset)</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {presets.map((preset) => {
                  const active = preset.id === selectedPreset?.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        active ? "border-primary bg-primary/5 font-medium" : "border-border/70 hover:bg-muted/30"
                      }`}
                    >
                      <span className="truncate">{preset.name}</span>
                      <div className="flex shrink-0 gap-1">
                        {(preset.colors || []).slice(0, 3).map((c, idx) => (
                          <span
                            key={idx}
                            className="size-3 rounded-full border border-black/15"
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

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={tryThemeOnStore}
              className="inline-flex items-center gap-2 rounded-lg border border-border/70 bg-card px-4 py-2.5 text-sm font-medium hover:bg-muted/40 active:scale-[0.97]"
            >
              <Eye className="size-4" />
              <span>جرّب القالب على متجرك مجاناً</span>
            </button>

            {theme.canPurchase ? (
              <>
                <button
                  className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 active:scale-[0.97]"
                  disabled={busy || !canControlApps}
                  onClick={purchase}
                >
                  {busy ? "جارٍ…" : `شراء القالب — ${theme.monthlyPrice} ${theme.currency}`}
                </button>
                <button
                  type="button"
                  disabled={draftBusy || !canDesignStore}
                  onClick={customizeAsDraft}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-4 py-2.5 text-sm font-medium text-primary hover:bg-primary/10 active:scale-[0.97] disabled:opacity-60"
                >
                  <Sparkles className="size-4" />
                  <span>{draftBusy ? "جارٍ الفتح…" : "تخصيص كمسودة قبل الشراء"}</span>
                </button>
              </>
            ) : (
              <button
                className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 active:scale-[0.97]"
                disabled={busy || !theme.canActivate || !canDesignStore}
                onClick={() => activate()}
              >
                {busy ? "جارٍ…" : theme.canActivate ? "تفعيل القالب" : "مفعّل بالفعل"}
              </button>
            )}
          </div>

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
                disabled={busy || !canDesignStore || selectedRelease === theme.themeReleaseId}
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
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
                  disabled={reviewBusy}
                  onClick={submitReview}
                >
                  {reviewBusy ? "جارٍ الإرسال…" : "إرسال المراجعة"}
                </button>
              </div>
            </div>
          )}

          {theme.developer?.slug && (
            <div className="rounded-lg border border-border/70 bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium">دعم مطوّر القالب ({theme.developer.displayName})</div>
                  <div className="text-xs text-muted-foreground">هل تحتاج مساعدة في إعداد هذا القالب؟</div>
                </div>
                <button
                  type="button"
                  onClick={() => setSupportOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
                >
                  <MessageSquare className="size-3.5" />
                  <span>تواصل مع المطور</span>
                </button>
              </div>
              {supportOpen && (
                <div className="mt-3 grid gap-2 border-t border-border/60 pt-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      value={supportName}
                      onChange={(e) => setSupportName(e.target.value)}
                      placeholder="الاسم الكامل"
                      className="rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                    />
                    <input
                      dir="ltr"
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      placeholder="بريدك الإلكتروني للرد"
                      className="rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                    />
                  </div>
                  <input
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    placeholder="عنوان التذكرة"
                    className="rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                  />
                  <textarea
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    placeholder="تفاصيل الاستفسار..."
                    className="min-h-[70px] rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={supportBusy}
                    onClick={sendSupport}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {supportBusy ? "جارٍ الإرسال…" : "إرسال تذكرة الدعم"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
