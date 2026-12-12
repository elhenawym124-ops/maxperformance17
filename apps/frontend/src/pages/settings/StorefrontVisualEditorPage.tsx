import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import i18n from "../../i18n";

import {
  StorefrontSettings,
  storefrontSettingsService,
} from "../../services/storefrontSettingsService";
import {
  storefrontThemeCatalogService,
  type StorefrontThemeDraftPayload,
} from "../../services/storefrontThemeCatalogService";
import { DEFAULT_STOREFRONT_THEME_ID, STOREFRONT_THEME_PRESETS } from "../../storefront/themes";
import {
  getStorefrontContentOverridesFromDesignTokens,
  serializeStorefrontContentOverrides,
} from "../../storefront/utils/contentOverrides";
import {
  getStorefrontPageOverridesFromDesignTokens,
  serializeStorefrontPageOverrides,
} from "../../storefront/utils/pageOverrides";
import { buildStorefrontPreviewPath } from "../../storefront/utils/paths";
import { openUrlInNewTab } from "../../utils/openUrlInNewTab";
import { StorefrontStudioShell } from "../../storefront/studio/StorefrontStudioShell";

const resolveStorefrontThemeId = (settings?: StorefrontSettings | null) => {
  const directThemeId = typeof settings?.themeId === "string" ? settings.themeId.trim() : "";
  const tokenThemeId =
    typeof settings?.designTokens?.themeId === "string"
      ? settings.designTokens.themeId.trim()
      : "";

  return directThemeId || tokenThemeId || DEFAULT_STOREFRONT_THEME_ID;
};

const getStorefrontContentSignature = (settings?: StorefrontSettings | null) =>
  serializeStorefrontContentOverrides(
    getStorefrontContentOverridesFromDesignTokens(settings?.designTokens),
  );

const getStorefrontPageSignature = (settings?: StorefrontSettings | null) =>
  serializeStorefrontPageOverrides(
    getStorefrontPageOverridesFromDesignTokens(settings?.designTokens),
  );

const getErrorMessage = (error: unknown, fallback: string): string => {
  const maybeMessage =
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof (error as { response?: { data?: { message?: unknown } } }).response?.data?.message ===
      "string"
      ? String(
          (error as { response?: { data?: { message?: string } } }).response?.data?.message,
        )
      : "";

  return maybeMessage.trim() || fallback;
};

const StorefrontVisualEditorPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storefrontSettings, setStorefrontSettings] = useState<StorefrontSettings | null>(null);
  const [savedTokensSignature, setSavedTokensSignature] = useState("{}");
  const [savedThemeId, setSavedThemeId] = useState(DEFAULT_STOREFRONT_THEME_ID);
  const [savedContentSignature, setSavedContentSignature] = useState("{}");
  const [savedPageSignature, setSavedPageSignature] = useState("{}");
  const [themeDraft, setThemeDraft] = useState<StorefrontThemeDraftPayload | null>(null);
  const [publishingDraft, setPublishingDraft] = useState(false);
  const draftBarRef = useRef<HTMLDivElement | null>(null);
  const [draftBarHeight, setDraftBarHeight] = useState(0);

  const isInitialMountRef = useRef(true);
  const isInitializingRef = useRef(false);
  const isSavingRef = useRef(false);
  const needsResaveRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const storefrontSettingsRef = useRef<StorefrontSettings | null>(null);
  storefrontSettingsRef.current = storefrontSettings;

  const activeThemeIdRef = useRef(DEFAULT_STOREFRONT_THEME_ID);
  const savedTokensSignatureRef = useRef(savedTokensSignature);
  savedTokensSignatureRef.current = savedTokensSignature;

  const savedThemeIdRef = useRef(savedThemeId);
  savedThemeIdRef.current = savedThemeId;

  const latestTokensRef = useRef<Record<string, unknown>>(
    (storefrontSettings?.designTokens as Record<string, unknown>) || {}
  );
  useEffect(() => {
    if (storefrontSettings?.designTokens) {
      latestTokensRef.current = storefrontSettings.designTokens as Record<string, unknown>;
    }
  }, [storefrontSettings?.designTokens]);

  const loadSettings = useCallback(async (options?: { silent?: boolean }) => {
    if (isInitializingRef.current) return;
    
    isInitializingRef.current = true;
    if (!options?.silent) setLoading(true);

    try {
      const [response, draftResult] = await Promise.all([
        storefrontSettingsService.getSettings(),
        storefrontThemeCatalogService.getThemeDraft().catch(() => null),
      ]);
      const nextSettings = response.data;
      setThemeDraft(draftResult);
      const isDraftQuery = new URLSearchParams(window.location.search).get("draft") === "1";
      const useDraftTokens =
        Boolean(isDraftQuery && draftResult?.draft?.themeId && draftResult.draft.customTokens) &&
        Object.keys(draftResult?.draft?.customTokens || {}).length > 0;
      const hydratedSettings = useDraftTokens
        ? {
            ...nextSettings,
            themeId: draftResult!.draft.themeId,
            designTokens: {
              ...(nextSettings?.designTokens || {}),
              ...(draftResult!.draft.customTokens || {}),
              themeId: draftResult!.draft.themeId,
            },
          }
        : nextSettings;
      setStorefrontSettings(hydratedSettings);
      setSavedThemeId(resolveStorefrontThemeId(hydratedSettings));
      setSavedTokensSignature(JSON.stringify(hydratedSettings?.designTokens || {}));
      setSavedContentSignature(getStorefrontContentSignature(hydratedSettings));
      setSavedPageSignature(getStorefrontPageSignature(hydratedSettings));
    } catch (error) {
      toast.error(getErrorMessage(error, i18n.t("StorefrontVisualEditorPage.unable_load_eddf")));
    } finally {
      setLoading(false);
      isInitializingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      void loadSettings();
    }
  }, [loadSettings]);

  const queryThemeId = searchParams.get("theme")?.trim();
  const isDraftMode = searchParams.get("draft") === "1" && Boolean(queryThemeId || themeDraft?.draft?.themeId);

  // Keep the fixed draft-theme banner and the studio shell from overlapping.
  useEffect(() => {
    if (!isDraftMode) {
      setDraftBarHeight(0);
      return;
    }
    const el = draftBarRef.current;
    if (!el) return;
    const update = () => setDraftBarHeight(Math.ceil(el.getBoundingClientRect().height));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isDraftMode]);

  const activeStorefrontThemeId =
    selectedThemeId ||
    (isDraftMode
      ? queryThemeId || themeDraft?.draft?.themeId || DEFAULT_STOREFRONT_THEME_ID
      : queryThemeId && STOREFRONT_THEME_PRESETS[queryThemeId]
        ? queryThemeId
        : resolveStorefrontThemeId(storefrontSettings));
  activeThemeIdRef.current = activeStorefrontThemeId;

  const currentTokensSignature = JSON.stringify(storefrontSettings?.designTokens || {});
  const currentContentSignature = getStorefrontContentSignature(storefrontSettings);
  const currentPageSignature = getStorefrontPageSignature(storefrontSettings);
  const hasUnsavedStorefrontTheme = activeStorefrontThemeId !== savedThemeId;
  const hasUnsavedTokens = currentTokensSignature !== savedTokensSignature;
  const hasUnsavedStorefrontContent = currentContentSignature !== savedContentSignature;
  const hasUnsavedStorefrontPages = currentPageSignature !== savedPageSignature;
  const hasPendingChanges =
    hasUnsavedStorefrontTheme || hasUnsavedTokens || hasUnsavedStorefrontContent || hasUnsavedStorefrontPages;

  const storefrontPreviewUrl = useMemo(() => {
    if (!storefrontSettings?.companyId) return null;
    return (
      buildStorefrontPreviewPath("/", {
        companyId: storefrontSettings.companyId,
        companySlug: storefrontSettings.companySlug,
        customDomain: storefrontSettings.customDomain,
        previewTheme: activeStorefrontThemeId,
        preview: "1",
      }) || null
    );
  }, [
    storefrontSettings?.companyId,
    storefrontSettings?.companySlug,
    storefrontSettings?.customDomain,
    activeStorefrontThemeId,
  ]);

  const performSave = useCallback(
    async (options?: { silent?: boolean; baseRevision?: number; overrideTokens?: Record<string, unknown> }): Promise<
      | { status?: number; conflict?: boolean; serverRevision?: number; serverTokens?: Record<string, unknown> }
      | null
      | void
    > => {
      if (isSavingRef.current) {
        needsResaveRef.current = true;
        return;
      }

      const currentSettings = storefrontSettingsRef.current;
      if (!currentSettings) return;

      const currentThemeId = activeThemeIdRef.current;
      const baseTokens = options?.overrideTokens || latestTokensRef.current || currentSettings.designTokens || {};
      const tokensToSave = {
        ...baseTokens,
        themeId: currentThemeId,
      };

      const payloadSignature = JSON.stringify(tokensToSave);
      if (
        payloadSignature === savedTokensSignatureRef.current &&
        currentThemeId === savedThemeIdRef.current
      ) {
        return;
      }

      isSavingRef.current = true;
      setSaving(true);
      needsResaveRef.current = false;

      try {
        if (isDraftMode) {
          const savedDraft = await storefrontThemeCatalogService.saveThemeDraft(currentThemeId, {
            releaseId: themeDraft?.draft?.releaseId,
            presetId: themeDraft?.draft?.presetId,
            customTokens: tokensToSave,
          });
          setThemeDraft(savedDraft);
          savedThemeIdRef.current = currentThemeId;
          savedTokensSignatureRef.current = payloadSignature;
          setSavedThemeId(currentThemeId);
          setSavedTokensSignature(payloadSignature);
          setSavedContentSignature(getStorefrontContentSignature(currentSettings));
          setSavedPageSignature(getStorefrontPageSignature(currentSettings));
          if (!options?.silent) {
            toast.success("تم حفظ تعديلات المسودة التجريبية — لن تظهر للعملاء قبل الشراء والنشر");
          }
          return;
        }

        const baseRev = options?.baseRevision ?? (currentSettings as any)?.baseRevision;
        const payload: any = {
          themeId: currentThemeId,
          designTokens: tokensToSave,
        };
        if (typeof baseRev === "number") {
          payload.baseRevision = baseRev;
        }

        const res = await storefrontSettingsService.updateSettings(payload);
        const savedSettings = res.data;

        savedThemeIdRef.current = currentThemeId;
        savedTokensSignatureRef.current = payloadSignature;
        setSavedThemeId(currentThemeId);
        setSavedTokensSignature(payloadSignature);
        setSavedContentSignature(getStorefrontContentSignature(currentSettings));
        setSavedPageSignature(getStorefrontPageSignature(currentSettings));
        setStorefrontSettings((cur) =>
          cur
            ? {
                ...cur,
                ...(savedSettings || {}),
                themeId: currentThemeId,
                designTokens: tokensToSave,
              }
            : cur,
        );

        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          if (next.get("theme") !== currentThemeId) {
            next.set("theme", currentThemeId);
          }
          return next;
        }, { replace: true });

        if (!options?.silent) {
          toast.success("تم حفظ تعديلات المتجر بنجاح ✨");
        }
      } catch (error) {
        // Surface optimistic-concurrency conflicts so the shell can open the
        // conflict panel instead of silently showing a generic error toast.
        const httpStatus =
          typeof error === "object" && error !== null && "response" in error
            ? (error as { response?: { status?: number } }).response?.status
            : undefined;
        if (httpStatus === 409) {
          const data: { serverRevision?: number; designTokens?: Record<string, unknown> } =
            typeof error === "object" && error !== null && "response" in error
              ? ((error as { response?: { data?: { serverRevision?: number; designTokens?: Record<string, unknown> } } })
                  .response?.data || {})
              : {};
          if (!options?.silent) {
            toast.error("تم تعديل المتجر من جلسة أخرى — راجع التعارض قبل الحفظ");
          }
          return {
            status: 409,
            conflict: true,
            serverRevision: data.serverRevision,
            serverTokens: data.designTokens,
          };
        }
        if (!options?.silent) {
          toast.error(getErrorMessage(error, "حدث خطأ أثناء حفظ التعديلات"));
        } else {
          console.error("Storefront editor autosave error:", error);
        }
        return null;
      } finally {
        isSavingRef.current = false;
        setSaving(false);

        if (needsResaveRef.current) {
          needsResaveRef.current = false;
          if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = setTimeout(() => {
            autosaveTimerRef.current = null;
            void performSave({ silent: true });
          }, 2500);
        }
      }
    },
    [isDraftMode, themeDraft?.draft?.presetId, themeDraft?.draft?.releaseId],
  );

  const flushSave = useCallback(
    async (options?: { silent?: boolean; baseRevision?: number; overrideTokens?: Record<string, unknown> }) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      return performSave(options);
    },
    [performSave],
  );

  // Debounced Autosave: Save automatically after ~2.5s of idle time without toast spam
  useEffect(() => {
    if (loading || !storefrontSettings || isInitialMountRef.current) {
      return;
    }

    if (!hasPendingChanges) {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      return;
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      void performSave({ silent: true });
    }, 2500);

    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    storefrontSettings?.designTokens,
    activeStorefrontThemeId,
    hasPendingChanges,
    loading,
    performSave,
  ]);

  // Leave guard: warn on refresh/close if pending changes exist in autosave window
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasPendingChanges || isSavingRef.current || autosaveTimerRef.current !== null) {
        e.preventDefault();
        e.returnValue = "";
        return "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [hasPendingChanges]);

  const handleSave = (options?: { baseRevision?: number; overrideTokens?: Record<string, unknown> }) =>
    flushSave({ silent: false, ...options });

  const handleBack = async () => {
    if (hasPendingChanges || autosaveTimerRef.current !== null) {
      await flushSave({ silent: true });
    }
    navigate("/settings/store");
  };

  const handleDiscard = async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setLoading(true);
    try {
      const fresh = await storefrontSettingsService.getSettings();
      const freshData = fresh.data;
      setStorefrontSettings(freshData);
      setSavedThemeId(resolveStorefrontThemeId(freshData));
      setSavedTokensSignature(JSON.stringify(freshData?.designTokens || {}));
      setSavedContentSignature(getStorefrontContentSignature(freshData));
      setSavedPageSignature(getStorefrontPageSignature(freshData));
      toast.info("تم إلغاء التعديلات والعودة للنسخة المحفوظة 🔄");
    } catch {
      window.location.reload();
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPreview = () => {
    const hasSlugOrDomain = Boolean(
      storefrontSettings?.companySlug?.trim() || storefrontSettings?.customDomain?.trim()
    );

    if (!hasSlugOrDomain) {
      toast.error("يرجى ضبط رابط المتجر (Slug) أو الدومين المخصص أولاً لتفعيل المعاينة");
      return;
    }

    if (!storefrontPreviewUrl) {
      toast.error("تعذر تجهيز رابط معاينة المتجر، يرجى مراجعة إعدادات المتجر");
      return;
    }

    openUrlInNewTab(storefrontPreviewUrl);
  };

  if (loading && !storefrontSettings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="rounded-xl border border-border bg-card p-8 text-center shadow-xl">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-b-2 border-primary" />
          <p className="text-sm font-black text-foreground">
            جاري تجهيز استوديو التصميم البصري 2026...
          </p>
        </div>
      </div>
    );
  }

  const handlePublishDraftTheme = async () => {
    const draftTheme = themeDraft?.theme;
    const targetId = activeStorefrontThemeId;
    setPublishingDraft(true);
    try {
      if (draftTheme?.canPurchase) {
        await storefrontThemeCatalogService.purchaseTheme(targetId);
      }
      await storefrontThemeCatalogService.activateTheme(targetId, {
        releaseId: themeDraft?.draft?.releaseId || undefined,
        presetId: themeDraft?.draft?.presetId || undefined,
      });
      if (latestTokensRef.current && Object.keys(latestTokensRef.current).length > 0) {
        await storefrontSettingsService.updateSettings({
          themeId: targetId,
          designTokens: { ...latestTokensRef.current, themeId: targetId },
        });
      }
      await storefrontThemeCatalogService.discardThemeDraft().catch(() => {});
      setThemeDraft(null);
      setSearchParams({ theme: targetId }, { replace: true });
      toast.success("تم شراء وتفعيل القالب بتعديلاتك على المتجر المباشر 🎉");
      await loadSettings({ silent: true });
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر شراء وتفعيل القالب — تحقق من رصيد المحفظة");
    } finally {
      setPublishingDraft(false);
    }
  };

  const handleExitDraftMode = async () => {
    await storefrontThemeCatalogService.discardThemeDraft().catch(() => {});
    setThemeDraft(null);
    setSearchParams({}, { replace: true });
    await loadSettings();
  };

  return (
    <>
      {isDraftMode && (
        <div
          ref={draftBarRef}
          dir="rtl"
          className="fixed inset-x-0 top-0 z-[110] flex flex-wrap items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <div>
            <strong>وضع المسودة التجريبية للقالب ({themeDraft?.theme?.name || activeStorefrontThemeId}):</strong>{" "}
            تعديلاتك محفوظة للمعاينة ولا تظهر لزوار المتجر قبل الشراء والنشر.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={publishingDraft}
              onClick={() => void handlePublishDraftTheme()}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {publishingDraft
                ? "جارٍ التفعيل…"
                : themeDraft?.theme?.canPurchase
                  ? `شراء ونشر الآن (${themeDraft.theme.monthlyPrice} ${themeDraft.theme.currency})`
                  : "نشر على المتجر الآن"}
            </button>
            <button
              type="button"
              disabled={publishingDraft}
              onClick={() => void handleExitDraftMode()}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-medium hover:bg-amber-100"
            >
              إلغاء المسودة
            </button>
          </div>
        </div>
      )}
      <StorefrontStudioShell
        themeId={activeStorefrontThemeId}
        companyId={storefrontSettings?.companyId}
        designTokens={(storefrontSettings?.designTokens as Record<string, unknown>) || {}}
        storeName={storefrontSettings?.storeName || "متجري"}
        hasPendingChanges={hasPendingChanges}
        saving={saving}
        baseRevision={(storefrontSettings as any)?.baseRevision}
        topOffsetPx={isDraftMode ? draftBarHeight : 0}
        primaryActionLabel={isDraftMode ? "حفظ المسودة" : "حفظ"}
        previewUrl={storefrontPreviewUrl || undefined}
        onSave={handleSave}
        onDiscard={handleDiscard}
        onBack={handleBack}
        onOpenPreview={handleOpenPreview}
        onReload={loadSettings}
        onThemeIdChange={(newThemeId) => {
          setSelectedThemeId(newThemeId);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set("theme", newThemeId);
              return next;
            },
            { replace: true }
          );
        }}
        onChange={(nextDesignTokens) => {
          latestTokensRef.current = nextDesignTokens;
          const nextThemeId =
            typeof nextDesignTokens?.themeId === "string"
              ? nextDesignTokens.themeId.trim()
              : "";
          if (nextThemeId && nextThemeId !== activeStorefrontThemeId) {
            setSelectedThemeId(nextThemeId);
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set("theme", nextThemeId);
                return next;
              },
              { replace: true }
            );
          }
          setStorefrontSettings((cur) => {
            const next = cur
              ? {
                  ...cur,
                  themeId: nextThemeId || cur.themeId,
                  designTokens: nextDesignTokens,
                }
              : cur;
            storefrontSettingsRef.current = next;
            return next;
          });
        }}
      />
    </>
  );
};

export default StorefrontVisualEditorPage;
