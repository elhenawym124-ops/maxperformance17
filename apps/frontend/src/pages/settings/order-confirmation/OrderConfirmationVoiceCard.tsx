import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import api from "../../../services/api";

interface VoiceSettings {
  enabled: boolean;
  startHour: number;
  endHour: number;
  realCallsReady: boolean;
}

const TITLE = "مكالمات التأكيد بالذكاء الاصطناعي";

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  hour,
  label: `${hour % 12 || 12} ${hour < 12 ? "ص" : "م"}`,
}));

function statusOf({ enabled, realCallsReady }: VoiceSettings) {
  if (!realCallsReady) return "لسه مش متاحة";
  return enabled ? "شغالة على كل أوردر جديد من المتجر" : "مقفولة";
}

export const OrderConfirmationVoiceCard: React.FC = () => {
  const [settings, setSettings] = useState<VoiceSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;
    api
      .get<{ data: VoiceSettings }>("/voice/settings")
      .then((res) => isMounted && setSettings(res.data.data))
      .catch(() => isMounted && setFailed(true));
    return () => {
      isMounted = false;
    };
  }, []);

  // Saved at once: a switch that waits for another button looks on while nothing is on.
  const save = async (change: Partial<VoiceSettings>) => {
    setSaving(true);
    try {
      const res = await api.put<{ data: VoiceSettings }>("/voice/settings", change);
      setSettings(res.data.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر حفظ إعداد المكالمات");
    } finally {
      setSaving(false);
    }
  };

  const status = failed ? "تعذر التحميل" : settings ? statusOf(settings) : "جاري التحميل...";

  return (
    <div className="bg-card rounded-xl border border-border p-4 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-foreground">{TITLE}</h3>
          <p className="text-xs text-muted-foreground" role="status">{status}</p>
        </div>
        <Switch
          aria-label={TITLE}
          checked={settings?.enabled ?? false}
          onCheckedChange={(enabled) => save({ enabled })}
          disabled={saving || !settings?.realCallsReady}
        />
      </div>

      {settings?.enabled && (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["startHour", "أول مكالمة"],
              ["endHour", "آخر مكالمة"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block text-sm font-medium text-foreground">
              {label}
              <select
                value={settings[key]}
                onChange={(e) => save({ [key]: Number(e.target.value) })}
                disabled={saving}
                className="mt-1 w-full px-3 py-2 border border-border rounded-lg bg-white dark:bg-muted text-sm"
              >
                {HOURS.map(({ hour, label: text }) => (
                  <option key={hour} value={hour}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};

export default OrderConfirmationVoiceCard;
