import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  loadSnapchatPixel,
  trackSnapPageView,
  configureSnapchatPixel,
} from "../utils/snapchatPixel";
import { storefrontSettingsService } from "../services/storefrontSettingsService";

export const useSnapchatPixel = (companyId: string | undefined) => {
  const location = useLocation();
  const [isLoaded, setIsLoaded] = useState(false);
  const [pixelId, setPixelId] = useState<string | null>(null);
  const [pageViewEnabled, setPageViewEnabled] = useState(false);
  const lastTrackedPathRef = useRef<string>("");

  useEffect(() => {
    if (!companyId) {
      return;
    }

    setIsLoaded(false);
    setPixelId(null);
    setPageViewEnabled(false);

    const loadPixelSettings = async () => {
      try {
        const response = await storefrontSettingsService.getPublicSettings(
          companyId,
        );

        if (response.success && response.data) {
          const settings = response.data;
          if (settings.gtmEnabled && settings.gtmSuppressPixels) {
            return;
          }

          if (settings.snapPixelEnabled && settings.snapPixelId) {
            configureSnapchatPixel({
              trackPageView: settings.snapTrackPageView !== false,
              trackViewContent: settings.snapTrackViewContent !== false,
              trackAddToCart: settings.snapTrackAddToCart !== false,
              trackInitiateCheckout:
                settings.snapTrackInitiateCheckout !== false,
              trackPurchase: settings.snapTrackPurchase !== false,
              trackSearch: settings.snapTrackSearch !== false,
              trackAddWishlist: settings.snapTrackAddWishlist === true,
            });

            loadSnapchatPixel(settings.snapPixelId);
            setPixelId(settings.snapPixelId);
            setIsLoaded(true);
            setPageViewEnabled(settings.snapTrackPageView !== false);
          }
        }
      } catch (error) {
        console.error("[Snapchat Pixel] Error loading settings:", error);
      }
    };

    void loadPixelSettings();
  }, [companyId]);

  useEffect(() => {
    if (!isLoaded || !pageViewEnabled) {
      return;
    }

    const currentPath = `${location.pathname}${location.search}`;
    if (lastTrackedPathRef.current === currentPath) {
      return;
    }

    if (!lastTrackedPathRef.current) {
      lastTrackedPathRef.current = currentPath;
      return;
    }

    lastTrackedPathRef.current = currentPath;
    trackSnapPageView();
  }, [isLoaded, pageViewEnabled, location.pathname, location.search]);

  return {
    isLoaded,
    pixelId,
  };
};
