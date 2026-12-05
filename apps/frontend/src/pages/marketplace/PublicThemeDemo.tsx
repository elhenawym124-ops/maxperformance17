import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { storefrontFetch } from "../../utils/storefrontApi";
import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";
import { buildThemeDemoUrl } from "./themeDemoUrl";

export default function PublicThemeDemo() {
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

  useEffect(() => {
    if (!theme) return;
    window.location.replace(
      buildThemeDemoUrl({
        themeId: theme.themeId,
        releaseId: theme.themeReleaseId,
        demoStoreHost:
          typeof theme.features?.["demoStoreHost"] === "string"
            ? String(theme.features["demoStoreHost"])
            : null,
      }),
    );
  }, [theme]);

  return (
    <div dir="rtl" className="grid min-h-screen place-items-center bg-white px-4 text-center">
      {loading ? (
        <div className="text-sm text-muted-foreground">جارٍ فتح معاينة القالب…</div>
      ) : theme ? (
        <div>
          <div className="text-lg font-semibold">جارٍ فتح معاينة {theme.name}…</div>
          <a
            href={buildThemeDemoUrl({
              themeId: theme.themeId,
              releaseId: theme.themeReleaseId,
              demoStoreHost:
                typeof theme.features?.["demoStoreHost"] === "string"
                  ? String(theme.features["demoStoreHost"])
                  : null,
            })}
            className="mt-3 inline-block rounded-lg bg-black px-4 py-2 text-sm font-medium text-white"
          >
            فتح المعاينة
          </a>
        </div>
      ) : (
        <div>
          <div className="text-lg font-semibold">القالب غير موجود</div>
          <Link to="/themes" className="mt-3 inline-block text-sm underline">
            العودة للقوالب
          </Link>
        </div>
      )}
    </div>
  );
}
