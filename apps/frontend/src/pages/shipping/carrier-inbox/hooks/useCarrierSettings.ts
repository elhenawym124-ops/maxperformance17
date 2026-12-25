import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { CarrierInboxError, carrierInboxApi } from '../api';
import type { AgentSettings, AutonomousAgentOption } from '../types';

export function useCarrierSettings() {
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [agents, setAgents] = useState<AutonomousAgentOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsRes, agentsRes] = await Promise.all([
        carrierInboxApi.getSettings(),
        carrierInboxApi.listAgents().catch(() => ({ success: true, agents: [] })),
      ]);
      setSettings(settingsRes.settings);
      setAgents(agentsRes.agents || []);
    } catch (loadError) {
      const message =
        loadError instanceof CarrierInboxError ? loadError.message : 'فشل تحميل الإعدادات';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  const save = useCallback(async (patch: Partial<AgentSettings>): Promise<boolean> => {
    setSaving(true);
    try {
      const response = await carrierInboxApi.updateSettings(patch);
      setSettings(response.settings);
      toast.success('تم حفظ الإعدادات');
      return true;
    } catch (saveError) {
      toast.error(
        saveError instanceof CarrierInboxError ? saveError.message : 'فشل حفظ الإعدادات',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  return { settings, agents, loading, saving, error, load, save };
}
