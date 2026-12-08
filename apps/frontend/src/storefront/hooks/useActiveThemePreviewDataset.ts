import { useEffect, useMemo, useState } from 'react';
import { getStorefrontLocale } from '../i18n/storefrontLocale';
import { resolvePreviewThemeId } from '../preview/previewContext';
import {
  resolveActiveThemePreviewDataset,
  resolveActiveThemePreviewDatasetAsync,
  type ThemePreviewDataset,
} from '../preview/themePreviewData';

export const useActiveThemePreviewDataset = (
  search?: string,
): ThemePreviewDataset | null => {
  const previewThemeId = resolvePreviewThemeId(search);
  const locale = previewThemeId ? getStorefrontLocale(search, 'ar') : 'ar';
  const syncDataset = useMemo(
    () => (previewThemeId ? resolveActiveThemePreviewDataset(search) : null),
    [previewThemeId, search, locale],
  );
  const [asyncDataset, setAsyncDataset] = useState<ThemePreviewDataset | null>(null);

  useEffect(() => {
    setAsyncDataset(null);

    if (
      !previewThemeId ||
      syncDataset ||
      typeof resolveActiveThemePreviewDatasetAsync !== 'function'
    ) {
      return;
    }

    let cancelled = false;
    void resolveActiveThemePreviewDatasetAsync(search)
      .then((dataset) => {
        if (!cancelled) {
          setAsyncDataset(dataset);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAsyncDataset(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [previewThemeId, search, locale, syncDataset]);

  if (!previewThemeId) {
    return null;
  }

  const matchingAsyncDataset =
    asyncDataset && asyncDataset.themeId === previewThemeId ? asyncDataset : null;

  return syncDataset ?? matchingAsyncDataset;
};
