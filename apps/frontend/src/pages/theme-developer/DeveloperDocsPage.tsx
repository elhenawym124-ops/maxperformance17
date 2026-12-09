import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Download, Search, ShieldAlert, Terminal } from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperSpec,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const buildStarterThemeJson = () => ({
  id: "community-starter-theme",
  name: "Starter Arabic Storefront",
  description: "قالب مبدئي مطابق لمواصفات MaxP Theme Store.",
  direction: "rtl",
  tokens: {
    colors: {
      primary: "222 47% 11%",
      primaryForeground: "210 40% 98%",
      secondary: "210 40% 96%",
      secondaryForeground: "222 47% 11%",
      accent: "160 84% 39%",
      accentForeground: "0 0% 100%",
      background: "0 0% 100%",
      foreground: "222 47% 11%",
      muted: "210 40% 96%",
      mutedForeground: "215 16% 47%",
      border: "214 32% 91%",
      card: "0 0% 100%",
      cardForeground: "222 47% 11%",
      ring: "160 84% 39%",
    },
    typography: {
      headingFont: "Cairo",
      bodyFont: "Cairo",
      baseSize: "16px",
    },
    shape: {
      borderRadius: "12px",
      buttonRadius: "10px",
    },
  },
  presets: [
    {
      id: "classic-noir",
      name: "كلاسيك داكن",
      description: "تباين قوي وأنيق للمتاجر الفاخرة.",
      tokens: {
        colors: {
          primary: "222 47% 11%",
          secondary: "210 40% 96%",
          accent: "38 92% 50%",
        },
      },
    },
    {
      id: "emerald-fresh",
      name: "زمردي حديث",
      description: "أسلوب هادئ وسريع التحويل.",
      tokens: {
        colors: {
          primary: "160 84% 25%",
          secondary: "152 38% 95%",
          accent: "160 84% 39%",
        },
      },
    },
  ],
  pages: {
    home: {
      sections: [
        { type: "hero-banner", settings: { title: "أهلاً بكم في متجرنا" } },
        { type: "featured-products", settings: { title: "أحدث المنتجات" } },
        { type: "trusted-badges", settings: {} },
      ],
    },
    shop: {
      sections: [{ type: "shop-hero" }, { type: "product-grid" }],
    },
    pdp: {
      sections: [{ type: "product-gallery" }, { type: "product-info" }],
    },
    cart: {
      sections: [{ type: "cart-items" }, { type: "cart-totals" }],
    },
  },
});

