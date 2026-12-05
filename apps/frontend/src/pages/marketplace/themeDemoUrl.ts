const DEFAULT_DEMO_STORE_HOST = "swan.maxp.online";

const resolveDemoStoreHost = () => {
  const configured =
    typeof import.meta.env["VITE_THEME_DEMO_STORE_HOST"] === "string"
      ? import.meta.env["VITE_THEME_DEMO_STORE_HOST"].trim()
      : "";
  return configured || DEFAULT_DEMO_STORE_HOST;
};

export const buildThemeDemoUrl = ({
  themeId,
  releaseId,
}: {
  themeId: string;
  releaseId?: string | null;
}): string => {
  const url = new URL(`https://${resolveDemoStoreHost()}/shop`);
  url.searchParams.set("previewTheme", themeId);
  url.searchParams.set("previewSource", "marketplace");
  if (releaseId) {
    url.searchParams.set("previewReleaseId", releaseId);
  }
  return url.toString();
};
