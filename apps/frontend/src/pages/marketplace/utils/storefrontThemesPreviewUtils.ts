import { resolveStorefrontThemeId } from "../../../storefront/themes";
import { buildStorefrontPreviewPath } from "../../../storefront/utils/paths";
import { STOREFRONT_READY_MARKETPLACE_PREVIEWS } from "../types/storefrontThemesTypes";

export function buildStorefrontThemePreviewUrl({
  themeId,
  releaseId,
  presetId,
  previewSource = "marketplace",
  previewStoreTarget,
  origin,
}: {
  themeId: string;
  releaseId?: string | null;
  presetId?: string | null;
  previewSource?: string | null;
  previewStoreTarget: {
    companyId: string | null;
    companySlug: string | null;
    customDomain: string | null;
  };
  origin: string;
}): string {
  const canonicalThemeId = resolveStorefrontThemeId(themeId) || themeId;

  if (
    canonicalThemeId.endsWith("-demo") &&
    !STOREFRONT_READY_MARKETPLACE_PREVIEWS.has(canonicalThemeId)
  ) {
    return `${origin}/theme-demo/${canonicalThemeId.replace("-demo", "")}`;
  }

  return buildStorefrontPreviewPath("/", {
    companyId: previewStoreTarget.companyId,
    companySlug: previewStoreTarget.companySlug,
    customDomain: previewStoreTarget.customDomain,
    previewTheme: canonicalThemeId,
    ...(releaseId ? { previewReleaseId: releaseId } : {}),
    ...(presetId ? { previewPreset: presetId } : {}),
    previewSource,
    previewAdminOrigin: origin,
  });
}
