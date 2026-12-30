import { useCallback, useEffect, useMemo, useState } from "react";
import { useUnsavedChanges } from "../../../../hooks/useUnsavedChanges";
import { apiErrorMessage, fetchDistributionSettings, saveDistributionSettings } from "./api";
import {
  buildChangedPatch,
  cloneConfig,
  normalizeDistributionConfig,
  validateDistributionConfig,
} from "./helpers";
import type {
  DistributionConfig,
  DistributionSettingsResponse,
  ValidationErrors,
} from "./types";

export interface UseDistributionSettingsResult {
  data: DistributionSettingsResponse | null;
  draft: DistributionConfig | null;
  errors: ValidationErrors;
  patch: Record<string, unknown>;
  isDirty: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  saveError: string | null;
  update: (patch: Partial<DistributionConfig>) => void;
  save: () => Promise<boolean>;
  reset: () => void;
  reload: () => void;
}

export function useDistributionSettings(isEn = false): UseDistributionSettingsResult {
  const [data, setData] = useState<DistributionSettingsResponse | null>(null);
  const [baseline, setBaseline] = useState<DistributionConfig | null>(null);
  const [draft, setDraft] = useState<DistributionConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchDistributionSettings()
      .then((response) => {
        if (!alive) return;
        const config = normalizeDistributionConfig(response?.config);
        setData({
          config,
          staff: Array.isArray(response?.staff) ? response.staff : [],
          strategies: Array.isArray(response?.strategies) ? response.strategies : [],
          unassignedCount: Number(response?.unassignedCount || 0),
        });
        setBaseline(cloneConfig(config));
        setDraft(cloneConfig(config));
      })
      .catch((err) => {
        if (!alive) return;
        setError(apiErrorMessage(err, isEn ? "Failed to load distribution settings" : "فشل جلب إعدادات توزيع اللحجوزات"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadTick, isEn]);

  const errors = useMemo<ValidationErrors>(
    () => (draft ? validateDistributionConfig(draft) : {}),
    [draft]
  );

  const patch = useMemo<Record<string, unknown>>(
    () => (baseline && draft ? buildChangedPatch(baseline, draft) : {}),
    [baseline, draft]
  );

  const isDirty = Object.keys(patch).length > 0;

  useUnsavedChanges({
    hasUnsavedChanges: isDirty,
    message: isEn
      ? "You have unsaved changes. Leave anyway?"
      : "فيه تغييرات غير محفوظة. تسيب الصفحة؟",
  });

  const update = useCallback((next: Partial<DistributionConfig>) => {
    setSaveError(null);
    setDraft((prev) => (prev ? { ...prev, ...next } : prev));
  }, []);

  const reset = useCallback(() => {
    if (!baseline) return;
    setDraft(cloneConfig(baseline));
    setSaveError(null);
  }, [baseline]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!baseline || !draft || saving) return false;
    const currentErrors = validateDistributionConfig(draft);
    const firstError = Object.values(currentErrors)[0];
    if (firstError) {
      setSaveError(firstError);
      return false;
    }
    const payload = buildChangedPatch(baseline, draft);
    if (Object.keys(payload).length === 0) return true;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveDistributionSettings(payload);
      const next = normalizeDistributionConfig(saved);
      setBaseline(cloneConfig(next));
      setDraft(cloneConfig(next));
      setData((prev) => (prev ? { ...prev, config: next } : prev));
      return true;
    } catch (err) {
      setSaveError(apiErrorMessage(err, isEn ? "Failed to save settings" : "فشل حفظ الإعدادات"));
      return false;
    } finally {
      setSaving(false);
    }
  }, [baseline, draft, saving, isEn]);

  const reload = useCallback(() => {
    setReloadTick((value) => value + 1);
  }, []);

  return {
    data,
    draft,
    errors,
    patch,
    isDirty,
    loading,
    saving,
    error,
    saveError,
    update,
    save,
    reset,
    reload,
  };
}