export default function DeveloperDocsPage() {
  const [spec, setSpec] = useState<ThemeDeveloperSpec | null>(null);
  const [loading, setLoading] = useState(true);
  const [sectionQuery, setSectionQuery] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    themeMarketplaceService
      .getDeveloperSpec()
      .then(setSpec)
      .catch(() => setSpec(null))
      .finally(() => setLoading(false));
  }, []);

  const starterJson = useMemo(() => JSON.stringify(buildStarterThemeJson(), null, 2), []);

  const filteredSections = useMemo(() => {
    const list = spec?.sectionTypes || [];
    const q = sectionQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) => item.toLowerCase().includes(q));
  }, [spec, sectionQuery]);

  const copyStarter = async () => {
    try {
      await navigator.clipboard.writeText(starterJson);
      setCopied(true);
      toast.success("تم نسخ ملف البداية JSON");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("تعذر النسخ");
    }
  };

  const downloadStarter = () => {
    const blob = new Blob([starterJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "community-starter-theme.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DeveloperPortalLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              دليل بناء القوالب (Theme JSON Spec)
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              المواصفات المباشرة التي يفرضها فاحص الباك إند (
              <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
                themeValidator
              </code>
              ) قبل قبول أي قالب.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadStarter}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              <Download className="size-3.5" />
              <span>تحميل starter-theme.json</span>
            </button>
            <Link
              to="/developer/submit"
              className="rounded-lg border border-border/70 px-4 py-2 text-xs font-medium hover:bg-muted/40"
            >
              رفع قالب الآن
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-border/70 bg-card p-10 text-center text-sm text-muted-foreground">
            جارٍ تحميل المواصفات…
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-card p-5">
                <div className="text-xs font-semibold text-muted-foreground">المفاتيح الجذرية المطلوبة</div>
                <div className="mt-3 flex flex-wrap gap-1.5" dir="ltr">
                  {(spec?.requiredRootKeys || ["id", "name", "tokens", "pages"]).map((k) => (
                    <code key={k} className="rounded bg-muted px-2 py-0.5 text-xs">
                      {k}
                    </code>
                  ))}
                  <code className="rounded bg-muted px-2 py-0.5 text-xs">direction: rtl|ltr</code>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-5">
                <div className="text-xs font-semibold text-muted-foreground">الصفحات الإجبارية</div>
                <div className="mt-3 flex flex-wrap gap-1.5" dir="ltr">
                  {(spec?.requiredPages || ["home", "shop", "pdp", "cart"]).map((p) => (
                    <code key={p} className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
                      {p}
                    </code>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  حد أقصى {spec?.maxSectionsPerPage ?? 20} سكشن في الصفحة (تحذير عند الزيادة).
                </p>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-5">
                <div className="text-xs font-semibold text-muted-foreground">الأصول والـ Presets</div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-lg font-semibold tabular-nums">
                  <span dir="ltr">{spec?.maxPresets ?? 6} Presets</span>
                  <span>·</span>
                  <span>{spec?.maxGalleryImages ?? 6} صور</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  يدعم <code dir="ltr">PNG / JPG / WebP</code> حتى{" "}
                  <span dir="ltr" className="inline-block">
                    {Math.round((spec?.maxImageUploadBytes ?? 10 * 1024 * 1024) / (1024 * 1024))} MB
                  </span>{" "}
                  لكل صورة وتُحول تلقائياً لـ WebP. JSON حتى{" "}
                  <span dir="ltr" className="inline-block">
                    {Math.round((spec?.errorJsonBytes ?? 65536) / 1024)} KB
                  </span>
                  . عند التغليف بصيغة <code dir="ltr">.zip</code> يدعم تلقائياً{" "}
                  <code dir="ltr">theme.json</code> و<code dir="ltr">theme.css</code> ومجلد{" "}
                  <code dir="ltr">blocks/&lt;id&gt;.html|.css|.json</code> ومجلد الصور مثل{" "}
                  <code dir="ltr">assets/</code> لتُربط الروابط وتُستخرج البلوكات تلقائياً.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border/70 bg-card p-5">
                <h2 className="text-sm font-semibold">
                  متغيرات التصميم المطلوبة (
                  <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                    tokens
                  </code>
                  )
                </h2>
                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <div className="mb-1.5 font-medium text-muted-foreground">
                      الألوان ({spec?.requiredColors.length ?? 14})
                    </div>
                    <div className="flex flex-wrap gap-1.5" dir="ltr">
                      {(spec?.requiredColors || []).map((c) => (
                        <code key={c} className="rounded bg-muted px-2 py-0.5">
                          {c}
                        </code>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 font-medium text-muted-foreground">
                      الخطوط (
                      <code dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                        typography
                      </code>
                      )
                    </div>
                    <div className="flex flex-wrap gap-1.5" dir="ltr">
                      {(spec?.requiredTypography || []).map((t) => (
                        <code key={t} className="rounded bg-muted px-2 py-0.5">
                          {t}
                        </code>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 font-medium text-muted-foreground">
                      الحواف (
                      <code dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                        shape
                      </code>
                      )
                    </div>
                    <div className="flex flex-wrap gap-1.5" dir="ltr">
                      {(spec?.requiredShape || []).map((s) => (
                        <code key={s} className="rounded bg-muted px-2 py-0.5">
                          {s}
                        </code>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldAlert className="size-4 text-amber-600" />
                  <span>قواعد الأمان ونظافة الهوية</span>
                </div>
                <ul className="mt-3 list-disc space-y-1.5 ps-5 text-xs leading-6 text-muted-foreground">
                  <li>يُمنع تماماً حقن <code dir="ltr">&lt;script&gt;</code> أو <code dir="ltr">&lt;iframe&gt;</code> أو <code dir="ltr">javascript:</code> أو معالجات الأحداث.</li>
                  <li>يُمنع استخدام <code dir="ltr">slug</code> مملوك لقالب رسمي أو لمطور آخر.</li>
                  <li>
                    تُرفض الروابط الخارجية للمنافسين:{" "}
                    <span dir="ltr" className="inline-block">
                      {(spec?.blockedHosts || []).join(", ")}
                    </span>
                    .
                  </li>
                  <li>
                    تُرفض العلامات المحظورة في الاسم أو الوصف:{" "}
                    <span dir="ltr" className="inline-block">
                      {(spec?.brandTokens || []).join(", ")}
                    </span>
                    .
                  </li>
                </ul>
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold">
                    السكشنات المسجلة والمسموح بها ({spec?.sectionTypes.length ?? 0})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    استخدم هذه المعرفات فقط داخل{" "}
                    <code dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                      pages.*.sections
                    </code>
                    .
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={sectionQuery}
                    onChange={(e) => setSectionQuery(e.target.value)}
                    placeholder="ابحث عن سكشن (مثلاً hero)"
                    className="w-full rounded-lg border border-border bg-background py-1.5 pe-3 ps-8 text-xs outline-none"
                  />
                </div>
              </div>
              <div className="mt-4 flex max-h-60 flex-wrap gap-1.5 overflow-y-auto" dir="ltr">
                {filteredSections.map((section) => (
                  <code
                    key={section}
                    className="rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px]"
                  >
                    {section}
                  </code>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">
                    نموذج البداية (
                    <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      community-starter-theme.json
                    </code>
                    )
                  </h2>
                  <p className="mt-1 text-[11px] text-amber-700">
                    مهم: غيّر قيمة{" "}
                    <code dir="ltr" className="rounded bg-amber-50 px-1 py-0.5 font-mono">
                      "id"
                    </code>{" "}
                    إلى معرّف فريد خاص بقالبك قبل الرفع لتجنب تعارض الملكية.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={copyStarter}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs hover:bg-muted/40"
                >
                  {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                  <span>{copied ? "تم النسخ" : "نسخ JSON"}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="max-h-96 overflow-auto rounded-lg bg-zinc-950 p-4 text-xs leading-5 text-zinc-100"
              >
                {starterJson}
              </pre>
            </div>

            <div className="rounded-xl border border-border/70 bg-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="size-4 text-emerald-600" />
                  <div>
                    <h2 className="text-sm font-semibold">
                      أداة سطر الأوامر (
                      <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                        maxp-theme-cli.js
                      </code>
                      ) وربط GitHub
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      افحص وارفع قوالبك مباشرة من جهازك أو عبر GitHub Actions. أنشئ توكن النشر{" "}
                      <code dir="ltr" className="font-mono">MAXP_DEVELOPER_TOKEN</code> من{" "}
                      <Link to="/developer/settings" className="font-medium text-emerald-700 hover:underline">
                        إعدادات المطور
                      </Link>
                      .
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/developer/settings"
                    className="rounded-lg border border-border/70 px-3 py-2 text-xs font-medium hover:bg-muted/40"
                  >
                    إدارة توكن CLI
                  </Link>
                  <a
                    href="/api/v1/public/themes/cli-script"
                    download="maxp-theme-cli.js"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Download className="size-3.5" />
                    <span>تحميل maxp-theme-cli.js</span>
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">أوامر الـ CLI المحلية (Node.js 20+)</div>
                  <pre dir="ltr" className="overflow-auto rounded-lg bg-zinc-950 p-3 text-[11px] leading-5 text-zinc-100">
{`node maxp-theme-cli.js init my-store-theme
node maxp-theme-cli.js login you@studio.com
node maxp-theme-cli.js validate ./theme.json
node maxp-theme-cli.js push ./theme.json --submit`}
                  </pre>
                </div>
                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">نموذج GitHub Action للنشر التلقائي</div>
                  <pre dir="ltr" className="overflow-auto rounded-lg bg-zinc-950 p-3 text-[11px] leading-5 text-zinc-100">
{`on: [push]
jobs:
  publish-theme:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: curl -fsSL https://maxp.online/api/v1/public/themes/cli-script -o maxp-theme-cli.js
      - env: { MAXP_DEVELOPER_TOKEN: \${{ secrets.MAXP_DEV_TOKEN }} }
        run: node maxp-theme-cli.js validate ./theme.json && node maxp-theme-cli.js push ./theme.json --submit`}
                  </pre>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </DeveloperPortalLayout>
  );
}
