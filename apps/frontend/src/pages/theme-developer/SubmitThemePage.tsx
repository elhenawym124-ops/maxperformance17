import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { strFromU8, unzipSync } from "fflate";
import { ImagePlus, Plus, Trash2, UploadCloud } from "lucide-react";
import {
  themeMarketplaceService,
  type ThemeDeveloperProfile,
  type ThemeGateReport,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import type { StorefrontThemeStylePreset } from "../../storefront/themes/catalog";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const bumpPatchVersion = (rawVersion: string): string => {
  const parts = rawVersion.trim().split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return `${parts[0]}.${parts[1]}.${(parts[2] ?? 0) + 1}`;
  }
  return "1.0.1";
};

const IMAGE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const MAX_GALLERY = 6;
const MAX_PRESETS = 6;
const MAX_ZIP_IMAGES = 10;

const normalizePresetSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);

const getImageMimeType = (filename: string): string | null => {
  const lower = filename.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot === -1) return null;
  return IMAGE_EXTENSIONS[lower.slice(dot)] || null;
};

const replaceAssetPathsInJson = (
  value: unknown,
  urlMap: Map<string, string>,
): unknown => {
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/^\.\//, "").replace(/^\/+/, "");
    return urlMap.get(cleaned) || urlMap.get(value.trim()) || value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceAssetPathsInJson(item, urlMap));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceAssetPathsInJson(v, urlMap);
    }
    return out;
  }
  return value;
};

