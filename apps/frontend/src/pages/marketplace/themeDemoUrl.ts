const DEFAULT_DEMO_STORE_HOST = "swan.maxp.online";

const normalizeHost = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "") : "";

const resolveDemoStoreHost = (override?: string | null) => {
  const explicit = normalizeHost(override);
  if (explicit) return explicit;
  const configured =
    typeof import.meta.env["VITE_THEME_DEMO_STORE_HOST"] === "string"
      ? normalizeHost(import.meta.env["VITE_THEME_DEMO_STORE_HOST"])
      : "";
  return configured || DEFAULT_DEMO_STORE_HOST;
};

export const buildThemeDemoUrl = ({
  themeId,
  releaseId,
  presetId,
  previewToken,
  demoStoreHost,
}: {
  themeId: string;
  releaseId?: string | null;
  presetId?: string | null;
  previewToken?: string | null;
  demoStoreHost?: string | null;
}): string => {
  // Pets and Floril replicas are judged against their reference homepages, so
  // their public "live demo" opens the home page rather than the catalog listing.
  const demoPath =
    themeId === "tpl-078-rafiq-pets" ||
    themeId === "tpl-079-hadiya-gifts" ||
    themeId === "tpl-051-sadou-furniture" ||
    themeId === "tpl-122-layan-beauty" ||
    themeId === "tpl-123-luxury-fashion" ||
    themeId === "tpl-041-chroma-drop-mobiles" ||
    themeId === "tpl-124-spark-quiet-luxury"
      ? "/"
      : "/shop";
  const url = new URL(`https://${resolveDemoStoreHost(demoStoreHost)}${demoPath}`);
  url.searchParams.set("previewTheme", themeId);
  url.searchParams.set("previewSource", "marketplace");
  if (releaseId) {
    url.searchParams.set("previewReleaseId", releaseId);
  }
  if (presetId) {
    url.searchParams.set("previewPreset", presetId);
  }
  if (previewToken) {
    url.searchParams.set("previewToken", previewToken);
  }
  return url.toString();
};
