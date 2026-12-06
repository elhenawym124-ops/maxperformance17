import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ExternalLink, Monitor, Smartphone } from "lucide-react";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import { buildThemeDemoUrl } from "./themeDemoUrl";

export default function PublicThemeDemo() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [theme, setTheme] = useState<StorefrontThemeCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [deviceView, setDeviceView] = useState<"desktop" | "mobile">("desktop");

  const requestedPreset = searchParams.get("preset")?.trim() || "";
  const previewToken = searchParams.get("previewToken")?.trim() || "";

  useEffect(() => {
    setLoading(true);
    storefrontFetch("/themes/catalog")
      .then((payload) => {
        const items = Array.isArray(payload?.data) ? payload.data : [];
        setTheme(items.find((item: StorefrontThemeCatalogItem) => item.themeId === slug) ?? null);
      })
      .catch(() => setTheme(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const presets = useMemo(
    () => (theme && Array.isArray(theme.presets) ? theme.presets : []),
    [theme],
  );
  const activePreset = useMemo(
    () => presets.find((p) => p.id === requestedPreset) || presets[0] || null,
    [presets, requestedPreset],
  );

  const demoStoreHost =
    theme && typeof theme.features?.["demoStoreHost"] === "string"
      ? String(theme.features["demoStoreHost"])
      : null;

  const demoUrl = theme
    ? buildThemeDemoUrl({
        themeId: theme.themeId,
        releaseId: theme.themeReleaseId,
        presetId: activePreset?.id || undefined,
        previewToken: previewToken || undefined,
        demoStoreHost,
      })
    : "";

  const selectPreset = (presetId: string) => {
    const next = new URLSearchParams(searchParams);
    if (presetId) {
      next.set("preset", presetId);
    } else {
      next.delete("preset");
    }
    setSearchParams(next, { replace: true });
  };

  if (loading) {
    return (
      <div dir="rtl" className="grid min-h-screen place-items-center bg-white px-4 text-center">
        <div className="text-sm text-muted-foreground">جارٍ تجهيز استوديو المعاينة المباشرة…</div>
      </div>
    );
  }

  if (!theme) {
    return (
      <div dir="rtl" className="grid min-h-screen place-items-center bg-white px-4 text-center">
        <div>
          <div className="text-lg font-semibold">القالب غير موجود</div>
          <Link to="/themes" className="mt-3 inline-block text-sm underline">
            العودة إلى سوق القوالب
          </Link>
        </div>
      </div>
    );
  }

  const backHref = `/themes/${encodeURIComponent(theme.themeId)}${
    activePreset ? `?preset=${encodeURIComponent(activePreset.id)}` : ""
  }`;
  const activateHref = `/marketplace/themes/${encodeURIComponent(theme.themeId)}`;

  return (
    <div dir="rtl" className="flex min-h-screen flex-col bg-neutral-100 text-foreground">
      <header className="sticky top-0 z-40 flex h-14 flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-white px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to={backHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-2.5 py-1.5 text-xs font-medium hover:bg-muted/40"
          >
            <ArrowRight className="size-3.5" />
            <span>العودة للقالب</span>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">{theme.name}</span>
              <span className="hidden rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium sm:inline-block">
                {theme.pricingModel === "FREE"
                  ? "مجاني"
                  : `${theme.monthlyPrice} ${theme.currency}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {presets.length > 0 && (
            <select
              value={activePreset?.id || ""}
              onChange={(e) => selectPreset(e.target.value)}
              aria-label="اختيار نمط القالب"
              className="hidden h-8 rounded-lg border border-border/70 bg-background px-2.5 text-xs sm:block"
            >
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex rounded-lg border border-border/70 bg-muted/30 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDeviceView("desktop")}
              aria-label="معاينة ديسكتوب"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                deviceView === "desktop" ? "bg-black text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="size-3.5" />
              <span className="hidden md:inline">ديسكتوب</span>
            </button>
            <button
              type="button"
              onClick={() => setDeviceView("mobile")}
              aria-label="معاينة جوال"
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                deviceView === "mobile" ? "bg-black text-white" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Smartphone className="size-3.5" />
              <span className="hidden md:inline">جوال</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={demoUrl}
            target="_blank"
            rel="noreferrer"
            title="فتح المعاينة في نافذة جديدة"
            className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1.5 text-xs hover:bg-muted/40"
          >
            <ExternalLink className="size-3.5" />
            <span className="hidden lg:inline">نافذة جديدة</span>
          </a>
          <Link
            to={activateHref}
            className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-medium text-white hover:bg-black/90"
          >
            تفعيل على متجرك
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center overflow-hidden p-0 md:p-4">
        <iframe
          key={demoUrl}
          title={`معاينة قالب ${theme.name}`}
          src={demoUrl}
          allow="clipboard-read; clipboard-write"
          className={
            deviceView === "mobile"
              ? "h-[812px] max-h-[calc(100vh-5rem)] w-[390px] max-w-full rounded-[2rem] border-[6px] border-neutral-900 bg-white shadow-2xl"
              : "h-[calc(100vh-3.5rem)] w-full rounded-none border-0 bg-white md:h-[calc(100vh-5.5rem)] md:rounded-xl md:border md:border-border/60 md:shadow-lg"
          }
        />
      </main>
    </div>
  );
}
