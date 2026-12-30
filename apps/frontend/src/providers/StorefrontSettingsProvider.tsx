import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  storefrontSettingsService,
  type StorefrontSettings,
} from "../services/storefrontSettingsService";

type StorefrontSettingsContextValue = {
  settings: StorefrontSettings | null;
  loading: boolean;
  saving: boolean;
  updateSetting: (key: keyof StorefrontSettings | string, value: any) => void;
  handleSave: () => Promise<void>;
  /** Drops what was changed on the page and not saved yet. */
  handleReset: () => void;
  reload: () => Promise<void>;
};

const StorefrontSettingsContext =
  createContext<StorefrontSettingsContextValue | null>(null);

const useStorefrontSettingsController = (): StorefrontSettingsContextValue => {
  const [settings, setSettings] = useState<StorefrontSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // Only what was changed is sent, so a page saves its own settings and nobody else's.
  const changed = useRef<Record<string, unknown>>({});
  const saved = useRef<StorefrontSettings | null>(null);

  const reload = async () => {
    try {
      setLoading(true);
      const response = await storefrontSettingsService.getSettings();
      saved.current = response?.data || null;
      setSettings(saved.current);
    } catch {
      setSettings(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const updateSetting = (key: keyof StorefrontSettings | string, value: any) => {
    changed.current = { ...changed.current, [key]: value };
    setSettings((current) => ({
      ...(current || ({} as StorefrontSettings)),
      [key]: value,
    }));
  };

  const handleSave = async () => {
    const sent = changed.current;
    if (!settings || Object.keys(sent).length === 0) return;
    try {
      setSaving(true);
      const response = await storefrontSettingsService.updateSettings(sent as Partial<StorefrontSettings>);
      saved.current = response?.data || settings;
      changed.current = Object.fromEntries(
        Object.entries(changed.current).filter(([key, value]) => sent[key] !== value),
      );
      setSettings({ ...saved.current, ...changed.current });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    changed.current = {};
    setSettings(saved.current);
  };

  return useMemo(
    () => ({
      settings,
      loading,
      saving,
      updateSetting,
      handleSave,
      handleReset,
      reload,
    }),
    [loading, saving, settings],
  );
};

export const StorefrontSettingsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const value = useStorefrontSettingsController();
  return (
    <StorefrontSettingsContext.Provider value={value}>
      {children}
    </StorefrontSettingsContext.Provider>
  );
};

export const useStorefrontSettings = (): StorefrontSettingsContextValue => {
  const context = useContext(StorefrontSettingsContext);
  const fallback = useStorefrontSettingsController();
  return context || fallback;
};

export default StorefrontSettingsProvider;