export default function SubmitThemePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefillSlug = searchParams.get("slug")?.trim() || "";
  const prefillBaseVersion = searchParams.get("baseVersion")?.trim() || "";
  const [version, setVersion] = useState(() =>
    prefillBaseVersion ? bumpPatchVersion(prefillBaseVersion) : "1.0.0",
  );
  const [changelog, setChangelog] = useState("");
  const [category, setCategory] = useState("");
  const [highlightsText, setHighlightsText] = useState("");
  const [fileName, setFileName] = useState("");
  const [themeJson, setThemeJson] = useState<Record<string, unknown> | null>(null);
  const [previewImage, setPreviewImage] = useState("");
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [presets, setPresets] = useState<StorefrontThemeStylePreset[]>([]);
  const [report, setReport] = useState<ThemeGateReport | null>(null);
  const [created, setCreated] = useState<ThemeReleaseRecord | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [uploadingAssets, setUploadingAssets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<ThemeDeveloperProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    themeMarketplaceService
      .getDeveloperProfile()
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const canSubmitThemes = !profileLoading && profile?.status === "ACTIVE";

  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetId, setNewPresetId] = useState("");
  const [newPresetPrimary, setNewPresetPrimary] = useState("222 47% 11%");
  const defaultPresetSecondary = "210 40% 96%";
  const [newPresetAccent, setNewPresetAccent] = useState("160 84% 39%");
  const [pricingModel, setPricingModel] = useState<"FREE" | "ONE_TIME">("FREE");
  const [paidPriceInput, setPaidPriceInput] = useState("490");
  const [customCss, setCustomCss] = useState("");
  const [showcaseUrlsText, setShowcaseUrlsText] = useState("");

  const readThemeFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith(".zip")) {
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const fileEntries = Object.entries(entries).filter(
        ([name]) => !name.endsWith("/") && !name.startsWith("__MACOSX/"),
      );
      const jsonCandidates = fileEntries
        .filter(([name]) => name.toLowerCase().endsWith(".json"))
        .map(([name, data]) => ({ name, text: strFromU8(data) }));
      const themeEntry =
        jsonCandidates.find(({ text }) => text.includes('"pages"') && text.includes('"id"')) ||
        jsonCandidates[0];
      if (!themeEntry) {
        throw new Error("ZIP does not contain a theme JSON file");
      }

      let parsedJson = JSON.parse(themeEntry.text) as Record<string, unknown>;
      const imageEntries = fileEntries.filter(([name]) => Boolean(getImageMimeType(name)));
      const nonImageSkipped = fileEntries.filter(
        ([name]) => !name.toLowerCase().endsWith(".json") && !getImageMimeType(name),
      ).length;

      const uploadedMap = new Map<string, string>();
      const uploadedGallery: string[] = [];
      let detectedCover = "";
      const truncatedImagesCount = Math.max(0, imageEntries.length - MAX_ZIP_IMAGES);

      if (imageEntries.length > 0) {
        setUploadingAssets(true);
        try {
          for (const [entryPath, bytes] of imageEntries.slice(0, MAX_ZIP_IMAGES)) {
            const mime = getImageMimeType(entryPath) || "image/png";
            const baseName = entryPath.split("/").pop() || "asset.png";
            const copiedBytes = new Uint8Array(bytes.byteLength);
            copiedBytes.set(bytes);
            const imageFile = new File([copiedBytes], baseName, { type: mime });
            const uploaded = await themeMarketplaceService.uploadDeveloperImage(imageFile);
            const cleanPath = entryPath.replace(/^\.\//, "").replace(/^\/+/, "");
            uploadedMap.set(entryPath, uploaded.url);
            uploadedMap.set(cleanPath, uploaded.url);
            uploadedMap.set(baseName, uploaded.url);

            if (!detectedCover && /cover|preview|hero|thumb/i.test(baseName)) {
              detectedCover = uploaded.url;
            } else if (uploadedGallery.length < MAX_GALLERY) {
              uploadedGallery.push(uploaded.url);
            }
          }
          parsedJson = replaceAssetPathsInJson(parsedJson, uploadedMap) as Record<
            string,
            unknown
          >;
        } finally {
          setUploadingAssets(false);
        }
      }

      return {
        json: parsedJson,
        detectedCover,
        uploadedGallery,
        uploadedCount: uploadedMap.size > 0 ? imageEntries.slice(0, MAX_ZIP_IMAGES).length : 0,
        truncatedImagesCount,
        nonImageSkipped,
      };
    }

    const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
    return {
      json: parsed,
      detectedCover: "",
      uploadedGallery: [] as string[],
      uploadedCount: 0,
      truncatedImagesCount: 0,
      nonImageSkipped: 0,
    };
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!canSubmitThemes) {
      toast.error(
        !profile
          ? "أكمل ملف المطور في الإعدادات أولاً قبل رفع القوالب"
          : "حساب المطور بانتظار الاعتماد أو غير نشط حالياً",
      );
      return;
    }
    setFileName(file.name);
    try {
      const {
        json,
        detectedCover,
        uploadedGallery,
        uploadedCount,
        truncatedImagesCount,
        nonImageSkipped,
      } = await readThemeFile(file);
      const nextJson = prefillSlug && !json["id"] ? { ...json, id: prefillSlug } : json;
      setThemeJson(nextJson);
      const importedPresets = nextJson["presets"];
      if (Array.isArray(importedPresets)) {
        setPresets((importedPresets as StorefrontThemeStylePreset[]).slice(0, MAX_PRESETS));
      }
      if (detectedCover && !previewImage) {
        setPreviewImage(detectedCover);
      }
      if (uploadedGallery.length > 0) {
        setGalleryImages((current) =>
          Array.from(new Set([...current, ...uploadedGallery])).slice(0, MAX_GALLERY),
        );
      }
      setReport(null);
      setCreated(null);
      if (uploadedCount > 0) {
        toast.success(`تم رفع وتحويل ${uploadedCount} صورة من الحزمة إلى WebP وربطها تلقائياً.`);
      }
      if (truncatedImagesCount > 0) {
        toast.warning(`تم رفع أول ${MAX_ZIP_IMAGES} صور فقط وتجاهل ${truncatedImagesCount} صورة إضافية.`);
      }
      if (nonImageSkipped > 0) {
        toast.warning(`تم تجاهل ${nonImageSkipped} ملف غير مدعوم (يُدعم JSON والصور فقط).`);
      }
    } catch (err: any) {
      const apiMsg = err?.response?.data?.message;
      toast.error(apiMsg || err?.message || "ملف القالب غير صالح أو تعذر قراءة الأصول");
    }
  };

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAssets(true);
    try {
      const uploaded = await themeMarketplaceService.uploadDeveloperImage(file);
      setPreviewImage(uploaded.url);
      toast.success("تم رفع صورة الغلاف بنجاح");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر رفع صورة الغلاف");
    } finally {
      setUploadingAssets(false);
    }
  };

  const uploadGalleryFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const remaining = MAX_GALLERY - galleryImages.length;
    if (remaining <= 0) {
      toast.warning(`الحد الأقصى لصور المعرض هو ${MAX_GALLERY} صور`);
      return;
    }
    setUploadingAssets(true);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        const uploaded = await themeMarketplaceService.uploadDeveloperImage(file);
        urls.push(uploaded.url);
      }
      setGalleryImages((current) =>
        Array.from(new Set([...current, ...urls])).slice(0, MAX_GALLERY),
      );
      toast.success(`تم رفع ${urls.length} صورة للمعرض`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر رفع صور المعرض");
    } finally {
      setUploadingAssets(false);
    }
  };

  const addPreset = () => {
    if (presets.length >= MAX_PRESETS) {
      toast.warning(`الحد الأقصى ${MAX_PRESETS} أنماط (Presets)`);
      return;
    }
    const cleanName = newPresetName.trim();
    const cleanId = normalizePresetSlug(newPresetId || cleanName) || `preset-${presets.length + 1}`;
    if (!cleanName) {
      toast.error("أدخل اسم الـ Preset أولاً");
      return;
    }
    if (presets.some((item) => item.id === cleanId)) {
      toast.error("معرّف الـ Preset مستخدم بالفعل");
      return;
    }
    const nextPreset: StorefrontThemeStylePreset = {
      id: cleanId,
      name: cleanName,
      colors: [newPresetPrimary.trim(), defaultPresetSecondary, newPresetAccent.trim()].filter(
        Boolean,
      ),
      tokens: {
        colors: {
          primary: newPresetPrimary.trim(),
          secondary: defaultPresetSecondary,
          accent: newPresetAccent.trim(),
        },
      },
    };
    setPresets((current) => [...current, nextPreset]);
    setNewPresetName("");
    setNewPresetId("");
  };

  const upload = async () => {
    if (!themeJson) {
      toast.error("اختر ملف القالب أولاً");
      return;
    }
    if (!accepted) {
      toast.error("لازم توافق على الشروط أولاً");
      return;
    }
    const parsedPrice = Number(paidPriceInput);
    if (pricingModel === "ONE_TIME") {
      if (!Number.isFinite(parsedPrice) || parsedPrice < 50 || parsedPrice > 50000) {
        toast.error("سعر القالب المدفوع يجب أن يكون بين 50 و 50,000 ج.م");
        return;
      }
    }
    setBusy(true);
    try {
      const baseTheme =
        presets.length > 0
          ? { ...themeJson, presets }
          : (() => {
              const copy = { ...themeJson };
              delete copy["presets"];
              return copy;
            })();
      const payloadThemeJson = customCss.trim()
        ? { ...baseTheme, customCss: customCss.trim() }
        : baseTheme;
      const highlights = highlightsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 8);
      const showcaseUrls = showcaseUrlsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 4);
      const release = await themeMarketplaceService.createDeveloperRelease({
        themeJson: payloadThemeJson,
        version,
        changelog,
        ...(previewImage ? { previewImage } : {}),
        manifest: {
          ...(galleryImages.length > 0 ? { galleryImages } : {}),
          ...(presets.length > 0 ? { presets } : {}),
          ...(highlights.length > 0 ? { highlights } : {}),
          ...(showcaseUrls.length > 0 ? { showcaseUrls } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          pricing: {
            pricingModel,
            monthlyPrice: pricingModel === "ONE_TIME" ? Math.round(parsedPrice * 100) / 100 : 0,
            currency: "EGP",
          },
        },
      });
      setCreated(release);
      setReport(release.gateReport ?? null);
      toast.success("تم رفع القالب وفحصه بنجاح");
    } catch (error: any) {
      const gateReport = error?.response?.data?.gateReport as ThemeGateReport | undefined;
      if (gateReport) {
        setReport(gateReport);
        toast.error("فشل التحقق من القالب");
      } else {
        toast.error(error?.response?.data?.message ?? "تعذر رفع القالب");
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!created) return;
    setBusy(true);
    try {
      await themeMarketplaceService.submitForReview(created.id);
      toast.success("تم الإرسال للمراجعة");
      navigate("/developer/themes");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر الإرسال للمراجعة");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DeveloperPortalLayout
      profile={profileLoading ? undefined : profile}
      skipProfileFetch
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">تقديم قالب للمراجعة</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              ارفع حزمة القالب وصور المعاينة والـ Presets، وسيتم فحصها وتحسينها آلياً.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
            onClick={() => navigate("/developer/docs")}
          >
            دليل المواصفات وملف البداية
          </button>
        </div>

        {!profileLoading && !canSubmitThemes && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
            <span>
              {!profile
                ? "يجب إنشاء ملف المطور أولاً قبل رفع أي قالب أو صور معاينة."
                : profile.status === "PENDING"
                  ? "رفع القوالب والصور غير متاح حالياً لأن حساب المطور قيد المراجعة والاعتماد."
                  : "تم إيقاف حساب المطور مؤقتاً، ولا يمكن رفع قوالب جديدة."}
            </span>
            {!profile && (
              <Link
                to="/developer/settings"
                className="rounded-lg bg-amber-900 px-3 py-1.5 font-medium text-white"
              >
                الانتقال للإعدادات
              </Link>
            )}
          </div>
        )}

        <div className="space-y-6 rounded-xl border border-border/70 bg-card p-6">
          {prefillSlug && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
              تحديث إصدار جديد للقالب <strong dir="ltr">{prefillSlug}</strong> (الإصدار المقترح: <strong dir="ltr">v{version}</strong> — تأكد أن <code dir="ltr">theme.json.id</code> يطابق نفس المعرّف).
            </div>
          )}
          <div>
            <div className="text-sm font-medium">1. ملف القالب (.json أو .zip مع الصور)</div>
            <div className="mt-2 rounded-lg border border-dashed border-border bg-muted/20 p-7 text-center">
              <input
                type="file"
                accept="application/json,.json,.zip,application/zip"
                className="hidden"
                id="theme-file"
                disabled={!canSubmitThemes || uploadingAssets}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = "";
                  void onFile(file);
                }}
              />
              <label
                htmlFor="theme-file"
                className={`inline-flex items-center gap-2 text-sm font-medium text-foreground ${
                  !canSubmitThemes || uploadingAssets ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                }`}
              >
                <UploadCloud className="size-4 text-emerald-600" />
                <span>{fileName || "اختر ملف .json أو حزمة .zip من جهازك"}</span>
              </label>
              <div className="mt-1 text-[11px] text-muted-foreground">
                عند رفع ملف .zip، ضع <code dir="ltr">theme.json</code> ومجلد الصور (مثل{" "}
                <code dir="ltr">assets/</code>) داخل الأرشيف؛ تُرفع حتى 10 صور بصيغة WebP وتُستبدل
                روابطها داخل JSON تلقائياً إذا طابقت اسم الصورة أو مسارها.
              </div>
            </div>

            {themeJson && (
              <div className="mt-3 space-y-3 rounded-lg border border-border/70 bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">بيانات القالب المستخرجة من الملف</span>
                  <span className="text-muted-foreground">
                    الاتجاه:{" "}
                    <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5">
                      {String(themeJson["direction"] || "—")}
                    </code>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">معرّف القالب (Slug / id)</label>
                    <input
                      dir="ltr"
                      value={String(themeJson["id"] ?? "")}
                      onChange={(e) =>
                        setThemeJson((prev) =>
                          prev ? { ...prev, id: normalizePresetSlug(e.target.value) } : prev,
                        )
                      }
                      placeholder="my-unique-theme"
                      className="w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">اسم القالب (Name)</label>
                    <input
                      value={String(themeJson["name"] ?? "")}
                      onChange={(e) =>
                        setThemeJson((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                      }
                      placeholder="اسم القالب الظاهر للتجار"
                      className="w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                {String(themeJson["id"] ?? "") === "community-starter-theme" && !prefillSlug && (
                  <p className="text-[11px] text-amber-700">
                    تنبيه: المعرّف <code dir="ltr">community-starter-theme</code> مخصص للمثال التوضيحي — غيّره لمعرّف خاص بك لتفادي تعارض الملكية مع مطورين آخرين.
                  </p>
                )}
                {prefillSlug && String(themeJson["id"] ?? "") !== prefillSlug && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    <span>
                      معرّف الملف الحالي (<code dir="ltr">{String(themeJson["id"] || "—")}</code>) لا يطابق{" "}
                      <code dir="ltr">{prefillSlug}</code>.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setThemeJson((prev) => (prev ? { ...prev, id: prefillSlug } : prev))
                      }
                      className="rounded bg-amber-900 px-2.5 py-1 font-medium text-white"
                    >
                      توحيد المعرّف
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium">رقم الإصدار (Version)</label>
              <input
                dir="ltr"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">التصنيف (اختياري)</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="مثال: أزياء، إلكترونيات، عطور"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">سجل التغييرات (Changelog)</label>
              <input
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                placeholder="ملخص التغييرات في هذا الإصدار"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* 2. Cover & Gallery Screenshots */}
          <div className="space-y-4 rounded-lg border border-border/70 bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">2. صورة الغلاف ومعرض الشاشات (Screenshots)</h2>
                <p className="text-xs text-muted-foreground">
                  تظهر للتاجر في بطاقة سوق القوالب وصفحة التفاصيل فقط (تُحفظ بصيغة WebP تلقائياً) —
                  لتغيير الصور داخل أقسام القالب نفسها استخدم روابطها داخل{" "}
                  <code dir="ltr">theme.json</code> أو أرفقها في حزمة <code dir="ltr">.zip</code>.
                </p>
              </div>
              {uploadingAssets && (
                <span className="text-xs text-emerald-700">جارٍ رفع الصور…</span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <div className="mb-2 text-xs font-medium text-muted-foreground">صورة الغلاف الرئيسية</div>
                {previewImage ? (
                  <div className="relative overflow-hidden rounded-lg border border-border/70">
                    <img
                      src={previewImage}
                      alt="Cover preview"
                      className="h-36 w-full object-cover object-top"
                    />
                    <button
                      type="button"
                      onClick={() => setPreviewImage("")}
                      className="absolute start-2 top-2 rounded-md bg-black/70 p-1.5 text-white hover:bg-black"
                      title="إزالة صورة الغلاف"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="flex h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 text-xs text-muted-foreground hover:bg-muted/40">
                    <ImagePlus className="mb-1.5 size-5" />
                    <span>رفع صورة الغلاف (PNG / JPG / WebP)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.currentTarget.value = "";
                        void uploadCover(file);
                      }}
                    />
                  </label>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>صور إضافية للمعرض ({galleryImages.length}/{MAX_GALLERY})</span>
                  <label className="cursor-pointer font-medium text-emerald-700 hover:underline">
                    + إضافة صور
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const files = e.target.files ? Array.from(e.target.files) : null;
                        e.currentTarget.value = "";
                        void uploadGalleryFiles(files);
                      }}
                    />
                  </label>
                </div>
                {galleryImages.length === 0 ? (
                  <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-border bg-muted/10 text-xs text-muted-foreground">
                    أضف لقطات للديسكتوب والموبايل (حتى {MAX_GALLERY} صور)
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {galleryImages.map((url) => (
                      <div key={url} className="relative overflow-hidden rounded-md border border-border/70">
                        <img src={url} alt="Gallery" className="h-16 w-full object-cover object-top" />
                        <button
                          type="button"
                          onClick={() =>
                            setGalleryImages((current) => current.filter((item) => item !== url))
                          }
                          className="absolute start-1 top-1 rounded bg-black/70 p-1 text-white"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. Multi-Presets Builder */}
          <div className="space-y-3 rounded-lg border border-border/70 bg-background p-4">
            <div>
              <h2 className="text-sm font-semibold">
                3. أنماط متعددة للقالب — Theme Presets ({presets.length}/{MAX_PRESETS})
              </h2>
              <p className="text-xs text-muted-foreground">
                مثل شوبي فاي: قدّم نفس القالب بعدة ألوان/ستايلات جاهزة ليختار التاجر بينها أثناء المعاينة والتفعيل.
              </p>
            </div>

            {presets.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex shrink-0 gap-1">
                        {(
                          preset.colors ||
                          [
                            preset.tokens?.colors?.["primary"],
                            preset.tokens?.colors?.["secondary"],
                            preset.tokens?.colors?.["accent"],
                          ].filter(Boolean)
                        )
                          .slice(0, 3)
                          .map((c, idx) => (
                            <span
                              key={idx}
                              className="size-3.5 rounded-full border border-black/15"
                              style={{ backgroundColor: `hsl(${c})` }}
                            />
                          ))}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium">{preset.name}</div>
                        <div className="truncate text-[10px] text-muted-foreground" dir="ltr">
                          {preset.id}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPresets((current) => current.filter((p) => p.id !== preset.id))
                      }
                      className="rounded p-1 text-muted-foreground hover:text-red-600"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-6">
              <input
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="اسم النمط (مثلاً: ذهبي فاخر)"
                className="sm:col-span-2 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
              />
              <input
                dir="ltr"
                value={newPresetId}
                onChange={(e) => setNewPresetId(e.target.value)}
                placeholder="preset-slug"
                className="rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
              />
              <input
                dir="ltr"
                value={newPresetPrimary}
                onChange={(e) => setNewPresetPrimary(e.target.value)}
                placeholder="Primary HSL"
                title="Primary color HSL"
                className="rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
              />
              <input
                dir="ltr"
                value={newPresetAccent}
                onChange={(e) => setNewPresetAccent(e.target.value)}
                placeholder="Accent HSL"
                title="Accent color HSL"
                className="rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={addPreset}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-border/70 px-3 py-1.5 text-xs font-medium hover:bg-muted/40"
              >
                <Plus className="size-3.5" />
                <span>إضافة نمط</span>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">أهم مميزات القالب (سطر لكل ميزة — اختياري)</label>
            <textarea
              value={highlightsText}
              onChange={(e) => setHighlightsText(e.target.value)}
              placeholder={"مخصص لمتاجر الأزياء والملابس\nدعم الدفع عند الاستلام بضغطة زر\nتوافق كامل مع الجوال و RTL"}
              className="min-h-[72px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs leading-6"
            />
          </div>

          <div className="space-y-3 rounded-lg border border-border/70 bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">4. تسعير القالب في المتجر</h2>
                <p className="text-xs text-muted-foreground">
                  للقوالب المدفوعة تحصل على <strong className="text-foreground">85%</strong> صافي من كل عملية بيع (عمولة المنصة 15%).
                </p>
              </div>
              {pricingModel === "ONE_TIME" && Number(paidPriceInput) >= 50 && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                  صافي ربحك: ~{Math.round(Number(paidPriceInput) * 0.85)} ج.م / عملية بيع
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPricingModel("FREE")}
                className={`rounded-lg border px-4 py-3 text-right transition-colors ${
                  pricingModel === "FREE"
                    ? "border-emerald-600 bg-emerald-50/70"
                    : "border-border/70 hover:bg-muted/40"
                }`}
              >
                <div className="text-xs font-semibold">مجاني (Free)</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  أسرع انتشار وبناء قاعدة تثبيتات وتقييمات في السوق
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPricingModel("ONE_TIME")}
                className={`rounded-lg border px-4 py-3 text-right transition-colors ${
                  pricingModel === "ONE_TIME"
                    ? "border-emerald-600 bg-emerald-50/70"
                    : "border-border/70 hover:bg-muted/40"
                }`}
              >
                <div className="text-xs font-semibold">شراء لمرة واحدة (Paid — EGP)</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  سعر من 50 إلى 50,000 ج.م يدفعها التاجر مرة واحدة
                </div>
              </button>
            </div>
            {pricingModel === "ONE_TIME" && (
              <div className="max-w-xs">
                <label className="mb-1 block text-xs font-medium">سعر القالب (جنيه مصري EGP)</label>
                <input
                  dir="ltr"
                  type="number"
                  min={50}
                  max={50000}
                  step={10}
                  value={paidPriceInput}
                  onChange={(e) => setPaidPriceInput(e.target.value)}
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-lg border border-border/70 bg-background p-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                أمثلة متاجر حية تعمل بالقالب (اختياري — حتى 4 روابط{" "}
                <code dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                  https://*.maxp.online
                </code>
                )
              </label>
              <textarea
                dir="ltr"
                value={showcaseUrlsText}
                onChange={(e) => setShowcaseUrlsText(e.target.value)}
                placeholder={"https://swan.maxp.online/shop\nhttps://demo2.maxp.online/shop"}
                className="min-h-[84px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                تنسيقات CSS مخصصة ومحكومة (
                <code dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                  customCss
                </code>{" "}
                — اختياري حتى 32KB)
              </label>
              <textarea
                dir="ltr"
                value={customCss}
                onChange={(e) => setCustomCss(e.target.value)}
                placeholder={".hero-heading { letter-spacing: -0.02em; }"}
                className="min-h-[84px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 font-mono text-xs"
              />
              <p className="mt-1 text-[10px] text-muted-foreground">
                يُفحص آلياً لمنع{" "}
                <code dir="ltr" className="font-mono">@import</code> و{" "}
                <code dir="ltr" className="font-mono">expression()</code> و{" "}
                <code dir="ltr" className="font-mono">&lt;script&gt;</code> وأي روابط خارجية غير مصرح بها.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-background p-4 text-xs leading-6 text-muted-foreground">
            <div className="mb-2 text-sm font-medium text-foreground">بتقديمك لهذا القالب تؤكد أن:</div>
            <ul className="list-disc space-y-1 ps-5">
              <li>القالب يلتزم بمتطلبات المنصة (RTL، الأقسام المسجلة، الأمان).</li>
              <li>لديك حقوق استخدام كل الصور والخطوط.</li>
              <li>القالب أصلي وليس نسخة من قالب آخر.</li>
              <li>المراجعة قد تستغرق 3–5 أيام عمل.</li>
            </ul>
            <label className="mt-3 flex items-center gap-2 text-foreground">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              أوافق على الشروط والأحكام.
            </label>
          </div>

          {report && (
            <div className="rounded-lg border border-border/70 bg-background p-4">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${
                    report.valid ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                  }`}
                >
                  {report.valid ? "اجتاز الفحص" : "فشل الفحص"}
                </span>
                <span className="text-sm tabular-nums">الدرجة: {report.score}</span>
              </div>
              {report.errors.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-red-700">
                  {report.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              )}
              {report.warnings.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-amber-700">
                  {report.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
              disabled={busy || uploadingAssets || !accepted || !canSubmitThemes}
              onClick={upload}
            >
              {busy ? "جارٍ الحفظ…" : "رفع وفحص القالب"}
            </button>
            {created && report?.valid && (
              <button
                type="button"
                className="rounded-lg bg-petrol px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                disabled={busy || uploadingAssets}
                onClick={submit}
              >
                إرسال للمراجعة الآن
              </button>
            )}
            <button
              type="button"
              className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
              onClick={() => navigate("/developer/themes")}
            >
              إلغاء
            </button>
            <span className="text-xs text-muted-foreground">
              يُحفظ القالب كمسودة للمعاينة الآمنة أولاً قبل إرساله للمراجعة والنشر.
            </span>
          </div>
        </div>
      </div>
    </DeveloperPortalLayout>
  );
}
